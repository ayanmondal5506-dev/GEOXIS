/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.cache;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class SingleFlightCacheServiceTest {

    private static final class MutableClock extends Clock {
        private final AtomicReference<Instant> current;

        MutableClock(Instant initial) {
            this.current = new AtomicReference<>(initial);
        }

        void advance(Duration delta) {
            current.updateAndGet(t -> t.plus(delta));
        }

        @Override
        public ZoneId getZone() {
            return ZoneId.of("UTC");
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return current.get();
        }
    }

    @Test
    void returnsCachedValueBeforeTtlAndRefreshesAfterTtlExpiry() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-26T12:00:00Z"));
        SimpleMeterRegistry meters = new SimpleMeterRegistry();
        SingleFlightCacheService cache = new SingleFlightCacheService(null, new ObjectMapper(), meters, clock);

        AtomicInteger calls = new AtomicInteger(0);
        var first = cache.getOrLoad("earthquakes:day", Duration.ofSeconds(120), () -> {
            int n = calls.incrementAndGet();
            return "{\"seq\":" + n + "}";
        });
        assertFalse(first.cacheHit());
        assertFalse(first.stale());
        assertEquals("{\"seq\":1}", first.payload());

        clock.advance(Duration.ofSeconds(60));
        var second = cache.getOrLoad("earthquakes:day", Duration.ofSeconds(120), () -> {
            calls.incrementAndGet();
            return "{\"seq\":999}";
        });
        assertTrue(second.cacheHit());
        assertFalse(second.stale());
        assertEquals("{\"seq\":1}", second.payload());
        assertEquals(1, calls.get());

        // Advance past 120s TTL -> triggers upstream reload
        clock.advance(Duration.ofSeconds(61));
        var third = cache.getOrLoad("earthquakes:day", Duration.ofSeconds(120), () -> {
            int n = calls.incrementAndGet();
            return "{\"seq\":" + n + "}";
        });
        assertFalse(third.cacheHit());
        assertFalse(third.stale());
        assertEquals("{\"seq\":2}", third.payload());
        assertEquals(2, calls.get());
        assertEquals(1.0, meters.counter("geoxis.cache.hits").count());
        assertEquals(2.0, meters.counter("geoxis.cache.misses").count());
    }

    @Test
    void servesStaleFallbackWithOriginalTimestampWhenUpstreamFailsAfterTtl() {
        Instant initialTime = Instant.parse("2026-12-26T12:00:00Z");
        MutableClock clock = new MutableClock(initialTime);
        SimpleMeterRegistry meters = new SimpleMeterRegistry();
        SingleFlightCacheService cache = new SingleFlightCacheService(null, new ObjectMapper(), meters, clock);

        cache.getOrLoad("weather:22.50,88.30", Duration.ofSeconds(30), () -> "{\"temp\":24.5}");
        clock.advance(Duration.ofSeconds(45));

        var staleResult = cache.getOrLoad("weather:22.50,88.30", Duration.ofSeconds(30), () -> {
            throw new IllegalStateException("Open-Meteo timeout");
        });

        assertTrue(staleResult.stale());
        assertFalse(staleResult.cacheHit());
        assertEquals("{\"temp\":24.5}", staleResult.payload());
        assertEquals(initialTime.toString(), staleResult.fetchedAt());
        assertEquals(1.0, meters.counter("geoxis.upstream.errors").count());
        assertEquals(1.0, meters.counter("geoxis.cache.stale").count());
    }

    @Test
    void throwsWhenUpstreamFailsAndNoStaleEntryExists() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-26T12:00:00Z"));
        SingleFlightCacheService cache = new SingleFlightCacheService(null, new ObjectMapper(), new SimpleMeterRegistry(), clock);

        assertThrows(IllegalStateException.class, () ->
                cache.getOrLoad("flights:cold", Duration.ofSeconds(20), () -> {
                    throw new IllegalStateException("OpenSky unavailable");
                }));
    }

    @Test
    void coalescesConcurrentMissesViaSingleFlightLockAndEvictsCleanly() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-26T12:00:00Z"));
        SingleFlightCacheService cache = new SingleFlightCacheService(null, new ObjectMapper(), new SimpleMeterRegistry(), clock);

        AtomicInteger upstreamCalls = new AtomicInteger(0);
        CountDownLatch gate = new CountDownLatch(1);
        int threads = 8;

        try (var pool = Executors.newFixedThreadPool(threads)) {
            List<Callable<SingleFlightCacheService.CachedEntry>> tasks = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                tasks.add(() -> {
                    gate.await();
                    return cache.getOrLoad("satellites:stations", Duration.ofMinutes(5), () -> {
                        try {
                            Thread.sleep(60);
                        } catch (InterruptedException ignored) {
                            Thread.currentThread().interrupt();
                        }
                        return "TLE-DATA-" + upstreamCalls.incrementAndGet();
                    });
                });
            }
            List<Future<SingleFlightCacheService.CachedEntry>> futures = new ArrayList<>();
            for (var t : tasks) {
                futures.add(pool.submit(t));
            }
            gate.countDown();
            for (var f : futures) {
                assertEquals("TLE-DATA-1", f.get().payload());
            }
        }
        assertEquals(1, upstreamCalls.get());

        assertTrue(cache.evict("satellites:stations"));
        var reloaded = cache.getOrLoad("satellites:stations", Duration.ofMinutes(5), () ->
                "TLE-DATA-" + upstreamCalls.incrementAndGet());
        assertEquals("TLE-DATA-2", reloaded.payload());
        assertEquals(2, upstreamCalls.get());
    }
}
