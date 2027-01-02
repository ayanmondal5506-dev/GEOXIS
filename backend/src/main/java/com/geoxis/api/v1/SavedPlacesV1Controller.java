/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.geoxis.service.SavedPlaceService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class SavedPlacesV1Controller {

    public record FolderRequest(
            @NotBlank @Size(min = 1, max = 120) String name,
            @Size(max = 24) String color) {}

    public record FolderPatchRequest(
            @Size(min = 1, max = 120) String name,
            @Size(max = 24) String color) {}

    public record CreatePlaceRequest(
            @NotBlank @Size(min = 1, max = 255) String name,
            @Size(max = 2000) String note,
            @DecimalMin("-90.0") @DecimalMax("90.0") double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") double longitude,
            UUID folderId,
            @Size(max = 24) String color) {}

    public record UpdatePlaceRequest(
            @Size(min = 1, max = 255) String name,
            @Size(max = 2000) String note,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            UUID folderId,
            Boolean clearFolder,
            @Size(max = 24) String color) {}

    private final SavedPlaceService service;

    public SavedPlacesV1Controller(SavedPlaceService service) {
        this.service = service;
    }

    // ---- Folders ----

    @GetMapping("/folders")
    public List<SavedPlaceService.FolderDto> listFolders(Authentication auth) {
        return service.listFolders(UUID.fromString(auth.getName()));
    }

    @PostMapping("/folders")
    @ResponseStatus(HttpStatus.CREATED)
    public SavedPlaceService.FolderDto createFolder(
            Authentication auth,
            @Valid @RequestBody FolderRequest req) {
        return service.createFolder(UUID.fromString(auth.getName()), req.name(), req.color());
    }

    @RequestMapping(value = "/folders/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public SavedPlaceService.FolderDto updateFolder(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody FolderPatchRequest req) {
        return service.updateFolder(UUID.fromString(auth.getName()), id, req.name(), req.color());
    }

    @DeleteMapping("/folders/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteFolder(Authentication auth, @PathVariable UUID id) {
        service.deleteFolder(UUID.fromString(auth.getName()), id);
    }

    // ---- Saved Places ----

    @GetMapping("/saved-places")
    public SavedPlaceService.PagedPlacesDto listPlaces(
            Authentication auth,
            @RequestParam(required = false) UUID folderId,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return service.listPlaces(UUID.fromString(auth.getName()), folderId, q, page, size);
    }

    @GetMapping("/saved-places/nearby")
    public List<SavedPlaceService.SavedPlaceDto> nearbyPlaces(
            Authentication auth,
            @RequestParam double lat,
            @RequestParam double lon,
            @RequestParam(name = "radius_km", defaultValue = "25") double radiusKm) {
        return service.findNearby(UUID.fromString(auth.getName()), lat, lon, radiusKm);
    }

    @GetMapping("/saved-places/bbox")
    public List<SavedPlaceService.SavedPlaceDto> bboxPlaces(
            Authentication auth,
            @RequestParam(required = false) String bbox,
            @RequestParam(required = false) Double minLon,
            @RequestParam(required = false) Double minLat,
            @RequestParam(required = false) Double maxLon,
            @RequestParam(required = false) Double maxLat) {
        double oMin, aMin, oMax, aMax;
        if (bbox != null && !bbox.isBlank()) {
            String[] parts = bbox.split(",");
            if (parts.length != 4) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "bbox must be minLon,minLat,maxLon,maxLat");
            }
            try {
                oMin = Double.parseDouble(parts[0].trim());
                aMin = Double.parseDouble(parts[1].trim());
                oMax = Double.parseDouble(parts[2].trim());
                aMax = Double.parseDouble(parts[3].trim());
            } catch (NumberFormatException ex) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid numeric coordinate in bbox.");
            }
        } else if (minLon != null && minLat != null && maxLon != null && maxLat != null) {
            oMin = minLon;
            aMin = minLat;
            oMax = maxLon;
            aMax = maxLat;
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Provide bbox or minLon/minLat/maxLon/maxLat.");
        }
        return service.findInBbox(UUID.fromString(auth.getName()), oMin, aMin, oMax, aMax);
    }

    @GetMapping("/saved-places/{id}")
    public SavedPlaceService.SavedPlaceDto getPlace(Authentication auth, @PathVariable UUID id) {
        return service.getPlace(UUID.fromString(auth.getName()), id);
    }

    @PostMapping("/saved-places")
    @ResponseStatus(HttpStatus.CREATED)
    public SavedPlaceService.SavedPlaceDto createPlace(
            Authentication auth,
            @Valid @RequestBody CreatePlaceRequest req) {
        return service.createPlace(
                UUID.fromString(auth.getName()),
                req.name(),
                req.note(),
                req.latitude(),
                req.longitude(),
                req.folderId(),
                req.color()
        );
    }

    @RequestMapping(value = "/saved-places/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public SavedPlaceService.SavedPlaceDto updatePlace(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody UpdatePlaceRequest req) {
        return service.updatePlace(
                UUID.fromString(auth.getName()),
                id,
                req.name(),
                req.note(),
                req.latitude(),
                req.longitude(),
                req.folderId(),
                Boolean.TRUE.equals(req.clearFolder()),
                req.color()
        );
    }

    @DeleteMapping("/saved-places/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePlace(Authentication auth, @PathVariable UUID id) {
        service.deletePlace(UUID.fromString(auth.getName()), id);
    }
}
