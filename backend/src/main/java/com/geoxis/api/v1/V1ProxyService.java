/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.geoxis.cache.SingleFlightCacheService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

@Service
public class V1ProxyService {

    private final SingleFlightCacheService cache;
    private final ObjectMapper objectMapper;
    private final RestClient restClient = RestClient.builder().build();

    private final Duration eqTtl;
    private final Duration flightsTtl;
    private final Duration satTtl;
    private final Duration weatherTtl;
    private final Duration geocodeTtl;
    private final String nominatimUserAgent;

    // Global upstream rate-limit guards across all users
    private final AtomicLong lastOpenSkyCallMs = new AtomicLong(0);
    private final AtomicLong lastNominatimCallMs = new AtomicLong(0);

    public V1ProxyService(
            SingleFlightCacheService cache,
            ObjectMapper objectMapper,
            @Value("${geoxis.cache.ttl.earthquakes-seconds:120}") long eqSec,
            @Value("${geoxis.cache.ttl.flights-seconds:20}") long flightsSec,
            @Value("${geoxis.cache.ttl.satellites-seconds:21600}") long satSec,
            @Value("${geoxis.cache.ttl.weather-seconds:600}") long weatherSec,
            @Value("${geoxis.cache.ttl.geocode-seconds:1209600}") long geocodeSec,
            @Value("${geoxis.nominatim.user-agent:GEOXIS-Explorer/1.0}") String nominatimUserAgent) {
        this.cache = cache;
        this.objectMapper = objectMapper;
        this.eqTtl = Duration.ofSeconds(eqSec);
        this.flightsTtl = Duration.ofSeconds(flightsSec);
        this.satTtl = Duration.ofSeconds(satSec);
        this.weatherTtl = Duration.ofSeconds(weatherSec);
        this.geocodeTtl = Duration.ofSeconds(geocodeSec);
        this.nominatimUserAgent = nominatimUserAgent;
    }

    public Map<String, Object> getEarthquakes(String range) {
        String cleanRange = "week".equalsIgnoreCase(range) ? "week" : "day";
        String feed = "week".equals(cleanRange) ? "2.5_week.geojson" : "2.5_day.geojson";
        var entry = cache.getOrLoad("earthquakes:" + cleanRange, eqTtl, () ->
                fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/" + feed, null));
        return toEnvelope(entry);
    }

    public Map<String, Object> getWildfires() {
        var entry = cache.getOrLoad("wildfires:open", Duration.ofMinutes(15), () ->
                fetch("https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&limit=80&status=open", null));
        return toEnvelope(entry);
    }

    public Map<String, Object> getFlights(double lamin, double lomin, double lamax, double lomax) {
        String key = String.format("flights:%.1f,%.1f,%.1f,%.1f", lamin, lomin, lamax, lomax);
        var entry = cache.getOrLoad(key, flightsTtl, () -> {
            long now = System.currentTimeMillis();
            long prev = lastOpenSkyCallMs.get();
            if (now - prev < 10_000 || !lastOpenSkyCallMs.compareAndSet(prev, now)) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Global OpenSky upstream cooldown active.");
            }
            String url = String.format(
                    "https://opensky-network.org/api/states/all?lamin=%.2f&lomin=%.2f&lamax=%.2f&lomax=%.2f",
                    lamin, lomin, lamax, lomax);
            return fetch(url, null);
        });
        return toEnvelope(entry);
    }

    public SingleFlightCacheService.CachedEntry getSatellitesTle(String group) {
        String clean = group.trim().toLowerCase().replaceAll("[^a-z0-9_-]", "");
        if (clean.isEmpty()) clean = "stations";
        final String target = clean;
        return cache.getOrLoad("satellites:" + target, satTtl, () ->
                fetch("https://celestrak.org/NORAD/elements/gp.php?GROUP=" + target + "&FORMAT=tle", null));
    }

    public Map<String, Object> getWeather(double lat, double lon) {
        String key = String.format("weather:%.2f,%.2f", lat, lon);
        var entry = cache.getOrLoad(key, weatherTtl, () -> {
            String url = String.format(
                    "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m&hourly=temperature_2m,weather_code&forecast_hours=6&timezone=auto",
                    lat, lon);
            return fetch(url, null);
        });
        return toEnvelope(entry);
    }

    public Map<String, Object> searchGeocode(String q) {
        String trimmed = q.trim();
        String key = "geocode:search:" + trimmed.toLowerCase();
        var entry = cache.getOrLoad(key, geocodeTtl, () -> {
            respectNominatimLimit();
            String encoded = URLEncoder.encode(trimmed, StandardCharsets.UTF_8);
            return fetch("https://nominatim.openstreetmap.org/search?format=json&limit=5&q=" + encoded,
                    nominatimUserAgent);
        });
        return toEnvelope(entry);
    }

    public Map<String, Object> reverseGeocode(double lat, double lon) {
        String key = String.format("geocode:reverse:%.3f,%.3f", lat, lon);
        var entry = cache.getOrLoad(key, geocodeTtl, () -> {
            respectNominatimLimit();
            String url = String.format(
                    "https://nominatim.openstreetmap.org/reverse?format=json&lat=%.4f&lon=%.4f", lat, lon);
            return fetch(url, nominatimUserAgent);
        });
        return toEnvelope(entry);
    }

    private synchronized void respectNominatimLimit() {
        long now = System.currentTimeMillis();
        long prev = lastNominatimCallMs.get();
        long wait = 1100 - (now - prev);
        if (wait > 0) {
            try {
                Thread.sleep(Math.min(wait, 1100));
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        }
        lastNominatimCallMs.set(System.currentTimeMillis());
    }

    private String fetch(String url, String userAgent) {
        try {
            var req = restClient.get().uri(url);
            if (userAgent != null && !userAgent.isBlank()) {
                req.header("User-Agent", userAgent);
            }
            String body = req.retrieve().body(String.class);
            if (body == null || body.isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Empty upstream response.");
            }
            return body;
        } catch (HttpClientErrorException.TooManyRequests ex) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Upstream rate limit reached (HTTP 429).");
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Upstream service unavailable.");
        }
    }

    private Map<String, Object> toEnvelope(SingleFlightCacheService.CachedEntry entry) {
        try {
            JsonNode parsed = objectMapper.readTree(entry.payload());
            return Map.of(
                    "stale", entry.stale(),
                    "cacheHit", entry.cacheHit(),
                    "fetchedAt", entry.fetchedAt(),
                    "data", parsed
            );
        } catch (Exception ex) {
            return Map.of(
                    "stale", entry.stale(),
                    "cacheHit", entry.cacheHit(),
                    "fetchedAt", entry.fetchedAt(),
                    "data", entry.payload()
            );
        }
    }
}
