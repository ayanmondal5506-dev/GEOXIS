/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import type { EarthquakeRange, GeocodeResult, SatelliteGroup } from '../types/globe';
import { useAuthStore } from '../store/useAuthStore';
import { refreshAccessTokenSingleFlight } from './authClient';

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
  signal?: AbortSignal,
  timeoutMs = 15_000
): Promise<Response> {
  const url = API_BASE ? `${API_BASE}${path}` : path;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const onOuterAbort = () => controller.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });

    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json, text/plain' },
        signal: controller.signal,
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
      if (signal?.aborted) throw err;
      if (err instanceof ApiError && err.status === 429) throw err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onOuterAbort);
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
      const res = await requestWithRetry('/api/v1/cesium/token', 0, undefined, 3_000);
      const data = (await res.json()) as { token?: string };
      return data.token?.trim() ?? '';
    } catch {
      return '';
    }
  },

  async getCloudMetadata(): Promise<CloudMetadata> {
    const res = await requestWithRetry('/api/v1/clouds/latest', 0, undefined, 3_000);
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

  async getAssistantStatus(): Promise<AssistantStatusResponse> {
    const res = await requestWithRetry('/api/v1/assistant/status');
    return (await res.json()) as AssistantStatusResponse;
  },
};

export interface AssistantTextBlock {
  type: 'text';
  text: string;
}

export interface AssistantToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface AssistantToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

export type AssistantContentBlock =
  | AssistantTextBlock
  | AssistantToolUseBlock
  | AssistantToolResultBlock;

export interface AssistantMessageParam {
  role: 'user' | 'assistant';
  content: string | AssistantContentBlock[];
}

export interface AssistantChatRequest {
  messages: AssistantMessageParam[];
  roundsUsed?: number;
}

export interface AssistantStatusResponse {
  enabled: boolean;
  provider: 'anthropic' | 'local-simulator' | 'disabled' | string;
  model: string;
  maxMessageChars: number;
  maxToolRounds: number;
  dailyTokenBudget: number;
  remainingDailyTokens?: number;
}

export interface AssistantToolCallEvent {
  id: string;
  name: string;
  input: Record<string, unknown>;
  execution?: 'server' | 'client';
}

export interface AssistantServerToolResultEvent {
  id: string;
  name: string;
  isError: boolean;
  summary: string;
}

export interface AssistantToolRejectedEvent {
  id: string;
  name: string;
  error: string;
}

export interface AssistantDoneEvent {
  stopReason: 'end_turn' | 'awaiting_client_tools' | 'max_rounds_exceeded' | string;
  roundsUsed: number;
  assistantContent?: AssistantContentBlock[];
  serverToolResults?: AssistantToolResultBlock[];
  clientToolCalls?: AssistantToolCallEvent[];
  provider?: string;
  model?: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
  };
  remainingDailyTokens?: number;
  latencyMs?: number;
}

export interface AssistantErrorEvent {
  message: string;
  latencyMs?: number;
}

export interface AssistantStreamCallbacks {
  onTextDelta?: (delta: string) => void;
  onToolCall?: (toolCall: AssistantToolCallEvent) => void;
  onServerToolResult?: (result: AssistantServerToolResultEvent) => void;
  onToolRejected?: (rejected: AssistantToolRejectedEvent) => void;
  onDone?: (done: AssistantDoneEvent) => void;
  onError?: (err: AssistantErrorEvent) => void;
}

export class AssistantStreamError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'AssistantStreamError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return raw ? raw.replace(/\/+$/, '') : '';
}

function dispatchSseFrame(frame: string, callbacks: AssistantStreamCallbacks): void {
  const lines = frame.split('\n');
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const rawLine of lines) {
    if (!rawLine || rawLine.startsWith(':')) continue;
    if (rawLine.startsWith('event:')) {
      eventName = rawLine.slice(6).trim();
    } else if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return;
  const payloadRaw = dataLines.join('\n');
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadRaw);
  } catch {
    return;
  }

  if (typeof parsed !== 'object' || parsed === null) return;
  const data = parsed as Record<string, unknown>;

  switch (eventName) {
    case 'text':
      if (typeof data.delta === 'string') {
        callbacks.onTextDelta?.(data.delta);
      }
      break;
    case 'tool_call':
      if (typeof data.id === 'string' && typeof data.name === 'string') {
        callbacks.onToolCall?.({
          id: data.id,
          name: data.name,
          input:
            typeof data.input === 'object' && data.input !== null
              ? (data.input as Record<string, unknown>)
              : {},
          execution:
            data.execution === 'server' || data.execution === 'client'
              ? data.execution
              : undefined,
        });
      }
      break;
    case 'tool_result_server':
      if (typeof data.id === 'string' && typeof data.name === 'string') {
        callbacks.onServerToolResult?.({
          id: data.id,
          name: data.name,
          isError: Boolean(data.isError),
          summary: typeof data.summary === 'string' ? data.summary : '',
        });
      }
      break;
    case 'tool_rejected':
      if (typeof data.id === 'string' && typeof data.name === 'string') {
        callbacks.onToolRejected?.({
          id: data.id,
          name: data.name,
          error: typeof data.error === 'string' ? data.error : 'Tool validation failed.',
        });
      }
      break;
    case 'done':
      callbacks.onDone?.(data as unknown as AssistantDoneEvent);
      break;
    case 'error':
      callbacks.onError?.({
        message: typeof data.message === 'string' ? data.message : 'Assistant error.',
        latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
      });
      break;
    default:
      break;
  }
}

export async function streamAssistantChat(
  request: AssistantChatRequest,
  callbacks: AssistantStreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const sendReq = async (token: string | null) =>
    fetch(`${getApiBaseUrl()}/api/v1/assistant/chat`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(request),
      signal,
    });

  let token = useAuthStore.getState().accessToken;
  let response = await sendReq(token);
  if (response.status === 401 && token) {
    token = await refreshAccessTokenSingleFlight();
    response = await sendReq(token);
  }

  if (!response.ok) {
    const retryHeader = response.headers.get('Retry-After');
    const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    let message = `Assistant request failed (${response.status}).`;
    try {
      const text = await response.text();
      if (text) {
        try {
          const json = JSON.parse(text) as { message?: string; error?: string };
          message = json.message || json.error || text;
        } catch {
          message = text;
        }
      }
    } catch {
      // ignore body read error
    }
    throw new AssistantStreamError(
      response.status,
      message,
      Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined
    );
  }

  if (!response.body) {
    throw new AssistantStreamError(502, 'Streaming response body was empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

    let delimiterIdx = buffer.indexOf('\n\n');
    while (delimiterIdx !== -1) {
      const frame = buffer.slice(0, delimiterIdx);
      buffer = buffer.slice(delimiterIdx + 2);
      if (frame.trim()) {
        dispatchSseFrame(frame, callbacks);
      }
      delimiterIdx = buffer.indexOf('\n\n');
    }
  }

  buffer += decoder.decode().replace(/\r\n/g, '\n');
  if (buffer.trim()) {
    dispatchSseFrame(buffer, callbacks);
  }
}
