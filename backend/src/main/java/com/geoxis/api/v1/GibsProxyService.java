/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.geoxis.cache.SingleFlightCacheService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Resolves NASA GIBS imagery dates/layers with nearest-available-date fallback and
 * proxies WMTS tiles through Redis single-flight caching with long historical TTLs.
 */
@Service
public class GibsProxyService {

    public static final String LAYER_VIIRS_SNPP = "VIIRS_SNPP_CorrectedReflectance_TrueColor";
    public static final String LAYER_VIIRS_NOAA20 = "VIIRS_NOAA20_CorrectedReflectance_TrueColor";
    public static final String LAYER_MODIS_TERRA = "MODIS_Terra_CorrectedReflectance_TrueColor";
    public static final String LAYER_MODIS_AQUA = "MODIS_Aqua_CorrectedReflectance_TrueColor";
    public static final String LAYER_BLUE_MARBLE = "BlueMarble_NextGeneration";

    private static final Set<String> ALLOWED_LAYERS = Set.of(
            LAYER_VIIRS_SNPP,
            LAYER_VIIRS_NOAA20,
            LAYER_MODIS_TERRA,
            LAYER_MODIS_AQUA,
            LAYER_BLUE_MARBLE
    );
    private static final Set<String> ALLOWED_TMS = Set.of(
            "GoogleMapsCompatible_Level8",
            "GoogleMapsCompatible_Level9"
    );

    private static final LocalDate DAILY_MIN_DATE = LocalDate.of(2012, 1, 1);
    private static final LocalDate VIIRS_SNPP_START = LocalDate.of(2015, 11, 24);
    private static final LocalDate MONTHLY_MIN_DATE = LocalDate.of(2004, 1, 1);

    private final SingleFlightCacheService cache;
    private final ObjectMapper objectMapper;
    private final String gibsBaseUrl;
    private final Duration historicalTtl;
    private final Duration recentTtl;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    public GibsProxyService(
            SingleFlightCacheService cache,
            ObjectMapper objectMapper,
            @Value("${geoxis.gibs.base-url:https://gibs.earthdata.nasa.gov/wmts/epsg3857/best}") String gibsBaseUrl,
            @Value("${geoxis.cache.ttl.gibs-historical-seconds:2592000}") long historicalSec,
            @Value("${geoxis.cache.ttl.gibs-recent-seconds:1800}") long recentSec) {
        this.cache = cache;
        this.objectMapper = objectMapper;
        this.gibsBaseUrl = gibsBaseUrl.replaceAll("/+$", "");
        this.historicalTtl = Duration.ofSeconds(historicalSec);
        this.recentTtl = Duration.ofSeconds(recentSec);
    }

    public Map<String, Object> resolveImagery(String requestedDateStr, String mode, double lat, double lon) {
        LocalDate requested = parseDate(requestedDateStr);
        LocalDate todayUtc = LocalDate.now(ZoneOffset.UTC);
        boolean isMonthly = "monthly".equalsIgnoreCase(mode) || requested.isBefore(DAILY_MIN_DATE);

        String cacheKey = String.format("gibs:resolve:%s:%s:%.1f,%.1f", requested, isMonthly ? "m" : "d", lat, lon);
        Duration ttl = isHistoricalDate(requested, todayUtc) ? historicalTtl : recentTtl;

        var entry = cache.getOrLoad(cacheKey, ttl, () -> resolveToJson(requested, isMonthly, todayUtc, lat, lon));
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> payload = objectMapper.readValue(entry.payload(), Map.class);
            Map<String, Object> out = new LinkedHashMap<>(payload);
            out.put("stale", entry.stale());
            out.put("cacheHit", entry.cacheHit());
            out.put("fetchedAt", entry.fetchedAt());
            return out;
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to parse GIBS resolution.");
        }
    }

    public record TilePayload(
            byte[] bytes,
            String contentType,
            String etag,
            boolean immutable,
            boolean cacheHit,
            boolean stale) {}

    public TilePayload fetchTile(
            String layer,
            String dateToken,
            String tileMatrixSet,
            int z,
            int y,
            int x,
            String ext) {
        if (!ALLOWED_LAYERS.contains(layer) || !ALLOWED_TMS.contains(tileMatrixSet)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported GIBS layer or TileMatrixSet.");
        }
        int maxLevel = LAYER_BLUE_MARBLE.equals(layer) ? 8 : 9;
        if (z < 0 || z > maxLevel) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tile zoom level out of bounds for layer.");
        }
        int maxCoord = (1 << z) - 1;
        if (x < 0 || y < 0 || x > maxCoord || y > maxCoord) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tile coordinates out of bounds.");
        }
        final String cleanExt = LAYER_BLUE_MARBLE.equals(layer) ? "jpeg" : "jpg";
        boolean isDefaultTime = "default".equalsIgnoreCase(dateToken);
        LocalDate parsedDate = isDefaultTime ? null : parseDate(dateToken);

        String upstreamUrl = buildUpstreamTileUrl(layer, dateToken, tileMatrixSet, z, y, x, cleanExt);
        LocalDate todayUtc = LocalDate.now(ZoneOffset.UTC);
        boolean immutable = LAYER_BLUE_MARBLE.equals(layer)
                || (parsedDate != null && isHistoricalDate(parsedDate, todayUtc));
        Duration ttl = immutable ? historicalTtl : recentTtl;
        String key = String.format("gibs:tile:%s:%s:%s:%d:%d:%d", layer, dateToken, tileMatrixSet, z, y, x);

        var entry = cache.getOrLoad(key, ttl, () -> {
            byte[] bytes = downloadBytes(upstreamUrl);
            if (bytes == null && LAYER_BLUE_MARBLE.equals(layer) && !isDefaultTime) {
                bytes = downloadBytes(String.format("%s/%s/default/%s/%d/%d/%d.%s",
                        gibsBaseUrl, layer, tileMatrixSet, z, y, x, cleanExt));
            }
            if (bytes == null || bytes.length == 0) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "GIBS tile unavailable for this date.");
            }
            return Base64.getEncoder().encodeToString(bytes);
        });

        byte[] decoded = Base64.getDecoder().decode(entry.payload());
        String etag = computeEtag(decoded, layer, dateToken, z, y, x);
        return new TilePayload(decoded, "image/jpeg", etag, immutable, entry.cacheHit(), entry.stale());
    }

    boolean isHistoricalDate(LocalDate date, LocalDate todayUtc) {
        return date != null && date.isBefore(todayUtc);
    }

    String computeEtag(byte[] bytes, String layer, String dateToken, int z, int y, int x) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            md.update(bytes);
            md.update((layer + "|" + dateToken + "|" + z + "|" + y + "|" + x).getBytes(StandardCharsets.UTF_8));
            byte[] digest = md.digest();
            return "\"" + HexFormat.of().formatHex(digest, 0, 8) + "\"";
        } catch (Exception ex) {
            return "\"" + layer + "-" + dateToken + "-" + z + "-" + y + "-" + x + "\"";
        }
    }

    private String resolveToJson(LocalDate requested, boolean isMonthly, LocalDate todayUtc, double lat, double lon) {
        try {
            if (isMonthly) {
                LocalDate clamped = requested.isBefore(MONTHLY_MIN_DATE) ? MONTHLY_MIN_DATE : requested;
                String bmDate = String.format("2004-%02d-01", clamped.getMonthValue());
                boolean supportsTime = probeTile(LAYER_BLUE_MARBLE, bmDate, "GoogleMapsCompatible_Level8", 1, 0, 1, "jpeg");
                String effectiveDate = supportsTime ? bmDate : "default";
                if (!supportsTime) {
                    probeTile(LAYER_BLUE_MARBLE, "default", "GoogleMapsCompatible_Level8", 1, 0, 1, "jpeg");
                }
                Map<String, Object> result = new LinkedHashMap<>();
                result.put("requestedDate", requested.toString());
                result.put("resolvedDate", clamped.toString());
                result.put("effectiveLayerDate", effectiveDate);
                result.put("fallbackApplied", !clamped.equals(requested));
                result.put("fallbackReason", clamped.equals(requested)
                        ? null
                        : "Historical imagery before 2004 is mapped to Blue Marble Next Generation monthly seasonal composites.");
                result.put("layerId", LAYER_BLUE_MARBLE);
                result.put("sourceLabel", "NASA Blue Marble: Next Generation (Monthly Seasonal)");
                result.put("instrumentCredit", "NASA Earth Observatory / MODIS Blue Marble Next Generation");
                result.put("tileMatrixSet", "GoogleMapsCompatible_Level8");
                result.put("format", "jpeg");
                result.put("maxLevel", 8);
                result.put("mode", "monthly");
                result.put("tileUrlTemplate", String.format(
                        "/api/v1/gibs/tiles/%s/%s/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
                        LAYER_BLUE_MARBLE, effectiveDate));
                return objectMapper.writeValueAsString(result);
            }

            LocalDate candidateStart = requested.isAfter(todayUtc) ? todayUtc : requested;
            int[] probeYX = latLonToTileZ2(lat, lon);
            List<LocalDate> candidates = buildFallbackDates(candidateStart);

            for (LocalDate cand : candidates) {
                List<String> layerOrder = cand.isBefore(VIIRS_SNPP_START)
                        ? List.of(LAYER_MODIS_TERRA, LAYER_MODIS_AQUA)
                        : List.of(LAYER_VIIRS_SNPP, LAYER_MODIS_AQUA, LAYER_VIIRS_NOAA20);

                for (String layer : layerOrder) {
                    if (probeTile(layer, cand.toString(), "GoogleMapsCompatible_Level9", 2, probeYX[0], probeYX[1], "jpg")) {
                        boolean fallbackApplied = !cand.equals(requested) || !layer.equals(layerOrder.get(0));
                        String reason = null;
                        if (!cand.equals(requested)) {
                            reason = String.format("No complete GIBS imagery for %s; showing nearest available date (%s).",
                                    requested, cand);
                        } else if (!layer.equals(layerOrder.get(0))) {
                            reason = String.format("Primary sensor gap on %s; switched to %s.",
                                    cand, describeLayer(layer));
                        }
                        Map<String, Object> result = new LinkedHashMap<>();
                        result.put("requestedDate", requested.toString());
                        result.put("resolvedDate", cand.toString());
                        result.put("effectiveLayerDate", cand.toString());
                        result.put("fallbackApplied", fallbackApplied);
                        result.put("fallbackReason", reason);
                        result.put("layerId", layer);
                        result.put("sourceLabel", describeLayer(layer));
                        result.put("instrumentCredit", describeCredit(layer));
                        result.put("tileMatrixSet", "GoogleMapsCompatible_Level9");
                        result.put("format", "jpg");
                        result.put("maxLevel", 9);
                        result.put("mode", "daily");
                        result.put("tileUrlTemplate", String.format(
                                "/api/v1/gibs/tiles/%s/%s/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg",
                                layer, cand));
                        return objectMapper.writeValueAsString(result);
                    }
                }
            }

            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Unable to resolve GIBS imagery near " + requested);
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Failed to resolve NASA GIBS layer.");
        }
    }

    private List<LocalDate> buildFallbackDates(LocalDate start) {
        List<LocalDate> candidates = new ArrayList<>();
        for (int off : new int[]{0, -1, -2, -3, -5, -7, 1, -14}) {
            LocalDate d = start.plusDays(off);
            if (!d.isBefore(DAILY_MIN_DATE)) {
                candidates.add(d);
            }
        }
        LocalDate latestRemote = discoverLatestGibsDate();
        if (latestRemote != null && !latestRemote.isBefore(DAILY_MIN_DATE)) {
            LocalDate anchor = start.isAfter(latestRemote) ? latestRemote : start;
            for (int off : new int[]{0, -1, -2, -3, -7}) {
                LocalDate d = anchor.plusDays(off);
                if (!d.isBefore(DAILY_MIN_DATE)) {
                    candidates.add(d);
                }
            }
        }
        return candidates.stream().distinct().toList();
    }

    private LocalDate discoverLatestGibsDate() {
        try {
            byte[] xml = downloadBytes(
                    gibsBaseUrl + "/wmts.cgi?SERVICE=WMTS&REQUEST=DescribeDomains&VERSION=1.0.0&LAYER=" + LAYER_VIIRS_SNPP);
            if (xml == null || xml.length == 0) return null;
            String body = new String(xml, java.nio.charset.StandardCharsets.UTF_8);
            Matcher m = Pattern.compile("(\\d{4}-\\d{2}-\\d{2})").matcher(body);
            LocalDate latest = null;
            while (m.find()) {
                try {
                    LocalDate parsed = LocalDate.parse(m.group(1));
                    if (latest == null || parsed.isAfter(latest)) {
                        latest = parsed;
                    }
                } catch (Exception ignored) {}
            }
            return latest;
        } catch (Exception ignored) {
            return null;
        }
    }

    private int[] latLonToTileZ2(double lat, double lon) {
        double clampedLat = Math.max(-80.0, Math.min(80.0, lat));
        double normX = (lon + 180.0) / 360.0;
        double latRad = Math.toRadians(clampedLat);
        double normY = (1.0 - Math.log(Math.tan(latRad) + 1.0 / Math.cos(latRad)) / Math.PI) / 2.0;
        int x = Math.max(0, Math.min(3, (int) Math.floor(normX * 4.0)));
        int y = Math.max(0, Math.min(3, (int) Math.floor(normY * 4.0)));
        return new int[]{y, x};
    }

    private boolean probeTile(String layer, String dateToken, String tms, int z, int y, int x, String ext) {
        byte[] bytes = downloadBytes(buildUpstreamTileUrl(layer, dateToken, tms, z, y, x, ext));
        // Real GIBS JPEG tiles with Earth pixels are larger than blank/empty black filler (~650-900 bytes)
        return bytes != null && bytes.length > 1350;
    }

    private String buildUpstreamTileUrl(
            String layer, String dateToken, String tms, int z, int y, int x, String ext) {
        if (LAYER_BLUE_MARBLE.equals(layer) && "default".equalsIgnoreCase(dateToken)) {
            return String.format("%s/%s/default/%s/%d/%d/%d.%s", gibsBaseUrl, layer, tms, z, y, x, ext);
        }
        return String.format("%s/%s/default/%s/%s/%d/%d/%d.%s", gibsBaseUrl, layer, dateToken, tms, z, y, x, ext);
    }

    private byte[] downloadBytes(String url) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(6))
                    .header("User-Agent", "GEOXIS-Explorer/1.0")
                    .GET()
                    .build();
            HttpResponse<byte[]> res = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (res.statusCode() >= 200 && res.statusCode() < 300) {
                return res.body();
            }
            return null;
        } catch (Exception ex) {
            return null;
        }
    }

    private LocalDate parseDate(String raw) {
        try {
            return LocalDate.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Date must be YYYY-MM-DD.");
        }
    }

    private String describeLayer(String layer) {
        return switch (layer) {
            case LAYER_VIIRS_SNPP -> "NASA GIBS · Suomi NPP VIIRS True Color";
            case LAYER_VIIRS_NOAA20 -> "NASA GIBS · NOAA-20 VIIRS True Color";
            case LAYER_MODIS_TERRA -> "NASA GIBS · Terra MODIS True Color";
            case LAYER_MODIS_AQUA -> "NASA GIBS · Aqua MODIS True Color";
            default -> "NASA Blue Marble: Next Generation";
        };
    }

    private String describeCredit(String layer) {
        return switch (layer) {
            case LAYER_VIIRS_SNPP, LAYER_VIIRS_NOAA20 -> "NASA EOSDIS GIBS / VIIRS Land SIPS";
            case LAYER_MODIS_TERRA, LAYER_MODIS_AQUA -> "NASA EOSDIS GIBS / MODIS Adaptive Processing System (MODAPS)";
            default -> "NASA Earth Observatory / Blue Marble Next Generation";
        };
    }
}
