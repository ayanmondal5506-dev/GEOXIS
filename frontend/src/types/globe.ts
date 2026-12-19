export type QualityLevel = 'low' | 'medium' | 'high';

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
