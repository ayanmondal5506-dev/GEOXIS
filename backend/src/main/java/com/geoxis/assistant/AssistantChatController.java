/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.assistant;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

@RestController
@RequestMapping("/api/v1/assistant")
public class AssistantChatController {

    public record ChatRequest(
            @NotEmpty List<Map<String, Object>> messages,
            @Min(0) @Max(6) Integer roundsUsed
    ) {}

    private final AssistantChatService chatService;
    private final AssistantSafeguardsService safeguards;
    private final long timeoutMs;
    private final String model;

    public AssistantChatController(
            AssistantChatService chatService,
            AssistantSafeguardsService safeguards,
            @Value("${geoxis.assistant.request-timeout-seconds:45}") long timeoutSeconds,
            @Value("${geoxis.claude.model:claude-sonnet-5-6}") String model) {
        this.chatService = chatService;
        this.safeguards = safeguards;
        this.timeoutMs = Math.max(5000, timeoutSeconds * 1000);
        this.model = model;
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status(
            HttpServletRequest req,
            Authentication auth) {
        UUID userId = parseAuthUser(auth);
        return ResponseEntity.ok(Map.of(
                "enabled", safeguards.isEnabled(),
                "authenticated", userId != null,
                "model", model,
                "maxMessageChars", safeguards.getMaxMessageChars(),
                "maxToolRounds", safeguards.getMaxToolRounds(),
                "dailyTokenBudget", safeguards.getDailyTokenBudget(),
                "remainingDailyTokens", safeguards.getRemainingTokens(req.getRemoteAddr(), userId)
        ));
    }

    @PostMapping(value = "/chat", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter chat(
            @Valid @RequestBody ChatRequest body,
            Authentication auth,
            HttpServletRequest request,
            HttpServletResponse response) {

        if (!safeguards.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "GEOXIS AI assistant is temporarily disabled.");
        }

        UUID userId = parseAuthUser(auth);
        String clientIp = request.getRemoteAddr();
        if (!safeguards.tryConsumeRequestToken(clientIp)) {
            response.setHeader("Retry-After", "10");
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Assistant rate limit exceeded. Wait a moment and retry.");
        }
        if (!safeguards.hasDailyBudgetRemaining(clientIp, userId)) {
            response.setHeader("Retry-After", "3600");
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    userId != null
                            ? "Daily AI token budget reached for your account."
                            : "Daily AI token budget reached for this IP."
            );
        }

        // Validate message length bounds
        int totalUserChars = 0;
        for (Map<String, Object> msg : body.messages()) {
            Object role = msg.get("role");
            if (!"user".equals(role) && !"assistant".equals(role)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid message role.");
            }
            Object content = msg.get("content");
            if ("user".equals(role) && content instanceof String s) {
                if (s.trim().length() > safeguards.getMaxMessageChars()) {
                    throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST,
                            "Message exceeds max length of " + safeguards.getMaxMessageChars() + " characters."
                    );
                }
                totalUserChars += s.length();
            }
        }
        if (body.messages().size() > 24 || totalUserChars > safeguards.getMaxMessageChars() * 12) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Conversation history limit exceeded; click Clear chat.");
        }

        int roundsUsed = body.roundsUsed() != null ? body.roundsUsed() : 0;
        if (roundsUsed >= safeguards.getMaxToolRounds()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Max tool-call rounds exceeded.");
        }

        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-cache");
        SseEmitter emitter = new SseEmitter(timeoutMs);
        CompletableFuture.runAsync(() -> chatService.processChatStream(
                clientIp,
                userId,
                body.messages(),
                roundsUsed,
                new AssistantChatService.StreamSink() {
                    @Override
                    public void emit(String eventName, Object data) {
                        try {
                            emitter.send(SseEmitter.event().name(eventName).data(data));
                        } catch (IOException ignored) {
                            emitter.complete();
                        }
                    }

                    @Override
                    public void complete() {
                        emitter.complete();
                    }
                }
        ));
        return emitter;
    }

    private UUID parseAuthUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null) {
            return null;
        }
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}
