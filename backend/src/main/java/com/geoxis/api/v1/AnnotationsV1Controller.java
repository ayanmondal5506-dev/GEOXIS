/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api.v1;

import com.fasterxml.jackson.databind.JsonNode;
import com.geoxis.service.AnnotationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/annotations")
public class AnnotationsV1Controller {

    public record CreateAnnotationRequest(
            @NotBlank @Size(min = 1, max = 2000) String text,
            @Size(max = 24) String color,
            @Size(max = 64) String sessionCode,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            JsonNode geometry) {}

    public record UpdateAnnotationRequest(
            @Size(min = 1, max = 2000) String text,
            @Size(max = 24) String color,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            JsonNode geometry) {}

    private final AnnotationService service;

    public AnnotationsV1Controller(AnnotationService service) {
        this.service = service;
    }

    @GetMapping
    public List<AnnotationService.AnnotationDto> list(Authentication auth) {
        return service.listOwn(UUID.fromString(auth.getName()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AnnotationService.AnnotationDto create(
            Authentication auth,
            @Valid @RequestBody CreateAnnotationRequest req) {
        return service.create(
                UUID.fromString(auth.getName()),
                req.text(),
                req.color(),
                req.sessionCode(),
                req.latitude(),
                req.longitude(),
                req.geometry()
        );
    }

    @RequestMapping(value = "/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public AnnotationService.AnnotationDto update(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateAnnotationRequest req) {
        return service.update(
                UUID.fromString(auth.getName()),
                id,
                req.text(),
                req.color(),
                req.latitude(),
                req.longitude(),
                req.geometry()
        );
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID id) {
        service.delete(UUID.fromString(auth.getName()), id);
    }
}
