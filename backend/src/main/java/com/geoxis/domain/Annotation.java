/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.locationtech.jts.geom.Geometry;

import java.util.UUID;

@Entity
@Table(name = "annotations")
public class Annotation extends AuditedEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "session_code", length = 64)
    private String sessionCode;

    @JsonIgnore
    @Column(name = "geometry", nullable = false, columnDefinition = "geometry(Geometry,4326)")
    private Geometry geometry;

    @Column(nullable = false, length = 2000)
    private String text;

    @Column(nullable = false, length = 24)
    private String color = "#22C5E8";

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getSessionCode() { return sessionCode; }
    public void setSessionCode(String sessionCode) { this.sessionCode = sessionCode; }
    public Geometry getGeometry() { return geometry; }
    public void setGeometry(Geometry geometry) { this.geometry = geometry; }
    public String getText() { return text; }
    public void setText(String text) { this.text = text; }
    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }

    @Transient
    public double getLatitude() {
        return geometry != null ? geometry.getCentroid().getY() : 0.0;
    }

    @Transient
    public double getLongitude() {
        return geometry != null ? geometry.getCentroid().getX() : 0.0;
    }

    public void setCoordinates(double latitude, double longitude) {
        this.geometry = GeometryUtil.point(latitude, longitude);
    }
}
