/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.service.AiAssistantService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
public class GlobeApiController {

    public record AiCommandRequest(@NotBlank @Size(max = 500) String prompt) {}

    private final String cesiumIonToken;
    private final AiAssistantService aiAssistantService;

    public GlobeApiController(
            @Value("${geoxis.cesium.ion-token:}") String cesiumIonToken,
            AiAssistantService aiAssistantService) {
        this.cesiumIonToken = cesiumIonToken;
        this.aiAssistantService = aiAssistantService;
    }

    @GetMapping("/")
    public Map<String, String> root() {
        return Map.of(
                "status", "ok",
                "service", "geoxis-backend",
                "health", "/api/health",
                "docs", "/swagger-ui.html"
        );
    }

    @GetMapping("/api/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "service", "geoxis-backend");
    }

    @GetMapping("/api/cesium/token")
    public Map<String, Object> cesiumToken() {
        return Map.of(
                "token", cesiumIonToken,
                "expiresInSeconds", 900
        );
    }

    @PostMapping("/api/ai/command")
    public Map<String, Object> aiCommand(@Valid @RequestBody AiCommandRequest body) {
        return aiAssistantService.processCommand(body.prompt());
    }
}
