/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { create } from 'zustand';
import type {
  CameraState,
  EarthquakeRange,
  LiveLayerId,
  LiveLayerStatus,
  QualityLevel,
  SatelliteGroup,
  SelectedEntityInfo,
} from '../types/globe';

export interface SelectedLocation {
  latitude: number;
  longitude: number;
}

export interface SavedPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

const DEFAULT_LAYER_STATUS: LiveLayerStatus = {
  loading: false,
  error: null,
  rateLimited: false,
  lastUpdatedLabel: null,
  count: 0,
};

interface GlobeUIState {
  isReady: boolean;
  error: string | null;
  camera: CameraState;
  fps: number;
  sunLighting: boolean;
  quality: QualityLevel;
  showClouds: boolean;
  cloudOpacity: number;
  cloudUpdatedLabel: string;
  cloudSource: string;
  showAtmosphere: boolean;
  showNightLights: boolean;
  showGrid: boolean;
  showMoon: boolean;
  showSatellites: boolean;
  satelliteGroup: SatelliteGroup;
  showOrbitalPaths: boolean;
  showEarthquakes: boolean;
  earthquakeRange: EarthquakeRange;
  showWildfires: boolean;
  showFlights: boolean;
  liveStatus: Record<LiveLayerId, LiveLayerStatus>;
  selectedEntityInfo: SelectedEntityInfo | null;
  utcIso: string;
  selectedLocation: SelectedLocation | null;
  previousCamera: CameraState | null;
  savedPlaces: SavedPlace[];
  setReady: (ready: boolean) => void;
  setError: (error: string | null) => void;
  setCamera: (camera: CameraState) => void;
  setFps: (fps: number) => void;
  setSunLighting: (enabled: boolean) => void;
  setQuality: (quality: QualityLevel) => void;
  setShowClouds: (show: boolean) => void;
  setCloudOpacity: (opacity: number) => void;
  setCloudMeta: (label: string, source: string) => void;
  setShowAtmosphere: (show: boolean) => void;
  setShowNightLights: (show: boolean) => void;
  setShowGrid: (show: boolean) => void;
  setShowMoon: (show: boolean) => void;
  setShowSatellites: (show: boolean) => void;
  setSatelliteGroup: (group: SatelliteGroup) => void;
  setShowOrbitalPaths: (show: boolean) => void;
  setShowEarthquakes: (show: boolean) => void;
  setEarthquakeRange: (range: EarthquakeRange) => void;
  setShowWildfires: (show: boolean) => void;
  setShowFlights: (show: boolean) => void;
  setLiveLayerStatus: (id: LiveLayerId, patch: Partial<LiveLayerStatus>) => void;
  setSelectedEntityInfo: (info: SelectedEntityInfo | null) => void;
  setUtcIso: (iso: string) => void;
  setSelectedLocation: (loc: SelectedLocation | null) => void;
  setPreviousCamera: (cam: CameraState | null) => void;
  addSavedPlace: (place: SavedPlace) => void;
}

export const useGlobeStore = create<GlobeUIState>((set) => ({
  isReady: false,
  error: null,
  camera: {
    latitude: 20,
    longitude: 0,
    altitudeMeters: 14_500_000,
    headingDegrees: 0,
    pitchDegrees: -90,
  },
  fps: 60,
  sunLighting: true,
  quality: 'high',
  showClouds: true,
  cloudOpacity: 0.72,
  cloudUpdatedLabel: new Date().toISOString().slice(11, 16) + ' UTC',
  cloudSource: 'Procedural synoptic fallback',
  showAtmosphere: true,
  showNightLights: true,
  showGrid: false,
  showMoon: true,
  showSatellites: false,
  satelliteGroup: 'stations',
  showOrbitalPaths: false,
  showEarthquakes: false,
  earthquakeRange: 'day',
  showWildfires: false,
  showFlights: false,
  liveStatus: {
    earthquakes: { ...DEFAULT_LAYER_STATUS },
    satellites: { ...DEFAULT_LAYER_STATUS },
    flights: { ...DEFAULT_LAYER_STATUS },
  },
  selectedEntityInfo: null,
  utcIso: new Date().toISOString(),
  selectedLocation: null,
  previousCamera: null,
  savedPlaces: [],
  setReady: (isReady) => set({ isReady }),
  setError: (error) => set({ error }),
  setCamera: (camera) => set({ camera }),
  setFps: (fps) => set({ fps }),
  setSunLighting: (sunLighting) => set({ sunLighting }),
  setQuality: (quality) => set({ quality }),
  setShowClouds: (showClouds) => set({ showClouds }),
  setCloudOpacity: (cloudOpacity) => set({ cloudOpacity }),
  setCloudMeta: (cloudUpdatedLabel, cloudSource) =>
    set({ cloudUpdatedLabel, cloudSource }),
  setShowAtmosphere: (showAtmosphere) => set({ showAtmosphere }),
  setShowNightLights: (showNightLights) => set({ showNightLights }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setShowMoon: (showMoon) => set({ showMoon }),
  setShowSatellites: (showSatellites) => set({ showSatellites }),
  setSatelliteGroup: (satelliteGroup) => set({ satelliteGroup }),
  setShowOrbitalPaths: (showOrbitalPaths) => set({ showOrbitalPaths }),
  setShowEarthquakes: (showEarthquakes) => set({ showEarthquakes }),
  setEarthquakeRange: (earthquakeRange) => set({ earthquakeRange }),
  setShowWildfires: (showWildfires) => set({ showWildfires }),
  setShowFlights: (showFlights) => set({ showFlights }),
  setLiveLayerStatus: (id, patch) =>
    set((s) => ({
      liveStatus: {
        ...s.liveStatus,
        [id]: { ...s.liveStatus[id], ...patch },
      },
    })),
  setSelectedEntityInfo: (selectedEntityInfo) => set({ selectedEntityInfo }),
  setUtcIso: (utcIso) => set({ utcIso }),
  setSelectedLocation: (selectedLocation) => set({ selectedLocation }),
  setPreviousCamera: (previousCamera) => set({ previousCamera }),
  addSavedPlace: (place) =>
    set((s) => ({
      savedPlaces: s.savedPlaces.some((p) => p.id === place.id)
        ? s.savedPlaces
        : [...s.savedPlaces, place],
    })),
}));
