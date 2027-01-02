/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

public interface AssistantUsageRepository extends JpaRepository<AssistantUsage, UUID> {
    Optional<AssistantUsage> findByUserIdAndUsageDate(UUID userId, LocalDate usageDate);

    @Modifying
    @Query("update AssistantUsage u set u.tokenCount = u.tokenCount + :delta, u.updatedAt = CURRENT_TIMESTAMP where u.userId = :userId and u.usageDate = :usageDate")
    int addTokens(@Param("userId") UUID userId, @Param("usageDate") LocalDate usageDate, @Param("delta") int delta);

    void deleteAllByUserId(UUID userId);
}
