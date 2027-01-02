/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SavedPlaceRepository extends JpaRepository<SavedPlace, UUID> {

    List<SavedPlace> findAllByUserIdOrderByCreatedAtDesc(UUID userId);

    Page<SavedPlace> findAllByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);

    Page<SavedPlace> findAllByUserIdAndFolderIdOrderByCreatedAtDesc(UUID userId, UUID folderId, Pageable pageable);

    Optional<SavedPlace> findByIdAndUserId(UUID id, UUID userId);

    long countByUserId(UUID userId);

    @Modifying
    @Query("update SavedPlace s set s.folderId = null where s.userId = :userId and s.folderId = :folderId")
    int clearFolder(@Param("userId") UUID userId, @Param("folderId") UUID folderId);

    void deleteAllByUserId(UUID userId);

    @Query(value = """
            SELECT * FROM saved_places sp
            WHERE sp.user_id = :userId
              AND ST_DWithin(
                  sp.geometry::geography,
                  ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                  :radiusMeters
              )
            ORDER BY ST_Distance(
                sp.geometry::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
            ) ASC
            LIMIT :maxRows
            """, nativeQuery = true)
    List<SavedPlace> findNearby(
            @Param("userId") UUID userId,
            @Param("lat") double lat,
            @Param("lon") double lon,
            @Param("radiusMeters") double radiusMeters,
            @Param("maxRows") int maxRows);

    @Query(value = """
            SELECT * FROM saved_places sp
            WHERE sp.user_id = :userId
              AND sp.geometry && ST_MakeEnvelope(:minLon, :minLat, :maxLon, :maxLat, 4326)
            ORDER BY sp.created_at DESC
            LIMIT :maxRows
            """, nativeQuery = true)
    List<SavedPlace> findInBbox(
            @Param("userId") UUID userId,
            @Param("minLon") double minLon,
            @Param("minLat") double minLat,
            @Param("maxLon") double maxLon,
            @Param("maxLat") double maxLat,
            @Param("maxRows") int maxRows);
}
