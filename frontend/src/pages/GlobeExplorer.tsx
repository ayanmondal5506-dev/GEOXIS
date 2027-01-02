/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Layers, Route as RouteIcon, Sun, Moon, Keyboard, History } from 'lucide-react';
import { LoadingScreen } from '../components/LoadingScreen';

const CesiumGlobe = lazy(() => import('../components/CesiumGlobe'));
import { ErrorOverlay } from '../components/ErrorOverlay';
import { GeocoderSearch } from '../components/GeocoderSearch';
import { CameraControls } from '../components/CameraControls';
import { TelemetryHud } from '../components/TelemetryHud';
import { LayersDrawer } from '../components/LayersDrawer';

const LocalMapPanel = lazy(() => import('../components/LocalMapPanel'));
import { CommandPalette } from '../components/CommandPalette';
import { ShortcutsModal } from '../components/ShortcutsModal';
import { CreditsModal } from '../components/CreditsModal';
import { EntityInfoCard } from '../components/EntityInfoCard';
import { AiAssistantBar } from '../components/AiAssistantBar';
import { TourOverlay } from '../components/TourOverlay';
import { AccountMenu } from '../components/auth/AccountMenu';
import { AuthModal } from '../components/auth/AuthModal';
import { SavedDrawer } from '../components/SavedDrawer';
import { ToursDrawer } from '../components/ToursDrawer';
import { PrivacyConsentBanner } from '../components/PrivacyConsentBanner';
import { foldersApi, savedPlacesApi, toursApi } from '../api/userContentClient';
import { useAuthStore } from '../store/useAuthStore';
import { TimeMachinePanel } from '../components/TimeMachinePanel';
import { CompareDivider } from '../components/CompareDivider';
import { Panel } from '../components/ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import { getSubsolarPoint } from '../utils/solar';
import type { GeocodeResult, GlobeApi, QualityLevel, TimeMachineStory } from '../types/globe';

function formatCoord(val: number, pos: string, neg: string): string {
  return `${Math.abs(val).toFixed(1)}° ${val >= 0 ? pos : neg}`;
}

export function GlobeExplorer() {
  const globeRef = useRef<GlobeApi | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [toursOpen, setToursOpen] = useState(false);
  const [sunOpen, setSunOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);

  const isReady = useGlobeStore((s) => s.isReady);
  const error = useGlobeStore((s) => s.error);
  const sunLighting = useGlobeStore((s) => s.sunLighting);
  const utcIso = useGlobeStore((s) => s.utcIso);
  const selectedLocation = useGlobeStore((s) => s.selectedLocation);
  const selectedEntityInfo = useGlobeStore((s) => s.selectedEntityInfo);
  const camera = useGlobeStore((s) => s.camera);
  const timeMachineOpen = useGlobeStore((s) => s.timeMachineOpen);
  const timeMachineEnabled = useGlobeStore((s) => s.timeMachineEnabled);
  const timeMachineMode = useGlobeStore((s) => s.timeMachineMode);
  const imageryDate = useGlobeStore((s) => s.imageryDate);
  const compareDateA = useGlobeStore((s) => s.compareDateA);
  const compareDateB = useGlobeStore((s) => s.compareDateB);
  const compareSplit = useGlobeStore((s) => s.compareSplitPosition);
  const imageryOpacity = useGlobeStore((s) => s.imageryOpacity);
  const activeStoryId = useGlobeStore((s) => s.activeStoryId);

  const user = useAuthStore((s) => s.user);
  const setSavedPlaces = useGlobeStore((s) => s.setSavedPlaces);
  const setFolders = useGlobeStore((s) => s.setFolders);
  const setSavedPlacesStatus = useGlobeStore((s) => s.setSavedPlacesStatus);
  const savedPlacesCount = useGlobeStore((s) => s.savedPlaces.length);
  const upsertSavedPlace = useGlobeStore((s) => s.upsertSavedPlace);

  const loadAccountPlacesAndFolders = useCallback(async () => {
    if (!useAuthStore.getState().user) {
      setSavedPlaces([]);
      setFolders([]);
      setSavedPlacesStatus(false, null);
      return;
    }
    setSavedPlacesStatus(true, null);
    try {
      const [folderList, pagedPlaces] = await Promise.all([
        foldersApi.list(),
        savedPlacesApi.list({ page: 0, size: 100 }),
      ]);
      setFolders(folderList);
      setSavedPlaces(pagedPlaces.content);
      setSavedPlacesStatus(false, null);
    } catch (err) {
      setSavedPlacesStatus(
        false,
        err instanceof Error ? err.message : 'Unable to sync saved places.'
      );
    }
  }, [setFolders, setSavedPlaces, setSavedPlacesStatus]);

  useEffect(() => {
    if (!user) {
      setSavedPlaces([]);
      setFolders([]);
      return;
    }
    let active = true;
    const syncAndCommitPending = async () => {
      await loadAccountPlacesAndFolders();
      const pending = useAuthStore.getState().pendingGuestPlace;
      if (pending && active) {
        useAuthStore.getState().setPendingGuestPlace(null);
        try {
          const created = await savedPlacesApi.create({
            name: pending.name,
            note: pending.note,
            latitude: pending.latitude,
            longitude: pending.longitude,
            folderId: pending.folderId ?? null,
            color: pending.color ?? '#22C5E8',
          });
          if (active) upsertSavedPlace(created);
        } catch {
          // Restore draft if save failed right after login
          useAuthStore.getState().setPendingGuestPlace(pending);
        }
      }
    };
    void syncAndCommitPending();
    return () => {
      active = false;
    };
  }, [loadAccountPlacesAndFolders, setFolders, setSavedPlaces, upsertSavedPlace, user]);

  const setSunLighting = useGlobeStore((s) => s.setSunLighting);
  const setQuality = useGlobeStore((s) => s.setQuality);
  const setSelectedLocation = useGlobeStore((s) => s.setSelectedLocation);
  const setPreviousCamera = useGlobeStore((s) => s.setPreviousCamera);
  const setSelectedEntityInfo = useGlobeStore((s) => s.setSelectedEntityInfo);
  const addSavedPlace = useGlobeStore((s) => s.addSavedPlace);
  const setTimeMachineOpen = useGlobeStore((s) => s.setTimeMachineOpen);
  const setTimeMachineEnabled = useGlobeStore((s) => s.setTimeMachineEnabled);
  const setTimeMachineMode = useGlobeStore((s) => s.setTimeMachineMode);
  const setImageryDate = useGlobeStore((s) => s.setImageryDate);
  const setCompareDateA = useGlobeStore((s) => s.setCompareDateA);
  const setCompareDateB = useGlobeStore((s) => s.setCompareDateB);
  const setCompareSplit = useGlobeStore((s) => s.setCompareSplitPosition);
  const setImageryOpacity = useGlobeStore((s) => s.setImageryOpacity);
  const setActiveStoryId = useGlobeStore((s) => s.setActiveStoryId);
  const setPlaybackPlaying = useGlobeStore((s) => s.setPlaybackPlaying);

  const subsolar = useMemo(() => {
    const d = new Date(utcIso);
    return Number.isNaN(d.getTime()) ? getSubsolarPoint(new Date()) : getSubsolarPoint(d);
  }, [utcIso]);

  useEffect(() => {
    if (!isReady) return;
    const params = new URLSearchParams(window.location.search);
    const hasDeepLink = params.has('lat') || params.has('lon') || params.get('tm') === '1';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const played = sessionStorage.getItem('geoxis_intro_played');
    if (reduced || played || hasDeepLink) return;
    sessionStorage.setItem('geoxis_intro_played', '1');
    globeRef.current?.flyTo({
      latitude: 22,
      longitude: 15,
      altitudeMeters: 14_500_000,
      pitchDegrees: -90,
      durationSeconds: 2.2,
    });
  }, [isReady]);

  useEffect(() => {
    if (!isReady) return;
    const params = new URLSearchParams(window.location.search);
    const lat = Number.parseFloat(params.get('lat') ?? '');
    const lon = Number.parseFloat(params.get('lon') ?? '');
    const alt = Number.parseFloat(params.get('alt') ?? '');
    const isTm = params.get('tm') === '1';
    const tourSlug = params.get('tourSlug');
    const isPin = params.get('pin') === '1' || (!isTm && Number.isFinite(lat) && Number.isFinite(lon));

    if (tourSlug && !useGlobeStore.getState().tourActive) {
      void toursApi
        .getPublicBySlug(tourSlug)
        .then((t) => {
          if (t.stops.length > 0) {
            useGlobeStore.getState().startTour(
              t.title,
              t.stops.map((s) => ({
                title: s.name,
                latitude: s.latitude,
                longitude: s.longitude,
                altitudeMeters: s.cameraHeight,
                headingDegrees: s.cameraHeading,
                pitchDegrees: s.cameraPitch,
                narration: s.narration,
              }))
            );
          }
        })
        .catch(() => {
          // ignore invalid shared slug on load
        });
    }

    if (isTm) {
      const tmode = params.get('tmode') === 'compare' ? 'compare' : 'single';
      const date = params.get('date');
      const dateA = params.get('dateA');
      const dateB = params.get('dateB');
      const split = Number.parseFloat(params.get('split') ?? '');
      const tmop = Number.parseFloat(params.get('tmop') ?? '');
      const story = params.get('story');

      setTimeMachineMode(tmode);
      if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) setImageryDate(date);
      if (dateA && /^\d{4}-\d{2}-\d{2}$/.test(dateA)) setCompareDateA(dateA);
      if (dateB && /^\d{4}-\d{2}-\d{2}$/.test(dateB)) setCompareDateB(dateB);
      if (Number.isFinite(split)) setCompareSplit(Math.max(0.05, Math.min(0.95, split)));
      if (Number.isFinite(tmop)) setImageryOpacity(Math.max(0.15, Math.min(1, tmop)));
      if (story) setActiveStoryId(story);
      setTimeMachineOpen(true);
      setTimeMachineEnabled(true);
    }

    if (isPin && Number.isFinite(lat) && Number.isFinite(lon)) {
      setSelectedLocation({ latitude: lat, longitude: lon });
      globeRef.current?.flyTo({
        latitude: lat,
        longitude: lon,
        altitudeMeters: Number.isFinite(alt) ? alt : 45_000,
        durationSeconds: 1.5,
      });
    } else if (isTm && Number.isFinite(lat) && Number.isFinite(lon)) {
      globeRef.current?.flyTo({
        latitude: lat,
        longitude: lon,
        altitudeMeters: Number.isFinite(alt) ? alt : 650_000,
        pitchDegrees: -90,
        durationSeconds: 1.6,
      });
    }
  }, [
    isReady,
    setActiveStoryId,
    setCompareDateA,
    setCompareDateB,
    setCompareSplit,
    setImageryDate,
    setImageryOpacity,
    setSelectedLocation,
    setTimeMachineEnabled,
    setTimeMachineMode,
    setTimeMachineOpen,
  ]);

  const handleResetCamera = useCallback(() => {
    const prev = useGlobeStore.getState().previousCamera;
    setSelectedLocation(null);
    setPreviousCamera(null);
    globeRef.current?.flyTo({
      latitude: prev?.latitude ?? 22,
      longitude: prev?.longitude ?? 15,
      altitudeMeters: prev?.altitudeMeters ?? 14_500_000,
      headingDegrees: prev?.headingDegrees ?? 0,
      pitchDegrees: prev?.pitchDegrees ?? -90,
      durationSeconds: 1.5,
    });
  }, [setPreviousCamera, setSelectedLocation]);

  // Keep URL search params synced (throttled) for both LocalMap pin & Time Machine deep links
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (selectedLocation) {
        url.searchParams.set('lat', selectedLocation.latitude.toFixed(4));
        url.searchParams.set('lon', selectedLocation.longitude.toFixed(4));
        url.searchParams.set('pin', '1');
        url.searchParams.delete('alt');
      } else if (timeMachineEnabled) {
        url.searchParams.set('lat', camera.latitude.toFixed(4));
        url.searchParams.set('lon', camera.longitude.toFixed(4));
        url.searchParams.set('alt', String(Math.round(camera.altitudeMeters)));
        url.searchParams.delete('pin');
      } else {
        url.searchParams.delete('lat');
        url.searchParams.delete('lon');
        url.searchParams.delete('alt');
        url.searchParams.delete('pin');
      }

      if (timeMachineEnabled) {
        url.searchParams.set('tm', '1');
        url.searchParams.set('tmode', timeMachineMode);
        if (timeMachineMode === 'single') {
          url.searchParams.set('date', imageryDate);
          url.searchParams.delete('dateA');
          url.searchParams.delete('dateB');
          url.searchParams.delete('split');
        } else {
          url.searchParams.delete('date');
          url.searchParams.set('dateA', compareDateA);
          url.searchParams.set('dateB', compareDateB);
          url.searchParams.set('split', compareSplit.toFixed(2));
        }
        if (imageryOpacity < 0.99) {
          url.searchParams.set('tmop', imageryOpacity.toFixed(2));
        } else {
          url.searchParams.delete('tmop');
        }
        if (activeStoryId) {
          url.searchParams.set('story', activeStoryId);
        } else {
          url.searchParams.delete('story');
        }
      } else {
        url.searchParams.delete('tm');
        url.searchParams.delete('tmode');
        url.searchParams.delete('date');
        url.searchParams.delete('dateA');
        url.searchParams.delete('dateB');
        url.searchParams.delete('split');
        url.searchParams.delete('tmop');
        url.searchParams.delete('story');
      }
      window.history.replaceState({}, '', url.toString());
    }, 320);
    return () => window.clearTimeout(timer);
  }, [
    activeStoryId,
    camera.altitudeMeters,
    camera.latitude,
    camera.longitude,
    compareDateA,
    compareDateB,
    compareSplit,
    imageryDate,
    imageryOpacity,
    selectedLocation,
    timeMachineEnabled,
    timeMachineMode,
  ]);

  const toggleSunLighting = useCallback(() => {
    const next = !useGlobeStore.getState().sunLighting;
    setSunLighting(next);
    globeRef.current?.setLighting(next);
  }, [setSunLighting]);

  const handleMountCredits = useCallback((target: HTMLElement | null) => {
    globeRef.current?.mountCredits(target);
  }, []);

  useEffect(() => {
    const onAssistantKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        const store = useGlobeStore.getState();
        store.setAssistantOpen(!store.assistantOpen);
      } else if (event.key === 'Escape' && useGlobeStore.getState().assistantOpen) {
        useGlobeStore.getState().setAssistantOpen(false);
      }
    };
    window.addEventListener('keydown', onAssistantKeyDown);
    return () => window.removeEventListener('keydown', onAssistantKeyDown);
  }, []);

  const toggleLayersDrawer = useCallback(() => {
    setLayersOpen((o) => {
      const next = !o;
      if (next) {
        setSavedOpen(false);
        setToursOpen(false);
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setSunOpen(false);
      }
      return next;
    });
  }, []);

  const toggleSavedDrawer = useCallback(() => {
    setSavedOpen((o) => {
      const next = !o;
      if (next) {
        setLayersOpen(false);
        setToursOpen(false);
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setSunOpen(false);
      }
      return next;
    });
  }, []);

  const toggleToursDrawer = useCallback(() => {
    setToursOpen((o) => {
      const next = !o;
      if (next) {
        setLayersOpen(false);
        setSavedOpen(false);
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setSunOpen(false);
      }
      return next;
    });
  }, []);

  const togglePalette = useCallback(() => {
    setPaletteOpen((o) => {
      const next = !o;
      if (next) {
        setLayersOpen(false);
        setShortcutsOpen(false);
        setSunOpen(false);
      }
      return next;
    });
  }, []);

  const toggleSunPanel = useCallback(() => {
    setSunOpen((o) => {
      const next = !o;
      if (next) {
        setLayersOpen(false);
        setPaletteOpen(false);
        setShortcutsOpen(false);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePalette();
        return;
      }

      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setLayersOpen(false);
        setSavedOpen(false);
        setToursOpen(false);
        setShortcutsOpen(false);
        setSunOpen(false);
        setCreditsOpen(false);
        setSelectedEntityInfo(null);
        if (useGlobeStore.getState().selectedLocation) {
          handleResetCamera();
        }
        return;
      }

      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        const input = document.querySelector<HTMLInputElement>('input[aria-label="Search places"]');
        input?.focus();
      } else if (e.key.toLowerCase() === 'l') {
        toggleLayersDrawer();
      } else if (e.key.toLowerCase() === 's') {
        toggleSunPanel();
      } else if (e.key.toLowerCase() === 't') {
        const nextOpen = !useGlobeStore.getState().timeMachineOpen;
        setTimeMachineOpen(nextOpen);
        if (nextOpen && !useGlobeStore.getState().timeMachineEnabled) {
          setTimeMachineEnabled(true);
        }
      } else if (e.key.toLowerCase() === 'r') {
        handleResetCamera();
      } else if (e.key === '?') {
        setLayersOpen(false);
        setPaletteOpen(false);
        setSunOpen(false);
        setShortcutsOpen((o) => !o);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetCamera, toggleLayersDrawer, togglePalette, toggleSunPanel]);

  const handleSelectLocation = (result: GeocodeResult) => {
    globeRef.current?.flyTo({
      latitude: result.latitude,
      longitude: result.longitude,
      altitudeMeters: 12_000,
      pitchDegrees: -45,
      durationSeconds: 2.0,
    });
  };

  const handleLocateMe = (latitude: number, longitude: number) => {
    globeRef.current?.flyTo({
      latitude,
      longitude,
      altitudeMeters: 5_000,
      pitchDegrees: -45,
      durationSeconds: 1.8,
    });
  };

  const handlePreset = (altitudeMeters: number) => {
    const cam = globeRef.current?.getCameraState();
    globeRef.current?.flyTo({
      latitude: cam?.latitude ?? 22,
      longitude: cam?.longitude ?? 15,
      altitudeMeters,
      pitchDegrees: altitudeMeters < 100_000 ? -45 : -90,
      durationSeconds: 1.5,
    });
  };

  const handleQuality = (q: QualityLevel) => {
    setQuality(q, true);
    globeRef.current?.setQuality(q);
  };

  const handleSelectStory = useCallback(
    (story: TimeMachineStory) => {
      setPlaybackPlaying(false);
      setActiveStoryId(story.id);
      setTimeMachineMode(story.defaultMode);
      setCompareDateA(story.dateA);
      setCompareDateB(story.dateB);
      setImageryDate(story.dateB);
      setCompareSplit(0.5);
      setTimeMachineOpen(true);
      setTimeMachineEnabled(true);
      globeRef.current?.flyTo({
        latitude: story.latitude,
        longitude: story.longitude,
        altitudeMeters: story.altitudeMeters,
        pitchDegrees: -90,
        durationSeconds: 1.6,
      });
    },
    [
      setActiveStoryId,
      setCompareDateA,
      setCompareDateB,
      setCompareSplit,
      setImageryDate,
      setPlaybackPlaying,
      setTimeMachineEnabled,
      setTimeMachineMode,
      setTimeMachineOpen,
    ]
  );

  const handleToggleLayerFromPalette = (layerId: string) => {
    const state = useGlobeStore.getState();
    if (layerId === 'clouds') {
      const next = !state.showClouds;
      state.setShowClouds(next);
      globeRef.current?.toggleLayer('clouds', next);
    } else if (layerId === 'nightLights') {
      const next = !state.showNightLights;
      state.setShowNightLights(next);
      globeRef.current?.toggleLayer('nightLights', next);
    } else if (layerId === 'earthquakes') {
      const next = !state.showEarthquakes;
      state.setShowEarthquakes(next);
      globeRef.current?.toggleLayer('earthquakes', next);
    } else if (layerId === 'wildfires') {
      const next = !state.showWildfires;
      state.setShowWildfires(next);
      globeRef.current?.toggleLayer('wildfires', next);
    } else if (layerId === 'flights') {
      const next = !state.showFlights;
      state.setShowFlights(next);
      globeRef.current?.toggleLayer('flights', next);
    } else if (layerId === 'moon') {
      const next = !state.showMoon;
      state.setShowMoon(next);
      globeRef.current?.toggleLayer('moon', next);
    } else if (layerId === 'satellites') {
      const next = !state.showSatellites;
      state.setShowSatellites(next);
      globeRef.current?.toggleLayer('satellites', next);
    } else if (layerId === 'grid') {
      const next = !state.showGrid;
      state.setShowGrid(next);
      globeRef.current?.toggleLayer('grid', next);
    }
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black">
      <Suspense fallback={null}>
        <CesiumGlobe ref={globeRef} retryKey={retryKey} />
      </Suspense>
      <CompareDivider />

      <LoadingScreen visible={!isReady && !error} />

      {error && (
        <ErrorOverlay
          message={error}
          onRetry={() => setRetryKey((k) => k + 1)}
        />
      )}

      <header className="pointer-events-none fixed left-4 right-4 top-4 z-20 flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <div className="glass-panel flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2">
            <img src="/geoxis-logo.svg" alt="GEOXIS" className="h-7 w-7 shrink-0" />
            <span className="whitespace-nowrap text-sm font-bold tracking-[0.22em] text-slate-100">
              GEOXIS
            </span>
          </div>
          <GeocoderSearch onSelectLocation={handleSelectLocation} />
        </div>

        <div className="pointer-events-auto relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLayersOpen(false);
              setPaletteOpen(false);
              setSunOpen(false);
              setShortcutsOpen(true);
            }}
            title="Keyboard shortcuts (?)"
            aria-label="Show keyboard shortcuts"
            className="glass-panel flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
          >
            <Keyboard className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleSunPanel}
            title="Sun time & day/night lighting (S)"
            aria-label="Toggle sun time and lighting panel"
            aria-expanded={sunOpen}
            className={`glass-panel flex h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan ${
              sunOpen ? 'border-geoxis-cyan/60 text-geoxis-cyan' : ''
            }`}
          >
            {sunLighting ? (
              <Sun className="h-4 w-4 text-amber-300" />
            ) : (
              <Moon className="h-4 w-4 text-slate-400" />
            )}
            <span className="hidden sm:inline">Sun time</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !timeMachineOpen;
              setTimeMachineOpen(next);
              if (next && !timeMachineEnabled) setTimeMachineEnabled(true);
            }}
            title="Time Machine historical imagery (T)"
            aria-label="Toggle Time Machine historical imagery"
            aria-expanded={timeMachineOpen}
            className={`glass-panel flex h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan ${
              timeMachineEnabled || timeMachineOpen
                ? 'border-geoxis-cyan/60 text-geoxis-cyan'
                : 'text-slate-200'
            }`}
          >
            <History className="h-4 w-4 text-geoxis-cyan" />
            <span className="hidden sm:inline">History</span>
          </button>

          <button
            type="button"
            onClick={toggleSavedDrawer}
            title="Saved places & folders"
            aria-label="Toggle saved places drawer"
            aria-expanded={savedOpen}
            className={`glass-panel flex h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan ${
              savedOpen ? 'border-geoxis-cyan/60 text-geoxis-cyan' : ''
            }`}
          >
            <Bookmark className="h-4 w-4 text-geoxis-cyan" />
            <span className="hidden sm:inline">Saved</span>
            {savedPlacesCount > 0 && (
              <span className="rounded-full bg-geoxis-cyan/20 px-1.5 py-0.5 text-[10px] text-geoxis-cyan">
                {savedPlacesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleToursDrawer}
            title="Guided tour builder & shared tours"
            aria-label="Toggle tours builder drawer"
            aria-expanded={toursOpen}
            className={`glass-panel flex h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan ${
              toursOpen ? 'border-geoxis-cyan/60 text-geoxis-cyan' : ''
            }`}
          >
            <RouteIcon className="h-4 w-4 text-geoxis-cyan" />
            <span className="hidden sm:inline">Tours</span>
          </button>

          <button
            type="button"
            onClick={toggleLayersDrawer}
            title="Layers & Quality (L)"
            aria-label="Toggle layers and quality drawer"
            aria-expanded={layersOpen}
            className={`glass-panel flex h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan ${
              layersOpen ? 'border-geoxis-cyan/60 text-geoxis-cyan' : ''
            }`}
          >
            <Layers className="h-4 w-4 text-geoxis-cyan" />
            <span className="hidden sm:inline">Layers</span>
          </button>

          <AccountMenu />

          {sunOpen && (
            <Panel
              variant="card"
              aria-label="Sun lighting and subsolar coordinates"
              className="glass-panel-solid absolute right-0 top-[3.25rem] w-64 text-xs text-slate-200"
            >
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                Sun Time &amp; Lighting
              </div>
              <label className="flex min-h-[36px] cursor-pointer items-center justify-between">
                <span>Day/night terminator</span>
                <input
                  type="checkbox"
                  checked={sunLighting}
                  onChange={toggleSunLighting}
                  className="h-4 w-4 accent-geoxis-cyan"
                />
              </label>
              <div className="mt-2 space-y-1 border-t border-geoxis-cyan/15 pt-2 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">Sun time (UTC)</span>
                  <span className="text-slate-100">{utcIso.slice(11, 19)}Z</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Subsolar lat</span>
                  <span className="text-amber-300">{formatCoord(subsolar.latitude, 'N', 'S')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Subsolar lon</span>
                  <span className="text-amber-300">{formatCoord(subsolar.longitude, 'E', 'W')}</span>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </header>

      <LayersDrawer
        open={layersOpen}
        onClose={() => setLayersOpen(false)}
        onToggleLayer={(id, enabled) => globeRef.current?.toggleLayer(id, enabled)}
        onRetryLiveLayer={(id) => globeRef.current?.retryLiveLayer(id)}
        onSetQuality={handleQuality}
        onSelectPreset={handlePreset}
      />

      <SavedDrawer
        open={savedOpen}
        onClose={() => setSavedOpen(false)}
        onReload={loadAccountPlacesAndFolders}
        onFlyToPlace={(p) => {
          setSelectedLocation({ latitude: p.latitude, longitude: p.longitude });
          globeRef.current?.flyTo({
            latitude: p.latitude,
            longitude: p.longitude,
            altitudeMeters: 45_000,
            durationSeconds: 1.5,
          });
        }}
      />

      <ToursDrawer
        open={toursOpen}
        onClose={() => setToursOpen(false)}
        globeRef={globeRef}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectPlace={handleSelectLocation}
        onResetCamera={handleResetCamera}
        onLocateMe={() => {
          navigator.geolocation?.getCurrentPosition((pos) =>
            handleLocateMe(pos.coords.latitude, pos.coords.longitude)
          );
        }}
        onToggleSun={toggleSunLighting}
        onToggleLayers={toggleLayersDrawer}
        onToggleLayer={handleToggleLayerFromPalette}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <CreditsModal
        open={creditsOpen}
        onClose={() => setCreditsOpen(false)}
        onMountCredits={handleMountCredits}
      />

      <AuthModal />

      {selectedEntityInfo && (
        <EntityInfoCard
          info={selectedEntityInfo}
          onClose={() => setSelectedEntityInfo(null)}
        />
      )}

      {selectedLocation && (
        <Suspense fallback={null}>
          <LocalMapPanel
            location={selectedLocation}
            onClose={handleResetCamera}
            onOpenIn3D={(lat, lon) =>
              globeRef.current?.flyTo({
                latitude: lat,
                longitude: lon,
                altitudeMeters: 3_500,
                pitchDegrees: -32,
                durationSeconds: 1.6,
              })
            }
            onSavePlace={(name, latitude, longitude) =>
              addSavedPlace({
                id: `${latitude.toFixed(4)},${longitude.toFixed(4)}`,
                name,
                latitude,
                longitude,
              })
            }
          />
        </Suspense>
      )}

      <aside
        className={`fixed bottom-10 z-20 transition-all duration-200 ${
          layersOpen || savedOpen || toursOpen ? 'right-4 sm:right-[24.5rem]' : 'right-4'
        }`}
      >
        <CameraControls
          onZoomIn={() => globeRef.current?.zoomIn()}
          onZoomOut={() => globeRef.current?.zoomOut()}
          onResetNorth={() => globeRef.current?.resetNorth()}
          onTiltUp={() => globeRef.current?.tiltUp()}
          onTiltDown={() => globeRef.current?.tiltDown()}
          onLocateMe={handleLocateMe}
          onOpenCredits={() => {
            setLayersOpen(false);
            setPaletteOpen(false);
            setSunOpen(false);
            setShortcutsOpen(false);
            setCreditsOpen(true);
          }}
        />
      </aside>

      <PrivacyConsentBanner />

      <footer
        className={`pointer-events-none fixed bottom-3 left-3 z-20 flex flex-col gap-2 transition-all duration-200 ${
          layersOpen || savedOpen || toursOpen ? 'right-16 sm:right-[25rem]' : 'right-16'
        } ${selectedLocation ? 'sm:left-[24.25rem]' : ''}`}
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="pointer-events-auto hidden sm:block">
            <TelemetryHud />
          </div>
          {!timeMachineOpen && (
            <div className="pointer-events-auto mx-auto sm:mx-0">
              <TimeMachinePanel
                onRetry={() => globeRef.current?.retryTimeMachine()}
                onPreloadBatch={(items) => globeRef.current?.preloadTimeMachineBatch(items)}
                onSelectStory={handleSelectStory}
              />
            </div>
          )}
          <div className="pointer-events-auto ml-auto">
            <AiAssistantBar
              globeRef={globeRef}
              onToggleLayer={(id, enabled) => globeRef.current?.toggleLayer(id, enabled)}
            />
          </div>
        </div>
        <TourOverlay globeRef={globeRef} />
        {timeMachineOpen && (
          <TimeMachinePanel
            onRetry={() => globeRef.current?.retryTimeMachine()}
            onPreloadBatch={(items) => globeRef.current?.preloadTimeMachineBatch(items)}
            onSelectStory={handleSelectStory}
          />
        )}
      </footer>
    </main>
  );
}

export default GlobeExplorer;
