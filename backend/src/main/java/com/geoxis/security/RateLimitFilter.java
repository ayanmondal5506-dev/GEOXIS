/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fixed-window rate limiter protecting auth, AI, and general API routes.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private record Window(long epochMinute, AtomicInteger count) {}

    private final Map<String, Window> buckets = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();
        int limit = (path.startsWith("/api/ai") || path.startsWith("/api/auth")) ? 30 : 120;
        String ip = request.getRemoteAddr();
        String bucketKey = ip + ":" + (limit == 30 ? "strict" : "std");
        long currentMinute = Instant.now().getEpochSecond() / 60;

        Window w = buckets.compute(bucketKey, (k, existing) -> {
            if (existing == null || existing.epochMinute() != currentMinute) {
                return new Window(currentMinute, new AtomicInteger(1));
            }
            existing.count().incrementAndGet();
            return existing;
        });

        if (w.count().get() > limit) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType("application/json");
            response.getWriter().write("{\"error\":\"Rate limit exceeded. Try again shortly.\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }
}
