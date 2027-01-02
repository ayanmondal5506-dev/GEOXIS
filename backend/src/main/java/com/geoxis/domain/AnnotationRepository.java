/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AnnotationRepository extends JpaRepository<Annotation, UUID> {
    List<Annotation> findAllByUserIdOrderByCreatedAtDesc(UUID userId);
    List<Annotation> findAllBySessionCodeOrderByCreatedAtAsc(String sessionCode);
    Optional<Annotation> findByIdAndUserId(UUID id, UUID userId);
    long countByUserId(UUID userId);
    void deleteAllByUserId(UUID userId);
}
