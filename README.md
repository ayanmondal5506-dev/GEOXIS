# GEOXIS — 3D Earth Explorer

© 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.

GEOXIS (Geo + Axis, pronounced *"jee-oh-ZISS"*) is a real-time 3D Earth explorer built with React 18, TypeScript (strict), Vite, CesiumJS, MapLibre GL, Tailwind CSS, Framer Motion, and Spring Boot 3 (Java 21) with PostgreSQL/PostGIS and Redis.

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
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8080`
- Swagger / OpenAPI Docs: `http://localhost:8080/swagger-ui.html`

---

## Running Frontend & Backend Separately

### 1. Frontend (`/frontend`)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
Build for production:
```powershell
npm.cmd run build
```

### 2. Backend (`/backend`)
Requires Java 21, Maven 3.9+, PostgreSQL (PostGIS), and Redis:
```powershell
cd backend
mvn spring-boot:run
```
Run service unit tests (uses H2 in-memory DB via `application-test.yml`):
```powershell
mvn test -Dspring.profiles.active=test
```

---

## Environment Variables & API Keys

| Variable | Side | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `CESIUM_ION_TOKEN` | Backend | Optional | Cesium World Terrain + Bing Aerial + Black Marble (falls back to free Esri + NASA GIBS) |
| `VITE_CESIUM_ION_TOKEN` | Frontend | Optional | Standalone frontend-only dev without backend |
| `CLAUDE_API_KEY` | Backend | Optional | Anthropic Claude AI tool-calling (`POST /api/ai/command`); deterministic fallback if unset |
| `OPENWEATHERMAP_API_KEY` | Backend | Optional | Fallback cloud tile source in `CloudPipelineService` |
| `JWT_SECRET` | Backend | Prod Required | 256-bit+ HMAC key for access/refresh JWTs |
| `CORS_ALLOWED_ORIGINS` | Backend | Optional | Comma-separated frontend origins |
| `VITE_API_BASE_URL` | Frontend | Optional | Backend API origin (default `http://localhost:8080`) |

### Free vs Paid Services
- **Free / Open Data**: Esri World Imagery, NASA EOSDIS GIBS / Black Marble, NASA EONET, NOAA GFS, USGS Earthquakes, OpenStreetMap + Nominatim, Open-Meteo, OpenSky Network.
- **Freemium / Paid Tiers**: Cesium ion (generous free Community tier; paid above quota), Anthropic Claude API (pay-as-you-go), OpenWeatherMap (free tier + paid tiers).

---

## Deployment Checklist
- **Frontend (Cloudflare Pages / Netlify / Vercel)**:
  - Root directory: `frontend`
  - Build command: `npm ci && npm run build`
  - Output directory: `dist`
  - Configure SPA fallback rewrite (`/* -> /index.html`)
  - Set `VITE_API_BASE_URL` to your hosted backend URL
- **Backend (Fly.io / Render / Railway / Cloud Run / ECS)**:
  - Build using `backend/Dockerfile`
  - Attach managed PostgreSQL (with `postgis` extension) and Redis
  - Set `JWT_SECRET`, `CORS_ALLOWED_ORIGINS`, `CESIUM_ION_TOKEN`, `CLAUDE_API_KEY`, and `GEOXIS_CACHE_TYPE=redis`
  - Enforce HTTPS and verify `/api/health` returns `{"status":"ok"}`

## Project Update
Learning Git and GitHub with GEOXIS.
