/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;

/**
 * Abstraction over Anthropic Claude Messages API (streaming) so the chat loop can
 * run against live Anthropic SSE or deterministic mocks in tests / dev mode.
 */
public interface AnthropicClient {

    record StreamCallbacks(
            java.util.function.Consumer<String> onTextDelta,
            java.util.function.Consumer<ToolUseBlock> onToolUseBlock
    ) {}

    record ToolUseBlock(String id, String name, JsonNode input) {}

    record TurnResult(
            String provider,
            String model,
            String stopReason,
            List<Map<String, Object>> assistantContentBlocks,
            List<ToolUseBlock> toolCalls,
            int inputTokens,
            int outputTokens
    ) {}

    TurnResult streamMessage(
            String systemPrompt,
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            StreamCallbacks callbacks
    ) throws Exception;
}
