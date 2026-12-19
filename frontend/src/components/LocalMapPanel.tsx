/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { X, Bookmark, Share2, Globe2, Cloud, Wind, Thermometer, Check } from 'lucide-react';
import type { SelectedLocation } from '../store/useGlobeStore';

// Ensure MapLibre worker loads reliably in both Vite dev server and production builds
if (typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl('/maplibreStatic/maplibre-gl-worker.mjs');
}

interface LocalMapPanelProps {
  location: SelectedLocation;
  onClose: () => void;
  onOpenIn3D: (lat: number, lon: number) => void;
  onSavePlace: (name: string, lat: number, lon: number) => void;
}

interface WeatherData {
  temperature: number;
  cloudCover: number;
  windSpeed: number;
}

export function LocalMapPanel({
  location,
  onClose,
  onOpenIn3D,
  onSavePlace,
}: LocalMapPanelProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [placeName, setPlaceName] = useState<string>('Loading location...');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  // Initialize MapLibre GL with OpenStreetMap raster tiles
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
        },
        layers: [
          {
            id: 'osm-tiles',
            type: 'raster',
            source: 'osm',
            minzoom: 0,
            maxzoom: 19,
          },
        ],
      },
      center: [location.longitude, location.latitude],
      zoom: 11,
    });

    new maplibregl.Marker({ color: '#22C5E8' })
      .setLngLat([location.longitude, location.latitude])
      .addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [location.latitude, location.longitude]);

  // Reverse geocode + Open-Meteo current weather
  useEffect(() => {
    let cancelled = false;
    setPlaceName('Resolving place...');
    setWeather(null);
    setSaved(false);

    fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${location.latitude}&lon=${location.longitude}`
    )
      .then((r) => r.json())
      .then((data: { display_name?: string }) => {
        if (!cancelled) {
          setPlaceName(
            data.display_name ??
              `${location.latitude.toFixed(4)}°, ${location.longitude.toFixed(4)}°`
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPlaceName(
            `${location.latitude.toFixed(4)}°, ${location.longitude.toFixed(4)}°`
          );
        }
      });

    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,cloud_cover,wind_speed_10m`
    )
      .then((r) => r.json())
      .then((data: { current?: { temperature_2m?: number; cloud_cover?: number; wind_speed_10m?: number } }) => {
        if (!cancelled && data.current) {
          setWeather({
            temperature: data.current.temperature_2m ?? 0,
            cloudCover: data.current.cloud_cover ?? 0,
            windSpeed: data.current.wind_speed_10m ?? 0,
          });
        }
      })
      .catch(() => {
        // Weather optional
      });

    return () => {
      cancelled = true;
    };
  }, [location.latitude, location.longitude]);

  const handleShare = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('lat', location.latitude.toFixed(4));
    url.searchParams.set('lon', location.longitude.toFixed(4));
    void navigator.clipboard.writeText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = () => {
    onSavePlace(placeName, location.latitude, location.longitude);
    setSaved(true);
  };

  return (
    <aside
      className="glass-panel-solid fixed bottom-0 left-0 right-0 z-30 flex max-h-[72vh] flex-col rounded-t-2xl p-4 sm:bottom-20 sm:left-4 sm:right-auto sm:top-[4.75rem] sm:max-h-[calc(100vh-10rem)] sm:w-[22rem] sm:rounded-2xl"
      aria-label="Local map and weather details"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
            Local Map
          </div>
          <h2 className="mt-0.5 line-clamp-2 text-sm font-semibold text-slate-100">
            {placeName}
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
            {location.latitude.toFixed(4)}°, {location.longitude.toFixed(4)}°
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close local map"
          aria-label="Close local map"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 2D MapLibre GL Map */}
      <div
        ref={mapContainerRef}
        className="mt-3 h-48 w-full flex-1 overflow-hidden rounded-xl border border-geoxis-cyan/20 sm:min-h-[12rem]"
      />

      {/* Open-Meteo Weather */}
      {weather && (
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-900/70 p-2.5 text-center text-xs">
          <div>
            <Thermometer className="mx-auto h-3.5 w-3.5 text-amber-300" />
            <div className="mt-1 font-semibold text-slate-100">
              {weather.temperature.toFixed(1)}°C
            </div>
            <div className="text-[10px] text-slate-400">Temp</div>
          </div>
          <div>
            <Cloud className="mx-auto h-3.5 w-3.5 text-geoxis-cyan" />
            <div className="mt-1 font-semibold text-slate-100">
              {weather.cloudCover}%
            </div>
            <div className="text-[10px] text-slate-400">Clouds</div>
          </div>
          <div>
            <Wind className="mx-auto h-3.5 w-3.5 text-sky-300" />
            <div className="mt-1 font-semibold text-slate-100">
              {weather.windSpeed} km/h
            </div>
            <div className="text-[10px] text-slate-400">Wind</div>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <button
          type="button"
          onClick={handleSave}
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-900/80 py-2 text-slate-200 transition hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
        >
          {saved ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Bookmark className="h-3.5 w-3.5" />}
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-900/80 py-2 text-slate-200 transition hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Share'}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenIn3D(location.latitude, location.longitude)}
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-geoxis-cyan py-2 font-semibold text-[#0D1520] transition hover:bg-sky-300"
        >
          <Globe2 className="h-3.5 w-3.5" />
          <span>3D View</span>
        </button>
      </div>
    </aside>
  );
}
