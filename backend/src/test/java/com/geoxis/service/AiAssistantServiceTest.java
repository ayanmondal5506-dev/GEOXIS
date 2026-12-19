/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import org.junit.jupiter.api.Test;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class AiAssistantServiceTest {

    @Test
    void routesEarthquakesAndPlaceCommandsWithoutClaudeKey() {
        AiAssistantService service = new AiAssistantService("", "claude-3-5-sonnet-latest");

        Map<String, Object> quake = service.processCommand("Show earthquakes this week");
        assertEquals("toggleLayer", quake.get("action"));
        assertEquals("earthquakes", quake.get("layerId"));
        assertEquals(true, quake.get("enabled"));

        Map<String, Object> fly = service.processCommand("Fly to Mount Fuji");
        assertEquals("flyTo", fly.get("action"));
        assertEquals("Mount Fuji", fly.get("place"));
    }
}
