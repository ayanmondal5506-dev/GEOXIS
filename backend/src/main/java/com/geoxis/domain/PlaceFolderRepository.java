/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PlaceFolderRepository extends JpaRepository<PlaceFolder, UUID> {
    List<PlaceFolder> findAllByUserIdOrderByNameAsc(UUID userId);
    Optional<PlaceFolder> findByIdAndUserId(UUID id, UUID userId);
    boolean existsByUserIdAndNameIgnoreCase(UUID userId, String name);
    long countByUserId(UUID userId);
    void deleteAllByUserId(UUID userId);
}
