/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.geoxis.service.TourService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class ToursV1Controller {

    public record CreateTourRequest(
            @NotBlank @Size(min = 1, max = 180) String title,
            @Size(max = 2000) String description,
            Boolean isPublic) {}

    public record UpdateTourRequest(
            @Size(min = 1, max = 180) String title,
            @Size(max = 2000) String description,
            Boolean isPublic) {}

    public record PublishRequest(boolean isPublic) {}

    public record CreateStopRequest(
            @NotBlank @Size(min = 1, max = 180) String name,
            @NotBlank @Size(min = 1, max = 2000) String narration,
            @DecimalMin("-90.0") @DecimalMax("90.0") double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") double longitude,
            @DecimalMin("0.0") @DecimalMax("360.0") Double cameraHeading,
            @DecimalMin("-90.0") @DecimalMax("-5.0") Double cameraPitch,
            @DecimalMin("50.0") @DecimalMax("30000000.0") Double cameraHeight) {}

    public record UpdateStopRequest(
            @Size(min = 1, max = 180) String name,
            @Size(min = 1, max = 2000) String narration,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            @DecimalMin("0.0") @DecimalMax("360.0") Double cameraHeading,
            @DecimalMin("-90.0") @DecimalMax("-5.0") Double cameraPitch,
            @DecimalMin("50.0") @DecimalMax("30000000.0") Double cameraHeight) {}

    public record ReorderStopsRequest(@NotEmpty List<UUID> orderedStopIds) {}

    private final TourService tourService;

    public ToursV1Controller(TourService tourService) {
        this.tourService = tourService;
    }

    @GetMapping("/tours")
    public List<TourService.TourDto> list(Authentication auth) {
        return tourService.listTours(UUID.fromString(auth.getName()));
    }

    @PostMapping("/tours")
    @ResponseStatus(HttpStatus.CREATED)
    public TourService.TourDto create(
            Authentication auth,
            @Valid @RequestBody CreateTourRequest req) {
        return tourService.createTour(
                UUID.fromString(auth.getName()),
                req.title(),
                req.description(),
                Boolean.TRUE.equals(req.isPublic())
        );
    }

    @GetMapping("/tours/{id}")
    public TourService.TourDto getOne(Authentication auth, @PathVariable UUID id) {
        return tourService.getTour(UUID.fromString(auth.getName()), id);
    }

    @RequestMapping(value = "/tours/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public TourService.TourDto update(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateTourRequest req) {
        return tourService.updateTour(
                UUID.fromString(auth.getName()),
                id,
                req.title(),
                req.description(),
                req.isPublic()
        );
    }

    @PatchMapping("/tours/{id}/publish")
    public TourService.TourDto publish(
            Authentication auth,
            @PathVariable UUID id,
            @RequestBody PublishRequest req) {
        return tourService.setPublished(UUID.fromString(auth.getName()), id, req.isPublic());
    }

    @DeleteMapping("/tours/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID id) {
        tourService.deleteTour(UUID.fromString(auth.getName()), id);
    }

    @PostMapping("/tours/{id}/stops")
    @ResponseStatus(HttpStatus.CREATED)
    public TourService.TourDto addStop(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody CreateStopRequest req) {
        return tourService.addStop(
                UUID.fromString(auth.getName()),
                id,
                req.name(),
                req.narration(),
                req.latitude(),
                req.longitude(),
                req.cameraHeading(),
                req.cameraPitch(),
                req.cameraHeight()
        );
    }

    @RequestMapping(value = "/tours/{id}/stops/{stopId}", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public TourService.TourDto updateStop(
            Authentication auth,
            @PathVariable UUID id,
            @PathVariable UUID stopId,
            @Valid @RequestBody UpdateStopRequest req) {
        return tourService.updateStop(
                UUID.fromString(auth.getName()),
                id,
                stopId,
                req.name(),
                req.narration(),
                req.latitude(),
                req.longitude(),
                req.cameraHeading(),
                req.cameraPitch(),
                req.cameraHeight()
        );
    }

    @PutMapping("/tours/{id}/stops/reorder")
    public TourService.TourDto reorderStops(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody ReorderStopsRequest req) {
        return tourService.reorderStops(UUID.fromString(auth.getName()), id, req.orderedStopIds());
    }

    @DeleteMapping("/tours/{id}/stops/{stopId}")
    public TourService.TourDto deleteStop(
            Authentication auth,
            @PathVariable UUID id,
            @PathVariable UUID stopId) {
        return tourService.deleteStop(UUID.fromString(auth.getName()), id, stopId);
    }

    /**
     * Public read-only shared tour lookup (no authentication required).
     */
    @GetMapping("/public/tours/{slug}")
    public TourService.PublicTourDto getPublicTour(@PathVariable String slug) {
        return tourService.getPublicTourBySlug(slug);
    }
}
