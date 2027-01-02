/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
export type QualityLevel = 'low' | 'medium' | 'high';

export type LiveLayerId = 'earthquakes' | 'satellites' | 'flights';
export type EarthquakeRange = 'day' | 'week';
export type SatelliteGroup = 'stations' | 'starlink';

export type TimeMachineMode = 'single' | 'compare';
export type TimeMachineSpeed = 'slow' | 'normal' | 'fast';
export type TimeMachineStep = 'day' | 'month';
export type TimeMachineProductMode = 'auto' | 'daily' | 'monthly';

export interface TimeMachineStory {
  id: string;
  title: string;
  subtitle: string;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  dateA: string;
  dateB: string;
  defaultMode: TimeMachineMode;
}

export interface LiveLayerStatus {
  loading: boolean;
  error: string | null;
  rateLimited: boolean;
  lastUpdatedLabel: string | null;
  count: number;
}

export type SelectedEntityInfo =
  | {
      kind: 'earthquake';
      id: string;
      magnitude: number;
      depthKm: number;
      place: string;
      timeIso: string;
      url: string;
    }
  | {
      kind: 'satellite';
      id: string;
      name: string;
      altitudeKm: number;
      speedKmS: number;
      isIss: boolean;
    }
  | {
      kind: 'flight';
      id: string;
      callsign: string;
      altitudeM: number;
      speedMs: number;
      originCountry: string;
      headingDeg: number;
    };

export interface CameraState {
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  headingDegrees: number;
  pitchDegrees: number;
}

export interface FlyToOptions {
  latitude: number;
  longitude: number;
  altitudeMeters?: number;
  headingDegrees?: number;
  pitchDegrees?: number;
  durationSeconds?: number;
}

export interface AnnotationInput {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
  description?: string;
}

export interface TimeMachinePerfSnapshot {
  fps: number;
  quality: QualityLevel;
  qualityReason: string;
  resolutionScale: number;
  firstImageryPaintMs: number | null;
  lastDateTileBytes: number;
  lastDateTileCount: number;
  lruHits: number;
  lruSize: number;
  abortedRequests: number;
  cachedFramesCount: number;
  imageryLayersCount: number;
}

export interface GlobeApi {
  flyTo: (options: FlyToOptions) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetNorth: () => void;
  tiltUp: () => void;
  tiltDown: () => void;
  toggleLayer: (layerId: string, enabled: boolean) => void;
  retryLiveLayer: (layerId: LiveLayerId) => void;
  setTime: (isoDate: string) => void;
  addAnnotation: (annotation: AnnotationInput) => void;
  setLighting: (sunLightingEnabled: boolean) => void;
  setQuality: (quality: QualityLevel) => void;
  setTimeMachineSplit: (splitPosition: number) => void;
  setTimeMachineOpacity: (opacity: number) => void;
  preloadTimeMachineBatch: (items: Array<{ date: string; stepSeq?: number }>) => void;
  retryTimeMachine: () => void;
  getCameraState: () => CameraState | null;
  mountCredits: (target: HTMLElement | null) => void;
}

export interface GeocodeResult {
  id: string;
  displayName: string;
  latitude: number;
  longitude: number;
  type: string;
}

export interface TourStop {
  title: string;
  latitude: number;
  longitude: number;
  altitudeMeters?: number;
  headingDegrees?: number;
  pitchDegrees?: number;
  narration: string;
  holdSeconds?: number;
}

export type AssistantToolName =
  | 'fly_to'
  | 'search_place'
  | 'set_layer'
  | 'set_imagery_date'
  | 'set_compare'
  | 'set_sun_time'
  | 'open_place_panel'
  | 'get_weather'
  | 'get_earthquakes'
  | 'start_tour'
  | 'stop_tour'
  | 'save_place';

export interface AssistantToolCall {
  id: string;
  name: AssistantToolName | string;
  input: Record<string, unknown>;
  execution?: 'server' | 'client';
}

export interface AssistantActionChip {
  id: string;
  toolName: string;
  label: string;
  status: 'running' | 'done' | 'error' | 'pending_confirmation';
}
