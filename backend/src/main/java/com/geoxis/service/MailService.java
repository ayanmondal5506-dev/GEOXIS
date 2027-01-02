/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

/**
 * Pluggable transactional mail interface (SMTP/MailHog in Docker or dev log fallback).
 */
public interface MailService {
    void sendVerificationEmail(String toEmail, String displayName, String verificationUrl);
    void sendPasswordResetEmail(String toEmail, String displayName, String resetUrl);
}
