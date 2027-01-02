/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { create } from 'zustand';
import type { GibsResolvedLayer } from '../api/geoxisClient';
import { detectInitialDeviceQuality } from '../utils/deviceProfile';
import type {
  CameraState,
  EarthquakeRange,
  LiveLayerId,
  LiveLayerStatus,
  QualityLevel,
  SatelliteGroup,
  SelectedEntityInfo,
  TimeMachineMode,
  TimeMachineProductMode,
  TimeMachineSpeed,
  TimeMachineStep,
  TourStop,
} from '../types/globe';

export interface SelectedLocation {
  latitude: number;
  longitude: number;
}

export interface PlaceFolder {
  id: string;
  name: string;
  color: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SavedPlace {
  id: string;
  folderId?: string | null;
  name: string;
  note?: string | null;
  latitude: number;
  longitude: number;
  color?: string;
  createdAt?: string;
  updatedAt?: string;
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
  hasIonToken: boolean;
  error: string | null;
  camera: CameraState;
  fps: number;
  sunLighting: boolean;
  quality: QualityLevel;
  qualityAutoReason: string;
  qualityUserOverride: boolean;
  tabVisible: boolean;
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
  folders: PlaceFolder[];
  savedPlacesLoading: boolean;
  savedPlacesError: string | null;
  showSavedPins: boolean;
  timeMachineOpen: boolean;
  timeMachineEnabled: boolean;
  timeMachineMode: TimeMachineMode;
  timeMachineProductMode: TimeMachineProductMode;
  imageryDate: string;
  compareDateA: string;
  compareDateB: string;
  compareSplitPosition: number;
  imageryOpacity: number;
  playbackPlaying: boolean;
  playbackSpeed: TimeMachineSpeed;
  playbackStep: TimeMachineStep;
  activeStoryId: string | null;
  timeMachineLoading: boolean;
  timeMachineRemainingTiles: number;
  timeMachineError: string | null;
  timeMachineOffline: boolean;
  timeMachinePrimaryMeta: GibsResolvedLayer | null;
  timeMachineCompareMeta: GibsResolvedLayer | null;
  assistantOpen: boolean;
  tourActive: boolean;
  tourTitle: string | null;
  tourStops: TourStop[];
  tourIndex: number;
  tourPaused: boolean;
  tourMuted: boolean;
  setAssistantOpen: (open: boolean) => void;
  startTour: (title: string | null, stops: TourStop[]) => void;
  stopTour: () => void;
  setTourPaused: (paused: boolean) => void;
  setTourIndex: (index: number) => void;
  setTourMuted: (muted: boolean) => void;
  setReady: (ready: boolean) => void;
  setHasIonToken: (hasIonToken: boolean) => void;
  setError: (error: string | null) => void;
  setCamera: (camera: CameraState) => void;
  setFps: (fps: number) => void;
  setSunLighting: (enabled: boolean) => void;
  setQuality: (quality: QualityLevel, manual?: boolean, reason?: string) => void;
  setTabVisible: (visible: boolean) => void;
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
  upsertSavedPlace: (place: SavedPlace) => void;
  removeSavedPlace: (id: string) => void;
  setSavedPlaces: (places: SavedPlace[]) => void;
  setFolders: (folders: PlaceFolder[]) => void;
  setSavedPlacesStatus: (loading: boolean, error?: string | null) => void;
  setShowSavedPins: (show: boolean) => void;
  setTimeMachineOpen: (open: boolean) => void;
  setTimeMachineEnabled: (enabled: boolean) => void;
  setTimeMachineMode: (mode: TimeMachineMode) => void;
  setTimeMachineProductMode: (mode: TimeMachineProductMode) => void;
  setImageryDate: (date: string) => void;
  setCompareDateA: (date: string) => void;
  setCompareDateB: (date: string) => void;
  setCompareSplitPosition: (pos: number) => void;
  setImageryOpacity: (opacity: number) => void;
  setPlaybackPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: TimeMachineSpeed) => void;
  setPlaybackStep: (step: TimeMachineStep) => void;
  setActiveStoryId: (id: string | null) => void;
  setTimeMachineStatus: (patch: {
    loading?: boolean;
    remainingTiles?: number;
    error?: string | null;
    offline?: boolean;
    primaryMeta?: GibsResolvedLayer | null;
    compareMeta?: GibsResolvedLayer | null;
  }) => void;
}

const INITIAL_QUALITY = detectInitialDeviceQuality();

export const useGlobeStore = create<GlobeUIState>((set) => ({
  isReady: false,
  hasIonToken: false,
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
  quality: INITIAL_QUALITY.quality,
  qualityAutoReason: INITIAL_QUALITY.reason,
  qualityUserOverride: false,
  tabVisible: typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  showClouds: INITIAL_QUALITY.quality !== 'low',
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
  folders: [],
  savedPlacesLoading: false,
  savedPlacesError: null,
  showSavedPins: true,
  timeMachineOpen: false,
  timeMachineEnabled: false,
  timeMachineMode: 'single',
  timeMachineProductMode: 'auto',
  imageryDate: new Date().toISOString().slice(0, 10),
  compareDateA: '2012-08-15',
  compareDateB: '2024-08-15',
  compareSplitPosition: 0.5,
  imageryOpacity: 1.0,
  playbackPlaying: false,
  playbackSpeed: 'normal',
  playbackStep: 'month',
  activeStoryId: null,
  timeMachineLoading: false,
  timeMachineRemainingTiles: 0,
  timeMachineError: null,
  timeMachineOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  timeMachinePrimaryMeta: null,
  timeMachineCompareMeta: null,
  assistantOpen: false,
  tourActive: false,
  tourTitle: null,
  tourStops: [],
  tourIndex: 0,
  tourPaused: false,
  tourMuted: false,
  setReady: (isReady) => set({ isReady }),
  setHasIonToken: (hasIonToken) => set({ hasIonToken }),
  setError: (error) => set({ error }),
  setCamera: (camera) => set({ camera }),
  setFps: (fps) => set({ fps }),
  setSunLighting: (sunLighting) => set({ sunLighting }),
  setQuality: (quality, manual = true, reason) =>
    set({
      quality,
      qualityUserOverride: manual,
      qualityAutoReason: reason ?? (manual ? `Manual: ${quality}` : INITIAL_QUALITY.reason),
    }),
  setTabVisible: (tabVisible) => set({ tabVisible }),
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
        : [place, ...s.savedPlaces],
    })),
  upsertSavedPlace: (place) =>
    set((s) => ({
      savedPlaces: s.savedPlaces.some((p) => p.id === place.id)
        ? s.savedPlaces.map((p) => (p.id === place.id ? place : p))
        : [place, ...s.savedPlaces],
    })),
  removeSavedPlace: (id) =>
    set((s) => ({
      savedPlaces: s.savedPlaces.filter((p) => p.id !== id),
    })),
  setSavedPlaces: (savedPlaces) => set({ savedPlaces }),
  setFolders: (folders) => set({ folders }),
  setSavedPlacesStatus: (savedPlacesLoading, error = null) =>
    set({ savedPlacesLoading, savedPlacesError: error }),
  setShowSavedPins: (showSavedPins) => set({ showSavedPins }),
  setTimeMachineOpen: (timeMachineOpen) => set({ timeMachineOpen }),
  setTimeMachineEnabled: (timeMachineEnabled) =>
    set((s) => ({
      timeMachineEnabled,
      timeMachinePrimaryMeta: timeMachineEnabled ? s.timeMachinePrimaryMeta : null,
      timeMachineCompareMeta: timeMachineEnabled ? s.timeMachineCompareMeta : null,
    })),
  setTimeMachineMode: (timeMachineMode) =>
    set({
      timeMachineMode,
      timeMachinePrimaryMeta: null,
      timeMachineCompareMeta: null,
    }),
  setTimeMachineProductMode: (timeMachineProductMode) => set({ timeMachineProductMode }),
  setImageryDate: (imageryDate) => set({ imageryDate }),
  setCompareDateA: (compareDateA) => set({ compareDateA }),
  setCompareDateB: (compareDateB) => set({ compareDateB }),
  setCompareSplitPosition: (compareSplitPosition) => set({ compareSplitPosition }),
  setImageryOpacity: (imageryOpacity) => set({ imageryOpacity }),
  setPlaybackPlaying: (playbackPlaying) => set({ playbackPlaying }),
  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),
  setPlaybackStep: (playbackStep) => set({ playbackStep }),
  setActiveStoryId: (activeStoryId) => set({ activeStoryId }),
  setTimeMachineStatus: (patch) =>
    set((s) => ({
      timeMachineLoading: patch.loading !== undefined ? patch.loading : s.timeMachineLoading,
      timeMachineRemainingTiles:
        patch.remainingTiles !== undefined ? patch.remainingTiles : s.timeMachineRemainingTiles,
      timeMachineError: patch.error !== undefined ? patch.error : s.timeMachineError,
      timeMachineOffline: patch.offline !== undefined ? patch.offline : s.timeMachineOffline,
      timeMachinePrimaryMeta:
        patch.primaryMeta !== undefined ? patch.primaryMeta : s.timeMachinePrimaryMeta,
      timeMachineCompareMeta:
        patch.compareMeta !== undefined ? patch.compareMeta : s.timeMachineCompareMeta,
    })),
  setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
  startTour: (tourTitle, tourStops) =>
    set({
      tourActive: tourStops.length > 0,
      tourTitle,
      tourStops,
      tourIndex: 0,
      tourPaused: false,
    }),
  stopTour: () =>
    set({
      tourActive: false,
      tourTitle: null,
      tourStops: [],
      tourIndex: 0,
      tourPaused: false,
    }),
  setTourPaused: (tourPaused) => set({ tourPaused }),
  setTourIndex: (tourIndex) =>
    set((s) => ({
      tourIndex: Math.max(0, Math.min(s.tourStops.length - 1, tourIndex)),
    })),
  setTourMuted: (tourMuted) => set({ tourMuted }),
}));
