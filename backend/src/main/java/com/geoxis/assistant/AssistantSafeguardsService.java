/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.assistant;

import com.geoxis.domain.AssistantUsage;
import com.geoxis.domain.AssistantUsageRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Enforces AI Assistant safeguards:
 * - ASSISTANT_ENABLED kill switch
 * - Max user message length
 * - Per-IP Redis token bucket (with local atomic fallback if Redis is down)
 * - Per-IP daily token budget
 * - Non-PII structured audit logging of tools and token usage
 */
@Service
public class AssistantSafeguardsService {

    private static final Logger log = LoggerFactory.getLogger(AssistantSafeguardsService.class);

    private static final class LocalBucket {
        double tokens;
        long lastMs;
        LocalBucket(double cap, long nowMs) {
            this.tokens = cap;
            this.lastMs = nowMs;
        }
    }

    private final StringRedisTemplate redisTemplate;
    private final AssistantUsageRepository assistantUsageRepo;
    private final boolean enabled;
    private final int maxMessageChars;
    private final int maxToolRounds;
    private final double perMinute;
    private final double burstCapacity;
    private final int dailyTokenBudget;

    private final ConcurrentHashMap<String, LocalBucket> localBuckets = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicInteger> localDailyTokens = new ConcurrentHashMap<>();

    public AssistantSafeguardsService(
            StringRedisTemplate redisTemplate,
            boolean enabled,
            int maxMessageChars,
            int maxToolRounds,
            double perMinute,
            double burstCapacity,
            int dailyTokenBudget) {
        this(redisTemplate, null, enabled, maxMessageChars, maxToolRounds, perMinute, burstCapacity, dailyTokenBudget);
    }

    @Autowired
    public AssistantSafeguardsService(
            @Autowired(required = false) StringRedisTemplate redisTemplate,
            @Autowired(required = false) AssistantUsageRepository assistantUsageRepo,
            @Value("${geoxis.assistant.enabled:true}") boolean enabled,
            @Value("${geoxis.assistant.max-message-chars:1200}") int maxMessageChars,
            @Value("${geoxis.assistant.max-tool-rounds:6}") int maxToolRounds,
            @Value("${geoxis.assistant.rate-limit-per-minute:15}") double perMinute,
            @Value("${geoxis.assistant.rate-limit-burst:5}") double burstCapacity,
            @Value("${geoxis.assistant.daily-token-budget-per-ip:60000}") int dailyTokenBudget) {
        this.redisTemplate = redisTemplate;
        this.assistantUsageRepo = assistantUsageRepo;
        this.enabled = enabled;
        this.maxMessageChars = maxMessageChars;
        this.maxToolRounds = Math.max(1, maxToolRounds);
        this.perMinute = perMinute;
        this.burstCapacity = burstCapacity;
        this.dailyTokenBudget = dailyTokenBudget;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public int getMaxMessageChars() {
        return maxMessageChars;
    }

    public int getMaxToolRounds() {
        return maxToolRounds;
    }

    public int getDailyTokenBudget() {
        return dailyTokenBudget;
    }

    public boolean tryConsumeRequestToken(String clientIp) {
        String ip = sanitizeIp(clientIp);
        if (redisTemplate != null) {
            try {
                // Distributed Redis token-bucket key per IP/minute + burst cap
                long minuteWindow = Instant.now().getEpochSecond() / 60;
                String key = "geoxis:v1:assistant:rl:" + ip + ":" + minuteWindow;
                Long count = redisTemplate.opsForValue().increment(key);
                if (count != null && count == 1L) {
                    redisTemplate.expire(key, Duration.ofSeconds(120));
                }
                int limit = (int) Math.max(perMinute, burstCapacity);
                if (count != null) {
                    return count <= limit;
                }
            } catch (Exception ignored) {
                // Fallback to local token bucket when Redis is offline
            }
        }
        return consumeLocalBucket(ip);
    }

    private boolean consumeLocalBucket(String ip) {
        long nowMs = Instant.now().toEpochMilli();
        LocalBucket b = localBuckets.computeIfAbsent(ip, k -> new LocalBucket(burstCapacity, nowMs));
        double refillPerMs = perMinute / 60_000.0;
        synchronized (b) {
            double elapsed = Math.max(0, nowMs - b.lastMs);
            b.tokens = Math.min(burstCapacity, b.tokens + elapsed * refillPerMs);
            b.lastMs = nowMs;
            if (b.tokens >= 1.0) {
                b.tokens -= 1.0;
                return true;
            }
            return false;
        }
    }

    public boolean hasDailyBudgetRemaining(String clientIp) {
        return hasDailyBudgetRemaining(clientIp, null);
    }

    @Transactional(readOnly = true)
    public boolean hasDailyBudgetRemaining(String clientIp, UUID userId) {
        if (userId != null && assistantUsageRepo != null) {
            try {
                int used = assistantUsageRepo
                        .findByUserIdAndUsageDate(userId, LocalDate.now(ZoneOffset.UTC))
                        .map(AssistantUsage::getTokenCount)
                        .orElse(0);
                if (used >= dailyTokenBudget) {
                    return false;
                }
            } catch (Exception ignored) {
                // Keep service available if usage read transiently fails
            }
        }
        String key = dailyBudgetKey(sanitizeIp(clientIp));
        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null) {
                    return Integer.parseInt(raw) < dailyTokenBudget;
                }
            } catch (Exception ignored) {
                // Fallback to local counter
            }
        }
        AtomicInteger local = localDailyTokens.get(key);
        return local == null || local.get() < dailyTokenBudget;
    }

    public int recordTokenUsage(String clientIp, int tokensUsed) {
        return recordTokenUsage(clientIp, null, tokensUsed);
    }

    @Transactional
    public int recordTokenUsage(String clientIp, UUID userId, int tokensUsed) {
        if (tokensUsed <= 0) return getRemainingTokens(clientIp, userId);
        int userRemaining = Integer.MAX_VALUE;
        if (userId != null && assistantUsageRepo != null) {
            LocalDate today = LocalDate.now(ZoneOffset.UTC);
            try {
                int updated = assistantUsageRepo.addTokens(userId, today, tokensUsed);
                if (updated == 0) {
                    AssistantUsage row = new AssistantUsage();
                    row.setUserId(userId);
                    row.setUsageDate(today);
                    row.setTokenCount(tokensUsed);
                    try {
                        assistantUsageRepo.save(row);
                    } catch (DataIntegrityViolationException race) {
                        assistantUsageRepo.addTokens(userId, today, tokensUsed);
                    }
                }
                int used = assistantUsageRepo.findByUserIdAndUsageDate(userId, today)
                        .map(AssistantUsage::getTokenCount)
                        .orElse(tokensUsed);
                userRemaining = Math.max(0, dailyTokenBudget - used);
            } catch (Exception ex) {
                log.warn("Could not persist per-user assistant_usage tokens: {}", ex.getMessage());
            }
        }
        String key = dailyBudgetKey(sanitizeIp(clientIp));
        int total = localDailyTokens.computeIfAbsent(key, k -> new AtomicInteger(0)).addAndGet(tokensUsed);
        if (redisTemplate != null) {
            try {
                Long r = redisTemplate.opsForValue().increment(key, tokensUsed);
                if (r != null && r == tokensUsed) {
                    redisTemplate.expire(key, Duration.ofHours(26));
                }
                if (r != null) total = r.intValue();
            } catch (Exception ignored) {
                // Already tracked in local fallback
            }
        }
        int ipRemaining = Math.max(0, dailyTokenBudget - total);
        return Math.min(ipRemaining, userRemaining);
    }

    public int getRemainingTokens(String clientIp) {
        return getRemainingTokens(clientIp, null);
    }

    @Transactional(readOnly = true)
    public int getRemainingTokens(String clientIp, UUID userId) {
        int userRemaining = Integer.MAX_VALUE;
        if (userId != null && assistantUsageRepo != null) {
            try {
                int used = assistantUsageRepo
                        .findByUserIdAndUsageDate(userId, LocalDate.now(ZoneOffset.UTC))
                        .map(AssistantUsage::getTokenCount)
                        .orElse(0);
                userRemaining = Math.max(0, dailyTokenBudget - used);
            } catch (Exception ignored) {}
        }
        String key = dailyBudgetKey(sanitizeIp(clientIp));
        int ipRemaining;
        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null) {
                    ipRemaining = Math.max(0, dailyTokenBudget - Integer.parseInt(raw));
                    return Math.min(ipRemaining, userRemaining);
                }
            } catch (Exception ignored) {}
        }
        AtomicInteger local = localDailyTokens.get(key);
        ipRemaining = Math.max(0, dailyTokenBudget - (local != null ? local.get() : 0));
        return Math.min(ipRemaining, userRemaining);
    }

    public void logUsage(String provider, String model, int rounds, List<String> toolsCalled, int inputTokens, int outputTokens, long latencyMs) {
        // Strictly log telemetry metrics only — never log user messages or personal coordinates
        log.info("assistant_chat provider={} model={} rounds={} tools={} inputTokens={} outputTokens={} latencyMs={}",
                provider, model, rounds, toolsCalled, inputTokens, outputTokens, latencyMs);
    }

    private String dailyBudgetKey(String ip) {
        return "geoxis:v1:assistant:budget:" + LocalDate.now(ZoneOffset.UTC) + ":" + ip;
    }

    private String sanitizeIp(String ip) {
        if (ip == null || ip.isBlank()) return "unknown";
        return ip.replaceAll("[^a-zA-Z0-9._:\\-]", "_");
    }
}
