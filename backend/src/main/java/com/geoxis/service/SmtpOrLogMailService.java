/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * Sends transactional account emails via JavaMailSender when spring.mail.host is configured
 * (e.g. MailHog on port 1025 or production SMTP), falling back to console logging in local dev.
 */
@Service
public class SmtpOrLogMailService implements MailService {

    private static final Logger log = LoggerFactory.getLogger(SmtpOrLogMailService.class);

    private final JavaMailSender mailSender;
    private final String mailHost;
    private final String mailFrom;

    public SmtpOrLogMailService(
            @Autowired(required = false) JavaMailSender mailSender,
            @Value("${spring.mail.host:}") String mailHost,
            @Value("${geoxis.auth.mail-from:noreply@geoxis.local}") String mailFrom) {
        this.mailSender = mailSender;
        this.mailHost = mailHost != null ? mailHost.trim() : "";
        this.mailFrom = mailFrom;
    }

    @Override
    public void sendVerificationEmail(String toEmail, String displayName, String verificationUrl) {
        String subject = "Verify your GEOXIS email address";
        String body = """
                Hi %s,

                Confirm your GEOXIS account email address using the link below (valid for 24 hours):

                %s

                If you did not create a GEOXIS account, you can safely ignore this message.
                """.formatted(displayName, verificationUrl);
        dispatch(toEmail, subject, body, verificationUrl);
    }

    @Override
    public void sendPasswordResetEmail(String toEmail, String displayName, String resetUrl) {
        String subject = "Reset your GEOXIS password";
        String body = """
                Hi %s,

                A password reset was requested for your GEOXIS account. Use the link below within 30 minutes:

                %s

                If you did not request a reset, ignore this email and consider changing your password.
                """.formatted(displayName, resetUrl);
        dispatch(toEmail, subject, body, resetUrl);
    }

    private void dispatch(String toEmail, String subject, String body, String actionUrl) {
        if (mailSender != null && !mailHost.isEmpty()) {
            try {
                SimpleMailMessage msg = new SimpleMailMessage();
                msg.setFrom(mailFrom);
                msg.setTo(toEmail);
                msg.setSubject(subject);
                msg.setText(body);
                mailSender.send(msg);
                log.info("Dispatched email '{}' to {} via {}", subject, toEmail, mailHost);
                return;
            } catch (Exception ex) {
                log.warn("SMTP send failed via {} ({}); logging dev link fallback.", mailHost, ex.getMessage());
            }
        }
        log.info("[DEV MAIL] To: {} | Subject: {} | Action URL: {}", toEmail, subject, actionUrl);
    }
}
