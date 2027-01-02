/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.security;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;

/**
 * Validates password strength against minimum length, character variety, and common-password checks,
 * and provides SHA-256 hashing / CSPRNG helpers for refresh and email verification tokens.
 */
@Component
public class AuthSecuritySupport {

    private static final int MIN_LENGTH = 8;
    private static final int MAX_LENGTH = 128;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private static final Set<String> COMMON_PASSWORDS = Set.of(
            "password", "password1", "password123", "12345678", "123456789", "1234567890",
            "qwerty123", "qwertyuiop", "letmein123", "admin123", "welcome1", "welcome123",
            "iloveyou", "monkey123", "football", "baseball", "superman", "dragon123",
            "geoxis123", "changeme", "trustno1", "passw0rd", "abc12345", "11111111"
    );

    public void validatePassword(String rawPassword, String email) {
        if (rawPassword == null || rawPassword.length() < MIN_LENGTH || rawPassword.length() > MAX_LENGTH) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Password must be between " + MIN_LENGTH + " and " + MAX_LENGTH + " characters."
            );
        }
        String normalized = rawPassword.trim().toLowerCase(Locale.ROOT);
        if (COMMON_PASSWORDS.contains(normalized)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Password is too common. Choose a stronger password."
            );
        }
        if (email != null) {
            int atIdx = email.indexOf('@');
            String localPart = (atIdx > 2 ? email.substring(0, atIdx) : email).toLowerCase(Locale.ROOT);
            if (localPart.length() >= 4 && normalized.contains(localPart)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Password must not contain your email address."
                );
            }
        }
        boolean hasLetter = false;
        boolean hasDigitOrSymbol = false;
        for (int i = 0; i < rawPassword.length(); i++) {
            char c = rawPassword.charAt(i);
            if (Character.isLetter(c)) hasLetter = true;
            else if (Character.isDigit(c) || !Character.isWhitespace(c)) hasDigitOrSymbol = true;
        }
        if (!hasLetter || !hasDigitOrSymbol) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Password must include both letters and at least one number or symbol."
            );
        }
    }

    public String sha256Hex(String rawToken) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    public String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
