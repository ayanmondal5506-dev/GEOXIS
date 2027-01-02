/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TourStopRepository extends JpaRepository<TourStop, UUID> {
    List<TourStop> findAllByTourIdOrderByPositionAsc(UUID tourId);
    Optional<TourStop> findByIdAndTourId(UUID id, UUID tourId);
    long countByTourId(UUID tourId);
    void deleteAllByTourId(UUID tourId);
}
