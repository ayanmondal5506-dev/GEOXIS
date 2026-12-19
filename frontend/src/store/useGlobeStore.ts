import { create } from 'zustand';
import type { CameraState, QualityLevel } from '../types/globe';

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

interface GlobeUIState {
  isReady: boolean;
  error: string | null;
  camera: CameraState;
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
  showOrbitalPaths: boolean;
  showEarthquakes: boolean;
  showWildfires: boolean;
  showFlights: boolean;
  utcIso: string;
  selectedLocation: SelectedLocation | null;
  savedPlaces: SavedPlace[];
  setReady: (ready: boolean) => void;
  setError: (error: string | null) => void;
  setCamera: (camera: CameraState) => void;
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
  setShowOrbitalPaths: (show: boolean) => void;
  setShowEarthquakes: (show: boolean) => void;
  setShowWildfires: (show: boolean) => void;
  setShowFlights: (show: boolean) => void;
  setUtcIso: (iso: string) => void;
  setSelectedLocation: (loc: SelectedLocation | null) => void;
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
  showOrbitalPaths: false,
  showEarthquakes: false,
  showWildfires: false,
  showFlights: false,
  utcIso: new Date().toISOString(),
  selectedLocation: null,
  savedPlaces: [],
  setReady: (isReady) => set({ isReady }),
  setError: (error) => set({ error }),
  setCamera: (camera) => set({ camera }),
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
  setShowOrbitalPaths: (showOrbitalPaths) => set({ showOrbitalPaths }),
  setShowEarthquakes: (showEarthquakes) => set({ showEarthquakes }),
  setShowWildfires: (showWildfires) => set({ showWildfires }),
  setShowFlights: (showFlights) => set({ showFlights }),
  setUtcIso: (utcIso) => set({ utcIso }),
  setSelectedLocation: (selectedLocation) => set({ selectedLocation }),
  addSavedPlace: (place) =>
    set((s) => ({
      savedPlaces: s.savedPlaces.some((p) => p.id === place.id)
        ? s.savedPlaces
        : [...s.savedPlaces, place],
    })),
}));
