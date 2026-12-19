/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
package com.geoxis.api;

import com.geoxis.domain.CollabSession;
import com.geoxis.domain.CollabSessionRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/sessions")
public class SessionController {

    public record CreateSessionRequest(@NotBlank @Size(max = 180) String title) {}

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private final SecureRandom random = new SecureRandom();
    private final CollabSessionRepository repo;

    public SessionController(CollabSessionRepository repo) {
        this.repo = repo;
    }

    @GetMapping
    public List<CollabSession> mySessions(Authentication auth) {
        return repo.findAllByOwnerIdOrderByCreatedAtDesc(UUID.fromString(auth.getName()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CollabSession create(Authentication auth, @Valid @RequestBody CreateSessionRequest req) {
        CollabSession s = new CollabSession();
        s.setOwnerId(UUID.fromString(auth.getName()));
        s.setTitle(req.title().trim());
        s.setShareCode(generateCode(8));
        return repo.save(s);
    }

    @GetMapping("/join/{shareCode}")
    public CollabSession join(@PathVariable String shareCode) {
        return repo.findByShareCode(shareCode.trim().toUpperCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Session not found"));
    }

    private String generateCode(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) {
            sb.append(CODE_CHARS.charAt(random.nextInt(CODE_CHARS.length())));
        }
        return sb.toString();
    }
}
