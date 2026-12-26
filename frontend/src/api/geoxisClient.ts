/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import type { EarthquakeRange, GeocodeResult, SatelliteGroup } from '../types/globe';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export interface ProxyEnvelope<T> {
  stale: boolean;
  cacheHit: boolean;
  fetchedAt: string;
  data: T;
}

export class ApiError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function requestWithRetry(
  path: string,
  retries = 1,
  signal?: AbortSignal
): Promise<Response> {
  const url = API_BASE ? `${API_BASE}${path}` : path;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json, text/plain' },
        signal,
      });
      if (res.status === 429) {
        const retryHeader = res.headers.get('Retry-After');
        throw new ApiError(
          'Rate limit reached. Try again shortly.',
          429,
          retryHeader ? Number.parseInt(retryHeader, 10) : 10
        );
      }
      if (!res.ok) {
        throw new ApiError(`Request failed (HTTP ${res.status})`, res.status);
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (err instanceof ApiError && err.status === 429) throw err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Backend proxy unavailable.');
}

function unwrapEnvelope<T>(raw: unknown): ProxyEnvelope<T> {
  if (raw && typeof raw === 'object' && 'data' in raw && 'fetchedAt' in raw) {
    return raw as ProxyEnvelope<T>;
  }
  return {
    stale: false,
    cacheHit: false,
    fetchedAt: new Date().toISOString(),
    data: raw as T,
  };
}

export interface UsgsFeatureCollection {
  features?: Array<{
    id: string;
    properties: { mag?: number; place?: string; time?: number; url?: string };
    geometry: { coordinates: [number, number, number] };
  }>;
}

export interface OpenSkyResponse {
  states?: Array<
    [
      string,
      string | null,
      string,
      number | null,
      number | null,
      number | null,
      number | null,
      number | null,
      boolean,
      number | null,
      number | null,
    ]
  >;
}

export interface EonetEventsResponse {
  events?: Array<{
    title: string;
    geometry?: Array<{ coordinates: [number, number] }>;
  }>;
}

export interface OpenMeteoResponse {
  utc_offset_seconds?: number;
  current?: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    weather_code?: number;
    cloud_cover?: number;
    wind_speed_10m?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    weather_code?: number[];
  };
}

interface NominatimSearchRow {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
}

export interface NominatimReverseRow {
  display_name?: string;
  address?: {
    country?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
  };
}

export interface CloudMetadata {
  updatedAt: string;
  updatedLabel: string;
  source: string;
  stale: string;
}

export interface GibsResolvedLayer {
  requestedDate: string;
  resolvedDate: string;
  effectiveLayerDate: string;
  fallbackApplied: boolean;
  fallbackReason: string | null;
  layerId: string;
  sourceLabel: string;
  instrumentCredit: string;
  tileMatrixSet: string;
  format: string;
  maxLevel: number;
  mode: 'daily' | 'monthly';
  tileUrlTemplate: string;
  fetchedAt?: string;
}

export const geoxisApi = {
  async resolveGibsImagery(
    date: string,
    mode: 'auto' | 'daily' | 'monthly' = 'auto',
    lat = 0,
    lon = 0,
    signal?: AbortSignal
  ): Promise<GibsResolvedLayer> {
    const res = await requestWithRetry(
      `/api/v1/gibs/resolve?date=${encodeURIComponent(date)}&mode=${mode}&lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`,
      1,
      signal
    );
    const data = (await res.json()) as GibsResolvedLayer;
    if (API_BASE && data.tileUrlTemplate.startsWith('/')) {
      data.tileUrlTemplate = `${API_BASE}${data.tileUrlTemplate}`;
    }
    return data;
  },
  async getCesiumToken(): Promise<string> {
    try {
      const res = await requestWithRetry('/api/v1/cesium/token', 0);
      const data = (await res.json()) as { token?: string };
      return data.token?.trim() ?? '';
    } catch {
      return '';
    }
  },

  async getCloudMetadata(): Promise<CloudMetadata> {
    const res = await requestWithRetry('/api/v1/clouds/latest', 0);
    return (await res.json()) as CloudMetadata;
  },

  getCloudTextureUrl(): string {
    return API_BASE ? `${API_BASE}/api/v1/clouds/latest.png` : '/api/v1/clouds/latest.png';
  },

  async getEarthquakes(range: EarthquakeRange): Promise<ProxyEnvelope<UsgsFeatureCollection>> {
    const res = await requestWithRetry(`/api/v1/earthquakes?range=${range}`);
    return unwrapEnvelope<UsgsFeatureCollection>(await res.json());
  },

  async getWildfires(): Promise<ProxyEnvelope<EonetEventsResponse>> {
    const res = await requestWithRetry('/api/v1/wildfires');
    return unwrapEnvelope<EonetEventsResponse>(await res.json());
  },

  async getFlights(bbox: string): Promise<ProxyEnvelope<OpenSkyResponse>> {
    const res = await requestWithRetry(`/api/v1/flights?bbox=${encodeURIComponent(bbox)}`, 0);
    return unwrapEnvelope<OpenSkyResponse>(await res.json());
  },

  async getSatellitesTle(group: SatelliteGroup): Promise<{ text: string; fetchedAt: string; stale: boolean }> {
    const res = await requestWithRetry(`/api/v1/satellites?group=${encodeURIComponent(group)}`);
    return {
      text: await res.text(),
      fetchedAt: res.headers.get('X-Data-Timestamp') ?? new Date().toISOString(),
      stale: res.headers.get('X-Data-Stale') === 'true',
    };
  },

  async getWeather(lat: number, lon: number): Promise<ProxyEnvelope<OpenMeteoResponse>> {
    const res = await requestWithRetry(
      `/api/v1/weather?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`
    );
    return unwrapEnvelope<OpenMeteoResponse>(await res.json());
  },

  async searchPlaces(query: string): Promise<GeocodeResult[]> {
    const res = await requestWithRetry(`/api/v1/geocode/search?q=${encodeURIComponent(query)}`, 0);
    const env = unwrapEnvelope<NominatimSearchRow[]>(await res.json());
    return (env.data ?? []).map((item) => ({
      id: String(item.place_id),
      displayName: item.display_name,
      latitude: Number.parseFloat(item.lat),
      longitude: Number.parseFloat(item.lon),
      type: item.type ?? 'location',
    }));
  },

  async reverseGeocode(lat: number, lon: number): Promise<ProxyEnvelope<NominatimReverseRow>> {
    const res = await requestWithRetry(
      `/api/v1/geocode/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`
    );
    return unwrapEnvelope<NominatimReverseRow>(await res.json());
  },
};
