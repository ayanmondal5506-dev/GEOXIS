/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.geoxis.domain.*;
import com.geoxis.security.AuthSecuritySupport;
import com.geoxis.security.JwtService;
import com.geoxis.security.LoginLockoutService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserAccountRepository userRepo;
    @Mock
    private RefreshTokenRepository refreshTokenRepo;
    @Mock
    private AuthTokenRepository authTokenRepo;
    @Mock
    private MailService mailService;

    private final PasswordEncoder encoder = new BCryptPasswordEncoder();
    private final AuthSecuritySupport securitySupport = new AuthSecuritySupport();
    private final JwtService jwtService = new JwtService(
            "geoxis-test-only-jwt-secret-must-be-at-least-32-characters-long-1234",
            900,
            604800
    );

    @Test
    void registerRejectsDuplicateEmailAndWeakPasswords() {
        AuthService service = new AuthService(userRepo, encoder, jwtService);
        when(userRepo.existsByEmailIgnoreCase("dup@geoxis.app")).thenReturn(true);

        assertThrows(ResponseStatusException.class,
                () -> service.register("dup@geoxis.app", "Ayan", "StrongPass123"));

        when(userRepo.existsByEmailIgnoreCase("new@geoxis.app")).thenReturn(false);
        assertThrows(ResponseStatusException.class,
                () -> service.register("new@geoxis.app", "Ayan", "password123"));
        assertThrows(ResponseStatusException.class,
                () -> service.register("new@geoxis.app", "Ayan", "short1"));
    }

    @Test
    void loginRejectsWrongPasswordAndLocksOutAfterRepeatedFailures() {
        LoginLockoutService lockout = new LoginLockoutService(null, 3, 15);
        AuthService service = new AuthService(
                userRepo, null, null, null, null, null, null, null, null, null,
                encoder, jwtService, securitySupport, lockout, mailService, "http://localhost:5173"
        );
        UserAccount u = new UserAccount();
        u.setEmail("user@geoxis.app");
        u.setDisplayName("Ayan");
        u.setPasswordHash(encoder.encode("CorrectPass123"));

        when(userRepo.findByEmailIgnoreCase("user@geoxis.app")).thenReturn(Optional.of(u));

        for (int i = 0; i < 2; i++) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                    () -> service.login("user@geoxis.app", "WrongPass", "10.0.0.2", "JUnit"));
            assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatusCode());
        }

        // 3rd consecutive failure trips lockout -> 429
        ResponseStatusException lockedEx = assertThrows(ResponseStatusException.class,
                () -> service.login("user@geoxis.app", "WrongPass", "10.0.0.2", "JUnit"));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, lockedEx.getStatusCode());
    }

    @Test
    void registerCreatesUserAndDispatchesVerificationEmail() {
        AuthService service = new AuthService(
                userRepo, refreshTokenRepo, authTokenRepo, null, null, null, null, null, null, null,
                encoder, jwtService, securitySupport, new LoginLockoutService(null, 5, 15), mailService, "http://localhost:5173"
        );
        when(userRepo.existsByEmailIgnoreCase("new@geoxis.app")).thenReturn(false);
        when(userRepo.save(any(UserAccount.class))).thenAnswer(inv -> {
            UserAccount saved = inv.getArgument(0);
            var field = UserAccount.class.getDeclaredField("id");
            field.setAccessible(true);
            field.set(saved, UUID.randomUUID());
            return saved;
        });

        AuthService.AuthResponse res = service.register("new@geoxis.app", "Ayan", "StrongPass123");
        assertNotNull(res.accessToken());
        assertNotNull(res.refreshToken());
        assertEquals("new@geoxis.app", res.email());
        verify(refreshTokenRepo, times(1)).save(any(RefreshToken.class));
        verify(mailService, times(1)).sendVerificationEmail(eq("new@geoxis.app"), eq("Ayan"), contains("/verify-email?token="));
    }

    @Test
    void refreshRotationDetectsReuseAndRevokesFamily() throws Exception {
        AuthService service = new AuthService(
                userRepo, refreshTokenRepo, authTokenRepo, null, null, null, null, null, null, null,
                encoder, jwtService, securitySupport, new LoginLockoutService(null, 5, 15), mailService, "http://localhost:5173"
        );
        UUID userId = UUID.randomUUID();
        UUID familyId = UUID.randomUUID();
        UserAccount u = new UserAccount();
        var idField = UserAccount.class.getDeclaredField("id");
        idField.setAccessible(true);
        idField.set(u, userId);
        u.setEmail("rotate@geoxis.app");
        u.setDisplayName("Rotate");
        u.setPasswordHash(encoder.encode("StrongPass123"));

        String reusedRaw = jwtService.generateRefreshToken(userId, u.getEmail());
        String reusedHash = securitySupport.sha256Hex(reusedRaw);

        RefreshToken alreadyRotated = new RefreshToken();
        alreadyRotated.setUserId(userId);
        alreadyRotated.setFamilyId(familyId);
        alreadyRotated.setTokenHash(reusedHash);
        alreadyRotated.setExpiresAt(Instant.now().plusSeconds(3600));
        alreadyRotated.setRevokedAt(Instant.now().minusSeconds(30));
        alreadyRotated.setReplacedByTokenHash("newer-hash");

        when(userRepo.findById(userId)).thenReturn(Optional.of(u));
        when(refreshTokenRepo.findByTokenHash(reusedHash)).thenReturn(Optional.of(alreadyRotated));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.refresh(reusedRaw, "10.0.0.5", "JUnit"));
        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatusCode());
        verify(refreshTokenRepo, times(1)).revokeFamily(eq(familyId), any(Instant.class));
    }
}
