/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useState } from 'react';
import {
  Compass,
  Plus,
  Minus,
  ChevronUp,
  ChevronDown,
  LocateFixed,
  Info,
} from 'lucide-react';
import { useGlobeStore } from '../store/useGlobeStore';

interface CameraControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetNorth: () => void;
  onTiltUp: () => void;
  onTiltDown: () => void;
  onLocateMe: (lat: number, lon: number) => void;
  onOpenCredits: () => void;
}

export function CameraControls({
  onZoomIn,
  onZoomOut,
  onResetNorth,
  onTiltUp,
  onTiltDown,
  onLocateMe,
  onOpenCredits,
}: CameraControlsProps) {
  const heading = useGlobeStore((s) => s.camera.headingDegrees);
  const [locating, setLocating] = useState(false);

  const handleMyLocation = () => {
    if (!('geolocation' in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onLocateMe(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="flex flex-col gap-2" aria-label="Camera controls">
      <button
        type="button"
        onClick={onResetNorth}
        title="Reset North"
        aria-label="Reset camera heading to North"
        className="glass-panel flex h-10 w-10 items-center justify-center rounded-xl text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
      >
        <Compass
          className="h-5 w-5 transition-transform duration-150"
          style={{ transform: `rotate(${-heading}deg)` }}
        />
      </button>

      <div className="glass-panel flex flex-col overflow-hidden rounded-xl">
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex h-9 w-10 items-center justify-center text-slate-200 transition hover:bg-geoxis-cyan/15 hover:text-geoxis-cyan"
        >
          <Plus className="h-4 w-4" />
        </button>
        <div className="h-px bg-geoxis-cyan/15" />
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex h-9 w-10 items-center justify-center text-slate-200 transition hover:bg-geoxis-cyan/15 hover:text-geoxis-cyan"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>

      <div className="glass-panel flex flex-col overflow-hidden rounded-xl">
        <button
          type="button"
          onClick={onTiltUp}
          title="Tilt up"
          aria-label="Tilt camera up"
          className="flex h-9 w-10 items-center justify-center text-slate-200 transition hover:bg-geoxis-cyan/15 hover:text-geoxis-cyan"
        >
          <ChevronUp className="h-4 w-4" />
        </button>
        <div className="h-px bg-geoxis-cyan/15" />
        <button
          type="button"
          onClick={onTiltDown}
          title="Tilt down"
          aria-label="Tilt camera down"
          className="flex h-9 w-10 items-center justify-center text-slate-200 transition hover:bg-geoxis-cyan/15 hover:text-geoxis-cyan"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleMyLocation}
        title="My location"
        aria-label="Fly to my current location"
        className="glass-panel flex h-10 w-10 items-center justify-center rounded-xl text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
      >
        <LocateFixed className={`h-4 w-4 ${locating ? 'animate-pulse text-geoxis-cyan' : ''}`} />
      </button>

      <button
        type="button"
        onClick={onOpenCredits}
        title="Data sources and credits"
        aria-label="Data sources and credits"
        className="glass-panel flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
      >
        <Info className="h-4 w-4" />
      </button>
    </div>
  );
}
