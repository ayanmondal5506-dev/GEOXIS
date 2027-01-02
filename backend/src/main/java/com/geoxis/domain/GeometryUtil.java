/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;

/**
 * Builds WGS84 (SRID 4326) JTS geometries for Hibernate Spatial persistence.
 */
public final class GeometryUtil {

    public static final int SRID_WGS84 = 4326;
    public static final GeometryFactory WGS84_FACTORY =
            new GeometryFactory(new PrecisionModel(), SRID_WGS84);

    private GeometryUtil() {}

    public static Point point(double latitude, double longitude) {
        if (!Double.isFinite(latitude) || latitude < -90.0 || latitude > 90.0) {
            throw new IllegalArgumentException("Latitude must be between -90 and 90.");
        }
        if (!Double.isFinite(longitude) || longitude < -180.0 || longitude > 180.0) {
            throw new IllegalArgumentException("Longitude must be between -180 and 180.");
        }
        Point pt = WGS84_FACTORY.createPoint(new Coordinate(longitude, latitude));
        pt.setSRID(SRID_WGS84);
        return pt;
    }
}
