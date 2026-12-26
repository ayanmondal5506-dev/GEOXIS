/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Sun, Moon, Keyboard } from 'lucide-react';
import { CesiumGlobe } from '../components/CesiumGlobe';
import { LoadingScreen } from '../components/LoadingScreen';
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
import { Panel } from '../components/ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import { getSubsolarPoint } from '../utils/solar';
import type { GeocodeResult, GlobeApi, QualityLevel } from '../types/globe';

function formatCoord(val: number, pos: string, neg: string): string {
  return `${Math.abs(val).toFixed(1)}° ${val >= 0 ? pos : neg}`;
}

export function GlobeExplorer() {
  const globeRef = useRef<GlobeApi | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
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

  const setSunLighting = useGlobeStore((s) => s.setSunLighting);
  const setQuality = useGlobeStore((s) => s.setQuality);
  const setSelectedLocation = useGlobeStore((s) => s.setSelectedLocation);
  const setPreviousCamera = useGlobeStore((s) => s.setPreviousCamera);
  const setSelectedEntityInfo = useGlobeStore((s) => s.setSelectedEntityInfo);
  const addSavedPlace = useGlobeStore((s) => s.addSavedPlace);

  const subsolar = useMemo(() => {
    const d = new Date(utcIso);
    return Number.isNaN(d.getTime()) ? getSubsolarPoint(new Date()) : getSubsolarPoint(d);
  }, [utcIso]);

  useEffect(() => {
    if (!isReady) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const played = sessionStorage.getItem('geoxis_intro_played');
    if (reduced || played) return;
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
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      setSelectedLocation({ latitude: lat, longitude: lon });
      globeRef.current?.flyTo({
        latitude: lat,
        longitude: lon,
        altitudeMeters: 45_000,
        durationSeconds: 1.5,
      });
    }
  }, [isReady, setSelectedLocation]);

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

  // Keep URL search params (?lat=&lon=) synced with selectedLocation for deep links
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedLocation) {
      url.searchParams.set('lat', selectedLocation.latitude.toFixed(4));
      url.searchParams.set('lon', selectedLocation.longitude.toFixed(4));
    } else {
      url.searchParams.delete('lat');
      url.searchParams.delete('lon');
    }
    window.history.replaceState({}, '', url.toString());
  }, [selectedLocation]);

  const toggleSunLighting = useCallback(() => {
    const next = !useGlobeStore.getState().sunLighting;
    setSunLighting(next);
    globeRef.current?.setLighting(next);
  }, [setSunLighting]);

  const handleMountCredits = useCallback((target: HTMLElement | null) => {
    globeRef.current?.mountCredits(target);
  }, []);

  const toggleLayersDrawer = useCallback(() => {
    setLayersOpen((o) => {
      const next = !o;
      if (next) {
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
    setQuality(q);
    globeRef.current?.setQuality(q);
  };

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
      <CesiumGlobe ref={globeRef} retryKey={retryKey} />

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
            title="Sun & day/night lighting (S)"
            aria-label="Toggle sun and lighting panel"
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
            <span className="hidden sm:inline">Sun</span>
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

          {sunOpen && (
            <Panel
              variant="card"
              aria-label="Sun lighting and subsolar coordinates"
              className="glass-panel-solid absolute right-0 top-[3.25rem] w-64 text-xs text-slate-200"
            >
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                Solar Lighting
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
                  <span className="text-slate-400">UTC</span>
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
          layersOpen ? 'right-4 sm:right-[21rem]' : 'right-4'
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

      <footer
        className={`pointer-events-none fixed bottom-8 left-4 z-20 flex flex-wrap-reverse items-end justify-between gap-2 transition-all duration-200 ${
          layersOpen ? 'right-16 sm:right-[24.5rem]' : 'right-16'
        }`}
      >
        <div className="pointer-events-auto hidden sm:block">
          <TelemetryHud />
        </div>
        <div className="pointer-events-auto ml-auto">
          <AiAssistantBar
            globeRef={globeRef}
            onToggleLayer={(id, enabled) => globeRef.current?.toggleLayer(id, enabled)}
          />
        </div>
      </footer>
    </main>
  );
}

export default GlobeExplorer;
