/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.geoxis.cache.SingleFlightCacheService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

class GibsProxyServiceTest {

    @Test
    void rejectsUnsupportedLayersAndOutOfBoundsTiles() {
        SingleFlightCacheService cache = new SingleFlightCacheService(null, new ObjectMapper(), new SimpleMeterRegistry());
        GibsProxyService svc = new GibsProxyService(cache, new ObjectMapper(), "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best", 2592000, 1800);

        assertThrows(ResponseStatusException.class, () ->
                svc.fetchTile("EVIL_LAYER", "2024-08-15", "GoogleMapsCompatible_Level9", 2, 1, 1, "jpg"));

        assertThrows(ResponseStatusException.class, () ->
                svc.fetchTile(GibsProxyService.LAYER_BLUE_MARBLE, "2004-07-01", "GoogleMapsCompatible_Level8", 9, 1, 1, "jpeg"));

        assertThrows(ResponseStatusException.class, () ->
                svc.fetchTile(GibsProxyService.LAYER_VIIRS_SNPP, "2024-08-15", "GoogleMapsCompatible_Level9", 2, 9, 1, "jpg"));
    }

    @Test
    void marksPastDatesHistoricalForLongTtlAndGeneratesDeterministicEtag() {
        SingleFlightCacheService cache = new SingleFlightCacheService(null, new ObjectMapper(), new SimpleMeterRegistry());
        GibsProxyService svc = new GibsProxyService(cache, new ObjectMapper(), "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best", 2592000, 1800);

        LocalDate today = LocalDate.of(2026, 12, 26);
        assertTrue(svc.isHistoricalDate(today.minusDays(1), today));
        assertFalse(svc.isHistoricalDate(today, today));

        byte[] sample = new byte[]{1, 2, 3, 4};
        String tagA = svc.computeEtag(sample, GibsProxyService.LAYER_VIIRS_SNPP, "2024-08-15", 4, 5, 10);
        String tagB = svc.computeEtag(sample, GibsProxyService.LAYER_VIIRS_SNPP, "2024-08-15", 4, 5, 10);
        assertEquals(tagA, tagB);
        assertTrue(tagA.startsWith("\"") && tagA.endsWith("\""));
    }
}
