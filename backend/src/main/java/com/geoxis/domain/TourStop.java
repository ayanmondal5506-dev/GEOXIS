/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.locationtech.jts.geom.Point;

import java.util.UUID;

@Entity
@Table(name = "tour_stops")
public class TourStop extends AuditedEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "tour_id", nullable = false)
    private UUID tourId;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false, length = 180)
    private String name;

    @Column(nullable = false, length = 2000)
    private String narration;

    @JsonIgnore
    @Column(name = "geometry", nullable = false, columnDefinition = "geometry(Point,4326)")
    private Point geometry;

    @Column(name = "camera_heading", nullable = false)
    private double cameraHeading = 0.0;

    @Column(name = "camera_pitch", nullable = false)
    private double cameraPitch = -45.0;

    @Column(name = "camera_height", nullable = false)
    private double cameraHeight = 45000.0;

    public UUID getId() { return id; }
    public UUID getTourId() { return tourId; }
    public void setTourId(UUID tourId) { this.tourId = tourId; }
    public int getPosition() { return position; }
    public void setPosition(int position) { this.position = position; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getNarration() { return narration; }
    public void setNarration(String narration) { this.narration = narration; }
    public Point getGeometry() { return geometry; }
    public void setGeometry(Point geometry) { this.geometry = geometry; }
    public double getCameraHeading() { return cameraHeading; }
    public void setCameraHeading(double cameraHeading) { this.cameraHeading = cameraHeading; }
    public double getCameraPitch() { return cameraPitch; }
    public void setCameraPitch(double cameraPitch) { this.cameraPitch = cameraPitch; }
    public double getCameraHeight() { return cameraHeight; }
    public void setCameraHeight(double cameraHeight) { this.cameraHeight = cameraHeight; }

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
