/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TourRepository extends JpaRepository<Tour, UUID> {
    List<Tour> findAllByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<Tour> findByIdAndUserId(UUID id, UUID userId);
    Optional<Tour> findBySlugAndIsPublicTrue(String slug);
    long countByUserId(UUID userId);
    void deleteAllByUserId(UUID userId);
}
