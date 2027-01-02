/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.geoxis.domain.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

@Service
public class TourService {

    public record TourStopDto(
            UUID id,
            UUID tourId,
            int position,
            String name,
            String narration,
            double latitude,
            double longitude,
            double cameraHeading,
            double cameraPitch,
            double cameraHeight,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record TourDto(
            UUID id,
            String title,
            String description,
            boolean isPublic,
            String slug,
            List<TourStopDto> stops,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record PublicTourDto(
            String title,
            String description,
            String slug,
            List<TourStopDto> stops,
            Instant createdAt,
            Instant updatedAt
    ) {}

    private static final String SLUG_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
    private final SecureRandom random = new SecureRandom();

    private final TourRepository tourRepo;
    private final TourStopRepository stopRepo;
    private final int maxToursPerUser;
    private final int maxStopsPerTour;

    public TourService(
            TourRepository tourRepo,
            TourStopRepository stopRepo,
            @Value("${geoxis.limits.max-tours-per-user:50}") int maxToursPerUser,
            @Value("${geoxis.limits.max-tour-stops:30}") int maxStopsPerTour) {
        this.tourRepo = tourRepo;
        this.stopRepo = stopRepo;
        this.maxToursPerUser = maxToursPerUser;
        this.maxStopsPerTour = maxStopsPerTour;
    }

    @Transactional(readOnly = true)
    public List<TourDto> listTours(UUID userId) {
        return tourRepo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(t -> toTourDto(t, stopRepo.findAllByTourIdOrderByPositionAsc(t.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public TourDto getTour(UUID userId, UUID tourId) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        return toTourDto(tour, stopRepo.findAllByTourIdOrderByPositionAsc(tour.getId()));
    }

    @Transactional(readOnly = true)
    public PublicTourDto getPublicTourBySlug(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Public tour not found.");
        }
        Tour tour = tourRepo.findBySlugAndIsPublicTrue(slug.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Public tour not found."));
        List<TourStopDto> stops = stopRepo.findAllByTourIdOrderByPositionAsc(tour.getId()).stream()
                .map(this::toStopDto)
                .toList();
        return new PublicTourDto(
                tour.getTitle(),
                tour.getDescription(),
                tour.getSlug(),
                stops,
                tour.getCreatedAt(),
                tour.getUpdatedAt()
        );
    }

    @Transactional
    public TourDto createTour(UUID userId, String title, String description, boolean isPublic) {
        if (tourRepo.countByUserId(userId) >= maxToursPerUser) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Tours limit (" + maxToursPerUser + ") reached."
            );
        }
        Tour tour = new Tour();
        tour.setUserId(userId);
        tour.setTitle(title.trim());
        tour.setDescription(description != null ? description.trim() : null);
        tour.setPublic(isPublic);
        tour.setSlug(generateSlug(title));
        Tour saved = tourRepo.save(tour);
        return toTourDto(saved, List.of());
    }

    @Transactional
    public TourDto updateTour(UUID userId, UUID tourId, String title, String description, Boolean isPublic) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        if (title != null && !title.isBlank()) {
            tour.setTitle(title.trim());
        }
        if (description != null) {
            tour.setDescription(description.trim());
        }
        if (isPublic != null) {
            tour.setPublic(isPublic);
        }
        Tour saved = tourRepo.save(tour);
        return toTourDto(saved, stopRepo.findAllByTourIdOrderByPositionAsc(saved.getId()));
    }

    @Transactional
    public TourDto setPublished(UUID userId, UUID tourId, boolean isPublic) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        tour.setPublic(isPublic);
        if (tour.getSlug() == null || tour.getSlug().isBlank()) {
            tour.setSlug(generateSlug(tour.getTitle()));
        }
        Tour saved = tourRepo.save(tour);
        return toTourDto(saved, stopRepo.findAllByTourIdOrderByPositionAsc(saved.getId()));
    }

    @Transactional
    public void deleteTour(UUID userId, UUID tourId) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        stopRepo.deleteAllByTourId(tour.getId());
        tourRepo.delete(tour);
    }

    @Transactional
    public TourDto addStop(
            UUID userId,
            UUID tourId,
            String name,
            String narration,
            double latitude,
            double longitude,
            Double cameraHeading,
            Double cameraPitch,
            Double cameraHeight) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        if (stopRepo.countByTourId(tourId) >= maxStopsPerTour) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Maximum tour stops (" + maxStopsPerTour + ") reached."
            );
        }
        validateStopCamera(latitude, longitude, cameraHeading, cameraPitch, cameraHeight);

        List<TourStop> existing = stopRepo.findAllByTourIdOrderByPositionAsc(tourId);
        TourStop stop = new TourStop();
        stop.setTourId(tourId);
        stop.setPosition(existing.size());
        stop.setName(name.trim());
        stop.setNarration(narration.trim());
        stop.setCoordinates(latitude, longitude);
        stop.setCameraHeading(cameraHeading != null ? cameraHeading : 0.0);
        stop.setCameraPitch(cameraPitch != null ? cameraPitch : -45.0);
        stop.setCameraHeight(cameraHeight != null ? cameraHeight : 45_000.0);
        stopRepo.save(stop);

        return toTourDto(tour, stopRepo.findAllByTourIdOrderByPositionAsc(tourId));
    }

    @Transactional
    public TourDto updateStop(
            UUID userId,
            UUID tourId,
            UUID stopId,
            String name,
            String narration,
            Double latitude,
            Double longitude,
            Double cameraHeading,
            Double cameraPitch,
            Double cameraHeight) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        TourStop stop = stopRepo.findByIdAndTourId(stopId, tourId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour stop not found."));

        double lat = latitude != null ? latitude : stop.getLatitude();
        double lon = longitude != null ? longitude : stop.getLongitude();
        double heading = cameraHeading != null ? cameraHeading : stop.getCameraHeading();
        double pitch = cameraPitch != null ? cameraPitch : stop.getCameraPitch();
        double height = cameraHeight != null ? cameraHeight : stop.getCameraHeight();
        validateStopCamera(lat, lon, heading, pitch, height);

        if (name != null && !name.isBlank()) {
            stop.setName(name.trim());
        }
        if (narration != null && !narration.isBlank()) {
            stop.setNarration(narration.trim());
        }
        stop.setCoordinates(lat, lon);
        stop.setCameraHeading(heading);
        stop.setCameraPitch(pitch);
        stop.setCameraHeight(height);
        stopRepo.save(stop);

        return toTourDto(tour, stopRepo.findAllByTourIdOrderByPositionAsc(tourId));
    }

    @Transactional
    public TourDto reorderStops(UUID userId, UUID tourId, List<UUID> orderedStopIds) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        List<TourStop> existing = stopRepo.findAllByTourIdOrderByPositionAsc(tourId);
        if (orderedStopIds == null || orderedStopIds.size() != existing.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "orderedStopIds must match all stops in tour.");
        }
        Map<UUID, TourStop> byId = new HashMap<>();
        for (TourStop s : existing) {
            byId.put(s.getId(), s);
        }
        Set<UUID> seen = new HashSet<>();
        for (int pos = 0; pos < orderedStopIds.size(); pos++) {
            UUID sid = orderedStopIds.get(pos);
            TourStop stop = byId.get(sid);
            if (stop == null || !seen.add(sid)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid stop ID sequence.");
            }
            stop.setPosition(pos);
        }
        stopRepo.saveAll(existing);
        return toTourDto(tour, stopRepo.findAllByTourIdOrderByPositionAsc(tourId));
    }

    @Transactional
    public TourDto deleteStop(UUID userId, UUID tourId, UUID stopId) {
        Tour tour = tourRepo.findByIdAndUserId(tourId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found."));
        TourStop target = stopRepo.findByIdAndTourId(stopId, tourId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour stop not found."));
        stopRepo.delete(target);

        List<TourStop> remaining = stopRepo.findAllByTourIdOrderByPositionAsc(tourId);
        for (int i = 0; i < remaining.size(); i++) {
            remaining.get(i).setPosition(i);
        }
        stopRepo.saveAll(remaining);
        return toTourDto(tour, remaining);
    }

    private void validateStopCamera(
            double lat,
            double lon,
            Double heading,
            Double pitch,
            Double height) {
        if (!Double.isFinite(lat) || lat < -90.0 || lat > 90.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Stop latitude must be between -90 and 90.");
        }
        if (!Double.isFinite(lon) || lon < -180.0 || lon > 180.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Stop longitude must be between -180 and 180.");
        }
        if (heading != null && (!Double.isFinite(heading) || heading < 0.0 || heading > 360.0)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Camera heading must be between 0 and 360.");
        }
        if (pitch != null && (!Double.isFinite(pitch) || pitch < -90.0 || pitch > -5.0)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Camera pitch must be between -90 and -5.");
        }
        if (height != null && (!Double.isFinite(height) || height < 50.0 || height > 30_000_000.0)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Camera height out of valid range.");
        }
    }

    private String generateSlug(String title) {
        String base = title == null
                ? "tour"
                : title.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("(^-|-$)", "");
        if (base.isBlank()) base = "tour";
        if (base.length() > 36) base = base.substring(0, 36);
        StringBuilder suffix = new StringBuilder(6);
        for (int i = 0; i < 6; i++) {
            suffix.append(SLUG_CHARS.charAt(random.nextInt(SLUG_CHARS.length())));
        }
        return base + "-" + suffix;
    }

    public TourDto toTourDto(Tour tour, List<TourStop> stops) {
        return new TourDto(
                tour.getId(),
                tour.getTitle(),
                tour.getDescription(),
                tour.isPublic(),
                tour.getSlug(),
                stops.stream().map(this::toStopDto).toList(),
                tour.getCreatedAt(),
                tour.getUpdatedAt()
        );
    }

    private TourStopDto toStopDto(TourStop s) {
        return new TourStopDto(
                s.getId(),
                s.getTourId(),
                s.getPosition(),
                s.getName(),
                s.getNarration(),
                s.getLatitude(),
                s.getLongitude(),
                s.getCameraHeading(),
                s.getCameraPitch(),
                s.getCameraHeight(),
                s.getCreatedAt(),
                s.getUpdatedAt()
        );
    }
}
