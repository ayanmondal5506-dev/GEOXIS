/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Streams Anthropic Messages API (POST /v1/messages) when CLAUDE_API_KEY is present,
 * and falls back to an offline multi-tool simulator during local development when enabled.
 */
@Component
public class HttpAnthropicClient implements AnthropicClient {

    private final ObjectMapper objectMapper;
    private final String apiKey;
    private final String model;
    private final boolean allowLocalFallback;
    private final Duration requestTimeout;
    private final HttpClient httpClient;

    public HttpAnthropicClient(
            ObjectMapper objectMapper,
            @Value("${geoxis.claude.api-key:}") String apiKey,
            @Value("${geoxis.claude.model:claude-sonnet-5-6}") String model,
            @Value("${geoxis.assistant.allow-local-fallback:true}") boolean allowLocalFallback,
            @Value("${geoxis.assistant.request-timeout-seconds:45}") long timeoutSeconds) {
        this.objectMapper = objectMapper;
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.model = model != null && !model.isBlank() ? model.trim() : "claude-sonnet-5-6";
        this.allowLocalFallback = allowLocalFallback;
        this.requestTimeout = Duration.ofSeconds(Math.max(5, timeoutSeconds));
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public boolean hasLiveKey() {
        return !apiKey.isBlank();
    }

    public String getModel() {
        return model;
    }

    @Override
    public TurnResult streamMessage(
            String systemPrompt,
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            StreamCallbacks callbacks) throws Exception {
        if (hasLiveKey()) {
            return streamLiveAnthropic(systemPrompt, messages, tools, callbacks);
        }
        if (!allowLocalFallback) {
            throw new IllegalStateException("CLAUDE_API_KEY is not configured on the backend.");
        }
        return runLocalSimulator(messages, callbacks);
    }

    private TurnResult streamLiveAnthropic(
            String systemPrompt,
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            StreamCallbacks callbacks) throws Exception {

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model);
        payload.put("max_tokens", 1200);
        payload.put("stream", true);
        payload.put("system", systemPrompt);
        payload.put("messages", messages);
        payload.put("tools", tools);

        String jsonBody = objectMapper.writeValueAsString(payload);
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("https://api.anthropic.com/v1/messages"))
                .timeout(requestTimeout)
                .header("x-api-key", apiKey)
                .header("anthropic-version", "2023-06-01")
                .header("content-type", "application/json")
                .header("accept", "text/event-stream")
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8))
                .build();

        HttpResponse<java.io.InputStream> res = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            String errText = new String(res.body().readAllBytes(), StandardCharsets.UTF_8);
            throw new IllegalStateException("Claude API HTTP " + res.statusCode() + ": " + errText);
        }

        StringBuilder activeText = new StringBuilder();
        Map<Integer, String> blockTypes = new HashMap<>();
        Map<Integer, String> toolIds = new HashMap<>();
        Map<Integer, String> toolNames = new HashMap<>();
        Map<Integer, StringBuilder> toolInputs = new HashMap<>();
        List<Map<String, Object>> assistantBlocks = new ArrayList<>();
        List<ToolUseBlock> toolCalls = new ArrayList<>();

        String stopReason = "end_turn";
        int inputTokens = 0;
        int outputTokens = 0;

        try (BufferedReader reader = new BufferedReader(new InputStreamReader(res.body(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.startsWith("data:")) continue;
                String raw = line.substring(5).trim();
                if (raw.isEmpty() || "[DONE]".equals(raw)) continue;

                JsonNode ev = objectMapper.readTree(raw);
                String type = ev.path("type").asText("");

                switch (type) {
                    case "message_start" -> {
                        JsonNode usage = ev.path("message").path("usage");
                        inputTokens = usage.path("input_tokens").asInt(0);
                    }
                    case "content_block_start" -> {
                        int idx = ev.path("index").asInt(0);
                        JsonNode cb = ev.path("content_block");
                        String bType = cb.path("type").asText("");
                        blockTypes.put(idx, bType);
                        if ("text".equals(bType)) {
                            activeText.setLength(0);
                        } else if ("tool_use".equals(bType)) {
                            toolIds.put(idx, cb.path("id").asText("toolu_" + idx));
                            toolNames.put(idx, cb.path("name").asText(""));
                            toolInputs.put(idx, new StringBuilder());
                        }
                    }
                    case "content_block_delta" -> {
                        int idx = ev.path("index").asInt(0);
                        JsonNode delta = ev.path("delta");
                        String dType = delta.path("type").asText("");
                        if ("text_delta".equals(dType)) {
                            String chunk = delta.path("text").asText("");
                            activeText.append(chunk);
                            if (!chunk.isEmpty()) {
                                callbacks.onTextDelta().accept(chunk);
                            }
                        } else if ("input_json_delta".equals(dType)) {
                            StringBuilder sb = toolInputs.get(idx);
                            if (sb != null) {
                                sb.append(delta.path("partial_json").asText(""));
                            }
                        }
                    }
                    case "content_block_stop" -> {
                        int idx = ev.path("index").asInt(0);
                        String bType = blockTypes.getOrDefault(idx, "");
                        if ("text".equals(bType) && !activeText.isEmpty()) {
                            assistantBlocks.add(Map.of("type", "text", "text", activeText.toString()));
                            activeText.setLength(0);
                        } else if ("tool_use".equals(bType)) {
                            String id = toolIds.get(idx);
                            String name = toolNames.get(idx);
                            String rawJson = toolInputs.getOrDefault(idx, new StringBuilder("{}")).toString();
                            if (rawJson.isBlank()) rawJson = "{}";
                            JsonNode parsedInput;
                            try {
                                parsedInput = objectMapper.readTree(rawJson);
                            } catch (Exception ex) {
                                ObjectNode bad = objectMapper.createObjectNode();
                                bad.put("_malformedJson", rawJson);
                                parsedInput = bad;
                            }
                            assistantBlocks.add(Map.of(
                                    "type", "tool_use",
                                    "id", id,
                                    "name", name,
                                    "input", parsedInput
                            ));
                            ToolUseBlock tb = new ToolUseBlock(id, name, parsedInput);
                            toolCalls.add(tb);
                            callbacks.onToolUseBlock().accept(tb);
                        }
                    }
                    case "message_delta" -> {
                        JsonNode delta = ev.path("delta");
                        if (delta.hasNonNull("stop_reason")) {
                            stopReason = delta.get("stop_reason").asText(stopReason);
                        }
                        JsonNode usage = ev.path("usage");
                        if (usage.has("output_tokens")) {
                            outputTokens = usage.get("output_tokens").asInt(outputTokens);
                        }
                    }
                }
            }
        }

        return new TurnResult("claude", model, stopReason, assistantBlocks, toolCalls, inputTokens, outputTokens);
    }

    /**
     * Local deterministic multi-tool emulator active only when CLAUDE_API_KEY is unset.
     * Exercises the exact same tool schemas, Redis cache, and SSE tool_use / tool_result loop.
     */
    private TurnResult runLocalSimulator(
            List<Map<String, Object>> messages,
            StreamCallbacks callbacks) throws Exception {

        String userPrompt = extractInitialUserText(messages);
        List<JsonNode> priorToolResults = extractLatestToolResults(messages);
        String lower = userPrompt.toLowerCase(Locale.ROOT);
        boolean isBengali = containsBengali(userPrompt);

        // Off-topic refusal check
        if (lower.matches(".*\\b(recipe|homework|python code|write an essay|stock price|bitcoin)\\b.*")
                && !lower.contains("earth") && !lower.contains("fly") && !lower.contains("weather")) {
            String msg = isBengali
                    ? "আমি শুধুমাত্র GEOXIS-এ পৃথিবী, আবহাওয়া, ভূমিকম্প, স্যাটেলাইট বা টাইম মেশিন ঘুরে দেখতে সাহায্য করতে পারি।"
                    : "I can only help explore Earth on GEOXIS (places, weather, earthquakes, Time Machine imagery, satellites, and tours).";
            return emitTextTurn(msg, callbacks, userPrompt);
        }

        // Handle post-tool-result continuation rounds
        if (!priorToolResults.isEmpty()) {
            return handleToolResultFollowup(userPrompt, lower, isBengali, priorToolResults, callbacks);
        }

        // Ambiguous place check
        if (lower.contains("paris") && !lower.contains("france") && !lower.contains("texas")) {
            String msg = isBengali
                    ? "আপনি কি ফ্রান্সের প্যারিস (Paris, France) নাকি টেক্সাসের প্যারিস (Paris, Texas) দেখতে চান?"
                    : "Which Paris would you like to explore: Paris, France or Paris, Texas?";
            return emitTextTurn(msg, callbacks, userPrompt);
        }

        // Silk Road 5-stop narrated tour
        if (lower.contains("tour") && (lower.contains("silk road") || lower.contains("সিল্ক রোড"))) {
            ObjectNode input = objectMapper.createObjectNode();
            var stops = objectMapper.createArrayNode();
            stops.add(stopNode("Xi'an (Chang'an)", 34.2655, 108.9540, 28000, -35,
                    isBengali
                            ? "চীনের শি'আন ছিল ঐতিহাসিক সিল্ক রোডের পূর্ব প্রান্তের সূচনাবিন্দু।"
                            : "Xi'an served as the eastern gateway of the ancient Silk Road under the Han and Tang dynasties."));
            stops.add(stopNode("Dunhuang & Mogao Caves", 40.1421, 94.6619, 32000, -35,
                    isBengali
                            ? "তাকলামাকান মরুভূমির প্রান্তে দুনহুয়াং ছিল মরুদ্যানে বিশ্রামের অন্যতম কেন্দ্র।"
                            : "Situated at the edge of the Taklamakan Desert, Dunhuang guarded the desert oasis crossroads."));
            stops.add(stopNode("Kashgar Oasis", 39.4677, 75.9898, 35000, -35,
                    isBengali
                            ? "পামির পর্বতমালার পাদদেশে কাশগরে উত্তর ও দক্ষিণ সিল্ক পথ মিলিত হতো।"
                            : "Kashgar linked northern and southern Tarim Basin caravan trails beneath the Pamir Mountains."));
            stops.add(stopNode("Samarkand", 39.6542, 66.9597, 22000, -38,
                    isBengali
                            ? "সমরকন্দ ছিল মধ্য এশিয়ার বাণিজ্য, বিজ্ঞান ও স্থাপত্যের উজ্জ্বল প্রাণকেন্দ্র।"
                            : "Samarkand flourished as a jewel of Central Asian scholarship, astronomy, and turquoise-domed trade."));
            stops.add(stopNode("Istanbul (Constantinople)", 41.0082, 28.9784, 24000, -35,
                    isBengali
                            ? "বসফরাস প্রণালির তীরে ইস্তানবুল এশিয়া ও ইউরোপের সিল্ক বাণিজ্যকে যুক্ত করেছিল।"
                            : "Spanning the Bosphorus Strait, Istanbul connected Asian caravan routes with Mediterranean ports."));
            input.set("stops", stops);
            return emitToolTurn(List.of(new ToolUseBlock("toolu_sim_tour_1", "start_tour", input)), callbacks, userPrompt);
        }

        if (lower.contains("stop tour") || lower.contains("stop the tour")) {
            return emitToolTurn(List.of(new ToolUseBlock("toolu_sim_stoptour", "stop_tour", objectMapper.createObjectNode())), callbacks, userPrompt);
        }

        // ISS location request
        if (lower.contains("iss") || lower.contains("international space station") || lower.contains("মহাকাশ স্টেশন")) {
            ObjectNode satInput = objectMapper.createObjectNode();
            satInput.put("layer_id", "satellites");
            satInput.put("enabled", true);
            ObjectNode opts = objectMapper.createObjectNode();
            opts.put("group", "stations");
            satInput.set("options", opts);
            return emitToolTurn(List.of(new ToolUseBlock("toolu_sim_iss", "set_layer", satInput)), callbacks, userPrompt);
        }

        // Sun time command
        Matcher sunIsoMatcher = Pattern.compile("(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2})?Z)").matcher(userPrompt);
        if (sunIsoMatcher.find() && (lower.contains("sun") || lower.contains("light") || lower.contains("time"))) {
            ObjectNode sunNode = objectMapper.createObjectNode();
            String iso = sunIsoMatcher.group(1);
            if (iso.length() == 17) iso = iso.substring(0, 16) + ":00Z";
            sunNode.put("iso", iso);
            return emitToolTurn(List.of(new ToolUseBlock("toolu_sim_sun", "set_sun_time", sunNode)), callbacks, userPrompt);
        }

        // Single historical imagery date command
        Matcher dateMatcher = Pattern.compile("\\b(20\\d{2}-\\d{2}-\\d{2})\\b").matcher(userPrompt);
        if (dateMatcher.find() && !lower.contains("versus") && !lower.contains(" vs ") && !lower.contains("compare")) {
            ObjectNode dateNode = objectMapper.createObjectNode();
            dateNode.put("date", dateMatcher.group(1));
            return emitToolTurn(List.of(new ToolUseBlock("toolu_sim_imgdate", "set_imagery_date", dateNode)), callbacks, userPrompt);
        }

        // Time Machine comparison (e.g., Aral Sea 2005 vs now)
        if ((lower.contains("versus") || lower.contains(" vs ") || lower.contains("compare")) && lower.contains("aral")) {
            ObjectNode fly = objectMapper.createObjectNode();
            fly.put("lat", 45.0);
            fly.put("lon", 59.6);
            fly.put("height", 620000);
            fly.put("pitch", -90);

            ObjectNode cmp = objectMapper.createObjectNode();
            cmp.put("dateA", lower.contains("2005") ? "2005-07-01" : "2012-08-15");
            cmp.put("dateB", LocalDate.now(ZoneOffset.UTC).minusDays(3).toString());

            return emitToolTurn(List.of(
                    new ToolUseBlock("toolu_sim_fly_aral", "fly_to", fly),
                    new ToolUseBlock("toolu_sim_cmp_aral", "set_compare", cmp)
            ), callbacks, userPrompt);
        }

        // Combined multi-tool or place search
        List<ToolUseBlock> firstBatch = new ArrayList<>();
        boolean disableLayer = lower.contains("hide ") || lower.contains("turn off") || lower.contains("disable");
        if (lower.contains("cloud")) {
            firstBatch.add(layerCall("toolu_sim_clouds", "clouds", !disableLayer, null));
        }
        if (lower.contains("city light") || lower.contains("night light")) {
            firstBatch.add(layerCall("toolu_sim_citylights", "city_lights", !disableLayer, null));
        }
        if (lower.contains("atmosphere")) {
            firstBatch.add(layerCall("toolu_sim_atmo", "atmosphere", !disableLayer, null));
        }
        if (lower.contains("grid") || lower.contains("graticule")) {
            firstBatch.add(layerCall("toolu_sim_grid", "grid", !disableLayer, null));
        }
        if (lower.contains("flight") || lower.contains("plane") || lower.contains("aircraft")) {
            firstBatch.add(layerCall("toolu_sim_flights", "flights", !disableLayer, null));
        }
        if (lower.contains("mount fuji") || lower.contains("tokyo") || lower.contains("dhaka")
                || lower.contains("kolkata") || lower.contains("fly to") || lower.contains("go to")
                || lower.contains("weather") || lower.contains("আবহাওয়া") || lower.contains("save ")) {
            String place = extractPlaceQuery(userPrompt);
            if (!place.isBlank() && place.length() >= 2) {
                ObjectNode qNode = objectMapper.createObjectNode();
                qNode.put("query", place);
                firstBatch.add(new ToolUseBlock("toolu_sim_search", "search_place", qNode));
            }
        }
        if (lower.contains("earthquake") || lower.contains("ভূমিকম্প")) {
            ObjectNode layerNode = objectMapper.createObjectNode();
            layerNode.put("layer_id", "earthquakes");
            layerNode.put("enabled", !disableLayer);
            ObjectNode opts = objectMapper.createObjectNode();
            opts.put("range", lower.contains("week") || lower.contains("সপ্তাহ") ? "week" : "day");
            layerNode.set("options", opts);
            firstBatch.add(new ToolUseBlock("toolu_sim_eq_layer", "set_layer", layerNode));

            if (!disableLayer) {
                ObjectNode eqQuery = objectMapper.createObjectNode();
                eqQuery.put("range", lower.contains("week") || lower.contains("সপ্তাহ") ? "week" : "day");
                eqQuery.put("min_magnitude", 2.5);
                firstBatch.add(new ToolUseBlock("toolu_sim_eq_data", "get_earthquakes", eqQuery));
            }
        }

        if (!firstBatch.isEmpty()) {
            return emitToolTurn(firstBatch, callbacks, userPrompt);
        }

        String help = isBengali
                ? "আমি GEOXIS AI গাইড। আমাকে বলুন কোথায় যেতে চান (যেমন: \"Fly to Mount Fuji and show earthquakes this week\" বা \"ঢাকার আবহাওয়া দেখাও\")।"
                : "I am the GEOXIS globe assistant. Try asking to fly somewhere, check live weather or earthquakes, compare historical satellite dates, or start a narrated tour.";
        return emitTextTurn(help, callbacks, userPrompt);
    }

    private TurnResult handleToolResultFollowup(
            String userPrompt,
            String lower,
            boolean isBengali,
            List<JsonNode> toolResults,
            StreamCallbacks callbacks) throws Exception {

        StringBuilder summary = new StringBuilder();
        List<ToolUseBlock> nextCalls = new ArrayList<>();

        for (JsonNode tr : toolResults) {
            String toolId = tr.path("tool_use_id").asText("");
            String contentStr = tr.path("content").asText("{}");
            JsonNode contentJson = parseSafeJson(contentStr);

            if (toolId.contains("search")) {
                JsonNode results = contentJson.path("candidates");
                if (results.isArray() && !results.isEmpty()) {
                    JsonNode top = results.get(0);
                    double lat = top.path("latitude").asDouble();
                    double lon = top.path("longitude").asDouble();
                    String name = top.path("displayName").asText("location").split(",")[0];

                    if (lower.contains("save ")) {
                        ObjectNode saveNode = objectMapper.createObjectNode();
                        saveNode.put("name", name);
                        saveNode.put("lat", lat);
                        saveNode.put("lon", lon);
                        nextCalls.add(new ToolUseBlock("toolu_sim_save", "save_place", saveNode));
                    } else if (lower.contains("weather") || lower.contains("আবহাওয়া") || lower.contains("local map")) {
                        ObjectNode wx = objectMapper.createObjectNode();
                        wx.put("lat", lat);
                        wx.put("lon", lon);
                        nextCalls.add(new ToolUseBlock("toolu_sim_wx", "get_weather", wx));
                        nextCalls.add(new ToolUseBlock("toolu_sim_panel", "open_place_panel", wx.deepCopy()));
                    } else {
                        ObjectNode fly = objectMapper.createObjectNode();
                        fly.put("lat", lat);
                        fly.put("lon", lon);
                        fly.put("height", name.toLowerCase().contains("fuji") ? 28000 : 22000);
                        fly.put("pitch", -42);
                        nextCalls.add(new ToolUseBlock("toolu_sim_fly", "fly_to", fly));
                        summary.append(isBengali
                                ? String.format("%s-এ যাচ্ছি (%.2f°, %.2f°)। ", name, lat, lon)
                                : String.format("Flying to %s (%.2f°, %.2f°). ", name, lat, lon));
                    }
                } else {
                    summary.append(isBengali ? "জায়গাটি খুঁজে পাওয়া যায়নি। " : "Could not find a matching place. ");
                }
            } else if (toolId.contains("eq_data")) {
                int count = contentJson.path("count").asInt(0);
                String topPlace = contentJson.path("topPlace").asText("");
                double topMag = contentJson.path("topMagnitude").asDouble(0);
                if (count > 0) {
                    summary.append(isBengali
                            ? String.format("এই সময়ে %dটি M2.5+ ভূমিকম্প পাওয়া গেছে (সর্বোচ্চ M%.1f — %s)। ", count, topMag, topPlace)
                            : String.format("Found %d M2.5+ earthquakes (strongest M%.1f near %s). ", count, topMag, topPlace));
                } else {
                    summary.append(isBengali ? "এই রেঞ্জে কোনো ভূমিকম্প ডেটা পাওয়া যায়নি। " : "No earthquakes met that filter. ");
                }
            } else if (toolId.contains("wx")) {
                double temp = contentJson.path("temperatureC").asDouble(Double.NaN);
                int clouds = contentJson.path("cloudCoverPct").asInt(-1);
                double wind = contentJson.path("windKmh").asDouble(0);
                if (!Double.isNaN(temp)) {
                    summary.append(isBengali
                            ? String.format("বর্তমান তাপমাত্রা %.1f°C, মেঘ %d%% এবং বাতাস %.0f km/h। ", temp, Math.max(0, clouds), wind)
                            : String.format("Current weather: %.1f°C, %d%% cloud cover, wind %.0f km/h. ", temp, Math.max(0, clouds), wind));
                }
            } else if (toolId.contains("iss")) {
                JsonNode iss = contentJson.path("iss");
                if (iss.has("latitude") && iss.has("longitude")) {
                    double lat = iss.path("latitude").asDouble();
                    double lon = iss.path("longitude").asDouble();
                    double alt = iss.path("altitudeKm").asDouble(420);
                    double spd = iss.path("speedKmS").asDouble(7.66);
                    ObjectNode flyIss = objectMapper.createObjectNode();
                    flyIss.put("lat", lat);
                    flyIss.put("lon", lon);
                    flyIss.put("height", 2_800_000);
                    flyIss.put("pitch", -75);
                    nextCalls.add(new ToolUseBlock("toolu_sim_fly_iss", "fly_to", flyIss));
                    summary.append(isBengali
                            ? String.format("আন্তর্জাতিক মহাকাশ স্টেশন (ISS) এখন %.2f°, %.2f° অবস্থানে প্রায় %.1f km উচ্চতায় %.2f km/s বেগে ঘুরছে। ", lat, lon, alt, spd)
                            : String.format("The ISS is currently at %.2f°, %.2f° at %.1f km altitude traveling at %.2f km/s. ", lat, lon, alt, spd));
                } else {
                    summary.append(isBengali
                            ? "লাইভ স্যাটেলাইট লেয়ার চালু করা হয়েছে। "
                            : "Live Satellites layer enabled; check the globe ISS marker for live coordinates. ");
                }
            } else if (toolId.contains("cmp")) {
                summary.append(isBengali
                        ? "টাইম মেশিন Compare মোড চালু করা হয়েছে। "
                        : "Opened Time Machine swipe comparison over the Aral Sea. ");
            } else if (toolId.contains("tour")) {
                summary.append(isBengali
                        ? "সিল্ক রোডের ৫-স্টপ ভয়েস ট্যুর শুরু হয়েছে। "
                        : "Started the 5-stop narrated Silk Road tour. ");
            } else if (toolId.contains("save")) {
                boolean awaiting = contentJson.path("awaitingConfirmation").asBoolean(false);
                if (awaiting) {
                    summary.append(isBengali
                            ? "জায়গাটি সেভ করতে নিচের Confirm বাটনে ক্লিক করুন। "
                            : "Please confirm in the card below to save this place. ");
                } else {
                    summary.append(isBengali ? "জায়গাটি সেভ করা হয়েছে। " : "Saved place. ");
                }
            }
        }

        if (!nextCalls.isEmpty() && toolResults.size() < 4 && !hasExecutedIds(toolResults, nextCalls)) {
            return emitToolTurn(nextCalls, callbacks, userPrompt);
        }

        String finalMsg = summary.toString().trim();
        if (finalMsg.isEmpty()) {
            finalMsg = isBengali ? "গ্লোবে কমান্ড সম্পন্ন হয়েছে।" : "Completed your globe command.";
        }
        return emitTextTurn(finalMsg, callbacks, userPrompt);
    }

    private boolean hasExecutedIds(List<JsonNode> results, List<ToolUseBlock> nextCalls) {
        Set<String> prevIds = new HashSet<>();
        for (JsonNode n : results) prevIds.add(n.path("tool_use_id").asText(""));
        for (ToolUseBlock tb : nextCalls) {
            if (prevIds.contains(tb.id())) return true;
        }
        return false;
    }

    private ToolUseBlock layerCall(String id, String layerId, boolean enabled, String range) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("layer_id", layerId);
        node.put("enabled", enabled);
        if (range != null) {
            ObjectNode opts = objectMapper.createObjectNode();
            opts.put("range", range);
            node.set("options", opts);
        }
        return new ToolUseBlock(id, "set_layer", node);
    }

    private ObjectNode stopNode(String title, double lat, double lon, double height, double pitch, String narration) {
        ObjectNode n = objectMapper.createObjectNode();
        n.put("title", title);
        n.put("lat", lat);
        n.put("lon", lon);
        n.put("height", height);
        n.put("pitch", pitch);
        n.put("narration", narration);
        return n;
    }

    private TurnResult emitToolTurn(List<ToolUseBlock> calls, StreamCallbacks callbacks, String userPrompt) {
        List<Map<String, Object>> blocks = new ArrayList<>();
        for (ToolUseBlock tc : calls) {
            blocks.add(Map.of("type", "tool_use", "id", tc.id(), "name", tc.name(), "input", tc.input()));
            callbacks.onToolUseBlock().accept(tc);
        }
        return new TurnResult("local-tool-simulator", model + " (local-sim)", "tool_use", blocks, calls,
                Math.max(20, userPrompt.length() / 3), calls.size() * 28);
    }

    private TurnResult emitTextTurn(String text, StreamCallbacks callbacks, String userPrompt) {
        callbacks.onTextDelta().accept(text);
        return new TurnResult("local-tool-simulator", model + " (local-sim)", "end_turn",
                List.of(Map.of("type", "text", "text", text)), List.of(),
                Math.max(24, userPrompt.length() / 3), Math.max(12, text.length() / 4));
    }

    private JsonNode parseSafeJson(String s) {
        try {
            return objectMapper.readTree(s);
        } catch (Exception ex) {
            return objectMapper.createObjectNode();
        }
    }

    private String extractInitialUserText(List<Map<String, Object>> messages) {
        for (int i = messages.size() - 1; i >= 0; i--) {
            Map<String, Object> m = messages.get(i);
            if ("user".equals(m.get("role")) && m.get("content") instanceof String str) {
                return str;
            }
        }
        return "";
    }

    private List<JsonNode> extractLatestToolResults(List<Map<String, Object>> messages) {
        if (messages.isEmpty()) return List.of();
        Map<String, Object> last = messages.get(messages.size() - 1);
        if (!"user".equals(last.get("role"))) return List.of();
        Object content = last.get("content");
        if (!(content instanceof List<?> list)) return List.of();
        List<JsonNode> out = new ArrayList<>();
        for (Object item : list) {
            JsonNode n = objectMapper.valueToTree(item);
            if ("tool_result".equals(n.path("type").asText())) {
                out.add(n);
            }
        }
        return out;
    }

    private boolean containsBengali(String text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '\u0980' && c <= '\u09FF') return true;
        }
        return false;
    }

    private String extractPlaceQuery(String prompt) {
        Matcher m = Pattern.compile(
                "(?i)(?:fly to|go to|zoom to|travel to|save|weather in|weather at|show me)\\s+([a-zA-Z0-9\\s,'\\-]+?)(?:\\s+and\\s+|\\s+with\\s+|$|[?.!])"
        ).matcher(prompt);
        if (m.find()) {
            return m.group(1).trim();
        }
        String cleaned = prompt.replaceAll("(?i)(earthquakes?|this week|today|weather|layer|show|save|please|এ|এর আবহাওয়া|দেখাও)", "").trim();
        return cleaned.length() > 80 ? cleaned.substring(0, 80) : cleaned;
    }
}
