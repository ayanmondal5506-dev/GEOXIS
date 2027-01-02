/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.geoxis.domain.Annotation;
import com.geoxis.domain.AnnotationRepository;
import com.geoxis.domain.GeometryUtil;
import org.locationtech.jts.geom.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class AnnotationService {

    private static final int MAX_POLYGON_VERTICES = 250;
    private static final Pattern HEX_COLOR = Pattern.compile("^#[0-9A-Fa-f]{6}$");

    public record AnnotationDto(
            UUID id,
            String sessionCode,
            String text,
            String color,
            String geometryType,
            double latitude,
            double longitude,
            List<List<Double>> coordinates,
            Instant createdAt,
            Instant updatedAt
    ) {}

    private final AnnotationRepository repo;
    private final int maxPerUser;

    public AnnotationService(
            AnnotationRepository repo,
            @Value("${geoxis.limits.max-annotations-per-user:500}") int maxPerUser) {
        this.repo = repo;
        this.maxPerUser = maxPerUser;
    }

    @Transactional(readOnly = true)
    public List<AnnotationDto> listOwn(UUID userId) {
        return repo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public AnnotationDto create(
            UUID userId,
            String text,
            String color,
            String sessionCode,
            Double latitude,
            Double longitude,
            JsonNode geoJsonGeometry) {
        if (repo.countByUserId(userId) >= maxPerUser) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Annotation limit (" + maxPerUser + ") reached."
            );
        }
        Geometry geom = resolveAndValidateGeometry(latitude, longitude, geoJsonGeometry);

        Annotation a = new Annotation();
        a.setUserId(userId);
        a.setSessionCode(sessionCode != null && !sessionCode.isBlank() ? sessionCode.trim() : null);
        a.setText(text.trim());
        a.setColor(normalizeColor(color));
        a.setGeometry(geom);
        return toDto(repo.save(a));
    }

    @Transactional
    public AnnotationDto update(
            UUID userId,
            UUID annotationId,
            String text,
            String color,
            Double latitude,
            Double longitude,
            JsonNode geoJsonGeometry) {
        Annotation a = repo.findByIdAndUserId(annotationId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annotation not found."));
        if (text != null && !text.isBlank()) {
            a.setText(text.trim());
        }
        if (color != null && !color.isBlank()) {
            a.setColor(normalizeColor(color));
        }
        if (geoJsonGeometry != null && !geoJsonGeometry.isNull() || (latitude != null && longitude != null)) {
            a.setGeometry(resolveAndValidateGeometry(latitude, longitude, geoJsonGeometry));
        }
        return toDto(repo.save(a));
    }

    @Transactional
    public void delete(UUID userId, UUID annotationId) {
        Annotation a = repo.findByIdAndUserId(annotationId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annotation not found."));
        repo.delete(a);
    }

    public Geometry resolveAndValidateGeometry(Double latitude, Double longitude, JsonNode geoJson) {
        if (geoJson != null && !geoJson.isNull()) {
            String type = geoJson.path("type").asText("");
            JsonNode coords = geoJson.path("coordinates");
            return switch (type) {
                case "Point" -> {
                    Coordinate c = parseCoordPair(coords);
                    yield GeometryUtil.point(c.y, c.x);
                }
                case "Polygon" -> {
                    if (!coords.isArray() || coords.isEmpty()) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Polygon requires an outer coordinate ring.");
                    }
                    JsonNode outer = coords.get(0);
                    if (!outer.isArray() || outer.size() < 4 || outer.size() > MAX_POLYGON_VERTICES) {
                        throw new ResponseStatusException(
                                HttpStatus.BAD_REQUEST,
                                "Polygon ring must have between 4 and " + MAX_POLYGON_VERTICES + " vertices."
                        );
                    }
                    Coordinate[] pts = new Coordinate[outer.size()];
                    for (int i = 0; i < outer.size(); i++) {
                        pts[i] = parseCoordPair(outer.get(i));
                    }
                    if (!pts[0].equals2D(pts[pts.length - 1])) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Polygon ring must be closed (first == last).");
                    }
                    Polygon poly = GeometryUtil.WGS84_FACTORY.createPolygon(pts);
                    poly.setSRID(GeometryUtil.SRID_WGS84);
                    if (!poly.isValid() || poly.getArea() > 3000.0) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Polygon geometry is invalid or too large.");
                    }
                    yield poly;
                }
                default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported annotation geometry type.");
            };
        }
        if (latitude == null || longitude == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Provide latitude/longitude or a GeoJSON Point/Polygon.");
        }
        return GeometryUtil.point(latitude, longitude);
    }

    private Coordinate parseCoordPair(JsonNode pair) {
        if (pair == null || !pair.isArray() || pair.size() < 2
                || !pair.get(0).isNumber() || !pair.get(1).isNumber()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Coordinates must be [longitude, latitude].");
        }
        double lon = pair.get(0).asDouble();
        double lat = pair.get(1).asDouble();
        if (!Double.isFinite(lat) || lat < -90.0 || lat > 90.0
                || !Double.isFinite(lon) || lon < -180.0 || lon > 180.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Coordinate out of WGS84 bounds.");
        }
        return new Coordinate(lon, lat);
    }

    private String normalizeColor(String color) {
        if (color == null || color.isBlank()) return "#22C5E8";
        String trimmed = color.trim();
        if (!HEX_COLOR.matcher(trimmed).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Color must be a #RRGGBB hex value.");
        }
        return trimmed.toUpperCase(Locale.ROOT);
    }

    public AnnotationDto toDto(Annotation a) {
        Geometry g = a.getGeometry();
        List<List<Double>> ringCoords = List.of();
        if (g instanceof Polygon poly) {
            ringCoords = Arrays.stream(poly.getExteriorRing().getCoordinates())
                    .map(c -> List.of(c.x, c.y))
                    .toList();
        }
        return new AnnotationDto(
                a.getId(),
                a.getSessionCode(),
                a.getText(),
                a.getColor(),
                g != null ? g.getGeometryType() : "Point",
                a.getLatitude(),
                a.getLongitude(),
                ringCoords,
                a.getCreatedAt(),
                a.getUpdatedAt()
        );
    }
}
