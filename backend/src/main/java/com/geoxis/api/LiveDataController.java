/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.service.LiveDataService;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

@RestController
@RequestMapping("/api/live")
public class LiveDataController {

    private final LiveDataService liveDataService;

    public LiveDataController(LiveDataService liveDataService) {
        this.liveDataService = liveDataService;
    }

    @GetMapping(value = "/earthquakes", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> earthquakes(@RequestParam(defaultValue = "day") String range) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofSeconds(60)).cachePublic())
                .body(liveDataService.getEarthquakes(range));
    }

    @GetMapping(value = "/tle", produces = MediaType.TEXT_PLAIN_VALUE)
    public ResponseEntity<String> tle(@RequestParam(defaultValue = "stations") String group) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(15)).cachePublic())
                .body(liveDataService.getTleGroup(group));
    }

    @GetMapping(value = "/flights", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> flights(
            @RequestParam(defaultValue = "25") double lamin,
            @RequestParam(defaultValue = "-15") double lomin,
            @RequestParam(defaultValue = "55") double lamax,
            @RequestParam(defaultValue = "35") double lomax) {
        String key = String.format("%.1f,%.1f,%.1f,%.1f", lamin, lomin, lamax, lomax);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofSeconds(20)).cachePublic())
                .body(liveDataService.getFlights(key, lamin, lomin, lamax, lomax));
    }

    @GetMapping(value = "/reverse", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> reverse(
            @RequestParam double lat,
            @RequestParam double lon) {
        String key = String.format("%.3f,%.3f", lat, lon);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
                .body(liveDataService.reverseGeocode(key, lat, lon));
    }
}
