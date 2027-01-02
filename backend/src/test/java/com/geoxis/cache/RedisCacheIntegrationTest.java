/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.cache;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(
        classes = {
                RedisAutoConfiguration.class,
                JacksonAutoConfiguration.class,
                SingleFlightCacheService.class,
                RedisCacheIntegrationTest.TestConfig.class
        },
        properties = {
                "geoxis.cache.type=redis",
                "spring.cache.type=redis",
                "spring.task.scheduling.enabled=false"
        }
)
@Testcontainers(disabledWithoutDocker = true)
class RedisCacheIntegrationTest {

    @Configuration
    static class TestConfig {
        @Bean
        SimpleMeterRegistry meterRegistry() {
            return new SimpleMeterRegistry();
        }
    }

    private static final String REDIS_PASS = "geoxis-it-redis-pass";

    @Container
    static final GenericContainer<?> REDIS = new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
            .withExposedPorts(6379)
            .withCommand("redis-server", "--requirepass", REDIS_PASS, "--maxmemory-policy", "allkeys-lru");

    @DynamicPropertySource
    static void registerRedisProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getFirstMappedPort());
        registry.add("spring.data.redis.password", () -> REDIS_PASS);
    }

    @Autowired
    private SingleFlightCacheService cacheService;

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Test
    void cachesInRedisExpiresTtlServesStaleFallbackAndEvicts() throws Exception {
        String keySuffix = "it:earthquakes:" + System.nanoTime();
        String namespacedKey = "geoxis:v1:" + keySuffix;
        AtomicInteger calls = new AtomicInteger(0);

        var fresh = cacheService.getOrLoad(keySuffix, Duration.ofSeconds(2), () -> {
            calls.incrementAndGet();
            return "{\"features\":[{\"id\":\"eq1\"}]}";
        });

        assertFalse(fresh.cacheHit());
        assertFalse(fresh.stale());
        assertTrue(Boolean.TRUE.equals(redisTemplate.hasKey(namespacedKey)));
        assertTrue(Boolean.TRUE.equals(redisTemplate.hasKey("geoxis:v1:stale:" + keySuffix)));

        var hit = cacheService.getOrLoad(keySuffix, Duration.ofSeconds(2), () -> {
            calls.incrementAndGet();
            return "{\"features\":[]}";
        });
        assertTrue(hit.cacheHit());
        assertEquals(1, calls.get());

        // Wait for the 2-second TTL to expire in Redis, then simulate upstream failure
        Thread.sleep(2300);

        var stale = cacheService.getOrLoad(keySuffix, Duration.ofSeconds(2), () -> {
            throw new IllegalStateException("USGS unreachable");
        });
        assertTrue(stale.stale());
        assertFalse(stale.cacheHit());
        assertEquals("{\"features\":[{\"id\":\"eq1\"}]}", stale.payload());
        assertEquals(fresh.fetchedAt(), stale.fetchedAt());

        // Repopulate fresh entry and verify explicit admin eviction deletes the key from Redis
        cacheService.getOrLoad(keySuffix, Duration.ofSeconds(30), () -> "{\"features\":[{\"id\":\"eq2\"}]}");
        assertTrue(Boolean.TRUE.equals(redisTemplate.hasKey(namespacedKey)));
        assertTrue(cacheService.evict(keySuffix));
        assertFalse(Boolean.TRUE.equals(redisTemplate.hasKey(namespacedKey)));
    }
}
