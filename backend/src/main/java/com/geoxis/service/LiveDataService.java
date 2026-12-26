/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

@Service
public class LiveDataService {

    private final RestClient restClient = RestClient.builder().build();

    @Cacheable(value = "earthquakes", key = "#range")
    public String getEarthquakes(String range) {
        String feed = "week".equalsIgnoreCase(range) ? "2.5_week.geojson" : "2.5_day.geojson";
        String url = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/" + feed;
        return fetchString(url);
    }

    @Cacheable(value = "tle", key = "#group")
    public String getTleGroup(String group) {
        String celestrakGroup = "starlink".equalsIgnoreCase(group) ? "starlink" : "stations";
        String url = "https://celestrak.org/NORAD/elements/gp.php?GROUP=" + celestrakGroup + "&FORMAT=tle";
        return fetchString(url);
    }

    @Cacheable(value = "flights", key = "#bboxKey")
    public String getFlights(String bboxKey, double lamin, double lomin, double lamax, double lomax) {
        String url = String.format(
                "https://opensky-network.org/api/states/all?lamin=%.2f&lomin=%.2f&lamax=%.2f&lomax=%.2f",
                lamin, lomin, lamax, lomax
        );
        try {
            ResponseEntity<String> res = restClient.get().uri(url).retrieve().toEntity(String.class);
            return res.getBody() != null ? res.getBody() : "{}";
        } catch (HttpClientErrorException.TooManyRequests ex) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "OpenSky anonymous rate limit reached. Try again in a moment.");
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Upstream flight telemetry temporarily unavailable.");
        }
    }

    @Cacheable(value = "reverseGeocode", key = "#coordKey")
    public String reverseGeocode(String coordKey, double lat, double lon) {
        String url = String.format(
                "https://nominatim.openstreetmap.org/reverse?format=json&lat=%.4f&lon=%.4f",
                lat, lon
        );
        try {
            String body = restClient.get()
                    .uri(url)
                    .header("User-Agent", "GEOXIS-Explorer/1.0")
                    .retrieve()
                    .body(String.class);
            return body != null ? body : "{}";
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Reverse geocoding unavailable.");
        }
    }

    private String fetchString(String url) {
        try {
            String body = restClient.get().uri(url).retrieve().body(String.class);
            return body != null ? body : "";
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Upstream live data fetch failed.");
        }
    }
}
