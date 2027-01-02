# GEOXIS Architecture

© 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.

## Monorepo Layout
- `/frontend` — React 18 + strict TypeScript + Vite + CesiumJS + MapLibre GL + Tailwind CSS + Framer Motion + Zustand
- `/backend` — Spring Boot 3 (Java 21) + Redis (Lettuce) + Spring Cache + Bucket-based Rate Limiter + Micrometer + OpenAPI
- `/docker-compose.yml` — Minimal production-like stack (`frontend`, `backend`, `redis`, shared `geoxis-net` bridge; `postgres` PostGIS service commented out until Phase 4)
- `/docker-compose.dev.yml` — Vite hot-reload override proxying `/api/v1/*` to the backend container

---

## Frontend Architecture (`/frontend`)
- **Route Splitting (`src/App.tsx`)**: `/` serves `LandingPage.tsx`; `/app` lazy-loads `GlobeExplorer.tsx` so CesiumJS is not loaded on the marketing route.
- **Imperative Globe Boundary (`src/components/CesiumGlobe.tsx`)**:
  - `Cesium.Viewer` initializes once in `useEffect` and never re-renders on React state updates.
  - Exposes `GlobeApi` (`flyTo`, `zoomIn`, `zoomOut`, `resetNorth`, `tiltUp`, `tiltDown`, `toggleLayer`, `setTime`, `addAnnotation`, `setLighting`, `setQuality`, `getCameraState`).
  - Fetches Cesium ion access token dynamically at startup from `GET /api/v1/cesium/token` (`VITE_CESIUM_ION_TOKEN` is never bundled).
- **Single Typed API Client (`src/api/geoxisClient.ts`)**:
  - Every data call in `liveLayers.ts`, `GeocoderSearch.tsx`, `CommandPalette.tsx`, `AiAssistantBar.tsx`, `LocalMapPanel.tsx`, and `CesiumGlobe.tsx` routes exclusively through `/api/v1/*`.
  - Browser code never contacts third-party APIs directly and never holds API secrets.
  - Unwraps backend envelopes (`{ stale, cacheHit, fetchedAt, data }`) and surfaces `429 Retry-After` and stale-cache timestamps cleanly to UI components.

---

## Minimal Backend Proxy & Caching Flow (`/backend`)

```text
Browser ─► Nginx/Vite (/api/v1/*) ─► RateLimitFilter ─► V1ProxyController
                                                              │
                                                              ▼
                                                        V1ProxyService
                                                      (global cooldowns &
                                                       Nominatim User-Agent)
                                                              │
                                                              ▼
                                                   SingleFlightCacheService
                                                 ┌────────────┴────────────┐
                                           fresh hit                  cache miss
                                      (geoxis:v1:<k>)       (CompletableFuture lock)
                                             │                             │
                                             │                    fetch upstream HTTP
                                             │                      ├── ok  ─► store fresh + 24h stale key in Redis
                                             │                      └── err ─► read geoxis:v1:stale:<k> (stale=true)
                                             ▼                             ▼
                                     JSON Envelope { stale, cacheHit, fetchedAt, data }
```

### 1. API Proxy Endpoints (`/api/v1`)
- `GET /api/v1/earthquakes?range=day|week` — USGS M2.5+ GeoJSON feed (`120s` TTL)
- `GET /api/v1/wildfires` — NASA EONET open wildfire events (`15m` TTL)
- `GET /api/v1/flights?bbox=lamin,lomin,lamax,lomax` — OpenSky aircraft state vectors (`20s` TTL, 10s atomic global upstream cooldown)
- `GET /api/v1/satellites?group=stations|starlink|...` — CelesTrak TLE text (`6h` TTL, `X-Data-Timestamp` + `X-Data-Stale` headers)
- `GET /api/v1/weather?lat=&lon=` — Open-Meteo current conditions + 6h forecast (`10m` TTL)
- `GET /api/v1/geocode/search?q=` & `GET /api/v1/geocode/reverse?lat=&lon=` — Nominatim with `User-Agent` and synchronized 1.1s global spacing (`14d` TTL)
- `GET /api/v1/clouds/latest` & `GET /api/v1/clouds/latest.png` — Global cloud metadata + PNG texture (`ETag` / `If-None-Match` `304`, `Cache-Control: public, max-age=3600`)
- `GET /api/v1/gibs/resolve?date=YYYY-MM-DD&mode=auto|daily|monthly&lat=&lon=` & `GET /api/v1/gibs/tiles/{layer}/{date}/{tms}/{z}/{y}/{x}.{ext}` — NASA GIBS WMTS Time Machine date resolver (nearest-date & sensor fallback across `VIIRS_SNPP`, `MODIS_Terra`, `MODIS_Aqua`, `BlueMarble_NextGeneration`) + Redis-cached tile proxy (`30d` Redis TTL, SHA-256 `ETag`, `304 If-None-Match`, and `Cache-Control: public, max-age=31536000, immutable` for past dates; short TTL `max-age=900` only for today)
- `GET /api/v1/cesium/token` — Origin-validated Cesium ion token delivery (`Cache-Control: no-store`)
- `DELETE /api/v1/admin/cache?key=...` — Evicts a cached key (protected by `X-Admin-Key`)

### 6. Time Machine Mobile & Runtime Optimization (`deviceProfile.ts`, `timeMachineLayer.ts`)
- **Device Adaptation**: Detects `deviceMemory`, `hardwareConcurrency`, `NetworkInformation` (`saveData` / `effectiveType`), viewport/UA, and a 2.5s startup FPS probe (`< 24 fps`), clamping phone `resolutionScale` to `<= 1.5` (`<= 2.0` tablet/desktop) and auto-selecting Low/Medium/High with manual override in both Layers & Time Machine panels.
- **Browser LRU & Cancellation**: `timeMachineLayer.ts` maintains a bounded `Blob` LRU tile cache (`72` mobile / `180` desktop) decoded via `createImageBitmap`, aborts obsolete resolve/tile requests via `AbortController`, holds the active frame until next coarse tiles (`z <= 2`) are ready, preloads only the next 3 frames, prunes frames >2 steps behind, caps cached frames (`4` mobile / `8` desktop), uses strictly 2 Compare imagery layers with shader clip (`scene.splitPosition`), pauses when hidden/collapsed, and destroys all GPU layers & caches on exit/unmount.

### 2. Redis Caching & Single-Flight Stampede Protection (`SingleFlightCacheService`)
- Namespaced keys: `geoxis:v1:<domain>:<params>` and `geoxis:v1:stale:<domain>:<params>` (24h retention for stale fallback).
- Single-flight coalescing (`ConcurrentHashMap<String, CompletableFuture<CachedEntry>>`) guarantees that N concurrent requests for the same expired/missing key trigger only **one** upstream HTTP call.
- On upstream timeout/error, previously cached payload is returned with `"stale": true` and its original `fetchedAt` ISO timestamp.
- Redis runs cache-only (`--maxmemory 256mb --maxmemory-policy allkeys-lru --save "" --appendonly no`) with password authentication.
- If Redis is unreachable (e.g., standalone local tests), an internal `memoryStore` fallback keeps the proxy operational.

### 3. Rate Limiting & Security (`RateLimitFilter`, `SecurityConfig`)
- Per-IP token bucket (`RATE_LIMIT_BURST` burst, `RATE_LIMIT_PER_IP_PER_MIN` refill) returning `429 Too Many Requests` with `Retry-After: 10`.
- Strict input validation on coordinates (`[-90, 90]`, `[-180, 180]`), query lengths, and enum values.
- Strict CORS origin allowlist and HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`).

### 4. Scheduled Cloud Data Pipeline (`CloudPipelineService`)
- **Decision: Java (`BufferedImage` + `ImageIO`) over a Python worker container**:
  Running the 3-hour equirectangular texture generation in Java keeps the minimal deployment footprint to 3 containers (`frontend`, `backend`, `redis`) without provisioning an extra Python/GDAL/eccodes sidecar image, while still preserving cached PNG bytes, SHA-256 `ETag`, `Cache-Control`, and fallback behavior. A dedicated Python `cfgrib`/`xarray` worker can replace the generator behind `/api/v1/clouds/latest.png` later with zero frontend changes.

### 5. Observability
- Actuator health (`/actuator/health`, including Redis status) + `/actuator/metrics` + `/actuator/prometheus`.
- Micrometer counters: `geoxis.cache.hits`, `geoxis.cache.misses`, `geoxis.cache.stale`, `geoxis.upstream.errors`.

### 6. AI Assistant SSE Tool Loop
- `POST /api/v1/assistant/chat` streams SSE frames (`text`, `tool_call`, `tool_result_server`, `tool_rejected`, `done`, `error`) from `AssistantChatController` / `AssistantChatService` with `X-Accel-Buffering: no`.
- Only 12 whitelisted spatial tools (`fly_to`, `search_place`, `set_layer`, `set_imagery_date`, `set_compare`, `set_sun_time`, `open_place_panel`, `get_weather`, `get_earthquakes`, `start_tour`, `stop_tour`, `save_place`) pass strict JSON-schema validation in both `AssistantToolValidator` (Java) and `assistantTools.ts` (TypeScript).
- Read-only data tools (`search_place`, `get_weather`, `get_earthquakes`) run server-side through the Redis-cached `V1ProxyService`; viewer tools execute client-side against `GlobeApi` and return `tool_result` blocks in the next SSE round (capped at `max-tool-rounds: 6`). `save_place` pauses for explicit UI confirmation before mutating saved places.
- `AssistantSafeguardsService` enforces `ASSISTANT_ENABLED`, message/history length caps, per-IP Redis token-bucket rate limiting (`429` + `Retry-After`), per-IP daily token budgets, and non-PII metric logging.
