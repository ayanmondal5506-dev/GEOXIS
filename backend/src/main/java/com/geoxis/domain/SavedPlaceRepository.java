/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SavedPlaceRepository extends JpaRepository<SavedPlace, UUID> {
    List<SavedPlace> findAllByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<SavedPlace> findByIdAndUserId(UUID id, UUID userId);
}
