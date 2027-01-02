/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.geoxis.domain.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class SavedPlaceService {

    private static final Pattern HEX_COLOR = Pattern.compile("^#[0-9A-Fa-f]{6}$");

    public record FolderDto(
            UUID id,
            String name,
            String color,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record SavedPlaceDto(
            UUID id,
            UUID folderId,
            String name,
            String note,
            double latitude,
            double longitude,
            String color,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record PagedPlacesDto(
            List<SavedPlaceDto> content,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {}

    private final SavedPlaceRepository placeRepo;
    private final PlaceFolderRepository folderRepo;
    private final int maxPlacesPerUser;

    public SavedPlaceService(
            SavedPlaceRepository placeRepo,
            PlaceFolderRepository folderRepo,
            @Value("${geoxis.limits.max-saved-places-per-user:500}") int maxPlacesPerUser) {
        this.placeRepo = placeRepo;
        this.folderRepo = folderRepo;
        this.maxPlacesPerUser = maxPlacesPerUser;
    }

    @Transactional(readOnly = true)
    public List<FolderDto> listFolders(UUID userId) {
        return folderRepo.findAllByUserIdOrderByNameAsc(userId).stream()
                .map(this::toFolderDto)
                .toList();
    }

    @Transactional
    public FolderDto createFolder(UUID userId, String name, String color) {
        if (folderRepo.countByUserId(userId) >= 50) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Folder limit (50) reached.");
        }
        String trimmed = name.trim();
        if (folderRepo.existsByUserIdAndNameIgnoreCase(userId, trimmed)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Folder name already exists.");
        }
        PlaceFolder f = new PlaceFolder();
        f.setUserId(userId);
        f.setName(trimmed);
        f.setColor(normalizeColor(color));
        return toFolderDto(folderRepo.save(f));
    }

    @Transactional
    public FolderDto updateFolder(UUID userId, UUID folderId, String name, String color) {
        PlaceFolder f = folderRepo.findByIdAndUserId(folderId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Folder not found."));
        if (name != null && !name.isBlank()) {
            String trimmed = name.trim();
            if (!trimmed.equalsIgnoreCase(f.getName()) && folderRepo.existsByUserIdAndNameIgnoreCase(userId, trimmed)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Folder name already exists.");
            }
            f.setName(trimmed);
        }
        if (color != null && !color.isBlank()) {
            f.setColor(normalizeColor(color));
        }
        return toFolderDto(folderRepo.save(f));
    }

    @Transactional
    public void deleteFolder(UUID userId, UUID folderId) {
        PlaceFolder f = folderRepo.findByIdAndUserId(folderId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Folder not found."));
        placeRepo.clearFolder(userId, folderId);
        folderRepo.delete(f);
    }

    @Transactional(readOnly = true)
    public PagedPlacesDto listPlaces(UUID userId, UUID folderId, String search, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(100, size));

        if (search != null && !search.isBlank()) {
            String q = search.trim().toLowerCase(Locale.ROOT);
            List<SavedPlaceDto> filtered = placeRepo.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                    .filter(p -> folderId == null || folderId.equals(p.getFolderId()))
                    .filter(p -> p.getName().toLowerCase(Locale.ROOT).contains(q)
                            || (p.getNote() != null && p.getNote().toLowerCase(Locale.ROOT).contains(q)))
                    .map(this::toPlaceDto)
                    .toList();
            int from = Math.min(filtered.size(), safePage * safeSize);
            int to = Math.min(filtered.size(), from + safeSize);
            int pages = Math.max(1, (int) Math.ceil((double) filtered.size() / safeSize));
            return new PagedPlacesDto(filtered.subList(from, to), safePage, safeSize, filtered.size(), pages);
        }

        Page<SavedPlace> paged = folderId != null
                ? placeRepo.findAllByUserIdAndFolderIdOrderByCreatedAtDesc(userId, folderId, PageRequest.of(safePage, safeSize))
                : placeRepo.findAllByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(safePage, safeSize));
        return new PagedPlacesDto(
                paged.getContent().stream().map(this::toPlaceDto).toList(),
                paged.getNumber(),
                paged.getSize(),
                paged.getTotalElements(),
                paged.getTotalPages()
        );
    }

    @Transactional(readOnly = true)
    public List<SavedPlaceDto> findNearby(UUID userId, double lat, double lon, double radiusKm) {
        validateCoords(lat, lon);
        if (!Double.isFinite(radiusKm) || radiusKm < 0.05 || radiusKm > 20_050.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "radius_km must be between 0.05 and 20050.");
        }
        return placeRepo.findNearby(userId, lat, lon, radiusKm * 1000.0, 100).stream()
                .map(this::toPlaceDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<SavedPlaceDto> findInBbox(UUID userId, double minLon, double minLat, double maxLon, double maxLat) {
        validateCoords(minLat, minLon);
        validateCoords(maxLat, maxLon);
        if (minLon >= maxLon || minLat >= maxLat) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid bounding box coordinates.");
        }
        return placeRepo.findInBbox(userId, minLon, minLat, maxLon, maxLat, 200).stream()
                .map(this::toPlaceDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public SavedPlaceDto getPlace(UUID userId, UUID placeId) {
        SavedPlace place = placeRepo.findByIdAndUserId(placeId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved place not found."));
        return toPlaceDto(place);
    }

    @Transactional
    public SavedPlaceDto createPlace(
            UUID userId,
            String name,
            String note,
            double latitude,
            double longitude,
            UUID folderId,
            String color) {
        if (placeRepo.countByUserId(userId) >= maxPlacesPerUser) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Saved places limit (" + maxPlacesPerUser + ") reached."
            );
        }
        validateCoords(latitude, longitude);
        if (folderId != null && folderRepo.findByIdAndUserId(folderId, userId).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Target folder not found.");
        }

        SavedPlace place = new SavedPlace();
        place.setUserId(userId);
        place.setFolderId(folderId);
        place.setName(name.trim());
        place.setNote(note != null ? note.trim() : null);
        place.setCoordinates(latitude, longitude);
        place.setColor(normalizeColor(color));
        return toPlaceDto(placeRepo.save(place));
    }

    @Transactional
    public SavedPlaceDto updatePlace(
            UUID userId,
            UUID placeId,
            String name,
            String note,
            Double latitude,
            Double longitude,
            UUID folderId,
            boolean clearFolder,
            String color) {
        SavedPlace place = placeRepo.findByIdAndUserId(placeId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved place not found."));

        if (name != null && !name.isBlank()) {
            place.setName(name.trim());
        }
        if (note != null) {
            place.setNote(note.trim());
        }
        if (latitude != null || longitude != null) {
            double lat = latitude != null ? latitude : place.getLatitude();
            double lon = longitude != null ? longitude : place.getLongitude();
            validateCoords(lat, lon);
            place.setCoordinates(lat, lon);
        }
        if (clearFolder) {
            place.setFolderId(null);
        } else if (folderId != null) {
            if (folderRepo.findByIdAndUserId(folderId, userId).isEmpty()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Target folder not found.");
            }
            place.setFolderId(folderId);
        }
        if (color != null && !color.isBlank()) {
            place.setColor(normalizeColor(color));
        }
        return toPlaceDto(placeRepo.save(place));
    }

    @Transactional
    public void deletePlace(UUID userId, UUID placeId) {
        SavedPlace place = placeRepo.findByIdAndUserId(placeId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved place not found."));
        placeRepo.delete(place);
    }

    private void validateCoords(double lat, double lon) {
        if (!Double.isFinite(lat) || lat < -90.0 || lat > 90.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Latitude must be between -90 and 90.");
        }
        if (!Double.isFinite(lon) || lon < -180.0 || lon > 180.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Longitude must be between -180 and 180.");
        }
    }

    private String normalizeColor(String color) {
        if (color == null || color.isBlank()) return "#22C5E8";
        String trimmed = color.trim();
        if (!HEX_COLOR.matcher(trimmed).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Color must be a #RRGGBB hex value.");
        }
        return trimmed.toUpperCase(Locale.ROOT);
    }

    private FolderDto toFolderDto(PlaceFolder f) {
        return new FolderDto(f.getId(), f.getName(), f.getColor(), f.getCreatedAt(), f.getUpdatedAt());
    }

    public SavedPlaceDto toPlaceDto(SavedPlace p) {
        return new SavedPlaceDto(
                p.getId(),
                p.getFolderId(),
                p.getName(),
                p.getNote(),
                p.getLatitude(),
                p.getLongitude(),
                p.getColor(),
                p.getCreatedAt(),
                p.getUpdatedAt()
        );
    }
}
