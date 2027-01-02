/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Redis-backed brute-force login limiter with local memory fallback.
 */
@Service
public class LoginLockoutService {

    private record LocalLockState(int attempts, long lockedUntilMs) {}

    private final StringRedisTemplate redisTemplate;
    private final int maxAttempts;
    private final Duration lockoutDuration;
    private final ConcurrentHashMap<String, LocalLockState> localAttempts = new ConcurrentHashMap<>();

    public LoginLockoutService(
            @Autowired(required = false) StringRedisTemplate redisTemplate,
            @Value("${geoxis.auth.login-max-attempts:5}") int maxAttempts,
            @Value("${geoxis.auth.login-lockout-minutes:15}") long lockoutMinutes) {
        this.redisTemplate = redisTemplate;
        this.maxAttempts = Math.max(3, maxAttempts);
        this.lockoutDuration = Duration.ofMinutes(Math.max(1, lockoutMinutes));
    }

    public long remainingLockoutSeconds(String ip, String email) {
        String id = bucketId(ip, email);
        if (redisTemplate != null) {
            try {
                Long ttl = redisTemplate.getExpire("geoxis:v1:auth:lock:" + id);
                if (ttl != null && ttl > 0) {
                    return ttl;
                }
            } catch (Exception ignored) {
                // Fall back to local counter
            }
        }
        LocalLockState local = localAttempts.get(id);
        if (local == null) return 0;
        long remainingMs = local.lockedUntilMs - Instant.now().toEpochMilli();
        return remainingMs > 0 ? Math.max(1, (remainingMs + 999) / 1000) : 0;
    }

    public long recordFailure(String ip, String email) {
        String id = bucketId(ip, email);
        if (redisTemplate != null) {
            try {
                String failKey = "geoxis:v1:auth:fail:" + id;
                Long attempts = redisTemplate.opsForValue().increment(failKey);
                if (attempts != null && attempts == 1L) {
                    redisTemplate.expire(failKey, lockoutDuration);
                }
                if (attempts != null && attempts >= maxAttempts) {
                    String lockKey = "geoxis:v1:auth:lock:" + id;
                    redisTemplate.opsForValue().set(lockKey, "1", lockoutDuration);
                    return lockoutDuration.toSeconds();
                }
                return 0;
            } catch (Exception ignored) {
                // Fall back to local counter
            }
        }
        long now = Instant.now().toEpochMilli();
        LocalLockState next = localAttempts.compute(id, (k, prev) -> {
            if (prev != null && prev.lockedUntilMs > now) return prev;
            int count = (prev == null ? 0 : prev.attempts) + 1;
            long lockUntil = count >= maxAttempts ? now + lockoutDuration.toMillis() : 0L;
            return new LocalLockState(count, lockUntil);
        });
        return next.lockedUntilMs > now ? Math.max(1, (next.lockedUntilMs - now + 999) / 1000) : 0;
    }

    public void clearFailures(String ip, String email) {
        String id = bucketId(ip, email);
        localAttempts.remove(id);
        if (redisTemplate != null) {
            try {
                redisTemplate.delete("geoxis:v1:auth:fail:" + id);
                redisTemplate.delete("geoxis:v1:auth:lock:" + id);
            } catch (Exception ignored) {
                // Non-critical cleanup
            }
        }
    }

    private String bucketId(String ip, String email) {
        String safeIp = (ip == null || ip.isBlank() ? "unknown" : ip).replaceAll("[^a-zA-Z0-9._:\\-]", "_");
        String safeEmail = (email == null ? "" : email.trim().toLowerCase(Locale.ROOT)).replaceAll("[^a-zA-Z0-9@._\\-]", "_");
        return safeIp + ":" + safeEmail;
    }
}
