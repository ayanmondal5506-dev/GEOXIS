/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

/**
 * Calls the Anthropic Claude API with globe tool definitions when CLAUDE_API_KEY
 * is configured, or falls back to deterministic natural-language intent routing.
 */
@Service
public class AiAssistantService {

    private final String claudeApiKey;
    private final String claudeModel;
    private final RestClient restClient;

    public AiAssistantService(
            @Value("${geoxis.claude.api-key:}") String claudeApiKey,
            @Value("${geoxis.claude.model:claude-3-5-sonnet-latest}") String claudeModel) {
        this.claudeApiKey = claudeApiKey;
        this.claudeModel = claudeModel;
        this.restClient = RestClient.builder()
                .baseUrl("https://api.anthropic.com")
                .build();
    }

    public Map<String, Object> processCommand(String prompt) {
        String lower = prompt.toLowerCase();

        if (claudeApiKey != null && !claudeApiKey.isBlank()) {
            try {
                Map<String, Object> body = Map.of(
                        "model", claudeModel,
                        "max_tokens", 512,
                        "system", "You are GEOXIS AI. Map user earth navigation and layer requests into concise instructions.",
                        "messages", List.of(Map.of("role", "user", "content", prompt)),
                        "tools", List.of(
                                Map.of(
                                        "name", "flyTo",
                                        "description", "Fly the 3D globe camera to a place or coordinates",
                                        "input_schema", Map.of(
                                                "type", "object",
                                                "properties", Map.of(
                                                        "place", Map.of("type", "string"),
                                                        "altitudeMeters", Map.of("type", "number")
                                                ),
                                                "required", List.of("place")
                                        )
                                ),
                                Map.of(
                                        "name", "toggleLayer",
                                        "description", "Enable or disable a live data layer",
                                        "input_schema", Map.of(
                                                "type", "object",
                                                "properties", Map.of(
                                                        "layerId", Map.of("type", "string", "enum", List.of("earthquakes", "wildfires", "flights", "clouds", "nightLights")),
                                                        "enabled", Map.of("type", "boolean")
                                                ),
                                                "required", List.of("layerId", "enabled")
                                        )
                                )
                        )
                );

                Map<?, ?> response = restClient.post()
                        .uri("/v1/messages")
                        .header("x-api-key", claudeApiKey)
                        .header("anthropic-version", "2023-06-01")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(body)
                        .retrieve()
                        .body(Map.class);

                return Map.of(
                        "status", "ok",
                        "provider", "claude",
                        "prompt", prompt,
                        "response", response != null ? response : Map.of()
                );
            } catch (Exception ex) {
                return buildDeterministicFallback(prompt, lower, "claude-fallback");
            }
        }

        return buildDeterministicFallback(prompt, lower, "deterministic");
    }

    private Map<String, Object> buildDeterministicFallback(String prompt, String lower, String provider) {
        if (lower.contains("earthquake")) {
            return Map.of("status", "ok", "provider", provider, "action", "toggleLayer", "layerId", "earthquakes", "enabled", true, "prompt", prompt);
        }
        if (lower.contains("wildfire") || lower.contains("fire")) {
            return Map.of("status", "ok", "provider", provider, "action", "toggleLayer", "layerId", "wildfires", "enabled", true, "prompt", prompt);
        }
        if (lower.contains("flight")) {
            return Map.of("status", "ok", "provider", provider, "action", "toggleLayer", "layerId", "flights", "enabled", true, "prompt", prompt);
        }
        String place = prompt.replaceAll("(?i)^(fly to|go to|show|zoom to)\\s+", "").trim();
        return Map.of("status", "ok", "provider", provider, "action", "flyTo", "place", place, "prompt", prompt);
    }
}
