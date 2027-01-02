/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { motion, AnimatePresence } from 'framer-motion';
import { X, Layers, Info, Loader2, RotateCcw, AlertTriangle } from 'lucide-react';
import { Panel } from './ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import type {
  EarthquakeRange,
  LiveLayerId,
  QualityLevel,
  SatelliteGroup,
} from '../types/globe';

interface LayersDrawerProps {
  open: boolean;
  onClose: () => void;
  onToggleLayer: (layerId: string, enabled: boolean) => void;
  onRetryLiveLayer: (layerId: LiveLayerId) => void;
  onSetQuality: (quality: QualityLevel) => void;
  onSelectPreset: (altitudeMeters: number) => void;
}

const DISTANCE_PRESETS = [
  { label: 'Orbit', altitudeMeters: 14_500_000 },
  { label: 'Continental', altitudeMeters: 4_500_000 },
  { label: 'Regional', altitudeMeters: 600_000 },
  { label: 'City', altitudeMeters: 15_000 },
] as const;

export function LayersDrawer({
  open,
  onClose,
  onToggleLayer,
  onRetryLiveLayer,
  onSetQuality,
  onSelectPreset,
}: LayersDrawerProps) {
  const showClouds = useGlobeStore((s) => s.showClouds);
  const cloudOpacity = useGlobeStore((s) => s.cloudOpacity);
  const cloudUpdatedLabel = useGlobeStore((s) => s.cloudUpdatedLabel);
  const cloudSource = useGlobeStore((s) => s.cloudSource);
  const showAtmosphere = useGlobeStore((s) => s.showAtmosphere);
  const showNightLights = useGlobeStore((s) => s.showNightLights);
  const showMoon = useGlobeStore((s) => s.showMoon);
  const showSavedPins = useGlobeStore((s) => s.showSavedPins);
  const showSatellites = useGlobeStore((s) => s.showSatellites);
  const satelliteGroup = useGlobeStore((s) => s.satelliteGroup);
  const showOrbitalPaths = useGlobeStore((s) => s.showOrbitalPaths);
  const showGrid = useGlobeStore((s) => s.showGrid);
  const showEarthquakes = useGlobeStore((s) => s.showEarthquakes);
  const earthquakeRange = useGlobeStore((s) => s.earthquakeRange);
  const showWildfires = useGlobeStore((s) => s.showWildfires);
  const showFlights = useGlobeStore((s) => s.showFlights);
  const liveStatus = useGlobeStore((s) => s.liveStatus);
  const quality = useGlobeStore((s) => s.quality);
  const qualityAutoReason = useGlobeStore((s) => s.qualityAutoReason);

  const setShowClouds = useGlobeStore((s) => s.setShowClouds);
  const setCloudOpacity = useGlobeStore((s) => s.setCloudOpacity);
  const setShowAtmosphere = useGlobeStore((s) => s.setShowAtmosphere);
  const setShowNightLights = useGlobeStore((s) => s.setShowNightLights);
  const setShowMoon = useGlobeStore((s) => s.setShowMoon);
  const setShowSavedPins = useGlobeStore((s) => s.setShowSavedPins);
  const setShowSatellites = useGlobeStore((s) => s.setShowSatellites);
  const setSatelliteGroup = useGlobeStore((s) => s.setSatelliteGroup);
  const setShowOrbitalPaths = useGlobeStore((s) => s.setShowOrbitalPaths);
  const setShowGrid = useGlobeStore((s) => s.setShowGrid);
  const setShowEarthquakes = useGlobeStore((s) => s.setShowEarthquakes);
  const setEarthquakeRange = useGlobeStore((s) => s.setEarthquakeRange);
  const setShowWildfires = useGlobeStore((s) => s.setShowWildfires);
  const setShowFlights = useGlobeStore((s) => s.setShowFlights);

  const renderLiveStatusFooter = (id: LiveLayerId) => {
    const st = liveStatus[id];
    return (
      <div className="mt-1 space-y-1 pl-2 text-[10px]">
        {st.loading && (
          <div className="flex items-center gap-1.5 text-geoxis-cyan">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Updating feed...</span>
          </div>
        )}
        {st.error && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-red-950/50 px-2 py-1 text-amber-300">
            <span className="flex items-center gap-1 truncate" title={st.error}>
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">{st.error}</span>
            </span>
            <button
              type="button"
              onClick={() => onRetryLiveLayer(id)}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-geoxis-cyan/20 px-1.5 py-0.5 text-geoxis-cyan hover:bg-geoxis-cyan/30"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Retry
            </button>
          </div>
        )}
        {st.lastUpdatedLabel && !st.error && (
          <div className="text-slate-400">
            Last updated {st.lastUpdatedLabel} · {st.count} active
          </div>
        )}
      </div>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="custom-scrollbar fixed bottom-0 left-0 right-0 z-30 max-h-[75vh] overflow-y-auto sm:bottom-auto sm:left-auto sm:right-4 sm:top-[4.5rem] sm:max-h-[calc(100vh-5.5rem)]"
          aria-label="Layers and quality drawer"
        >
          <Panel variant="sheet" className="glass-panel-solid text-xs text-slate-200 sm:w-[19.5rem]">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-600 sm:hidden" />
            <div className="flex items-center justify-between border-b border-geoxis-cyan/15 pb-2">
              <div className="flex items-center gap-2 font-semibold text-slate-100">
                <Layers className="h-4 w-4 text-geoxis-cyan" />
                <span>Layers &amp; View</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close layers drawer"
                title="Close (Esc)"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 space-y-3.5">
              {/* Live Data Group */}
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  Live data
                </div>

                {/* Earthquakes */}
                <div className="rounded-xl bg-slate-900/40 p-1.5">
                  <label className="flex min-h-[36px] cursor-pointer items-center justify-between px-1">
                    <div>
                      <div className="font-medium text-slate-100">Earthquakes (USGS)</div>
                      <div className="text-[10px] text-slate-400">
                        M2.5+ sized by magnitude, colored by depth
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={showEarthquakes}
                      onChange={(e) => {
                        setShowEarthquakes(e.target.checked);
                        onToggleLayer('earthquakes', e.target.checked);
                      }}
                      className="h-4 w-4 shrink-0 accent-geoxis-cyan"
                    />
                  </label>
                  {showEarthquakes && (
                    <div className="mt-1 space-y-1.5 px-1 pb-1">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-[#22C5E8]" /> &lt;70km
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-amber-400" /> 70-300
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-red-500" /> &gt;300km
                          </span>
                        </div>
                        <select
                          value={earthquakeRange}
                          onChange={(e) => setEarthquakeRange(e.target.value as EarthquakeRange)}
                          aria-label="Earthquake time range"
                          className="rounded border border-geoxis-cyan/25 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
                        >
                          <option value="day">24 hours</option>
                          <option value="week">7 days</option>
                        </select>
                      </div>
                      {renderLiveStatusFooter('earthquakes')}
                    </div>
                  )}
                </div>

                {/* Satellites & ISS */}
                <div className="mt-1.5 rounded-xl bg-slate-900/40 p-1.5">
                  <label className="flex min-h-[36px] cursor-pointer items-center justify-between px-1">
                    <div>
                      <div className="font-medium text-slate-100">Satellites &amp; ISS</div>
                      <div className="text-[10px] text-slate-400">
                        CelesTrak TLE + satellite.js real-time orbit
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={showSatellites}
                      onChange={(e) => {
                        setShowSatellites(e.target.checked);
                        onToggleLayer('satellites', e.target.checked);
                      }}
                      className="h-4 w-4 shrink-0 accent-geoxis-cyan"
                    />
                  </label>
                  {showSatellites && (
                    <div className="mt-1 space-y-1.5 px-1 pb-1">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-geoxis-cyan" /> ISS
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-slate-200" /> Tracked
                          </span>
                        </div>
                        <select
                          value={satelliteGroup}
                          onChange={(e) => setSatelliteGroup(e.target.value as SatelliteGroup)}
                          aria-label="Satellite group"
                          className="rounded border border-geoxis-cyan/25 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
                        >
                          <option value="stations">ISS &amp; Stations</option>
                          <option value="starlink">Starlink subset</option>
                        </select>
                      </div>
                      {renderLiveStatusFooter('satellites')}
                    </div>
                  )}
                </div>

                {/* Flights */}
                <div className="mt-1.5 rounded-xl bg-slate-900/40 p-1.5">
                  <label className="flex min-h-[36px] cursor-pointer items-center justify-between px-1">
                    <div>
                      <div className="font-medium text-slate-100">Flights (OpenSky)</div>
                      <div className="text-[10px] text-slate-400">
                        Oriented aircraft in current region (20s poll)
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={showFlights}
                      onChange={(e) => {
                        setShowFlights(e.target.checked);
                        onToggleLayer('flights', e.target.checked);
                      }}
                      className="h-4 w-4 shrink-0 accent-geoxis-cyan"
                    />
                  </label>
                  {showFlights && (
                    <div className="mt-1 space-y-1 px-1 pb-1">
                      <div className="flex items-center gap-2 text-[10px] text-slate-300">
                        <span className="h-2 w-2 rounded-full bg-sky-400" />
                        <span>Heading-oriented aircraft (tap for callsign/alt)</span>
                      </div>
                      {renderLiveStatusFooter('flights')}
                    </div>
                  )}
                </div>

                {/* Wildfires */}
                <label className="mt-1 flex min-h-[36px] cursor-pointer items-center justify-between rounded-lg px-2 py-1 transition hover:bg-slate-900/60">
                  <div className="pr-2">
                    <div className="font-medium leading-tight text-slate-100">Wildfires</div>
                    <div className="text-[10px] leading-tight text-slate-400">
                      NASA EONET active events
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={showWildfires}
                    onChange={(e) => {
                      setShowWildfires(e.target.checked);
                      onToggleLayer('wildfires', e.target.checked);
                    }}
                    className="h-4 w-4 shrink-0 accent-geoxis-cyan"
                  />
                </label>
              </div>

              {/* Weather */}
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  Weather
                </div>
                <label className="flex min-h-[36px] cursor-pointer items-center justify-between rounded-lg px-2 py-1 transition hover:bg-slate-900/60">
                  <div>
                    <div className="font-medium text-slate-100">Clouds</div>
                    <div className="text-[10px] text-slate-400">
                      Seamless sun-lit global cloud layer
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={showClouds}
                    onChange={(e) => {
                      setShowClouds(e.target.checked);
                      onToggleLayer('clouds', e.target.checked);
                    }}
                    className="h-4 w-4 shrink-0 accent-geoxis-cyan"
                  />
                </label>
                {showClouds && (
                  <div className="mt-1 rounded-xl bg-slate-900/60 p-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>Cloud opacity</span>
                      <span className="font-mono">{Math.round(cloudOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={cloudOpacity}
                      onChange={(e) => setCloudOpacity(Number.parseFloat(e.target.value))}
                      aria-label="Cloud opacity"
                      className="mt-1 w-full accent-geoxis-cyan"
                    />
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                      <Info className="h-3 w-3 shrink-0 text-geoxis-cyan/70" />
                      <span className="truncate" title={cloudSource}>
                        Updated {cloudUpdatedLabel} ({cloudSource})
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Base & Space */}
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  Base &amp; Space
                </div>
                {[
                  { id: 'atmosphere', label: 'Atmosphere', desc: 'Rayleigh blue horizon limb', checked: showAtmosphere, set: setShowAtmosphere },
                  { id: 'nightLights', label: 'City lights', desc: 'NASA Black Marble night side', checked: showNightLights, set: setShowNightLights },
                  { id: 'savedPlaces', label: 'Saved place pins', desc: 'Synced personal bookmarks on globe', checked: showSavedPins, set: setShowSavedPins },
                  { id: 'moon', label: 'Moon', desc: 'Lunar ephemeris position', checked: showMoon, set: setShowMoon },
                  { id: 'orbitalPaths', label: 'Illustrative orbit path', desc: 'Reference dashed arc', checked: showOrbitalPaths, set: setShowOrbitalPaths },
                  { id: 'grid', label: 'Grid', desc: 'Hairline lat/lon graticule', checked: showGrid, set: setShowGrid },
                ].map((item) => (
                  <label
                    key={item.id}
                    className="flex min-h-[34px] cursor-pointer items-center justify-between rounded-lg px-2 py-1 transition hover:bg-slate-900/60"
                  >
                    <div className="pr-2">
                      <div className="font-medium leading-tight text-slate-100">{item.label}</div>
                      <div className="text-[10px] leading-tight text-slate-400">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => {
                        item.set(e.target.checked);
                        onToggleLayer(item.id, e.target.checked);
                      }}
                      className="h-4 w-4 shrink-0 accent-geoxis-cyan"
                    />
                  </label>
                ))}
              </div>

              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  Camera presets
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DISTANCE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onSelectPreset(p.altitudeMeters)}
                      className="min-h-[32px] rounded-lg bg-slate-900/70 py-1 text-[11px] text-slate-300 transition hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                    Render quality
                  </span>
                  <span className="truncate text-[10px] text-slate-400" title={qualityAutoReason}>
                    {qualityAutoReason}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['low', 'medium', 'high'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSetQuality(q)}
                      className={`min-h-[32px] rounded-lg py-1 text-[11px] capitalize transition ${
                        quality === q
                          ? 'bg-geoxis-cyan font-semibold text-[#0D1520]'
                          : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Panel>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
