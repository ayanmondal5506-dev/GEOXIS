/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import * as Cesium from 'cesium';
import { twoline2satrec } from 'satellite-pure/io';
import { gstime, propagate } from 'satellite-pure/propagation';
import { degreesLat, degreesLong, eciToGeodetic } from 'satellite-pure/transforms';
import type { SatRec } from 'satellite-pure/satrec';
import { ApiError, geoxisApi } from '../api/geoxisClient';
import { useGlobeStore } from '../store/useGlobeStore';
import type { QualityLevel, SelectedEntityInfo } from '../types/globe';

export interface LiveLayerModule {
  id: string;
  enable: (viewer: Cesium.Viewer) => Promise<void> | void;
  disable: (viewer: Cesium.Viewer) => void;
  dispose: (viewer: Cesium.Viewer) => void;
  refresh?: (viewer: Cesium.Viewer) => Promise<void> | void;
}

function formatDataTimestamp(iso: string | undefined, stale: boolean): string {
  const hhmm =
    iso && iso.length >= 16
      ? iso.slice(11, 16) + ' UTC'
      : new Date().toISOString().slice(11, 16) + ' UTC';
  return stale ? `${hhmm} (cached)` : hhmm;
}

function capForQuality(quality: QualityLevel, low: number, med: number, high: number): number {
  if (quality === 'low') return low;
  if (quality === 'medium') return med;
  return high;
}

const entityMetaMap = new WeakMap<Cesium.Entity, SelectedEntityInfo>();

export function getEntityMeta(entity: unknown): SelectedEntityInfo | null {
  if (entity instanceof Cesium.Entity) {
    return entityMetaMap.get(entity) ?? null;
  }
  return null;
}

export interface LiveIssTelemetry {
  name: string;
  latitude: number;
  longitude: number;
  altitudeKm: number;
  speedKmS: number;
  updatedAtIso: string;
}

let latestIssTelemetry: LiveIssTelemetry | null = null;
const issListeners = new Set<(telemetry: LiveIssTelemetry) => void>();

export function getLiveIssTelemetry(): LiveIssTelemetry | null {
  return latestIssTelemetry;
}

export function waitForIssTelemetry(timeoutMs = 5000, maxAgeMs = 15_000): Promise<LiveIssTelemetry | null> {
  if (latestIssTelemetry && Date.now() - Date.parse(latestIssTelemetry.updatedAtIso) <= maxAgeMs) {
    return Promise.resolve(latestIssTelemetry);
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      issListeners.delete(onUpdate);
      resolve(latestIssTelemetry);
    }, timeoutMs);
    const onUpdate = (telemetry: LiveIssTelemetry) => {
      window.clearTimeout(timer);
      issListeners.delete(onUpdate);
      resolve(telemetry);
    };
    issListeners.add(onUpdate);
  });
}

const PLANE_SVG_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">' +
      '<path d="M12 2L14.5 9.5L21 13V15L14.5 13L14 19L17 21V22.5L12 21L7 22.5V21L10 19L9.5 13L3 15V13L9.5 9.5L12 2Z" ' +
      'fill="#38bdf8" stroke="#0b121c" stroke-width="1.2" stroke-linejoin="round"/>' +
    '</svg>'
  );

function depthColor(depthKm: number): Cesium.Color {
  if (depthKm < 70) return Cesium.Color.fromCssColorString('#22C5E8').withAlpha(0.9); // shallow
  if (depthKm < 300) return Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.9); // intermediate
  return Cesium.Color.fromCssColorString('#ef4444').withAlpha(0.9); // deep
}

export function createEarthquakesLayer(): LiveLayerModule {
  let entities: Cesium.Entity[] = [];
  let timer: number | null = null;
  let active = false;

  const clearEntities = (viewer: Cesium.Viewer) => {
    entities.forEach((e) => viewer.entities.remove(e));
    entities = [];
  };

  const load = async (viewer: Cesium.Viewer) => {
    if (!active || document.visibilityState === 'hidden') return;
    const store = useGlobeStore.getState();
    store.setLiveLayerStatus('earthquakes', { loading: true, error: null, rateLimited: false });

    try {
      const env = await geoxisApi.getEarthquakes(store.earthquakeRange);
      const data = env.data;
      if (!active) return;

      clearEntities(viewer);
      const cap = capForQuality(store.quality, 80, 150, 250);
      const nowMs = Date.now();
      const features = (data.features ?? []).slice(0, cap);

      entities = features.map((f) => {
        const [lon, lat, depthKmRaw] = f.geometry.coordinates;
        const mag = f.properties.mag ?? 2.5;
        const depthKm = Number.isFinite(depthKmRaw) ? depthKmRaw : 10;
        const timeMs = f.properties.time ?? nowMs;
        const isRecent = nowMs - timeMs < 3_600_000;
        const baseSize = Math.min(Math.max(5 + (mag - 2) * 2.6, 5), 18);
        const color = depthColor(depthKm);

        const entity = viewer.entities.add({
          name: `M${mag.toFixed(1)} — ${f.properties.place ?? 'Earthquake'}`,
          position: Cesium.Cartesian3.fromDegrees(lon, lat),
          point: {
            pixelSize: isRecent
              ? new Cesium.CallbackProperty(() => {
                  const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.005);
                  return baseSize + pulse * 4;
                }, false)
              : baseSize,
            color,
            outlineColor: isRecent ? Cesium.Color.WHITE : Cesium.Color.BLACK,
            outlineWidth: isRecent ? 1.5 : 1,
          },
        });

        entityMetaMap.set(entity, {
          kind: 'earthquake',
          id: f.id,
          magnitude: mag,
          depthKm,
          place: f.properties.place ?? 'Unknown location',
          timeIso: new Date(timeMs).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
          url: f.properties.url ?? 'https://earthquake.usgs.gov/',
        });

        return entity;
      });

      store.setLiveLayerStatus('earthquakes', {
        loading: false,
        error: null,
        lastUpdatedLabel: formatDataTimestamp(env.fetchedAt, env.stale),
        count: entities.length,
      });
    } catch (err) {
      if (!active) return;
      store.setLiveLayerStatus('earthquakes', {
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load earthquake data.',
      });
    }
  };

  return {
    id: 'earthquakes',
    async enable(viewer) {
      active = true;
      await load(viewer);
      if (timer !== null) clearInterval(timer);
      timer = window.setInterval(() => void load(viewer), 60_000);
    },
    async refresh(viewer) {
      if (active) await load(viewer);
    },
    disable(viewer) {
      active = false;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      clearEntities(viewer);
      useGlobeStore.getState().setLiveLayerStatus('earthquakes', { loading: false, count: 0 });
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}

interface ParsedSat {
  name: string;
  satrec: SatRec;
  isIss: boolean;
  entity: Cesium.Entity;
}

export function createSatellitesLayer(): LiveLayerModule {
  let sats: ParsedSat[] = [];
  let issOrbitEntity: Cesium.Entity | null = null;
  let timer: number | null = null;
  let active = false;

  const clearAll = (viewer: Cesium.Viewer) => {
    sats.forEach((s) => viewer.entities.remove(s.entity));
    sats = [];
    if (issOrbitEntity) {
      viewer.entities.remove(issOrbitEntity);
      issOrbitEntity = null;
    }
  };

  const propagateAll = () => {
    if (!active || document.visibilityState === 'hidden') return;
    const now = new Date();
    const gmst = gstime(now);

    for (const item of sats) {
      const pv = propagate(item.satrec, now);
      const posEci = pv?.position;
      const velEci = pv?.velocity;
      if (!posEci || typeof posEci === 'boolean') continue;

      const geo = eciToGeodetic(posEci, gmst);
      const lon = degreesLong(geo.longitude);
      const lat = degreesLat(geo.latitude);
      const altMeters = Math.max(100_000, geo.height * 1000);

      item.entity.position = new Cesium.ConstantPositionProperty(
        Cesium.Cartesian3.fromDegrees(lon, lat, altMeters)
      );

      let speedKmS = 7.66;
      if (velEci && typeof velEci !== 'boolean') {
        speedKmS = Math.hypot(velEci.x, velEci.y, velEci.z);
      }

      entityMetaMap.set(item.entity, {
        kind: 'satellite',
        id: item.name,
        name: item.name,
        altitudeKm: geo.height,
        speedKmS,
        isIss: item.isIss,
      });
      if (item.isIss) {
        const snapshot: LiveIssTelemetry = {
          name: item.name,
          latitude: Number(degreesLat(geo.latitude).toFixed(4)),
          longitude: Number(degreesLong(geo.longitude).toFixed(4)),
          altitudeKm: Number(geo.height.toFixed(1)),
          speedKmS: Number(speedKmS.toFixed(2)),
          updatedAtIso: new Date().toISOString(),
        };
        latestIssTelemetry = snapshot;
        for (const listener of issListeners) {
          listener(snapshot);
        }
      }
    }
  };

  const buildIssOrbitPath = (viewer: Cesium.Viewer, issSatrec: SatRec) => {
    const positions: Cesium.Cartesian3[] = [];
    const baseMs = Date.now();
    // ~92 min orbital period sampled every 2 minutes
    for (let m = 0; m <= 94; m += 2) {
      const t = new Date(baseMs + m * 60_000);
      const pv = propagate(issSatrec, t);
      if (pv?.position && typeof pv.position !== 'boolean') {
        const gmst = gstime(t);
        const geo = eciToGeodetic(pv.position, gmst);
        positions.push(
          Cesium.Cartesian3.fromDegrees(
            degreesLong(geo.longitude),
            degreesLat(geo.latitude),
            Math.max(150_000, geo.height * 1000)
          )
        );
      }
    }
    if (positions.length > 2) {
      issOrbitEntity = viewer.entities.add({
        name: 'ISS Orbit (illustrative)',
        polyline: {
          positions,
          width: 1.5,
          material: new Cesium.PolylineDashMaterialProperty({
            color: Cesium.Color.fromCssColorString('#22C5E8').withAlpha(0.6),
            dashLength: 12,
          }),
        },
      });
    }
  };

  const load = async (viewer: Cesium.Viewer) => {
    if (!active) return;
    const store = useGlobeStore.getState();
    store.setLiveLayerStatus('satellites', { loading: true, error: null, rateLimited: false });

    try {
      const tleRes = await geoxisApi.getSatellitesTle(store.satelliteGroup);
      const raw = tleRes.text;
      if (!active) return;

      clearAll(viewer);
      const lines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      const cap = capForQuality(store.quality, 60, 150, 250);
      const parsed: ParsedSat[] = [];
      let issRec: SatRec | null = null;

      for (let i = 0; i + 2 < lines.length && parsed.length < cap; ) {
        const line0 = lines[i]!;
        const line1 = lines[i + 1]!;
        const line2 = lines[i + 2]!;
        if (line1.startsWith('1 ') && line2.startsWith('2 ')) {
          const name = line0.replace(/^0\s+/, '');
          const satrec = twoline2satrec(line1, line2);
          const isIss = name.toUpperCase().includes('ISS (ZARYA)') || line1.startsWith('1 25544');
          if (isIss) issRec = satrec;

          const entity = viewer.entities.add({
            name,
            point: {
              pixelSize: isIss ? 10 : 4.5,
              color: isIss
                ? Cesium.Color.fromCssColorString('#22C5E8')
                : Cesium.Color.fromCssColorString('#e2e8f0').withAlpha(0.88),
              outlineColor: isIss ? Cesium.Color.WHITE : Cesium.Color.BLACK,
              outlineWidth: isIss ? 2 : 1,
            },
            label: isIss
              ? {
                  text: 'ISS',
                  font: 'bold 11px "JetBrains Mono", monospace',
                  fillColor: Cesium.Color.fromCssColorString('#22C5E8'),
                  outlineColor: Cesium.Color.BLACK,
                  outlineWidth: 2,
                  style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                  pixelOffset: new Cesium.Cartesian2(0, -14),
                }
              : undefined,
          });

          parsed.push({ name, satrec, isIss, entity });
          i += 3;
        } else {
          i += 1;
        }
      }

      sats = parsed;
      if (issRec) {
        buildIssOrbitPath(viewer, issRec);
      }
      propagateAll();

      store.setLiveLayerStatus('satellites', {
        loading: false,
        error: null,
        lastUpdatedLabel: formatDataTimestamp(tleRes.fetchedAt, tleRes.stale),
        count: sats.length,
      });
    } catch (err) {
      if (!active) return;
      store.setLiveLayerStatus('satellites', {
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load satellite TLE data.',
      });
    }
  };

  return {
    id: 'satellites',
    async enable(viewer) {
      active = true;
      await load(viewer);
      const intervalMs = useGlobeStore.getState().quality === 'low' ? 2000 : 1000;
      if (timer !== null) clearInterval(timer);
      timer = window.setInterval(propagateAll, intervalMs);
    },
    async refresh(viewer) {
      if (active) await load(viewer);
    },
    disable(viewer) {
      active = false;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      clearAll(viewer);
      useGlobeStore.getState().setLiveLayerStatus('satellites', { loading: false, count: 0 });
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}

export function createFlightsLayer(): LiveLayerModule {
  const entityMap = new Map<string, Cesium.Entity>();
  let timer: number | null = null;
  let active = false;

  const clearAll = (viewer: Cesium.Viewer) => {
    entityMap.forEach((e) => viewer.entities.remove(e));
    entityMap.clear();
  };

  const load = async (viewer: Cesium.Viewer) => {
    if (!active || document.visibilityState === 'hidden') return;
    const store = useGlobeStore.getState();
    store.setLiveLayerStatus('flights', { loading: true, error: null, rateLimited: false });

    try {
      // Query centered around current camera view (defaults to Europe/Atlantic busy corridor)
      const cam = viewer.camera.positionCartographic;
      const centerLat = Cesium.Math.clamp(Cesium.Math.toDegrees(cam.latitude), -65, 65);
      const centerLon = Cesium.Math.toDegrees(cam.longitude);
      const lamin = Math.max(-80, centerLat - 18).toFixed(1);
      const lamax = Math.min(80, centerLat + 18).toFixed(1);
      const lomin = Math.max(-180, centerLon - 22).toFixed(1);
      const lomax = Math.min(180, centerLon + 22).toFixed(1);

      const env = await geoxisApi.getFlights(`${lamin},${lomin},${lamax},${lomax}`);
      const data = env.data;
      if (!active) return;

      const cap = capForQuality(store.quality, 60, 120, 200);
      const altMeters = viewer.camera.positionCartographic.height;
      // Thin density at high orbit zoom to avoid clutter
      const stride = altMeters > 6_000_000 ? 2 : 1;

      const valid = (data.states ?? [])
        .filter((s) => s[5] !== null && s[6] !== null && !s[8])
        .filter((_, idx) => idx % stride === 0)
        .slice(0, cap);

      const seenIds = new Set<string>();
      const now = Cesium.JulianDate.now();
      const nextTime = Cesium.JulianDate.addSeconds(now, 22, new Cesium.JulianDate());

      for (const s of valid) {
        const icao = s[0];
        const callsign = (s[1] ?? icao).trim() || icao;
        const country = s[2] || 'Unknown';
        const lon = s[5]!;
        const lat = s[6]!;
        const alt = Math.max(500, s[7] ?? 10_000);
        const speedMs = s[9] ?? 220;
        const headingDeg = s[10] ?? 0;

        seenIds.add(icao);
        const currentPos = Cesium.Cartesian3.fromDegrees(lon, lat, alt);

        // Estimate position ~22s ahead for smooth motion interpolation
        const headingRad = Cesium.Math.toRadians(headingDeg);
        const distM = speedMs * 22;
        const dLat = (distM * Math.cos(headingRad)) / 111_320;
        const dLon =
          (distM * Math.sin(headingRad)) /
          (111_320 * Math.max(0.2, Math.cos(Cesium.Math.toRadians(lat))));
        const futurePos = Cesium.Cartesian3.fromDegrees(lon + dLon, lat + dLat, alt);

        const posProp = new Cesium.SampledPositionProperty();
        posProp.addSample(now, currentPos);
        posProp.addSample(nextTime, futurePos);
        posProp.forwardExtrapolationType = Cesium.ExtrapolationType.HOLD;

        let entity = entityMap.get(icao);
        if (!entity) {
          entity = viewer.entities.add({
            name: `Flight ${callsign}`,
            position: posProp,
            billboard: {
              image: PLANE_SVG_DATA_URI,
              width: 16,
              height: 16,
              rotation: -Cesium.Math.toRadians(headingDeg),
            },
          });
          entityMap.set(icao, entity);
        } else {
          entity.position = posProp;
          if (entity.billboard) {
            entity.billboard.rotation = new Cesium.ConstantProperty(
              -Cesium.Math.toRadians(headingDeg)
            );
          }
        }

        entityMetaMap.set(entity, {
          kind: 'flight',
          id: icao,
          callsign,
          altitudeM: alt,
          speedMs,
          originCountry: country,
          headingDeg,
        });
      }

      // Remove stale aircraft no longer in window
      for (const [id, ent] of entityMap.entries()) {
        if (!seenIds.has(id)) {
          viewer.entities.remove(ent);
          entityMap.delete(id);
        }
      }

      store.setLiveLayerStatus('flights', {
        loading: false,
        error: null,
        rateLimited: false,
        lastUpdatedLabel: formatDataTimestamp(env.fetchedAt, env.stale),
        count: entityMap.size,
      });
    } catch (err) {
      if (!active) return;
      const rateLimited = err instanceof ApiError && err.status === 429;
      store.setLiveLayerStatus('flights', {
        loading: false,
        rateLimited,
        error: err instanceof Error ? err.message : 'Unable to load live flight telemetry.',
      });
    }
  };

  return {
    id: 'flights',
    async enable(viewer) {
      active = true;
      await load(viewer);
      const pollMs = useGlobeStore.getState().quality === 'low' ? 30_000 : 20_000;
      if (timer !== null) clearInterval(timer);
      timer = window.setInterval(() => void load(viewer), pollMs);
    },
    async refresh(viewer) {
      if (active) await load(viewer);
    },
    disable(viewer) {
      active = false;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      clearAll(viewer);
      useGlobeStore.getState().setLiveLayerStatus('flights', { loading: false, count: 0 });
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}

export function createWildfiresLayer(): LiveLayerModule {
  let entities: Cesium.Entity[] = [];

  return {
    id: 'wildfires',
    async enable(viewer) {
      try {
        const env = await geoxisApi.getWildfires();
        const data = env.data;
        entities.forEach((e) => viewer.entities.remove(e));
        entities = (data.events ?? []).slice(0, 120).flatMap((ev) => {
          const coords = ev.geometry?.[0]?.coordinates;
          if (!coords) return [];
          return [
            viewer.entities.add({
              name: ev.title,
              position: Cesium.Cartesian3.fromDegrees(coords[0], coords[1]),
              point: {
                pixelSize: 8,
                color: Cesium.Color.fromCssColorString('#f97316').withAlpha(0.9),
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 1,
              },
            }),
          ];
        });
      } catch {
        // Ignore transient errors
      }
    },
    disable(viewer) {
      entities.forEach((e) => viewer.entities.remove(e));
      entities = [];
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}
