/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.cache;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Redis-backed (with in-memory fallback) cache featuring namespaced keys
 * ("geoxis:v1:..."), single-flight stampede protection, stale fallback on
 * upstream failure, and Micrometer hit/miss/stale/error metrics.
 */
@Service
public class SingleFlightCacheService {

    public record CachedEntry(String payload, String fetchedAt, boolean stale, boolean cacheHit) {}

    private record MemoryRecord(String json, Instant expiresAt) {}

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final ConcurrentHashMap<String, CompletableFuture<CachedEntry>> inFlight = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, MemoryRecord> memoryStore = new ConcurrentHashMap<>();

    private final Counter hitCounter;
    private final Counter missCounter;
    private final Counter staleCounter;
    private final Counter upstreamErrorCounter;

    @Autowired
    public SingleFlightCacheService(
            @Autowired(required = false) StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper,
            MeterRegistry meterRegistry) {
        this(redisTemplate, objectMapper, meterRegistry, Clock.systemUTC());
    }

    SingleFlightCacheService(
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper,
            MeterRegistry meterRegistry,
            Clock clock) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.hitCounter = meterRegistry.counter("geoxis.cache.hits");
        this.missCounter = meterRegistry.counter("geoxis.cache.misses");
        this.staleCounter = meterRegistry.counter("geoxis.cache.stale");
        this.upstreamErrorCounter = meterRegistry.counter("geoxis.upstream.errors");
    }

    public CachedEntry getOrLoad(String keySuffix, Duration ttl, Supplier<String> loader) {
        String freshKey = "geoxis:v1:" + keySuffix;
        String staleKey = "geoxis:v1:stale:" + keySuffix;

        CachedEntry fresh = readFresh(freshKey);
        if (fresh != null) {
            hitCounter.increment();
            return fresh;
        }

        missCounter.increment();

        // Single-flight lock: only one caller executes loader per key at a time
        CompletableFuture<CachedEntry> created = new CompletableFuture<>();
        CompletableFuture<CachedEntry> existing = inFlight.putIfAbsent(freshKey, created);
        if (existing != null) {
            try {
                return existing.join();
            } catch (CompletionException ce) {
                if (ce.getCause() instanceof RuntimeException re) {
                    throw re;
                }
                throw ce;
            }
        }

        try {
            String freshPayload = loader.get();
            String nowIso = clock.instant().toString();
            writeRecord(freshKey, freshPayload, nowIso, ttl);
            writeRecord(staleKey, freshPayload, nowIso, Duration.ofHours(24));
            CachedEntry result = new CachedEntry(freshPayload, nowIso, false, false);
            created.complete(result);
            return result;
        } catch (RuntimeException ex) {
            upstreamErrorCounter.increment();
            CachedEntry stale = readStale(staleKey);
            if (stale != null) {
                staleCounter.increment();
                created.complete(stale);
                return stale;
            }
            created.completeExceptionally(ex);
            throw ex;
        } finally {
            inFlight.remove(freshKey);
        }
    }

    public boolean evict(String keySuffix) {
        String clean = keySuffix.startsWith("geoxis:v1:") ? keySuffix : "geoxis:v1:" + keySuffix;
        boolean memRemoved = memoryStore.remove(clean) != null;
        if (redisTemplate != null) {
            try {
                Boolean deleted = redisTemplate.delete(clean);
                return Boolean.TRUE.equals(deleted) || memRemoved;
            } catch (Exception ignored) {
                return memRemoved;
            }
        }
        return memRemoved;
    }

    private CachedEntry readFresh(String key) {
        MemoryRecord rec = readRaw(key);
        if (rec == null || !rec.expiresAt().isAfter(clock.instant())) {
            return null;
        }
        return parseStored(rec.json(), false, true);
    }

    private CachedEntry readStale(String key) {
        MemoryRecord rec = readRaw(key);
        if (rec == null) {
            return null;
        }
        return parseStored(rec.json(), true, false);
    }

    private MemoryRecord readRaw(String key) {
        if (redisTemplate != null) {
            try {
                String val = redisTemplate.opsForValue().get(key);
                if (val == null) {
                    return null;
                }
                return new MemoryRecord(val, clock.instant().plusSeconds(3600));
            } catch (Exception ignored) {
                // Fall back to in-memory cache only if Redis is unavailable
            }
        }
        return memoryStore.get(key);
    }

    private void writeRecord(String key, String payload, String fetchedAt, Duration ttl) {
        try {
            String wrapped = objectMapper.writeValueAsString(Map.of(
                    "payload", payload,
                    "fetchedAt", fetchedAt
            ));
            memoryStore.put(key, new MemoryRecord(wrapped, clock.instant().plus(ttl)));
            if (redisTemplate != null) {
                try {
                    redisTemplate.opsForValue().set(key, wrapped, ttl);
                } catch (Exception ignored) {
                    // Fallback already stored in memoryStore
                }
            }
        } catch (Exception ignored) {
            // Serialization failure shouldn't break response
        }
    }

    private CachedEntry parseStored(String raw, boolean stale, boolean cacheHit) {
        try {
            Map<?, ?> map = objectMapper.readValue(raw, Map.class);
            Object p = map.get("payload");
            Object f = map.get("fetchedAt");
            return new CachedEntry(
                    p != null ? p.toString() : "",
                    f != null ? f.toString() : clock.instant().toString(),
                    stale,
                    cacheHit
            );
        } catch (Exception ex) {
            return null;
        }
    }
}
