/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.security.JwtService;
import com.geoxis.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/auth", "/api/auth"})
public class AuthController {

    public static final String REFRESH_COOKIE_NAME = "geoxis_refresh";

    public record RegisterRequest(
            @NotBlank @Email @Size(max = 255) String email,
            @NotBlank @Size(min = 2, max = 120) String displayName,
            @NotBlank @Size(min = 8, max = 128) String password) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password) {}

    public record RefreshRequest(String refreshToken) {}

    public record VerifyEmailRequest(@NotBlank @Size(max = 256) String token) {}

    public record ResendVerifyRequest(String email) {}

    public record ForgotPasswordRequest(@NotBlank @Email String email) {}

    public record ResetPasswordRequest(
            @NotBlank @Size(max = 256) String token,
            @NotBlank @Size(min = 8, max = 128) String newPassword) {}

    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @Size(min = 8, max = 128) String newPassword) {}

    public record DeleteAccountRequest(
            @NotBlank String password,
            @NotBlank String confirmationText) {}

    public record PublicAuthResponse(
            String accessToken,
            long expiresInSeconds,
            String email,
            String displayName,
            AuthService.UserProfileDto user) {}

    private final AuthService authService;
    private final JwtService jwtService;
    private final boolean cookieSecure;
    private final String cookieSameSite;
    private final boolean googleOAuthEnabled;

    public AuthController(
            AuthService authService,
            JwtService jwtService,
            @Value("${geoxis.auth.cookie-secure:false}") boolean cookieSecure,
            @Value("${geoxis.auth.cookie-same-site:Lax}") String cookieSameSite,
            @Value("${geoxis.auth.google.enabled:false}") boolean googleOAuthEnabled) {
        this.authService = authService;
        this.jwtService = jwtService;
        this.cookieSecure = cookieSecure;
        this.cookieSameSite = cookieSameSite;
        this.googleOAuthEnabled = googleOAuthEnabled;
    }

    @GetMapping("/config")
    public Map<String, Object> config() {
        return Map.of("googleOAuthEnabled", googleOAuthEnabled);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public PublicAuthResponse register(
            @Valid @RequestBody RegisterRequest req,
            HttpServletRequest request,
            HttpServletResponse response) {
        AuthService.AuthResponse auth = authService.register(
                req.email(),
                req.displayName(),
                req.password(),
                request.getRemoteAddr(),
                request.getHeader(HttpHeaders.USER_AGENT)
        );
        writeRefreshCookie(response, auth.refreshToken(), jwtService.getRefreshTtlSeconds());
        return toPublic(auth);
    }

    @PostMapping("/login")
    public PublicAuthResponse login(
            @Valid @RequestBody LoginRequest req,
            HttpServletRequest request,
            HttpServletResponse response) {
        try {
            AuthService.AuthResponse auth = authService.login(
                    req.email(),
                    req.password(),
                    request.getRemoteAddr(),
                    request.getHeader(HttpHeaders.USER_AGENT)
            );
            writeRefreshCookie(response, auth.refreshToken(), jwtService.getRefreshTtlSeconds());
            return toPublic(auth);
        } catch (ResponseStatusException ex) {
            if (ex.getStatusCode() == HttpStatus.TOO_MANY_REQUESTS) {
                response.setHeader("Retry-After", "900");
            }
            throw ex;
        }
    }

    @PostMapping("/refresh")
    public PublicAuthResponse refresh(
            @CookieValue(name = REFRESH_COOKIE_NAME, required = false) String cookieRefreshToken,
            @RequestBody(required = false) RefreshRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        String token = (cookieRefreshToken != null && !cookieRefreshToken.isBlank())
                ? cookieRefreshToken
                : (body != null ? body.refreshToken() : null);
        try {
            AuthService.AuthResponse auth = authService.refresh(
                    token,
                    request.getRemoteAddr(),
                    request.getHeader(HttpHeaders.USER_AGENT)
            );
            writeRefreshCookie(response, auth.refreshToken(), jwtService.getRefreshTtlSeconds());
            return toPublic(auth);
        } catch (ResponseStatusException ex) {
            clearRefreshCookie(response);
            throw ex;
        }
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(
            @CookieValue(name = REFRESH_COOKIE_NAME, required = false) String cookieRefreshToken,
            @RequestParam(defaultValue = "false") boolean allDevices,
            Authentication auth,
            HttpServletResponse response) {
        UUID userId = auth != null ? UUID.fromString(auth.getName()) : null;
        authService.logout(cookieRefreshToken, userId, allDevices);
        clearRefreshCookie(response);
    }

    @GetMapping("/me")
    public AuthService.UserProfileDto me(Authentication auth) {
        return authService.getProfile(UUID.fromString(auth.getName()));
    }

    @PostMapping("/verify-email")
    public AuthService.UserProfileDto verifyEmail(@Valid @RequestBody VerifyEmailRequest req) {
        return authService.verifyEmail(req.token());
    }

    @PostMapping("/resend-verification")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Map<String, String> resendVerification(
            Authentication auth,
            @RequestBody(required = false) ResendVerifyRequest req) {
        UUID userId = auth != null ? UUID.fromString(auth.getName()) : null;
        authService.resendVerification(userId, req != null ? req.email() : null);
        return Map.of("status", "Verification email dispatched if applicable.");
    }

    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Map<String, String> forgotPassword(@Valid @RequestBody ForgotPasswordRequest req) {
        authService.forgotPassword(req.email());
        return Map.of("status", "If an account exists for that email, a reset link has been sent.");
    }

    @PostMapping("/reset-password")
    public Map<String, String> resetPassword(
            @Valid @RequestBody ResetPasswordRequest req,
            HttpServletResponse response) {
        authService.resetPassword(req.token(), req.newPassword());
        clearRefreshCookie(response);
        return Map.of("status", "Password updated. Sign in with your new password.");
    }

    @PostMapping("/change-password")
    public PublicAuthResponse changePassword(
            Authentication auth,
            @Valid @RequestBody ChangePasswordRequest req,
            HttpServletRequest request,
            HttpServletResponse response) {
        AuthService.AuthResponse next = authService.changePassword(
                UUID.fromString(auth.getName()),
                req.currentPassword(),
                req.newPassword(),
                request.getRemoteAddr(),
                request.getHeader(HttpHeaders.USER_AGENT)
        );
        writeRefreshCookie(response, next.refreshToken(), jwtService.getRefreshTtlSeconds());
        return toPublic(next);
    }

    @PostMapping("/consent")
    public AuthService.UserProfileDto acceptConsent(Authentication auth) {
        return authService.acceptConsent(UUID.fromString(auth.getName()));
    }

    @DeleteMapping("/account")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAccount(
            Authentication auth,
            @Valid @RequestBody DeleteAccountRequest req,
            HttpServletResponse response) {
        authService.deleteAccount(UUID.fromString(auth.getName()), req.password(), req.confirmationText());
        clearRefreshCookie(response);
    }

    private void writeRefreshCookie(HttpServletResponse response, String rawToken, long maxAgeSeconds) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, rawToken)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite(cookieSameSite)
                .path("/api")
                .maxAge(maxAgeSeconds)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private void clearRefreshCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite(cookieSameSite)
                .path("/api")
                .maxAge(0)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private PublicAuthResponse toPublic(AuthService.AuthResponse auth) {
        return new PublicAuthResponse(
                auth.accessToken(),
                auth.expiresInSeconds(),
                auth.email(),
                auth.displayName(),
                auth.user()
        );
    }
}
