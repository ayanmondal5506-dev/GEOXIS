/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
export type QualityLevel = 'low' | 'medium' | 'high';

export type LiveLayerId = 'earthquakes' | 'satellites' | 'flights';
export type EarthquakeRange = 'day' | 'week';
export type SatelliteGroup = 'stations' | 'starlink';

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
