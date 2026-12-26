/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.geoxis.cache.SingleFlightCacheService;
import com.geoxis.clouds.CloudPipelineService;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
@Validated
public class V1ProxyController {

    private final V1ProxyService proxyService;
    private final GibsProxyService gibsService;
    private final CloudPipelineService cloudService;
    private final SingleFlightCacheService cacheService;
    private final String cesiumIonToken;
    private final String adminKey;
    private final List<String> allowedOrigins;

    public V1ProxyController(
            V1ProxyService proxyService,
            GibsProxyService gibsService,
            CloudPipelineService cloudService,
            SingleFlightCacheService cacheService,
            @Value("${geoxis.cesium.ion-token:}") String cesiumIonToken,
            @Value("${geoxis.admin.api-key:dev-admin-key}") String adminKey,
            @Value("${geoxis.cors.allowed-origins:http://localhost:5173,http://localhost:5174}") String origins) {
        this.proxyService = proxyService;
        this.gibsService = gibsService;
        this.cloudService = cloudService;
        this.cacheService = cacheService;
        this.cesiumIonToken = cesiumIonToken;
        this.adminKey = adminKey;
        this.allowedOrigins = Arrays.stream(origins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    @GetMapping("/earthquakes")
    public ResponseEntity<Map<String, Object>> earthquakes(
            @RequestParam(defaultValue = "day") @Pattern(regexp = "day|week") String range) {
        var body = proxyService.getEarthquakes(range);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofSeconds(60)).cachePublic())
                .header("X-Cache", Boolean.TRUE.equals(body.get("cacheHit")) ? "HIT" : "MISS")
                .body(body);
    }

    @GetMapping("/wildfires")
    public ResponseEntity<Map<String, Object>> wildfires() {
        var body = proxyService.getWildfires();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(10)).cachePublic())
                .body(body);
    }

    @GetMapping("/flights")
    public ResponseEntity<Map<String, Object>> flights(
            @RequestParam(required = false) String bbox,
            @RequestParam(defaultValue = "25") @DecimalMin("-90.0") @DecimalMax("90.0") double lamin,
            @RequestParam(defaultValue = "-15") @DecimalMin("-180.0") @DecimalMax("180.0") double lomin,
            @RequestParam(defaultValue = "55") @DecimalMin("-90.0") @DecimalMax("90.0") double lamax,
            @RequestParam(defaultValue = "35") @DecimalMin("-180.0") @DecimalMax("180.0") double lomax) {
        double aMin = lamin, oMin = lomin, aMax = lamax, oMax = lomax;
        if (bbox != null && !bbox.isBlank()) {
            String[] parts = bbox.split(",");
            if (parts.length != 4) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "bbox must be lamin,lomin,lamax,lomax");
            }
            aMin = Double.parseDouble(parts[0].trim());
            oMin = Double.parseDouble(parts[1].trim());
            aMax = Double.parseDouble(parts[2].trim());
            oMax = Double.parseDouble(parts[3].trim());
        }
        var body = proxyService.getFlights(aMin, oMin, aMax, oMax);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofSeconds(15)).cachePublic())
                .body(body);
    }

    @GetMapping(value = "/satellites", produces = MediaType.TEXT_PLAIN_VALUE)
    public ResponseEntity<String> satellites(
            @RequestParam(defaultValue = "stations") @Size(min = 2, max = 32) String group) {
        var entry = proxyService.getSatellitesTle(group);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
                .header("X-Data-Timestamp", entry.fetchedAt())
                .header("X-Data-Stale", String.valueOf(entry.stale()))
                .body(entry.payload());
    }

    @GetMapping("/weather")
    public ResponseEntity<Map<String, Object>> weather(
            @RequestParam @DecimalMin("-90.0") @DecimalMax("90.0") double lat,
            @RequestParam @DecimalMin("-180.0") @DecimalMax("180.0") double lon) {
        var body = proxyService.getWeather(lat, lon);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(body);
    }

    @GetMapping("/geocode/search")
    public ResponseEntity<Map<String, Object>> geocodeSearch(
            @RequestParam @NotBlank @Size(min = 2, max = 120) String q) {
        var body = proxyService.searchGeocode(q);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofHours(24)).cachePublic())
                .body(body);
    }

    @GetMapping("/geocode/reverse")
    public ResponseEntity<Map<String, Object>> geocodeReverse(
            @RequestParam @DecimalMin("-90.0") @DecimalMax("90.0") double lat,
            @RequestParam @DecimalMin("-180.0") @DecimalMax("180.0") double lon) {
        var body = proxyService.reverseGeocode(lat, lon);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofHours(24)).cachePublic())
                .body(body);
    }

    @GetMapping("/clouds/latest")
    public ResponseEntity<Map<String, String>> cloudsLatest() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(15)).cachePublic())
                .body(cloudService.getCloudMetadata());
    }

    @GetMapping("/gibs/resolve")
    public ResponseEntity<Map<String, Object>> gibsResolve(
            @RequestParam @NotBlank @Pattern(regexp = "\\d{4}-\\d{2}-\\d{2}") String date,
            @RequestParam(defaultValue = "auto") @Pattern(regexp = "auto|daily|monthly") String mode,
            @RequestParam(defaultValue = "0") @DecimalMin("-90.0") @DecimalMax("90.0") double lat,
            @RequestParam(defaultValue = "0") @DecimalMin("-180.0") @DecimalMax("180.0") double lon) {
        var resolved = gibsService.resolveImagery(date, mode, lat, lon);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(30)).cachePublic())
                .body(resolved);
    }

    @GetMapping(value = "/gibs/tiles/{layer}/{date}/{tms}/{z}/{y}/{x}.{ext}", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> gibsTile(
            @PathVariable String layer,
            @PathVariable String date,
            @PathVariable String tms,
            @PathVariable int z,
            @PathVariable int y,
            @PathVariable int x,
            @PathVariable String ext,
            @RequestHeader(value = "If-None-Match", required = false) String ifNoneMatch) {
        var tile = gibsService.fetchTile(layer, date, tms, z, y, x, ext);
        if (tile.etag().equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(tile.etag())
                    .header("X-Cache", tile.cacheHit() ? "HIT" : "MISS")
                    .build();
        }
        String cacheHeader = tile.immutable()
                ? "public, max-age=31536000, immutable"
                : "public, max-age=900";
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .eTag(tile.etag())
                .header(HttpHeaders.CACHE_CONTROL, cacheHeader)
                .header("X-Cache", tile.cacheHit() ? "HIT" : "MISS")
                .header("X-Data-Stale", String.valueOf(tile.stale()))
                .body(tile.bytes());
    }

    @GetMapping(value = "/clouds/latest.png", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> cloudsLatestPng(
            @RequestHeader(value = "If-None-Match", required = false) String ifNoneMatch) {
        byte[] png = cloudService.getCloudTexturePng();
        String etag = cloudService.getCloudEtag();
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).build();
        }
        return ResponseEntity.ok()
                .eTag(etag)
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
                .body(png);
    }

    @GetMapping("/cesium/token")
    public ResponseEntity<Map<String, Object>> cesiumToken(
            @RequestHeader(value = "Origin", required = false) String origin) {
        if (origin != null && !origin.isBlank() && !allowedOrigins.contains("*") && !allowedOrigins.contains(origin)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Origin not allowed for token access.");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(Map.of(
                        "token", cesiumIonToken,
                        "expiresInSeconds", 900
                ));
    }

    @DeleteMapping("/admin/cache")
    public ResponseEntity<Map<String, Object>> evictCache(
            @RequestHeader(value = "X-Admin-Key", required = false) String keyHeader,
            @RequestParam @NotBlank String key) {
        if (keyHeader == null || !keyHeader.equals(adminKey)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid admin key.");
        }
        boolean removed = cacheService.evict(key);
        return ResponseEntity.ok(Map.of("evicted", removed, "key", key));
    }
}
