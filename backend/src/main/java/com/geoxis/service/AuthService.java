/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.geoxis.domain.*;
import com.geoxis.security.AuthSecuritySupport;
import com.geoxis.security.JwtService;
import com.geoxis.security.LoginLockoutService;
import io.jsonwebtoken.Claims;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {

    public record UserProfileDto(
            UUID id,
            String email,
            String displayName,
            boolean emailVerified,
            String avatarColor,
            Instant consentAcceptedAt,
            Instant createdAt
    ) {}

    public record AuthResponse(
            String accessToken,
            String refreshToken,
            long expiresInSeconds,
            String email,
            String displayName,
            UserProfileDto user
    ) {}

    private static final List<String> AVATAR_COLORS = List.of(
            "#22C5E8", "#38BDF8", "#60A5FA", "#34D399", "#A78BFA", "#F472B6"
    );

    private final UserAccountRepository userRepo;
    private final RefreshTokenRepository refreshTokenRepo;
    private final AuthTokenRepository authTokenRepo;
    private final SavedPlaceRepository savedPlaceRepo;
    private final PlaceFolderRepository folderRepo;
    private final TourRepository tourRepo;
    private final TourStopRepository tourStopRepo;
    private final AnnotationRepository annotationRepo;
    private final AssistantUsageRepository assistantUsageRepo;
    private final CollabSessionRepository collabSessionRepo;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthSecuritySupport securitySupport;
    private final LoginLockoutService lockoutService;
    private final MailService mailService;
    private final String appBaseUrl;

    /**
     * Convenience constructor preserved for isolated unit tests.
     */
    public AuthService(
            UserAccountRepository userRepo,
            PasswordEncoder passwordEncoder,
            JwtService jwtService) {
        this(
                userRepo,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                passwordEncoder,
                jwtService,
                new AuthSecuritySupport(),
                new LoginLockoutService(null, 5, 15),
                new SmtpOrLogMailService(null, "", "noreply@geoxis.local"),
                "http://localhost:5173"
        );
    }

    @Autowired
    public AuthService(
            UserAccountRepository userRepo,
            RefreshTokenRepository refreshTokenRepo,
            AuthTokenRepository authTokenRepo,
            SavedPlaceRepository savedPlaceRepo,
            PlaceFolderRepository folderRepo,
            TourRepository tourRepo,
            TourStopRepository tourStopRepo,
            AnnotationRepository annotationRepo,
            AssistantUsageRepository assistantUsageRepo,
            CollabSessionRepository collabSessionRepo,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuthSecuritySupport securitySupport,
            LoginLockoutService lockoutService,
            MailService mailService,
            @Value("${geoxis.auth.app-base-url:http://localhost:5173}") String appBaseUrl) {
        this.userRepo = userRepo;
        this.refreshTokenRepo = refreshTokenRepo;
        this.authTokenRepo = authTokenRepo;
        this.savedPlaceRepo = savedPlaceRepo;
        this.folderRepo = folderRepo;
        this.tourRepo = tourRepo;
        this.tourStopRepo = tourStopRepo;
        this.annotationRepo = annotationRepo;
        this.assistantUsageRepo = assistantUsageRepo;
        this.collabSessionRepo = collabSessionRepo;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.securitySupport = securitySupport;
        this.lockoutService = lockoutService;
        this.mailService = mailService;
        this.appBaseUrl = appBaseUrl != null ? appBaseUrl.replaceAll("/+$", "") : "http://localhost:5173";
    }

    @Transactional
    public AuthResponse register(String email, String displayName, String password) {
        return register(email, displayName, password, "unknown", null);
    }

    @Transactional
    public AuthResponse register(
            String email,
            String displayName,
            String password,
            String clientIp,
            String userAgent) {
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        if (userRepo.existsByEmailIgnoreCase(cleanEmail)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered");
        }
        securitySupport.validatePassword(password, cleanEmail);

        UserAccount user = new UserAccount();
        user.setEmail(cleanEmail);
        user.setDisplayName(displayName.trim());
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setAvatarColor(AVATAR_COLORS.get(Math.abs(cleanEmail.hashCode()) % AVATAR_COLORS.size()));
        user.setConsentAcceptedAt(Instant.now());
        UserAccount saved = userRepo.save(user);

        sendVerificationForUser(saved);
        return issueSessionTokens(saved, UUID.randomUUID(), clientIp, userAgent);
    }

    public AuthResponse login(String email, String password) {
        return login(email, password, "unknown", null);
    }

    @Transactional
    public AuthResponse login(String email, String password, String clientIp, String userAgent) {
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        long lockSec = lockoutService.remainingLockoutSeconds(clientIp, cleanEmail);
        if (lockSec > 0) {
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Too many failed login attempts. Try again in " + Math.max(1, (lockSec + 59) / 60) + " minute(s)."
            );
        }

        UserAccount user = userRepo.findByEmailIgnoreCase(cleanEmail).orElse(null);
        if (user == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            long newLockSec = lockoutService.recordFailure(clientIp, cleanEmail);
            if (newLockSec > 0) {
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Account temporarily locked due to repeated failed attempts."
                );
            }
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }

        lockoutService.clearFailures(clientIp, cleanEmail);
        return issueSessionTokens(user, UUID.randomUUID(), clientIp, userAgent);
    }

    @Transactional
    public AuthResponse refresh(String refreshToken) {
        return refresh(refreshToken, "unknown", null);
    }

    @Transactional
    public AuthResponse refresh(String rawRefreshToken, String clientIp, String userAgent) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing refresh token");
        }
        Claims claims;
        try {
            claims = jwtService.parseToken(rawRefreshToken);
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token");
        }
        if (!"refresh".equals(claims.get("type", String.class))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid token type");
        }
        UUID userId = UUID.fromString(claims.getSubject());
        UserAccount user = userRepo.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));

        if (refreshTokenRepo == null) {
            return issueSessionTokens(user, UUID.randomUUID(), clientIp, userAgent);
        }

        String hash = securitySupport.sha256Hex(rawRefreshToken);
        RefreshToken stored = refreshTokenRepo.findByTokenHash(hash)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh session revoked"));

        Instant now = Instant.now();
        // Reuse detection: any already-revoked or already-rotated token invalidates its entire token family
        if (stored.getRevokedAt() != null || stored.getReplacedByTokenHash() != null) {
            refreshTokenRepo.revokeFamily(stored.getFamilyId(), now);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token reuse detected. Session revoked.");
        }
        if (stored.getExpiresAt().isBefore(now)) {
            stored.setRevokedAt(now);
            refreshTokenRepo.save(stored);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token expired");
        }

        AuthResponse rotated = issueSessionTokens(user, stored.getFamilyId(), clientIp, userAgent);
        stored.setRevokedAt(now);
        stored.setReplacedByTokenHash(securitySupport.sha256Hex(rotated.refreshToken()));
        refreshTokenRepo.save(stored);
        return rotated;
    }

    @Transactional
    public void logout(String rawRefreshToken, UUID authenticatedUserId, boolean allDevices) {
        if (refreshTokenRepo == null) return;
        Instant now = Instant.now();
        if (allDevices && authenticatedUserId != null) {
            refreshTokenRepo.revokeAllForUser(authenticatedUserId, now);
            return;
        }
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            String hash = securitySupport.sha256Hex(rawRefreshToken);
            refreshTokenRepo.findByTokenHash(hash).ifPresent(rt -> {
                rt.setRevokedAt(now);
                refreshTokenRepo.save(rt);
            });
        }
    }

    @Transactional
    public UserProfileDto verifyEmail(String rawToken) {
        if (authTokenRepo == null || rawToken == null || rawToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid verification token");
        }
        String hash = securitySupport.sha256Hex(rawToken.trim());
        AuthToken token = authTokenRepo.findByTokenHashAndPurpose(hash, AuthToken.PURPOSE_EMAIL_VERIFY)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Verification link is invalid"));
        Instant now = Instant.now();
        if (token.getConsumedAt() != null || token.getExpiresAt().isBefore(now)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Verification link has expired or already been used");
        }
        token.setConsumedAt(now);
        authTokenRepo.save(token);

        UserAccount user = userRepo.findById(token.getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        user.setEmailVerified(true);
        user.setEmailVerifiedAt(now);
        return toDto(userRepo.save(user));
    }

    @Transactional
    public void resendVerification(UUID userId, String email) {
        if (userId != null) {
            userRepo.findById(userId).ifPresent(user -> {
                if (!user.isEmailVerified()) {
                    sendVerificationForUser(user);
                }
            });
            return;
        }
        if (email != null && !email.isBlank()) {
            userRepo.findByEmailIgnoreCase(email.trim()).ifPresent(user -> {
                if (!user.isEmailVerified()) {
                    sendVerificationForUser(user);
                }
            });
        }
    }

    @Transactional
    public void forgotPassword(String email) {
        if (email == null || email.isBlank() || authTokenRepo == null) return;
        userRepo.findByEmailIgnoreCase(email.trim()).ifPresent(user -> {
            String raw = securitySupport.generateOpaqueToken();
            AuthToken resetToken = new AuthToken();
            resetToken.setUserId(user.getId());
            resetToken.setPurpose(AuthToken.PURPOSE_PASSWORD_RESET);
            resetToken.setTokenHash(securitySupport.sha256Hex(raw));
            resetToken.setExpiresAt(Instant.now().plus(30, ChronoUnit.MINUTES));
            authTokenRepo.save(resetToken);

            String resetUrl = appBaseUrl + "/reset-password?token=" + raw;
            mailService.sendPasswordResetEmail(user.getEmail(), user.getDisplayName(), resetUrl);
        });
    }

    @Transactional
    public void resetPassword(String rawToken, String newPassword) {
        if (authTokenRepo == null || rawToken == null || rawToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid password reset token");
        }
        String hash = securitySupport.sha256Hex(rawToken.trim());
        AuthToken token = authTokenRepo.findByTokenHashAndPurpose(hash, AuthToken.PURPOSE_PASSWORD_RESET)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password reset link is invalid"));
        Instant now = Instant.now();
        if (token.getConsumedAt() != null || token.getExpiresAt().isBefore(now)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password reset link has expired or already been used");
        }

        UserAccount user = userRepo.findById(token.getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        securitySupport.validatePassword(newPassword, user.getEmail());

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepo.save(user);

        token.setConsumedAt(now);
        authTokenRepo.save(token);

        if (refreshTokenRepo != null) {
            refreshTokenRepo.revokeAllForUser(user.getId(), now);
        }
    }

    @Transactional
    public AuthResponse changePassword(
            UUID userId,
            String currentPassword,
            String newPassword,
            String clientIp,
            String userAgent) {
        UserAccount user = userRepo.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Current password is incorrect");
        }
        securitySupport.validatePassword(newPassword, user.getEmail());

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepo.save(user);

        if (refreshTokenRepo != null) {
            refreshTokenRepo.revokeAllForUser(userId, Instant.now());
        }
        return issueSessionTokens(user, UUID.randomUUID(), clientIp, userAgent);
    }

    @Transactional(readOnly = true)
    public UserProfileDto getProfile(UUID userId) {
        UserAccount user = userRepo.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        return toDto(user);
    }

    @Transactional
    public UserProfileDto acceptConsent(UUID userId) {
        UserAccount user = userRepo.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (user.getConsentAcceptedAt() == null) {
            user.setConsentAcceptedAt(Instant.now());
            user = userRepo.save(user);
        }
        return toDto(user);
    }

    @Transactional
    public void deleteAccount(UUID userId, String password, String confirmationText) {
        if (confirmationText == null || !"DELETE".equals(confirmationText.trim())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Type DELETE to confirm account removal.");
        }
        UserAccount user = userRepo.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        if (password == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Password verification failed.");
        }

        if (tourRepo != null && tourStopRepo != null) {
            for (Tour t : tourRepo.findAllByUserIdOrderByCreatedAtDesc(userId)) {
                tourStopRepo.deleteAllByTourId(t.getId());
            }
            tourRepo.deleteAllByUserId(userId);
        }
        if (savedPlaceRepo != null) savedPlaceRepo.deleteAllByUserId(userId);
        if (folderRepo != null) folderRepo.deleteAllByUserId(userId);
        if (annotationRepo != null) annotationRepo.deleteAllByUserId(userId);
        if (assistantUsageRepo != null) assistantUsageRepo.deleteAllByUserId(userId);
        if (collabSessionRepo != null) collabSessionRepo.deleteAll(collabSessionRepo.findAllByOwnerIdOrderByCreatedAtDesc(userId));
        if (authTokenRepo != null) authTokenRepo.deleteAllByUserId(userId);
        if (refreshTokenRepo != null) refreshTokenRepo.deleteAllByUserId(userId);
        userRepo.delete(user);
    }

    private void sendVerificationForUser(UserAccount user) {
        if (authTokenRepo == null) return;
        String raw = securitySupport.generateOpaqueToken();
        AuthToken verifyToken = new AuthToken();
        verifyToken.setUserId(user.getId());
        verifyToken.setPurpose(AuthToken.PURPOSE_EMAIL_VERIFY);
        verifyToken.setTokenHash(securitySupport.sha256Hex(raw));
        verifyToken.setExpiresAt(Instant.now().plus(24, ChronoUnit.HOURS));
        authTokenRepo.save(verifyToken);

        String verifyUrl = appBaseUrl + "/verify-email?token=" + raw;
        mailService.sendVerificationEmail(user.getEmail(), user.getDisplayName(), verifyUrl);
    }

    private AuthResponse issueSessionTokens(UserAccount user, UUID familyId, String clientIp, String userAgent) {
        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail());
        String rawRefreshToken = jwtService.generateRefreshToken(user.getId(), user.getEmail());

        if (refreshTokenRepo != null) {
            RefreshToken rt = new RefreshToken();
            rt.setUserId(user.getId());
            rt.setFamilyId(familyId);
            rt.setTokenHash(securitySupport.sha256Hex(rawRefreshToken));
            rt.setExpiresAt(Instant.now().plusSeconds(jwtService.getRefreshTtlSeconds()));
            rt.setCreatedIp(truncate(clientIp, 64));
            rt.setUserAgent(truncate(userAgent, 255));
            refreshTokenRepo.save(rt);
        }

        return new AuthResponse(
                accessToken,
                rawRefreshToken,
                jwtService.getAccessTtlSeconds(),
                user.getEmail(),
                user.getDisplayName(),
                toDto(user)
        );
    }

    private static String truncate(String val, int max) {
        if (val == null) return null;
        return val.length() <= max ? val : val.substring(0, max);
    }

    private UserProfileDto toDto(UserAccount user) {
        return new UserProfileDto(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.isEmailVerified(),
                user.getAvatarColor(),
                user.getConsentAcceptedAt(),
                user.getCreatedAt()
        );
    }
}
