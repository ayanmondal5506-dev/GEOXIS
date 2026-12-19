# GEOXIS Architecture

© 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.

## Monorepo Layout
- `/frontend` — React 18 + strict TypeScript + Vite + CesiumJS + MapLibre GL + Tailwind CSS + Framer Motion + Zustand
- `/backend` — Spring Boot 3 (Java 21) + Spring Security (JWT) + Spring Data JPA + Redis + Spring WebSocket + OpenAPI
- `/docker-compose.yml` — Local multi-container orchestration (`frontend`, `backend`, `postgres`, `redis`)

## Frontend Architecture
- **Route Splitting (`src/App.tsx`)**: `/` serves `LandingPage.tsx`; `/app` lazy-loads `GlobeExplorer.tsx` so the Cesium bundle (~4.2 MB) is never downloaded on the landing page.
- **Imperative Globe Boundary (`src/components/CesiumGlobe.tsx`)**:
  - `Cesium.Viewer` is created once inside `useEffect` and never re-rendered via React state.
  - Exposes `GlobeApi` (`flyTo`, `zoomIn`, `zoomOut`, `resetNorth`, `tiltUp`, `tiltDown`, `toggleLayer`, `setTime`, `addAnnotation`, `setLighting`, `setQuality`, `getCameraState`).
  - Automatically pauses `useDefaultRenderLoop` when `document.visibilityState === 'hidden'`.
- **Modular Live Layers (`src/layers/liveLayers.ts`)**:
  - Each layer (`earthquakes`, `wildfires`, `flights`) implements `enable`, `disable`, and `dispose`, throttles polling, and caps entities (`MAX_ENTITIES = 150`).
- **Tap-to-Open Local Map (`src/components/LocalMapPanel.tsx`)**:
  - Distinguishes clicks from drags (`< 5px`, `< 300ms`), drops a pin, flies down, and opens MapLibre GL (OpenStreetMap tiles), Nominatim reverse geocoding, and Open-Meteo live weather.

## Backend Architecture (`/backend`)
- **Security (`com.geoxis.security`)**:
  - `JwtService` + `JwtAuthenticationFilter` (stateless Bearer JWT access/refresh tokens)
  - `RateLimitFilter` (30 req/min on `/api/ai/**` and `/api/auth/**`; 120 req/min standard)
  - `SecurityConfig` (BCrypt password hashing, configurable CORS)
- **Persistence (`com.geoxis.domain`)**:
  - `UserAccount`, `SavedPlace`, `Tour`, `Annotation`, `CollabSession` stored in PostgreSQL/PostGIS (`H2` in test profile).
- **APIs (`com.geoxis.api`, `com.geoxis.clouds`)**:
  - `/api/auth/*`, `/api/places/*`, `/api/tours/*`, `/api/annotations/*`, `/api/sessions/*`, `/api/cesium/token`, `/api/ai/command`, `/api/clouds/*`.
- **Real-Time Collaboration (`com.geoxis.ws`)**:
  - `/ws/collab` and `/ws/live` scoped by `?session=CODE` via `CollabWebSocketHandler`.
