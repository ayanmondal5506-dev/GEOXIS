/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.geoxis.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Generates GDPR-compliant portable JSON archives of a user's GEOXIS data.
 */
@Service
public class PrivacyExportService {

    private final UserAccountRepository userRepo;
    private final PlaceFolderRepository folderRepo;
    private final SavedPlaceRepository placeRepo;
    private final TourRepository tourRepo;
    private final TourStopRepository tourStopRepo;
    private final AnnotationRepository annotationRepo;
    private final AssistantUsageRepository usageRepo;
    private final SavedPlaceService savedPlaceService;
    private final TourService tourService;
    private final AnnotationService annotationService;

    public PrivacyExportService(
            UserAccountRepository userRepo,
            PlaceFolderRepository folderRepo,
            SavedPlaceRepository placeRepo,
            TourRepository tourRepo,
            TourStopRepository tourStopRepo,
            AnnotationRepository annotationRepo,
            AssistantUsageRepository usageRepo,
            SavedPlaceService savedPlaceService,
            TourService tourService,
            AnnotationService annotationService) {
        this.userRepo = userRepo;
        this.folderRepo = folderRepo;
        this.placeRepo = placeRepo;
        this.tourRepo = tourRepo;
        this.tourStopRepo = tourStopRepo;
        this.annotationRepo = annotationRepo;
        this.usageRepo = usageRepo;
        this.savedPlaceService = savedPlaceService;
        this.tourService = tourService;
        this.annotationService = annotationService;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> exportUserData(UUID userId) {
        UserAccount user = userRepo.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));

        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("id", user.getId());
        profile.put("email", user.getEmail());
        profile.put("displayName", user.getDisplayName());
        profile.put("emailVerified", user.isEmailVerified());
        profile.put("emailVerifiedAt", user.getEmailVerifiedAt());
        profile.put("avatarColor", user.getAvatarColor());
        profile.put("consentAcceptedAt", user.getConsentAcceptedAt());
        profile.put("createdAt", user.getCreatedAt());
        profile.put("updatedAt", user.getUpdatedAt());

        List<Map<String, Object>> folders = folderRepo.findAllByUserIdOrderByNameAsc(userId).stream()
                .map(f -> Map.<String, Object>of(
                        "id", f.getId(),
                        "name", f.getName(),
                        "color", f.getColor(),
                        "createdAt", f.getCreatedAt(),
                        "updatedAt", f.getUpdatedAt()
                ))
                .toList();

        var savedPlaces = placeRepo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(savedPlaceService::toPlaceDto)
                .toList();

        var tours = tourRepo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(t -> tourService.toTourDto(t, tourStopRepo.findAllByTourIdOrderByPositionAsc(t.getId())))
                .toList();

        var annotations = annotationRepo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(annotationService::toDto)
                .toList();

        var usage = usageRepo.findAll().stream()
                .filter(u -> userId.equals(u.getUserId()))
                .map(u -> Map.<String, Object>of(
                        "date", u.getUsageDate(),
                        "tokenCount", u.getTokenCount()
                ))
                .toList();

        Map<String, Object> archive = new LinkedHashMap<>();
        archive.put("exportedAt", Instant.now().toString());
        archive.put("privacyNote", "AI assistant prompt/response message content is never stored by GEOXIS.");
        archive.put("profile", profile);
        archive.put("folders", folders);
        archive.put("savedPlaces", savedPlaces);
        archive.put("tours", tours);
        archive.put("annotations", annotations);
        archive.put("assistantDailyTokenUsage", usage);
        return archive;
    }
}
