/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.geoxis.service.SavedPlaceService;
import com.geoxis.service.TourService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.task.scheduling.enabled=false",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true"
})
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class PostgisPersistenceIntegrationTest {

    private static final String REDIS_PASS = "geoxis-it-redis-pass";

    @Container
    static final PostgreSQLContainer<?> POSTGIS = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:16-3.4")
                    .asCompatibleSubstituteFor("postgres")
    )
            .withDatabaseName("geoxis")
            .withUsername("geoxis")
            .withPassword("geoxis_it_password");

    @Container
    static final GenericContainer<?> REDIS = new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
            .withExposedPorts(6379)
            .withCommand("redis-server", "--requirepass", REDIS_PASS, "--maxmemory-policy", "allkeys-lru");

    @DynamicPropertySource
    static void registerProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGIS::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGIS::getUsername);
        registry.add("spring.datasource.password", POSTGIS::getPassword);
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getFirstMappedPort());
        registry.add("spring.data.redis.password", () -> REDIS_PASS);
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private AssistantUsageRepository assistantUsageRepo;

    @Test
    void flywayPostgisAuthIsolationToursAndPrivacyExportWorkEndToEnd() throws Exception {
        Integer flywayCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM flyway_schema_history WHERE success = TRUE",
                Integer.class
        );
        assertThat(flywayCount).isGreaterThanOrEqualTo(1);

        // Register User A & User B via real HTTP endpoints
        MvcResult regA = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"usera@geoxis.app","displayName":"User A","password":"StrongPass!2026"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(cookie().exists("geoxis_refresh"))
                .andReturn();
        String tokenA = objectMapper.readTree(regA.getResponse().getContentAsString())
                .get("accessToken").asText();

        MvcResult regB = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"userb@geoxis.app","displayName":"User B","password":"StrongPass!2026"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String tokenB = objectMapper.readTree(regB.getResponse().getContentAsString())
                .get("accessToken").asText();

        // Unauthenticated caller rejected from protected endpoints
        mockMvc.perform(get("/api/v1/saved-places")).andExpect(status().isUnauthorized());

        // User A creates folder + two places (Tokyo + London)
        MvcResult folderRes = mockMvc.perform(post("/api/v1/folders")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Asia Peaks\",\"color\":\"#22C5E8\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        String folderId = objectMapper.readTree(folderRes.getResponse().getContentAsString()).get("id").asText();

        MvcResult tokyoRes = mockMvc.perform(post("/api/v1/saved-places")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Mount Fuji","note":"Volcano","latitude":35.3606,"longitude":138.7274,"folderId":"%s","color":"#34D399"}
                                """.formatted(folderId)))
                .andExpect(status().isCreated())
                .andReturn();
        String tokyoId = objectMapper.readTree(tokyoRes.getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(post("/api/v1/saved-places")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Greenwich\",\"latitude\":51.4769,\"longitude\":-0.0005}"))
                .andExpect(status().isCreated());

        // PostGIS nearby & bbox queries return only User A's matching coordinate
        mockMvc.perform(get("/api/v1/saved-places/nearby")
                        .header("Authorization", "Bearer " + tokenA)
                        .param("lat", "35.35")
                        .param("lon", "138.73")
                        .param("radius_km", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Mount Fuji"));

        // User B CANNOT read, patch, or delete User A's place or folder
        mockMvc.perform(get("/api/v1/saved-places/{id}", tokyoId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(patch("/api/v1/saved-places/{id}", tokyoId)
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Hijacked\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/saved-places/{id}", tokyoId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/folders/{id}", folderId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // User A creates a tour with 2 stops, reorders, publishes, and guest opens /public/tours/{slug}
        MvcResult tourRes = mockMvc.perform(post("/api/v1/tours")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Silk Route\",\"description\":\"East to West\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        String tourId = objectMapper.readTree(tourRes.getResponse().getContentAsString()).get("id").asText();
        String slug = objectMapper.readTree(tourRes.getResponse().getContentAsString()).get("slug").asText();

        // Private tour must not leak via public endpoint
        mockMvc.perform(get("/api/v1/public/tours/{slug}", slug)).andExpect(status().isNotFound());

        MvcResult s1 = mockMvc.perform(post("/api/v1/tours/{id}/stops", tourId)
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Xi'an\",\"narration\":\"Start\",\"latitude\":34.26,\"longitude\":108.95}"))
                .andExpect(status().isCreated())
                .andReturn();
        MvcResult s2 = mockMvc.perform(post("/api/v1/tours/{id}/stops", tourId)
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Samarkand\",\"narration\":\"Oasis\",\"latitude\":39.65,\"longitude\":66.95}"))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode stopsNode = objectMapper.readTree(s2.getResponse().getContentAsString()).get("stops");
        String stop1Id = stopsNode.get(0).get("id").asText();
        String stop2Id = stopsNode.get(1).get("id").asText();

        // Reorder [stop2, stop1] & publish
        mockMvc.perform(put("/api/v1/tours/{id}/stops/reorder", tourId)
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"orderedStopIds\":[\"%s\",\"%s\"]}".formatted(stop2Id, stop1Id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stops[0].name").value("Samarkand"));

        mockMvc.perform(patch("/api/v1/tours/{id}/publish", tourId)
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"isPublic\":true}"))
                .andExpect(status().isOk());

        // Anonymous visitor can read public tour, but User B cannot edit or delete it
        mockMvc.perform(get("/api/v1/public/tours/{slug}", slug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stops[0].name").value("Samarkand"));
        mockMvc.perform(delete("/api/v1/tours/{id}", tourId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // Record token usage in assistant_usage & verify GDPR export
        UUID userAId = UUID.fromString(objectMapper.readTree(regA.getResponse().getContentAsString())
                .get("user").get("id").asText());
        AssistantUsage usage = new AssistantUsage();
        usage.setUserId(userAId);
        usage.setUsageDate(LocalDate.now(ZoneOffset.UTC));
        usage.setTokenCount(250);
        assistantUsageRepo.save(usage);

        mockMvc.perform(get("/api/v1/privacy/export")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.savedPlaces.length()").value(2))
                .andExpect(jsonPath("$.tours.length()").value(1))
                .andExpect(jsonPath("$.assistantDailyTokenUsage[0].tokenCount").value(250));
    }
}
