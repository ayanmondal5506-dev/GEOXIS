/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.domain.SavedPlace;
import com.geoxis.domain.SavedPlaceRepository;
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
@RequestMapping("/api/places")
public class PlaceController {

    public record CreatePlaceRequest(
            @NotBlank @Size(max = 255) String name,
            @DecimalMin("-90.0") @DecimalMax("90.0") double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") double longitude,
            @Size(max = 1000) String notes) {}

    private final SavedPlaceRepository repo;

    public PlaceController(SavedPlaceRepository repo) {
        this.repo = repo;
    }

    @GetMapping
    public List<SavedPlace> list(Authentication auth) {
        return repo.findAllByUserIdOrderByCreatedAtDesc(UUID.fromString(auth.getName()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SavedPlace create(Authentication auth, @Valid @RequestBody CreatePlaceRequest req) {
        SavedPlace place = new SavedPlace();
        place.setUserId(UUID.fromString(auth.getName()));
        place.setName(req.name().trim());
        place.setLatitude(req.latitude());
        place.setLongitude(req.longitude());
        place.setNotes(req.notes());
        return repo.save(place);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID id) {
        SavedPlace place = repo.findByIdAndUserId(id, UUID.fromString(auth.getName()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Place not found"));
        repo.delete(place);
    }
}
