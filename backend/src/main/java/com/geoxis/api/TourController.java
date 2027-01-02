/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.domain.Tour;
import com.geoxis.domain.TourRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/tours")
public class TourController {

    public record CreateTourRequest(
            @NotBlank @Size(max = 180) String title,
            @Size(max = 1000) String description,
            @NotBlank String waypointsJson) {}

    private final TourRepository repo;

    public TourController(TourRepository repo) {
        this.repo = repo;
    }

    @GetMapping
    public List<Tour> list(Authentication auth) {
        return repo.findAllByUserIdOrderByCreatedAtDesc(UUID.fromString(auth.getName()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Tour create(Authentication auth, @Valid @RequestBody CreateTourRequest req) {
        Tour tour = new Tour();
        tour.setUserId(UUID.fromString(auth.getName()));
        tour.setTitle(req.title().trim());
        tour.setDescription(req.description());
        tour.setSlug(UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        return repo.save(tour);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID id) {
        Tour tour = repo.findByIdAndUserId(id, UUID.fromString(auth.getName()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour not found"));
        repo.delete(tour);
    }
}
