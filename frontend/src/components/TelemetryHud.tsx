/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { Sun } from 'lucide-react';
import { useGlobeStore } from '../store/useGlobeStore';

function formatAltitude(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

function formatScaleBar(altitudeMeters: number): string {
  const approxKm = Math.max(0.1, (altitudeMeters * 0.12) / 1000);
  if (approxKm >= 1000) return `${Math.round(approxKm / 100) * 100} km`;
  if (approxKm >= 10) return `${Math.round(approxKm)} km`;
  return `${approxKm.toFixed(1)} km`;
}

export function TelemetryHud() {
  const camera = useGlobeStore((s) => s.camera);
  const utcIso = useGlobeStore((s) => s.utcIso);
  const sunLighting = useGlobeStore((s) => s.sunLighting);
  const fps = useGlobeStore((s) => s.fps);
  const showEarthquakes = useGlobeStore((s) => s.showEarthquakes);
  const showSatellites = useGlobeStore((s) => s.showSatellites);
  const showFlights = useGlobeStore((s) => s.showFlights);
  const showWildfires = useGlobeStore((s) => s.showWildfires);

  const anyLiveActive =
    showEarthquakes || showSatellites || showFlights || showWildfires;

  return (
    <div
      className="glass-panel flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 font-mono text-[11px] text-slate-300"
      aria-label="Camera telemetry"
    >
      {anyLiveActive && (
        <span
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300"
          title="Live telemetry layer active"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          LIVE
        </span>
      )}
      <span aria-label={`Latitude ${camera.latitude.toFixed(3)} degrees`}>
        LAT <strong className="text-slate-100">{camera.latitude.toFixed(3)}°</strong>
      </span>
      <span aria-label={`Longitude ${camera.longitude.toFixed(3)} degrees`}>
        LON <strong className="text-slate-100">{camera.longitude.toFixed(3)}°</strong>
      </span>
      <span aria-label={`Altitude ${formatAltitude(camera.altitudeMeters)}`}>
        ALT <strong className="text-geoxis-cyan">{formatAltitude(camera.altitudeMeters)}</strong>
      </span>
      <span className="hidden md:inline text-slate-600">|</span>
      <span className="hidden md:inline text-slate-200">{utcIso.replace('T', ' ')}</span>
      <span
        className="hidden lg:inline-flex items-center gap-1 text-amber-300"
        title="Sun-based day/night lighting"
      >
        <Sun className="h-3 w-3" />
        {sunLighting ? 'SOLAR' : 'FLAT'}
      </span>
      <div className="hidden sm:flex items-center gap-1.5" title="Approximate ground scale">
        <div className="h-1.5 w-10 border-b border-l border-r border-geoxis-cyan/70" />
        <span className="text-[10px] text-slate-300">
          {formatScaleBar(camera.altitudeMeters)}
        </span>
      </div>
      <span className="hidden xl:inline text-[10px] text-slate-400" title="Measured render FPS">
        {fps} FPS
      </span>
      <span className="hidden xl:inline text-[10px] text-slate-500">
        © 2026 GEOXIS · Ayan Mondal
      </span>
    </div>
  );
}
