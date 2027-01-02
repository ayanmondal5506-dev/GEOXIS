# GEOXIS — 3D Earth Explorer

© 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.

GEOXIS (Geo + Axis, pronounced *"jee-oh-ZISS"*) is a real-time 3D Earth explorer built with React 18, TypeScript (strict), Vite, CesiumJS, MapLibre GL, Tailwind CSS, Framer Motion, Spring Boot 3 (Java 21), and Redis.

---

## Routes
- `/` — Static-friendly SEO landing page (`LandingPage.tsx`)
- `/app` — Full-screen 3D Earth Explorer (`GlobeExplorer.tsx`) with deep-link support (`?lat=...&lon=...`)

---

## Quick Start (Full Stack via Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

### Hot-Reload Development Mode
```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

### Exposed Ports & Endpoints
| Service | Port | URL / Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| Frontend (Nginx / Vite) | `5173` | `http://localhost:5173` | Web UI + reverse proxy for `/api/` |
| Backend (Spring Boot 3) | `8080` | `http://localhost:8080/api/v1/*` | Auth, PostGIS CRUD, proxy, Redis cache, rate limit |
| PostgreSQL 16 + PostGIS | `5432` | `jdbc:postgresql://localhost:5432/geoxis` | Persistent spatial database (Flyway migrations) |
| Redis Cache | `6379` | `redis://localhost:6379` | Cache-only (`allkeys-lru`, password protected) |
| MailHog (Dev SMTP & UI) | `8025` / `1025` | `http://localhost:8025` | Captures verification & password reset emails locally |

Flyway runs `backend/src/main/resources/db/migration/V1__phase4_postgis_schema.sql` automatically at backend startup (`SPRING_JPA_DDL_AUTO=validate` in production).

---

## Running Frontend & Backend Separately (Without Docker)

### 1. Start Redis (Optional for local backend dev)
Start Redis on `localhost:6379` (matching `REDIS_PASSWORD` in `.env`, or leave `REDIS_PASSWORD` empty for local unauthenticated Redis). If Redis is unavailable, `SingleFlightCacheService` falls back cleanly to an in-memory store.

### 2. Backend (`/backend`)
Requires Java 21 and Maven 3.9+:
```powershell
cd backend
mvn spring-boot:run
```
Run unit and Testcontainers Redis integration tests (integration test skips cleanly if Docker is unavailable):
```powershell
mvn test
```

### 3. Frontend (`/frontend`)
Requires Node.js 20+:
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
Set `BACKEND_URL=http://localhost:8080` when running `vite` so `/api/v1/*` forwards to the local Spring Boot backend (otherwise Vite's dev middleware serves local fallback responses without exposing keys).

Build for production:
```powershell
npm.cmd run build
```

Run automated desktop & mobile-emulation performance benchmark (4x CPU throttling + Slow 4G / Fast 3G via Chrome/Edge CDP, writes `frontend/perf-reports/latest.json`):
```powershell
npm.cmd run perf -- --assert
```

---

## Environment Variables & API Keys

All secrets stay on the backend (`CESIUM_ION_TOKEN` is delivered on demand via `/api/v1/cesium/token` and never bundled into frontend assets).

| Variable | Side | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | Database/Backend | `geoxis` | PostgreSQL 16 + PostGIS credentials |
| `SPRING_DATASOURCE_URL` | Backend | `jdbc:postgresql://postgres:5432/geoxis` | PostGIS JDBC connection URL |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_FROM` | Backend | `mailhog` / `1025` | SMTP server (MailHog UI at `http://localhost:8025` in dev) |
| `COOKIE_SECURE` | Backend | `false` (`true` on HTTPS) | `Secure` attribute for `httpOnly` refresh cookies |
| `GEOXIS_OAUTH_GOOGLE_ENABLED` | Backend | `false` | Optional Google OAuth2/OIDC sign-in feature flag |
| `CESIUM_ION_TOKEN` | Backend | *(empty)* | Cesium World Terrain + Aerial + Black Marble (falls back to Esri + NASA GIBS) |
| `CLAUDE_API_KEY` | Backend | *(empty)* | Anthropic Claude API key for the SSE AI Assistant |
| `ASSISTANT_MODEL` | Backend | `claude-sonnet-5-6` | Anthropic Claude model identifier |
| `ASSISTANT_ENABLED` | Backend | `true` | Kill switch for `/api/v1/assistant/chat` |
| `ASSISTANT_LOCAL_FALLBACK` | Backend | `true` | Deterministic offline tool simulator when `CLAUDE_API_KEY` is blank |
| `ASSISTANT_RATE_LIMIT_PER_MIN` | Backend | `15` | Assistant requests/minute per IP |
| `ASSISTANT_DAILY_TOKEN_BUDGET` | Backend | `60000` | Daily token cap per IP for the Assistant |
| `OPENWEATHERMAP_API_KEY` | Backend | *(empty)* | Optional fallback cloud tile key |
| `JWT_SECRET` | Backend | dev fallback | 256-bit+ HMAC secret |
| `GEOXIS_ADMIN_KEY` | Backend | `dev-admin-key` | Required `X-Admin-Key` header for `DELETE /api/v1/admin/cache` |
| `SPRING_REDIS_HOST` | Backend | `redis` (`localhost` standalone) | Redis hostname |
| `SPRING_REDIS_PORT` | Backend | `6379` | Redis port |
| `REDIS_PASSWORD` | Redis/Backend | *(set in `.env`)* | Redis `--requirepass` authentication |
| `GEOXIS_CACHE_TYPE` | Backend | `redis` | Spring cache provider (`redis` or `simple`) |
| `CORS_ALLOWED_ORIGINS` | Backend | `http://localhost:5173,...` | Allowed browser origins for CORS + `/api/v1/cesium/token` |
| `NOMINATIM_USER_AGENT` | Backend | `GEOXIS-Explorer/1.0 (https://geoxis.app)` | Compliant `User-Agent` sent to OpenStreetMap Nominatim |
| `CACHE_TTL_EARTHQUAKES_SEC` | Backend | `120` | USGS earthquakes cache TTL (seconds) |
| `CACHE_TTL_FLIGHTS_SEC` | Backend | `20` | OpenSky flights cache TTL (seconds) |
| `CACHE_TTL_SATELLITES_SEC` | Backend | `21600` | CelesTrak TLE cache TTL (seconds) |
| `CACHE_TTL_WEATHER_SEC` | Backend | `600` | Open-Meteo weather cache TTL (seconds) |
| `CACHE_TTL_GEOCODE_SEC` | Backend | `1209600` | Nominatim search & reverse geocode TTL (14 days) |
| `CACHE_TTL_CLOUDS_SEC` | Backend | `10800` | NOAA GFS cloud pipeline TTL (seconds) |
| `RATE_LIMIT_PER_IP_PER_MIN` | Backend | `90` | Sustained requests/minute per IP |
| `RATE_LIMIT_BURST` | Backend | `30` | Token-bucket burst capacity per IP |
| `VITE_API_BASE_URL` | Frontend | `http://localhost:8080` (empty in Nginx/Vite proxy) | Backend origin for `/api/v1/*` calls |

### Free vs Paid Data Services
- **Free / Open Data**: Esri World Imagery, NASA EOSDIS GIBS / Black Marble, NASA EONET, NOAA GFS, USGS Earthquakes, OpenStreetMap + Nominatim, Open-Meteo, CelesTrak, OpenSky Network.
- **Freemium / Paid Tiers**: Cesium ion (Community free tier), Anthropic Claude API (AI Assistant), OpenWeatherMap.

---

## Database Backups & Restore (`pg_dump` / `pg_restore`)

Daily custom-format (`-Fc`) backups are provided in `scripts/backup-db.sh` (Linux/macOS cron) and `scripts/backup-db.ps1` (Windows PowerShell).

### Create a backup manually
```powershell
.\scripts\backup-db.ps1
```
```bash
# Example daily Linux cron (02:15 UTC):
15 2 * * * /path/to/GEOXIS/scripts/backup-db.sh >> /var/log/geoxis-backup.log 2>&1
```

### Restore a backup into Docker PostGIS
```bash
docker compose exec -T postgres pg_restore -U geoxis -d geoxis --clean --if-exists < backups/postgres/geoxis_YYYYMMDDTHHMMSSZ.dump
```

---

## Project Update
Learning Git and GitHub with GEOXIS.
