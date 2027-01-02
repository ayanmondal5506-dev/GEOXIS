/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.domain.Annotation;
import com.geoxis.domain.AnnotationRepository;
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
@RequestMapping("/api/annotations")
public class AnnotationController {

    public record CreateAnnotationRequest(
            @Size(max = 64) String sessionCode,
            @DecimalMin("-90.0") @DecimalMax("90.0") double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") double longitude,
            @NotBlank @Size(max = 180) String label,
            @Size(max = 1000) String description) {}

    private final AnnotationRepository repo;

    public AnnotationController(AnnotationRepository repo) {
        this.repo = repo;
    }

    @GetMapping
    public List<Annotation> list(
            Authentication auth,
            @RequestParam(required = false) String sessionCode) {
        UUID userId = UUID.fromString(auth.getName());
        if (sessionCode != null && !sessionCode.isBlank()) {
            String trimmed = sessionCode.trim();
            return repo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                    .filter(a -> trimmed.equals(a.getSessionCode()))
                    .toList();
        }
        return repo.findAllByUserIdOrderByCreatedAtDesc(userId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Annotation create(Authentication auth, @Valid @RequestBody CreateAnnotationRequest req) {
        Annotation a = new Annotation();
        a.setUserId(UUID.fromString(auth.getName()));
        a.setSessionCode(req.sessionCode());
        a.setCoordinates(req.latitude(), req.longitude());
        String text = req.description() != null && !req.description().isBlank()
                ? req.label().trim() + ": " + req.description().trim()
                : req.label().trim();
        a.setText(text);
        return repo.save(a);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID id) {
        Annotation a = repo.findByIdAndUserId(id, UUID.fromString(auth.getName()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annotation not found"));
        repo.delete(a);
    }
}
