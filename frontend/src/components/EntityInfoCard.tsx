/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { X, Activity, Satellite, Plane, ExternalLink } from 'lucide-react';
import { Panel } from './ui/Panel';
import type { SelectedEntityInfo } from '../types/globe';

interface EntityInfoCardProps {
  info: SelectedEntityInfo;
  onClose: () => void;
}

export function EntityInfoCard({ info, onClose }: EntityInfoCardProps) {
  return (
    <aside
      className="fixed bottom-20 left-4 z-30 w-80 max-w-[calc(100vw-2rem)]"
      aria-label="Selected live entity details"
    >
      <Panel variant="card" className="glass-panel-solid text-xs text-slate-200">
        <div className="flex items-start justify-between gap-2 border-b border-geoxis-cyan/20 pb-2">
          <div className="flex items-center gap-2 font-semibold text-slate-100">
            {info.kind === 'earthquake' && <Activity className="h-4 w-4 text-amber-400" />}
            {info.kind === 'satellite' && <Satellite className="h-4 w-4 text-geoxis-cyan" />}
            {info.kind === 'flight' && <Plane className="h-4 w-4 text-sky-400" />}
            <span>
              {info.kind === 'earthquake'
                ? `M${info.magnitude.toFixed(1)} Earthquake`
                : info.kind === 'satellite'
                ? info.name
                : `Flight ${info.callsign}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity details"
            title="Close (Esc)"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {info.kind === 'earthquake' && (
          <div className="mt-2.5 space-y-1.5 text-[11px]">
            <p className="font-medium text-slate-100">{info.place}</p>
            <div className="flex justify-between font-mono">
              <span className="text-slate-400">Magnitude</span>
              <span className="text-amber-300">M {info.magnitude.toFixed(1)}</span>
            </div>
            <div className="flex justify-between font-mono">
              <span className="text-slate-400">Depth</span>
              <span>{info.depthKm.toFixed(1)} km</span>
            </div>
            <div className="flex justify-between font-mono">
              <span className="text-slate-400">Time</span>
              <span>{info.timeIso}</span>
            </div>
            <a
              href={info.url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-geoxis-cyan hover:underline"
            >
              <span>View on USGS</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        {info.kind === 'satellite' && (
          <div className="mt-2.5 space-y-1.5 font-mono text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400">Type</span>
              <span className="text-geoxis-cyan">
                {info.isIss ? 'Space Station (ISS)' : 'Orbital Satellite'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Altitude</span>
              <span>{info.altitudeKm.toFixed(1)} km</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Speed</span>
              <span>{info.speedKmS.toFixed(2)} km/s</span>
            </div>
          </div>
        )}

        {info.kind === 'flight' && (
          <div className="mt-2.5 space-y-1.5 font-mono text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400">Callsign</span>
              <span className="text-sky-300">{info.callsign}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Altitude</span>
              <span>{Math.round(info.altitudeM).toLocaleString()} m</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Ground speed</span>
              <span>{Math.round(info.speedMs * 3.6)} km/h</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Heading</span>
              <span>{Math.round(info.headingDeg)}°</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Origin country</span>
              <span>{info.originCountry}</span>
            </div>
          </div>
        )}
      </Panel>
    </aside>
  );
}
