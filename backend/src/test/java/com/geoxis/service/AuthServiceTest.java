/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import com.geoxis.domain.UserAccount;
import com.geoxis.domain.UserAccountRepository;
import com.geoxis.security.JwtService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserAccountRepository userRepo;

    private final PasswordEncoder encoder = new BCryptPasswordEncoder();
    private final JwtService jwtService = new JwtService(
            "geoxis-test-only-jwt-secret-must-be-at-least-32-characters-long-1234",
            900,
            604800
    );

    @Test
    void registerRejectsDuplicateEmail() {
        AuthService service = new AuthService(userRepo, encoder, jwtService);
        when(userRepo.existsByEmailIgnoreCase("dup@geoxis.app")).thenReturn(true);

        assertThrows(ResponseStatusException.class,
                () -> service.register("dup@geoxis.app", "Ayan", "StrongPass123"));
    }

    @Test
    void loginRejectsWrongPassword() {
        AuthService service = new AuthService(userRepo, encoder, jwtService);
        UserAccount u = new UserAccount();
        u.setEmail("user@geoxis.app");
        u.setDisplayName("Ayan");
        u.setPasswordHash(encoder.encode("CorrectPass123"));

        when(userRepo.findByEmailIgnoreCase("user@geoxis.app")).thenReturn(Optional.of(u));

        assertThrows(ResponseStatusException.class,
                () -> service.login("user@geoxis.app", "WrongPass"));
    }

    @Test
    void registerCreatesUserAndReturnsTokens() {
        AuthService service = new AuthService(userRepo, encoder, jwtService);
        when(userRepo.existsByEmailIgnoreCase("new@geoxis.app")).thenReturn(false);
        when(userRepo.save(any(UserAccount.class))).thenAnswer(inv -> {
            UserAccount saved = inv.getArgument(0);
            // Simulate JPA UUID via reflection for unit test
            var field = UserAccount.class.getDeclaredField("id");
            field.setAccessible(true);
            field.set(saved, java.util.UUID.randomUUID());
            return saved;
        });

        AuthService.AuthResponse res = service.register("new@geoxis.app", "Ayan", "StrongPass123");
        assertNotNull(res.accessToken());
        assertNotNull(res.refreshToken());
        assertEquals("new@geoxis.app", res.email());
    }
}
