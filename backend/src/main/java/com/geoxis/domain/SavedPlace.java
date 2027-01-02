/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.locationtech.jts.geom.Point;

import java.util.UUID;

@Entity
@Table(name = "saved_places")
public class SavedPlace extends AuditedEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "folder_id")
    private UUID folderId;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(length = 2000)
    private String note;

    @JsonIgnore
    @Column(name = "geometry", nullable = false, columnDefinition = "geometry(Point,4326)")
    private Point geometry;

    @Column(nullable = false, length = 24)
    private String color = "#22C5E8";

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public UUID getFolderId() { return folderId; }
    public void setFolderId(UUID folderId) { this.folderId = folderId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public Point getGeometry() { return geometry; }
    public void setGeometry(Point geometry) { this.geometry = geometry; }
    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }

    @Transient
    public double getLatitude() {
        return geometry != null ? geometry.getY() : 0.0;
    }

    @Transient
    public double getLongitude() {
        return geometry != null ? geometry.getX() : 0.0;
    }

    public void setCoordinates(double latitude, double longitude) {
        this.geometry = GeometryUtil.point(latitude, longitude);
    }
}
