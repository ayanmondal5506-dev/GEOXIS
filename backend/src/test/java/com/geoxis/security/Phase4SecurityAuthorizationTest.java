/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.geoxis.api.AuthController;
import com.geoxis.api.GlobalExceptionHandler;
import com.geoxis.api.v1.AnnotationsV1Controller;
import com.geoxis.api.v1.PrivacyController;
import com.geoxis.api.v1.SavedPlacesV1Controller;
import com.geoxis.api.v1.ToursV1Controller;
import com.geoxis.domain.*;
import com.geoxis.service.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class Phase4SecurityAuthorizationTest {

    private static final String TEST_SECRET =
            "geoxis-test-only-jwt-secret-must-be-at-least-32-characters-long-1234";

    @Mock
    private SavedPlaceRepository placeRepo;
    @Mock
    private PlaceFolderRepository folderRepo;
    @Mock
    private TourRepository tourRepo;
    @Mock
    private TourStopRepository tourStopRepo;
    @Mock
    private AnnotationRepository annotationRepo;
    @Mock
    private UserAccountRepository userRepo;
    @Mock
    private RefreshTokenRepository refreshTokenRepo;
    @Mock
    private AuthTokenRepository authTokenRepo;
    @Mock
    private AssistantUsageRepository assistantUsageRepo;
    @Mock
    private CollabSessionRepository collabSessionRepo;
    @Mock
    private MailService mailService;

    @Test
    void userBCannotReadEditOrDeleteUserASavedPlacesOrFolders() {
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        UUID placeId = UUID.randomUUID();
        UUID folderId = UUID.randomUUID();

        SavedPlaceService service = new SavedPlaceService(placeRepo, folderRepo, 500);

        when(placeRepo.findByIdAndUserId(placeId, userB)).thenReturn(Optional.empty());
        when(folderRepo.findByIdAndUserId(folderId, userB)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getPlace(userB, placeId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        assertThatThrownBy(() -> service.updatePlace(userB, placeId, "Hijack", null, null, null, null, false, null))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        assertThatThrownBy(() -> service.deletePlace(userB, placeId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        assertThatThrownBy(() -> service.updateFolder(userB, folderId, "HijackFolder", null))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        assertThatThrownBy(() -> service.deleteFolder(userB, folderId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        // User B cannot attach their own place into User A's folder
        assertThatThrownBy(() -> service.createPlace(userB, "Spot", null, 35.6, 139.7, folderId, "#22C5E8"))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        // Verify never deleted on unauthorized attempts
        verify(placeRepo, never()).delete(any());
        verify(folderRepo, never()).delete(any());
        assertThat(userA).isNotEqualTo(userB);
    }

    @Test
    void userBCannotMutateUserAToursOrAnnotationsAndPublicToursAreReadOnly() throws Exception {
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        UUID tourId = UUID.randomUUID();
        UUID stopId = UUID.randomUUID();
        UUID annotationId = UUID.randomUUID();

        TourService tourService = new TourService(tourRepo, tourStopRepo, 50, 30);
        AnnotationService annotationService = new AnnotationService(annotationRepo, 500);

        Tour publicTour = new Tour();
        var tIdField = Tour.class.getDeclaredField("id");
        tIdField.setAccessible(true);
        tIdField.set(publicTour, tourId);
        publicTour.setUserId(userA);
        publicTour.setTitle("Himalayan Peaks");
        publicTour.setDescription("Read-only public tour");
        publicTour.setPublic(true);
        publicTour.setSlug("himalayan-peaks-abc123");

        when(tourRepo.findBySlugAndIsPublicTrue("himalayan-peaks-abc123"))
                .thenReturn(Optional.of(publicTour));
        when(tourRepo.findBySlugAndIsPublicTrue("private-slug"))
                .thenReturn(Optional.empty());
        when(tourStopRepo.findAllByTourIdOrderByPositionAsc(tourId)).thenReturn(List.of());
        when(tourRepo.findByIdAndUserId(tourId, userB)).thenReturn(Optional.empty());
        when(annotationRepo.findByIdAndUserId(annotationId, userB)).thenReturn(Optional.empty());

        // Public tour readable anonymously / by user B
        var pubDto = tourService.getPublicTourBySlug("himalayan-peaks-abc123");
        assertThat(pubDto.title()).isEqualTo("Himalayan Peaks");

        // Unpublished tour slug hidden (404)
        assertThatThrownBy(() -> tourService.getPublicTourBySlug("private-slug"))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        // User B cannot read private tour API, update, publish, delete, add stop, or reorder User A's tour
        assertThatThrownBy(() -> tourService.getTour(userB, tourId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThatThrownBy(() -> tourService.updateTour(userB, tourId, "Stolen", null, false))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThatThrownBy(() -> tourService.setPublished(userB, tourId, false))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThatThrownBy(() -> tourService.deleteTour(userB, tourId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThatThrownBy(() -> tourService.addStop(userB, tourId, "Hack", "Narration", 27.9, 86.9, 0.0, -45.0, 10000.0))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThatThrownBy(() -> tourService.reorderStops(userB, tourId, List.of(stopId)))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        // User B cannot update or delete User A's annotation
        assertThatThrownBy(() -> annotationService.update(userB, annotationId, "Tamper", "#22C5E8", null, null, null))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThatThrownBy(() -> annotationService.delete(userB, annotationId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        verify(tourRepo, never()).delete(any());
        verify(annotationRepo, never()).delete(any());
    }

    @Test
    void rejectsExpiredJwtAndDetectsRefreshRotationReuse() throws Exception {
        SecurityContextHolder.clearContext();
        JwtService expiredJwtService = new JwtService(TEST_SECRET, -10, -10);
        UUID userId = UUID.randomUUID();
        String expiredAccess = expiredJwtService.generateAccessToken(userId, "expired@geoxis.app");

        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(new JwtService(TEST_SECRET, 900, 604800));
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/v1/saved-places");
        req.addHeader("Authorization", "Bearer " + expiredAccess);
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req, res, new MockFilterChain());

        // Expired token must leave SecurityContext unauthenticated
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        // Refresh rotation: second use of rotated token revokes family
        String rawRefresh = new JwtService(TEST_SECRET, 900, 604800)
                .generateRefreshToken(userId, "user@geoxis.app");
        AuthSecuritySupport sec = new AuthSecuritySupport();
        String hash = sec.sha256Hex(rawRefresh);
        UUID familyId = UUID.randomUUID();

        UserAccount u = new UserAccount();
        var idF = UserAccount.class.getDeclaredField("id");
        idF.setAccessible(true);
        idF.set(u, userId);
        u.setEmail("user@geoxis.app");
        u.setDisplayName("User");
        u.setPasswordHash(new BCryptPasswordEncoder().encode("StrongPass!99"));

        RefreshToken activeToken = new RefreshToken();
        activeToken.setUserId(userId);
        activeToken.setFamilyId(familyId);
        activeToken.setTokenHash(hash);
        activeToken.setExpiresAt(Instant.now().plusSeconds(3600));

        AuthService authService = new AuthService(
                userRepo, refreshTokenRepo, authTokenRepo, placeRepo, folderRepo,
                tourRepo, tourStopRepo, annotationRepo, assistantUsageRepo, collabSessionRepo,
                new BCryptPasswordEncoder(), new JwtService(TEST_SECRET, 900, 604800),
                sec, new LoginLockoutService(null, 5, 15), mailService, "http://localhost:5173"
        );

        when(userRepo.findById(userId)).thenReturn(Optional.of(u));
        when(refreshTokenRepo.findByTokenHash(hash)).thenReturn(Optional.of(activeToken));

        AuthService.AuthResponse rotated = authService.refresh(rawRefresh, "10.0.0.1", "Test");
        assertThat(rotated.refreshToken()).isNotBlank().isNotEqualTo(rawRefresh);
        assertThat(activeToken.getRevokedAt()).isNotNull();
        assertThat(activeToken.getReplacedByTokenHash()).isNotNull();

        // Replay the previous refresh token -> family revoked
        assertThatThrownBy(() -> authService.refresh(rawRefresh, "10.0.0.1", "Attacker"))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(refreshTokenRepo, times(1)).revokeFamily(eq(familyId), any(Instant.class));
    }

    @Test
    void validatesCoordinatesPolygonSizesSqlInjectionInputAndPrivacyExport() throws Exception {
        UUID userA = UUID.randomUUID();
        Authentication authA = new TestingAuthenticationToken(userA.toString(), null, "ROLE_USER");

        SavedPlaceService placeService = new SavedPlaceService(placeRepo, folderRepo, 500);
        TourService tourService = new TourService(tourRepo, tourStopRepo, 50, 30);
        AnnotationService annotationService = new AnnotationService(annotationRepo, 500);
        PrivacyExportService exportService = new PrivacyExportService(
                userRepo, folderRepo, placeRepo, tourRepo, tourStopRepo,
                annotationRepo, assistantUsageRepo, placeService, tourService, annotationService
        );

        MockMvc mvc = MockMvcBuilders
                .standaloneSetup(
                        new SavedPlacesV1Controller(placeService),
                        new ToursV1Controller(tourService),
                        new AnnotationsV1Controller(annotationService),
                        new PrivacyController(exportService)
                )
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();

        // Invalid latitude rejected cleanly with HTTP 400
        mvc.perform(post("/api/v1/saved-places")
                        .principal(authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"BadLat","latitude":135.0,"longitude":10.0}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        // Oversized unclosed/malformed polygon rejected with HTTP 400
        mvc.perform(post("/api/v1/annotations")
                        .principal(authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "text":"Bad Polygon",
                                  "geometry":{
                                    "type":"Polygon",
                                    "coordinates":[[[-120,-60],[120,-60],[120,60],[-120,60],[-120,-60]]]
                                  }
                                }
                                """))
                .andExpect(status().isBadRequest());

        // SQL injection string in search/create stays parameterized as plain literal search
        when(placeRepo.findAllByUserIdOrderByCreatedAtDesc(userA)).thenReturn(List.of());
        mvc.perform(get("/api/v1/saved-places")
                        .principal(authA)
                        .param("q", "x'; DROP TABLE saved_places; --"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));

        // Privacy export omits passwordHash & states AI chat content is never stored
        UserAccount ua = new UserAccount();
        var idF = UserAccount.class.getDeclaredField("id");
        idF.setAccessible(true);
        idF.set(ua, userA);
        ua.setEmail("privacy@geoxis.app");
        ua.setDisplayName("Privacy User");
        ua.setPasswordHash("$2a$10$DO_NOT_EXPORT_HASH");
        when(userRepo.findById(userA)).thenReturn(Optional.of(ua));
        when(folderRepo.findAllByUserIdOrderByNameAsc(userA)).thenReturn(List.of());
        when(tourRepo.findAllByUserIdOrderByCreatedAtDesc(userA)).thenReturn(List.of());
        when(annotationRepo.findAllByUserIdOrderByCreatedAtDesc(userA)).thenReturn(List.of());
        when(assistantUsageRepo.findAll()).thenReturn(List.of());

        mvc.perform(get("/api/v1/privacy/export").principal(authA))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"geoxis-data-export.json\""))
                .andExpect(jsonPath("$.profile.email").value("privacy@geoxis.app"))
                .andExpect(jsonPath("$.profile.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.privacyNote").value(org.hamcrest.Matchers.containsString("never stored")));
    }
}
