/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.geoxis.api.v1.V1ProxyService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AssistantChatServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final AssistantToolValidator validator = new AssistantToolValidator();

    @Mock
    private AnthropicClient anthropicClient;

    @Mock
    private V1ProxyService proxyService;

    @Test
    void validatesWhitelistedSchemasAndRejectsMalformedCalls() throws Exception {
        JsonNode validFly = objectMapper.readTree("""
                {"lat":35.3606,"lon":138.7274,"height":45000}
                """);
        assertThat(validator.validate("fly_to", validFly).valid()).isTrue();

        JsonNode validCompare = objectMapper.readTree("""
                {"dateA":"2005-08-15","dateB":"2024-08-15"}
                """);
        assertThat(validator.validate("set_compare", validCompare).valid()).isTrue();

        JsonNode validTour = objectMapper.readTree("""
                {"stops":[{"title":"Samarkand","lat":39.6542,"lon":66.9597,"narration":"Crossroads of Central Asia."}]}
                """);
        assertThat(validator.validate("start_tour", validTour).valid()).isTrue();

        // Non-whitelisted tool
        assertThat(validator.validate("run_arbitrary_js", objectMapper.createObjectNode()).valid())
                .isFalse();

        // Out-of-bounds latitude
        JsonNode badLat = objectMapper.readTree("""
                {"lat":125.0,"lon":10.0}
                """);
        assertThat(validator.validate("fly_to", badLat).valid()).isFalse();

        // URL injection in search_place
        JsonNode badUrlQuery = objectMapper.readTree("""
                {"query":"https://evil.example/payload"}
                """);
        assertThat(validator.validate("search_place", badUrlQuery).valid()).isFalse();

        // GIBS date before supported floor
        JsonNode tooOldDate = objectMapper.readTree("""
                {"date":"2001-05-01"}
                """);
        assertThat(validator.validate("set_imagery_date", tooOldDate).valid()).isFalse();

        // Unsupported layer_id
        JsonNode badLayer = objectMapper.readTree("""
                {"layer_id":"debug_secret","enabled":true}
                """);
        assertThat(validator.validate("set_layer", badLayer).valid()).isFalse();
    }

    @Test
    void rejectsMalformedToolCallAndFeedsErrorBackToModel() throws Exception {
        AssistantSafeguardsService safeguards =
                new AssistantSafeguardsService(null, true, 1200, 6, 15, 5, 60_000);
        AssistantChatService service =
                new AssistantChatService(anthropicClient, validator, safeguards, proxyService, objectMapper);

        AtomicInteger roundCounter = new AtomicInteger(0);
        when(anthropicClient.streamMessage(anyString(), anyList(), anyList(), any()))
                .thenAnswer(inv -> {
                    int callIdx = roundCounter.incrementAndGet();
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> messages = inv.getArgument(1, List.class);
                    if (callIdx == 1) {
                        JsonNode invalidInput = objectMapper.readTree("{\"lat\":999,\"lon\":10}");
                        var badCall = new AnthropicClient.ToolUseBlock("tool_bad_1", "fly_to", invalidInput);
                        return new AnthropicClient.TurnResult(
                                "mock",
                                "claude-sonnet-5-6",
                                "tool_use",
                                List.of(Map.of(
                                        "type", "tool_use",
                                        "id", "tool_bad_1",
                                        "name", "fly_to",
                                        "input", invalidInput
                                )),
                                List.of(badCall),
                                120,
                                45
                        );
                    }
                    // Round 2 must receive is_error=true tool_result for tool_bad_1
                    Map<String, Object> lastUserMsg = messages.get(messages.size() - 1);
                    assertThat(lastUserMsg.get("role")).isEqualTo("user");
                    String serialized = objectMapper.writeValueAsString(lastUserMsg.get("content"));
                    assertThat(serialized).contains("tool_bad_1");
                    assertThat(serialized).contains("\"is_error\":true");

                    inv.getArgument(3, AnthropicClient.StreamCallbacks.class)
                            .onTextDelta()
                            .accept("Invalid coordinates rejected safely.");
                    return new AnthropicClient.TurnResult(
                            "mock",
                            "claude-sonnet-5-6",
                            "end_turn",
                            List.of(Map.of("type", "text", "text", "Invalid coordinates rejected safely.")),
                            List.of(),
                            140,
                            30
                    );
                });

        List<String> events = new ArrayList<>();
        RecordingSink sink = new RecordingSink(events);

        service.processChatStream(
                "127.0.0.1",
                List.of(Map.of("role", "user", "content", "Fly somewhere")),
                0,
                sink
        );

        assertThat(roundCounter.get()).isEqualTo(2);
        assertThat(events).anyMatch(e -> e.startsWith("tool_rejected:") && e.contains("tool_bad_1"));
        assertThat(events).anyMatch(e -> e.startsWith("done:") && e.contains("end_turn"));
    }

    @Test
    void executesServerSearchToolThenStreamsClientFlyAndLayerTools() throws Exception {
        AssistantSafeguardsService safeguards =
                new AssistantSafeguardsService(null, true, 1200, 6, 15, 5, 60_000);
        AssistantChatService service =
                new AssistantChatService(anthropicClient, validator, safeguards, proxyService, objectMapper);

        when(proxyService.searchGeocode("Mount Fuji")).thenReturn(Map.of(
                "stale", false,
                "cacheHit", true,
                "fetchedAt", "2026-12-26T00:00:00Z",
                "data", objectMapper.readTree("[{\"display_name\":\"Mount Fuji, Japan\",\"lat\":\"35.3606\",\"lon\":\"138.7274\",\"type\":\"peak\"}]")
        ));

        AtomicInteger roundCounter = new AtomicInteger(0);
        when(anthropicClient.streamMessage(anyString(), anyList(), anyList(), any()))
                .thenAnswer(inv -> {
                    int callIdx = roundCounter.incrementAndGet();
                    if (callIdx == 1) {
                        JsonNode qInput = objectMapper.readTree("{\"query\":\"Mount Fuji\"}");
                        return new AnthropicClient.TurnResult(
                                "mock",
                                "claude-sonnet-5-6",
                                "tool_use",
                                List.of(Map.of(
                                        "type", "tool_use",
                                        "id", "t_search",
                                        "name", "search_place",
                                        "input", qInput
                                )),
                                List.of(new AnthropicClient.ToolUseBlock("t_search", "search_place", qInput)),
                                100,
                                35
                        );
                    }
                    JsonNode flyIn = objectMapper.readTree("{\"lat\":35.3606,\"lon\":138.7274,\"height\":65000}");
                    JsonNode eqIn = objectMapper.readTree("{\"layer_id\":\"earthquakes\",\"enabled\":true,\"options\":{\"range\":\"week\"}}");
                    return new AnthropicClient.TurnResult(
                            "mock",
                            "claude-sonnet-5-6",
                            "tool_use",
                            List.of(
                                    Map.of("type", "tool_use", "id", "t_fly", "name", "fly_to", "input", flyIn),
                                    Map.of("type", "tool_use", "id", "t_eq", "name", "set_layer", "input", eqIn)
                            ),
                            List.of(
                                    new AnthropicClient.ToolUseBlock("t_fly", "fly_to", flyIn),
                                    new AnthropicClient.ToolUseBlock("t_eq", "set_layer", eqIn)
                            ),
                            210,
                            70
                    );
                });

        List<String> events = new ArrayList<>();
        service.processChatStream(
                "10.0.0.5",
                List.of(Map.of("role", "user", "content", "Fly to Mount Fuji and show earthquakes this week")),
                0,
                new RecordingSink(events)
        );

        assertThat(events).anyMatch(e -> e.startsWith("tool_result_server:") && e.contains("t_search"));
        assertThat(events).anyMatch(e -> e.startsWith("tool_call:") && e.contains("fly_to"));
        assertThat(events).anyMatch(e -> e.startsWith("tool_call:") && e.contains("set_layer"));
        assertThat(events).anyMatch(e -> e.startsWith("done:") && e.contains("awaiting_client_tools"));
    }

    @Test
    void enforcesMaxToolRoundsLimit() throws Exception {
        AssistantSafeguardsService safeguards =
                new AssistantSafeguardsService(null, true, 1200, 6, 15, 5, 60_000);
        AssistantChatService service =
                new AssistantChatService(anthropicClient, validator, safeguards, proxyService, objectMapper);

        when(proxyService.searchGeocode(anyString())).thenReturn(Map.of(
                "stale", false,
                "cacheHit", true,
                "data", objectMapper.readTree("[]")
        ));

        AtomicInteger roundsCalled = new AtomicInteger(0);
        when(anthropicClient.streamMessage(anyString(), anyList(), anyList(), any()))
                .thenAnswer(inv -> {
                    int n = roundsCalled.incrementAndGet();
                    JsonNode in = objectMapper.readTree("{\"query\":\"Aralsk\"}");
                    String id = "t_loop_" + n;
                    return new AnthropicClient.TurnResult(
                            "mock",
                            "claude-sonnet-5-6",
                            "tool_use",
                            List.of(Map.of("type", "tool_use", "id", id, "name", "search_place", "input", in)),
                            List.of(new AnthropicClient.ToolUseBlock(id, "search_place", in)),
                            50,
                            20
                    );
                });

        List<String> events = new ArrayList<>();
        service.processChatStream(
                "127.0.0.1",
                List.of(Map.of("role", "user", "content", "Loop test")),
                0,
                new RecordingSink(events)
        );

        assertThat(roundsCalled.get()).isEqualTo(6);
        assertThat(events).anyMatch(e -> e.startsWith("done:") && e.contains("max_rounds_exceeded"));
    }

    @Test
    void enforcesRateLimiterDailyTokenBudgetAndKillSwitchInController() {
        AssistantSafeguardsService rateLimitedSafeguards =
                new AssistantSafeguardsService(null, true, 1200, 6, 2, 2, 100);
        AssistantChatService service =
                new AssistantChatService(anthropicClient, validator, rateLimitedSafeguards, proxyService, objectMapper);
        AssistantChatController controller =
                new AssistantChatController(service, rateLimitedSafeguards, 45, "claude-sonnet-5-6");

        var body = new AssistantChatController.ChatRequest(
                List.of(Map.of("role", "user", "content", "Where is Mount Fuji?")),
                0
        );

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("192.0.2.44");
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        MockHttpServletResponse res2 = new MockHttpServletResponse();
        MockHttpServletResponse res3 = new MockHttpServletResponse();

        // First 2 requests consume burst=2 tokens cleanly
        assertThat(controller.chat(body, null, req, res1)).isNotNull();
        assertThat(controller.chat(body, null, req, res2)).isNotNull();

        // 3rd immediate request from same IP hits HTTP 429 + Retry-After header
        assertThatThrownBy(() -> controller.chat(body, null, req, res3))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(res3.getHeader("Retry-After")).isEqualTo("10");

        // Exhaust daily token budget on another IP
        rateLimitedSafeguards.recordTokenUsage("192.0.2.99", 100);
        MockHttpServletRequest budgetReq = new MockHttpServletRequest();
        budgetReq.setRemoteAddr("192.0.2.99");
        MockHttpServletResponse budgetRes = new MockHttpServletResponse();
        assertThatThrownBy(() -> controller.chat(body, null, budgetReq, budgetRes))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(budgetRes.getHeader("Retry-After")).isEqualTo("3600");

        // Kill switch ASSISTANT_ENABLED=false returns HTTP 503
        AssistantSafeguardsService disabledSafeguards =
                new AssistantSafeguardsService(null, false, 1200, 6, 15, 5, 60_000);
        AssistantChatController disabledController =
                new AssistantChatController(service, disabledSafeguards, 45, "claude-sonnet-5-6");
        assertThatThrownBy(() -> disabledController.chat(body, null, budgetReq, new MockHttpServletResponse()))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }

    private record RecordingSink(List<String> events) implements AssistantChatService.StreamSink {
        @Override
        public void emit(String eventName, Object data) {
            events.add(eventName + ":" + String.valueOf(data));
        }

        @Override
        public void complete() {
            events.add("complete");
        }
    }
}
