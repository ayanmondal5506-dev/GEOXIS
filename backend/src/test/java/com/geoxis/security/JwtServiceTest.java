/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class JwtServiceTest {

    private final JwtService jwtService = new JwtService(
            "geoxis-test-only-jwt-secret-must-be-at-least-32-characters-long-1234",
            900,
            604800
    );

    @Test
    void generatesAndParsesAccessAndRefreshTokens() {
        UUID userId = UUID.randomUUID();
        String access = jwtService.generateAccessToken(userId, "ayan@geoxis.app");
        String refresh = jwtService.generateRefreshToken(userId, "ayan@geoxis.app");

        Claims accessClaims = jwtService.parseToken(access);
        assertEquals(userId.toString(), accessClaims.getSubject());
        assertEquals("access", accessClaims.get("type"));
        assertEquals("ayan@geoxis.app", accessClaims.get("email"));

        Claims refreshClaims = jwtService.parseToken(refresh);
        assertEquals("refresh", refreshClaims.get("type"));
        assertEquals(userId, jwtService.extractUserId(refresh));
    }
}
