/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { motion, AnimatePresence } from 'framer-motion';
import { X, Layers, Info } from 'lucide-react';
import { Panel } from './ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import type { QualityLevel } from '../types/globe';

interface LayersDrawerProps {
  open: boolean;
  onClose: () => void;
  onToggleLayer: (layerId: string, enabled: boolean) => void;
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
  const showSatellites = useGlobeStore((s) => s.showSatellites);
  const showOrbitalPaths = useGlobeStore((s) => s.showOrbitalPaths);
  const showGrid = useGlobeStore((s) => s.showGrid);
  const showEarthquakes = useGlobeStore((s) => s.showEarthquakes);
  const showWildfires = useGlobeStore((s) => s.showWildfires);
  const showFlights = useGlobeStore((s) => s.showFlights);
  const quality = useGlobeStore((s) => s.quality);

  const setShowClouds = useGlobeStore((s) => s.setShowClouds);
  const setCloudOpacity = useGlobeStore((s) => s.setCloudOpacity);
  const setShowAtmosphere = useGlobeStore((s) => s.setShowAtmosphere);
  const setShowNightLights = useGlobeStore((s) => s.setShowNightLights);
  const setShowMoon = useGlobeStore((s) => s.setShowMoon);
  const setShowSatellites = useGlobeStore((s) => s.setShowSatellites);
  const setShowOrbitalPaths = useGlobeStore((s) => s.setShowOrbitalPaths);
  const setShowGrid = useGlobeStore((s) => s.setShowGrid);
  const setShowEarthquakes = useGlobeStore((s) => s.setShowEarthquakes);
  const setShowWildfires = useGlobeStore((s) => s.setShowWildfires);
  const setShowFlights = useGlobeStore((s) => s.setShowFlights);

  const groups = [
    {
      title: 'Base & Atmosphere',
      items: [
        {
          id: 'atmosphere',
          label: 'Atmosphere',
          desc: 'Rayleigh-style blue horizon limb',
          checked: showAtmosphere,
          set: setShowAtmosphere,
        },
        {
          id: 'nightLights',
          label: 'City lights',
          desc: 'NASA Black Marble on night side',
          checked: showNightLights,
          set: setShowNightLights,
        },
        {
          id: 'grid',
          label: 'Grid',
          desc: 'Hairline lat/lon graticule',
          checked: showGrid,
          set: setShowGrid,
        },
      ],
    },
    {
      title: 'Weather',
      items: [
        {
          id: 'clouds',
          label: 'Clouds',
          desc: 'Seamless sun-lit global cloud layer',
          checked: showClouds,
          set: setShowClouds,
        },
      ],
    },
    {
      title: 'Live Data',
      items: [
        {
          id: 'earthquakes',
          label: 'Earthquakes',
          desc: 'USGS M2.5+ past 24 hours',
          checked: showEarthquakes,
          set: setShowEarthquakes,
        },
        {
          id: 'wildfires',
          label: 'Wildfires',
          desc: 'NASA EONET active events',
          checked: showWildfires,
          set: setShowWildfires,
        },
        {
          id: 'flights',
          label: 'Flights',
          desc: 'OpenSky Network live traffic',
          checked: showFlights,
          set: setShowFlights,
        },
      ],
    },
    {
      title: 'Space & Orbits',
      items: [
        {
          id: 'moon',
          label: 'Moon',
          desc: 'Lunar ephemeris position',
          checked: showMoon,
          set: setShowMoon,
        },
        {
          id: 'satellites',
          label: 'Satellites',
          desc: 'ISS reference marker',
          checked: showSatellites,
          set: setShowSatellites,
        },
        {
          id: 'orbitalPaths',
          label: 'Orbital paths',
          desc: 'Illustrative dashed trajectory',
          checked: showOrbitalPaths,
          set: setShowOrbitalPaths,
        },
      ],
    },
  ];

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
          <Panel variant="sheet" className="glass-panel-solid text-xs text-slate-200 sm:w-[19rem]">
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

            <div className="mt-2.5 space-y-3">
              {groups.map((group) => (
                <div key={group.title}>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                    {group.title}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => (
                      <label
                        key={item.id}
                        className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-lg px-2 py-1 transition hover:bg-slate-900/60"
                      >
                        <div className="pr-2">
                          <div className="font-medium leading-tight text-slate-100">
                            {item.label}
                          </div>
                          <div className="text-[10px] leading-tight text-slate-400">
                            {item.desc}
                          </div>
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

                  {group.title === 'Weather' && showClouds && (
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
                          Cloud data updated at {cloudUpdatedLabel} ({cloudSource})
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}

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
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  Render quality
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
