/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Per-IP token bucket rate limiter returning HTTP 429 with Retry-After header.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final class TokenBucket {
        double tokens;
        long lastRefillMs;

        TokenBucket(double capacity, long nowMs) {
            this.tokens = capacity;
            this.lastRefillMs = nowMs;
        }
    }

    private final Map<String, TokenBucket> buckets = new ConcurrentHashMap<>();
    private final Map<String, TokenBucket> tileBuckets = new ConcurrentHashMap<>();
    private final double refillPerMs;
    private final double capacity;
    private final double tileRefillPerMs;
    private final double tileCapacity;

    public RateLimitFilter(
            @Value("${geoxis.rate-limit.per-ip-per-minute:90}") double perMinute,
            @Value("${geoxis.rate-limit.burst-capacity:30}") double capacity) {
        this.capacity = capacity;
        this.refillPerMs = perMinute / 60_000.0;
        // WMTS globe zoom/pan loads 20-60 cached tiles concurrently per view
        this.tileCapacity = Math.max(180.0, capacity * 6.0);
        this.tileRefillPerMs = Math.max(1800.0, perMinute * 20.0) / 60_000.0;
    }

    public boolean allowRequest(String ip) {
        return consume(buckets, ip, capacity, refillPerMs);
    }

    public boolean allowTileRequest(String ip) {
        return consume(tileBuckets, ip, tileCapacity, tileRefillPerMs);
    }

    private boolean consume(Map<String, TokenBucket> store, String ip, double cap, double ratePerMs) {
        long nowMs = Instant.now().toEpochMilli();
        TokenBucket bucket = store.computeIfAbsent(ip, k -> new TokenBucket(cap, nowMs));
        synchronized (bucket) {
            double elapsed = Math.max(0, nowMs - bucket.lastRefillMs);
            bucket.tokens = Math.min(cap, bucket.tokens + elapsed * ratePerMs);
            bucket.lastRefillMs = nowMs;
            if (bucket.tokens >= 1.0) {
                bucket.tokens -= 1.0;
                return true;
            }
            return false;
        }
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();
        if (path.startsWith("/actuator") || path.equals("/")) {
            filterChain.doFilter(request, response);
            return;
        }
        String ip = request.getRemoteAddr();
        boolean allowed = path.startsWith("/api/v1/gibs/tiles/")
                ? allowTileRequest(ip)
                : allowRequest(ip);
        if (!allowed) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After", "10");
            response.setContentType("application/json");
            response.getWriter().write("{\"error\":\"Rate limit exceeded. Retry shortly.\",\"retryAfterSeconds\":10}");
            return;
        }
        filterChain.doFilter(request, response);
    }
}
