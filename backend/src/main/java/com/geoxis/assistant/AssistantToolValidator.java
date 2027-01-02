/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Defines Anthropic tool schemas and enforces strict JSON-schema validation on
 * all assistant tool calls before execution or forwarding to the frontend.
 */
@Component
public class AssistantToolValidator {

    public static final Set<String> WHITELISTED_TOOLS = Set.of(
            "fly_to",
            "search_place",
            "set_layer",
            "set_imagery_date",
            "set_compare",
            "set_sun_time",
            "open_place_panel",
            "get_weather",
            "get_earthquakes",
            "start_tour",
            "stop_tour",
            "save_place"
    );

    public static final Set<String> BACKEND_DATA_TOOLS = Set.of(
            "search_place",
            "get_weather",
            "get_earthquakes"
    );

    private static final Set<String> ALLOWED_LAYERS = Set.of(
            "earthquakes",
            "satellites",
            "flights",
            "clouds",
            "city_lights",
            "atmosphere",
            "grid"
    );

    private static final LocalDate GIBS_MIN_DATE = LocalDate.of(2004, 1, 1);

    public List<Map<String, Object>> getToolDefinitions() {
        return List.of(
                Map.of(
                        "name", "fly_to",
                        "description", "Fly the 3D globe camera smoothly to specific coordinates.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "lat", Map.of("type", "number", "minimum", -90, "maximum", 90),
                                        "lon", Map.of("type", "number", "minimum", -180, "maximum", 180),
                                        "height", Map.of("type", "number", "minimum", 100, "maximum", 30000000),
                                        "heading", Map.of("type", "number", "minimum", 0, "maximum", 360),
                                        "pitch", Map.of("type", "number", "minimum", -90, "maximum", -5)
                                ),
                                "required", List.of("lat", "lon")
                        )
                ),
                Map.of(
                        "name", "search_place",
                        "description", "Geocode a place name via backend Nominatim and return matching candidates.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "query", Map.of("type", "string", "minLength", 2, "maxLength", 120)
                                ),
                                "required", List.of("query")
                        )
                ),
                Map.of(
                        "name", "set_layer",
                        "description", "Enable or disable a globe layer. Options support range ('day'|'week') for earthquakes, group ('stations'|'starlink') for satellites, or opacity (0.1..1.0) for clouds.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "layer_id", Map.of("type", "string", "enum", List.of(
                                                "earthquakes", "satellites", "flights", "clouds", "city_lights", "atmosphere", "grid"
                                        )),
                                        "enabled", Map.of("type", "boolean"),
                                        "options", Map.of(
                                                "type", "object",
                                                "properties", Map.of(
                                                        "range", Map.of("type", "string", "enum", List.of("day", "week")),
                                                        "group", Map.of("type", "string", "enum", List.of("stations", "starlink")),
                                                        "opacity", Map.of("type", "number", "minimum", 0.1, "maximum", 1.0)
                                                )
                                        )
                                ),
                                "required", List.of("layer_id", "enabled")
                        )
                ),
                Map.of(
                        "name", "set_imagery_date",
                        "description", "Open Time Machine in single-date mode for YYYY-MM-DD (from 2004-01-01 to today).",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "date", Map.of("type", "string", "pattern", "^\\d{4}-\\d{2}-\\d{2}$")
                                ),
                                "required", List.of("date")
                        )
                ),
                Map.of(
                        "name", "set_compare",
                        "description", "Open Time Machine side-by-side swipe compare between dateA (left) and dateB (right).",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "dateA", Map.of("type", "string", "pattern", "^\\d{4}-\\d{2}-\\d{2}$"),
                                        "dateB", Map.of("type", "string", "pattern", "^\\d{4}-\\d{2}-\\d{2}$")
                                ),
                                "required", List.of("dateA", "dateB")
                        )
                ),
                Map.of(
                        "name", "set_sun_time",
                        "description", "Set the simulated UTC sun lighting time (ISO-8601 UTC string) and enable day/night lighting.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "iso", Map.of("type", "string")
                                ),
                                "required", List.of("iso")
                        )
                ),
                Map.of(
                        "name", "open_place_panel",
                        "description", "Drop a pin and open the 2D local map + Open-Meteo weather side panel for lat/lon.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "lat", Map.of("type", "number", "minimum", -90, "maximum", 90),
                                        "lon", Map.of("type", "number", "minimum", -180, "maximum", 180)
                                ),
                                "required", List.of("lat", "lon")
                        )
                ),
                Map.of(
                        "name", "get_weather",
                        "description", "Read live Open-Meteo weather and cloud cover for lat/lon.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "lat", Map.of("type", "number", "minimum", -90, "maximum", 90),
                                        "lon", Map.of("type", "number", "minimum", -180, "maximum", 180)
                                ),
                                "required", List.of("lat", "lon")
                        )
                ),
                Map.of(
                        "name", "get_earthquakes",
                        "description", "Read live USGS earthquake data filtered by time range, min magnitude, and optional bbox [lomin, lamin, lomax, lamax].",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "range", Map.of("type", "string", "enum", List.of("day", "week")),
                                        "min_magnitude", Map.of("type", "number", "minimum", 0, "maximum", 10),
                                        "bbox", Map.of(
                                                "type", "array",
                                                "items", Map.of("type", "number"),
                                                "minItems", 4,
                                                "maxItems", 4
                                        )
                                ),
                                "required", List.of("range", "min_magnitude")
                        )
                ),
                Map.of(
                        "name", "start_tour",
                        "description", "Start a narrated multi-stop camera tour on the globe (1-10 stops).",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "stops", Map.of(
                                                "type", "array",
                                                "minItems", 1,
                                                "maxItems", 10,
                                                "items", Map.of(
                                                        "type", "object",
                                                        "properties", Map.of(
                                                                "title", Map.of("type", "string", "maxLength", 80),
                                                                "lat", Map.of("type", "number", "minimum", -90, "maximum", 90),
                                                                "lon", Map.of("type", "number", "minimum", -180, "maximum", 180),
                                                                "height", Map.of("type", "number", "minimum", 300, "maximum", 25000000),
                                                                "pitch", Map.of("type", "number", "minimum", -90, "maximum", -5),
                                                                "narration", Map.of("type", "string", "minLength", 1, "maxLength", 600)
                                                        ),
                                                        "required", List.of("title", "lat", "lon", "narration")
                                                )
                                        )
                                ),
                                "required", List.of("stops")
                        )
                ),
                Map.of(
                        "name", "stop_tour",
                        "description", "Stop the currently running narrated camera tour.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of()
                        )
                ),
                Map.of(
                        "name", "save_place",
                        "description", "Prompt user confirmation (or save once confirmed) for bookmarking a location.",
                        "input_schema", Map.of(
                                "type", "object",
                                "properties", Map.of(
                                        "name", Map.of("type", "string", "minLength", 1, "maxLength", 120),
                                        "lat", Map.of("type", "number", "minimum", -90, "maximum", 90),
                                        "lon", Map.of("type", "number", "minimum", -180, "maximum", 180)
                                ),
                                "required", List.of("name", "lat", "lon")
                        )
                )
        );
    }

    public ValidationResult validate(String toolName, JsonNode input) {
        if (toolName == null || !WHITELISTED_TOOLS.contains(toolName)) {
            return ValidationResult.invalid("Tool is not whitelisted: " + toolName);
        }
        if (input == null || !input.isObject()) {
            return ValidationResult.invalid("Tool input must be a JSON object.");
        }

        try {
            switch (toolName) {
                case "fly_to" -> {
                    requireRange(input, "lat", -90, 90);
                    requireRange(input, "lon", -180, 180);
                    optionalRange(input, "height", 100, 30_000_000);
                    optionalRange(input, "heading", 0, 360);
                    optionalRange(input, "pitch", -90, -5);
                }
                case "search_place" -> {
                    String q = requireString(input, "query", 2, 120);
                    if (q.contains("http://") || q.contains("https://")) {
                        return ValidationResult.invalid("search_place query must not contain URLs.");
                    }
                }
                case "set_layer" -> {
                    String layerId = requireString(input, "layer_id", 2, 32);
                    if (!ALLOWED_LAYERS.contains(layerId)) {
                        return ValidationResult.invalid("Unsupported layer_id: " + layerId);
                    }
                    if (!input.has("enabled") || !input.get("enabled").isBoolean()) {
                        return ValidationResult.invalid("enabled must be a boolean.");
                    }
                    if (input.hasNonNull("options")) {
                        JsonNode opts = input.get("options");
                        if (!opts.isObject()) {
                            return ValidationResult.invalid("options must be an object.");
                        }
                        if (opts.hasNonNull("range")) {
                            String r = opts.get("range").asText();
                            if (!"day".equals(r) && !"week".equals(r)) {
                                return ValidationResult.invalid("options.range must be 'day' or 'week'.");
                            }
                        }
                        if (opts.hasNonNull("group")) {
                            String g = opts.get("group").asText();
                            if (!"stations".equals(g) && !"starlink".equals(g)) {
                                return ValidationResult.invalid("options.group must be 'stations' or 'starlink'.");
                            }
                        }
                        optionalRange(opts, "opacity", 0.1, 1.0);
                    }
                }
                case "set_imagery_date" -> requireGibsDate(input, "date");
                case "set_compare" -> {
                    requireGibsDate(input, "dateA");
                    requireGibsDate(input, "dateB");
                }
                case "set_sun_time" -> {
                    String iso = requireString(input, "iso", 10, 40);
                    try {
                        OffsetDateTime.parse(iso);
                    } catch (DateTimeParseException ex) {
                        return ValidationResult.invalid("iso must be a valid ISO-8601 UTC timestamp.");
                    }
                }
                case "open_place_panel", "get_weather" -> {
                    requireRange(input, "lat", -90, 90);
                    requireRange(input, "lon", -180, 180);
                }
                case "get_earthquakes" -> {
                    String range = requireString(input, "range", 3, 4);
                    if (!"day".equals(range) && !"week".equals(range)) {
                        return ValidationResult.invalid("range must be 'day' or 'week'.");
                    }
                    requireRange(input, "min_magnitude", 0, 10);
                    if (input.hasNonNull("bbox")) {
                        JsonNode bbox = input.get("bbox");
                        if (!bbox.isArray() || bbox.size() != 4) {
                            return ValidationResult.invalid("bbox must be a 4-number array [lomin, lamin, lomax, lamax].");
                        }
                        double lomin = asFiniteDouble(bbox.get(0), "bbox[0]");
                        double lamin = asFiniteDouble(bbox.get(1), "bbox[1]");
                        double lomax = asFiniteDouble(bbox.get(2), "bbox[2]");
                        double lamax = asFiniteDouble(bbox.get(3), "bbox[3]");
                        if (lomin < -180 || lomax > 180 || lamin < -90 || lamax > 90 || lomin >= lomax || lamin >= lamax) {
                            return ValidationResult.invalid("bbox coordinates are out of range or inverted.");
                        }
                    }
                }
                case "start_tour" -> {
                    if (!input.has("stops") || !input.get("stops").isArray()) {
                        return ValidationResult.invalid("stops must be an array.");
                    }
                    JsonNode stops = input.get("stops");
                    if (stops.isEmpty() || stops.size() > 10) {
                        return ValidationResult.invalid("stops must contain between 1 and 10 entries.");
                    }
                    for (int i = 0; i < stops.size(); i++) {
                        JsonNode stop = stops.get(i);
                        if (!stop.isObject()) {
                            return ValidationResult.invalid("stops[" + i + "] must be an object.");
                        }
                        requireString(stop, "title", 1, 80);
                        requireRange(stop, "lat", -90, 90);
                        requireRange(stop, "lon", -180, 180);
                        optionalRange(stop, "height", 300, 25_000_000);
                        optionalRange(stop, "pitch", -90, -5);
                        requireString(stop, "narration", 1, 600);
                    }
                }
                case "stop_tour" -> {
                    // No required arguments
                }
                case "save_place" -> {
                    requireString(input, "name", 1, 120);
                    requireRange(input, "lat", -90, 90);
                    requireRange(input, "lon", -180, 180);
                }
            }
            return ValidationResult.ok();
        } catch (IllegalArgumentException ex) {
            return ValidationResult.invalid(ex.getMessage());
        }
    }

    private void requireGibsDate(JsonNode obj, String field) {
        String dateStr = requireString(obj, field, 10, 10);
        try {
            LocalDate parsed = LocalDate.parse(dateStr);
            LocalDate today = LocalDate.now(ZoneOffset.UTC);
            if (parsed.isBefore(GIBS_MIN_DATE) || parsed.isAfter(today)) {
                throw new IllegalArgumentException(field + " must be between 2004-01-01 and " + today);
            }
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException(field + " must use YYYY-MM-DD format.");
        }
    }

    private double requireRange(JsonNode obj, String field, double min, double max) {
        if (!obj.has(field) || !obj.get(field).isNumber()) {
            throw new IllegalArgumentException(field + " is required and must be numeric.");
        }
        double val = obj.get(field).asDouble();
        if (!Double.isFinite(val) || val < min || val > max) {
            throw new IllegalArgumentException(field + " must be between " + min + " and " + max);
        }
        return val;
    }

    private void optionalRange(JsonNode obj, String field, double min, double max) {
        if (!obj.hasNonNull(field)) return;
        if (!obj.get(field).isNumber()) {
            throw new IllegalArgumentException(field + " must be numeric.");
        }
        double val = obj.get(field).asDouble();
        if (!Double.isFinite(val) || val < min || val > max) {
            throw new IllegalArgumentException(field + " must be between " + min + " and " + max);
        }
    }

    private double asFiniteDouble(JsonNode node, String field) {
        if (node == null || !node.isNumber()) {
            throw new IllegalArgumentException(field + " must be numeric.");
        }
        double v = node.asDouble();
        if (!Double.isFinite(v)) {
            throw new IllegalArgumentException(field + " must be finite.");
        }
        return v;
    }

    private String requireString(JsonNode obj, String field, int minLen, int maxLen) {
        if (!obj.has(field) || !obj.get(field).isTextual()) {
            throw new IllegalArgumentException(field + " is required and must be a string.");
        }
        String val = obj.get(field).asText().trim();
        if (val.length() < minLen || val.length() > maxLen) {
            throw new IllegalArgumentException(field + " length must be between " + minLen + " and " + maxLen);
        }
        return val;
    }

    public record ValidationResult(boolean valid, String error) {
        public static ValidationResult ok() { return new ValidationResult(true, null); }
        public static ValidationResult invalid(String error) { return new ValidationResult(false, error); }
    }
}
