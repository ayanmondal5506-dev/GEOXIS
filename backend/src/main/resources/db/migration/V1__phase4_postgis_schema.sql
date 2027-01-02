/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
/*
 * GEOXIS PostgreSQL 16 + PostGIS Schema (Flyway V1)
 * All entities use UUID primary keys plus created_at / updated_at timestamps.
 */
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email               VARCHAR(255) NOT NULL UNIQUE,
    display_name        VARCHAR(120) NOT NULL,
    password_hash       VARCHAR(255) NOT NULL,
    email_verified      BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified_at   TIMESTAMPTZ,
    avatar_color        VARCHAR(24) NOT NULL DEFAULT '#22C5E8',
    oauth_provider      VARCHAR(32),
    oauth_subject       VARCHAR(128),
    consent_accepted_at TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    family_id               UUID NOT NULL,
    token_hash              VARCHAR(128) NOT NULL UNIQUE,
    expires_at              TIMESTAMPTZ NOT NULL,
    revoked_at              TIMESTAMPTZ,
    replaced_by_token_hash  VARCHAR(128),
    created_ip              VARCHAR(64),
    user_agent              VARCHAR(255),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens (family_id);

CREATE TABLE IF NOT EXISTS auth_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose     VARCHAR(32) NOT NULL,
    token_hash  VARCHAR(128) NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens (user_id, purpose);

CREATE TABLE IF NOT EXISTS folders (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        VARCHAR(120) NOT NULL,
    color       VARCHAR(24) NOT NULL DEFAULT '#22C5E8',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_folders_user_name ON folders (user_id, LOWER(name));

CREATE TABLE IF NOT EXISTS saved_places (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    folder_id   UUID REFERENCES folders(id) ON DELETE SET NULL,
    name        VARCHAR(255) NOT NULL,
    note        VARCHAR(2000),
    geometry    geometry(Point, 4326) NOT NULL,
    color       VARCHAR(24) NOT NULL DEFAULT '#22C5E8',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_places_user_created ON saved_places (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_places_folder_id ON saved_places (folder_id);
CREATE INDEX IF NOT EXISTS idx_saved_places_geometry ON saved_places USING GIST (geometry);

CREATE TABLE IF NOT EXISTS tours (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       VARCHAR(180) NOT NULL,
    description VARCHAR(2000),
    is_public   BOOLEAN NOT NULL DEFAULT FALSE,
    slug        VARCHAR(64) NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tours_user_created ON tours (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tour_stops (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tour_id         UUID NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL,
    name            VARCHAR(180) NOT NULL,
    narration       VARCHAR(2000) NOT NULL,
    geometry        geometry(Point, 4326) NOT NULL,
    camera_heading  DOUBLE PRECISION NOT NULL DEFAULT 0,
    camera_pitch    DOUBLE PRECISION NOT NULL DEFAULT -45,
    camera_height   DOUBLE PRECISION NOT NULL DEFAULT 45000,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tour_stops_tour_pos ON tour_stops (tour_id, position);
CREATE INDEX IF NOT EXISTS idx_tour_stops_geometry ON tour_stops USING GIST (geometry);

CREATE TABLE IF NOT EXISTS annotations (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_code VARCHAR(64),
    geometry     geometry(Geometry, 4326) NOT NULL,
    text         VARCHAR(2000) NOT NULL,
    color        VARCHAR(24) NOT NULL DEFAULT '#22C5E8',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_annotations_user_created ON annotations (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_annotations_session_code ON annotations (session_code);
CREATE INDEX IF NOT EXISTS idx_annotations_geometry ON annotations USING GIST (geometry);

CREATE TABLE IF NOT EXISTS assistant_usage (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    usage_date  DATE NOT NULL,
    token_count INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_assistant_usage_user_date ON assistant_usage (user_id, usage_date);

CREATE TABLE IF NOT EXISTS collab_sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    share_code  VARCHAR(32) NOT NULL UNIQUE,
    owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       VARCHAR(180) NOT NULL,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
