/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Info } from 'lucide-react';
import { Panel } from './ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';

interface CreditsModalProps {
  open: boolean;
  onClose: () => void;
  onMountCredits: (target: HTMLElement | null) => void;
}

const STATIC_SOURCES = [
  { name: 'NASA EOSDIS GIBS (VIIRS SIPS, MODIS MODAPS & Blue Marble Next Gen)', role: 'Daily historical & monthly Earth imagery (Time Machine)' },
  { name: 'NASA (Blue Marble, Black Marble, GIBS, LRO)', role: 'Global surface & night city lights imagery' },
  { name: 'NOAA GFS (NOMADS / AWS Open Data)', role: 'Global total cloud cover pipeline' },
  { name: 'OpenFreeMap, OpenStreetMap contributors & Nominatim', role: '2D vector & raster map tiles & reverse geocoding' },
  { name: 'USGS Earthquake Hazards Program', role: 'Live M2.5+ seismic event feed' },
  { name: 'CelesTrak & satellite.js', role: 'Orbital GP TLE elements & SGP4 propagation' },
  { name: 'NASA EONET & OpenSky Network', role: 'Active wildfires & live flight telemetry' },
  { name: 'Open-Meteo', role: 'Point weather & cloud cover forecasts' },
  { name: 'Anthropic Claude API', role: 'Natural-language AI Assistant & tool orchestration' },
  { name: 'CesiumJS, MapLibre GL, Lucide Icons, Space Grotesk', role: 'Open-source rendering, UI icons & typography' },
];

export function CreditsModal({
  open,
  onClose,
  onMountCredits,
}: CreditsModalProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const showClouds = useGlobeStore((s) => s.showClouds);
  const showNightLights = useGlobeStore((s) => s.showNightLights);
  const showEarthquakes = useGlobeStore((s) => s.showEarthquakes);
  const showSatellites = useGlobeStore((s) => s.showSatellites);
  const showWildfires = useGlobeStore((s) => s.showWildfires);
  const showFlights = useGlobeStore((s) => s.showFlights);
  const showMoon = useGlobeStore((s) => s.showMoon);
  const selectedLocation = useGlobeStore((s) => s.selectedLocation);
  const cloudSource = useGlobeStore((s) => s.cloudSource);
  const hasIonToken = useGlobeStore((s) => s.hasIonToken);
  const timeMachineEnabled = useGlobeStore((s) => s.timeMachineEnabled);
  const timeMachinePrimaryMeta = useGlobeStore((s) => s.timeMachinePrimaryMeta);
  const timeMachineCompareMeta = useGlobeStore((s) => s.timeMachineCompareMeta);

  useEffect(() => {
    if (!open) return;
    const target = slotRef.current;
    onMountCredits(target);
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(focusTimer);
      onMountCredits(null);
    };
  }, [open, onMountCredits]);

  const activeCredits: string[] = [
    hasIonToken
      ? 'Cesium ion World Imagery & World Terrain'
      : 'Esri World Imagery (Base Globe)',
  ];
  if (showNightLights) activeCredits.push('NASA EOSDIS GIBS / VIIRS Black Marble (Night City Lights)');
  if (showClouds) activeCredits.push(`Cloud Layer (${cloudSource})`);
  if (showEarthquakes) activeCredits.push('USGS Earthquake Hazards Program (M2.5+ GeoJSON)');
  if (showSatellites) activeCredits.push('CelesTrak GP TLE + satellite.js');
  if (showWildfires) activeCredits.push('NASA EONET Wildfires');
  if (showFlights) activeCredits.push('OpenSky Network Live Flights');
  if (showMoon) activeCredits.push('Lunar Ephemeris Position');
  if (timeMachineEnabled) {
    if (timeMachinePrimaryMeta) {
      activeCredits.push(
        `Time Machine: ${timeMachinePrimaryMeta.instrumentCredit} (${timeMachinePrimaryMeta.resolvedDate})`
      );
    }
    if (timeMachineCompareMeta) {
      activeCredits.push(
        `Time Machine Compare: ${timeMachineCompareMeta.instrumentCredit} (${timeMachineCompareMeta.resolvedDate})`
      );
    }
    if (!timeMachinePrimaryMeta && !timeMachineCompareMeta) {
      activeCredits.push('NASA EOSDIS GIBS (VIIRS SIPS / MODIS MODAPS / Blue Marble)');
    }
  }
  if (selectedLocation) activeCredits.push('OpenStreetMap, Nominatim & Open-Meteo (Local Map)');

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Data sources and credits"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="w-full sm:max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <Panel
              variant="sheet"
              className="glass-panel-solid custom-scrollbar max-h-[82vh] overflow-y-auto text-xs text-slate-200"
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-600 sm:hidden" />
              <div className="flex items-center justify-between border-b border-geoxis-cyan/20 pb-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Info className="h-4 w-4 text-geoxis-cyan" />
                  <span>Data sources and credits</span>
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Close data sources and credits"
                  title="Close (Esc)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 space-y-4">
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                    Cesium Engine &amp; Live Imagery Credits
                  </div>
                  <div
                    ref={slotRef}
                    className="geoxis-cesium-credits rounded-xl border border-geoxis-cyan/15 bg-slate-950/75 p-3 text-[11px] text-slate-300"
                  />
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                    Currently Enabled Layers
                  </div>
                  <ul className="space-y-1 rounded-xl bg-slate-900/55 p-2.5 text-[11px] text-slate-200">
                    {activeCredits.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-geoxis-cyan" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                    All Supported Data Sources &amp; Open Libraries
                  </div>
                  <ul className="space-y-1.5 text-[11px]">
                    {STATIC_SOURCES.map((src) => (
                      <li key={src.name} className="flex flex-col rounded-lg bg-slate-900/40 px-2.5 py-1.5">
                        <span className="font-medium text-slate-100">{src.name}</span>
                        <span className="text-[10px] text-slate-400">{src.role}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-geoxis-cyan/15 pt-3 text-center text-[11px] text-slate-400">
                  © 2026 GEOXIS. Developed by Ayan Mondal
                </div>
              </div>
            </Panel>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
