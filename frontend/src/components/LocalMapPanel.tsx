/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  X,
  Bookmark,
  Share2,
  Globe2,
  Cloud,
  Wind,
  Thermometer,
  Droplets,
  Clock,
  Copy,
  Check,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import type { SelectedLocation } from '../store/useGlobeStore';

if (typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl('/maplibreStatic/maplibre-gl-worker.mjs');
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

interface LocalMapPanelProps {
  location: SelectedLocation;
  onClose: () => void;
  onOpenIn3D: (lat: number, lon: number) => void;
  onSavePlace: (name: string, lat: number, lon: number) => void;
}

interface HourlyForecastItem {
  hourLabel: string;
  temp: number;
  condition: string;
}

interface WeatherData {
  temperature: number;
  humidity: number;
  cloudCover: number;
  windSpeed: number;
  condition: string;
  localTimeLabel: string;
  hourly: HourlyForecastItem[];
}

function describeWmoCode(code: number | undefined): string {
  if (code === undefined) return 'Clear';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

const VECTOR_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const RASTER_FALLBACK_STYLE: maplibregl.StyleSpecification = {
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
};

export function LocalMapPanel({
  location,
  onClose,
  onOpenIn3D,
  onSavePlace,
}: LocalMapPanelProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const [placeTitle, setPlaceTitle] = useState<string>('');
  const [countryName, setCountryName] = useState<string>('');
  const [geoLoading, setGeoLoading] = useState(true);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [copiedCoords, setCopiedCoords] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);

  // Lazy-mounted MapLibre GL map with OSM vector tiles + raster fallback
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let fallbackApplied = false;
    const map = new maplibregl.Map({
      container,
      style: VECTOR_STYLE_URL,
      center: [location.longitude, location.latitude],
      zoom: 11,
    });

    map.on('error', () => {
      if (!fallbackApplied) {
        fallbackApplied = true;
        map.setStyle(RASTER_FALLBACK_STYLE);
      }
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

  const loadGeocode = useCallback(async () => {
    setGeoLoading(true);
    setGeoError(null);
    const proxyUrl = `${API_BASE}/api/live/reverse?lat=${location.latitude.toFixed(4)}&lon=${location.longitude.toFixed(4)}`;
    const directUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${location.latitude.toFixed(4)}&lon=${location.longitude.toFixed(4)}`;

    try {
      let res = await fetch(proxyUrl);
      if (!res.ok) {
        res = await fetch(directUrl);
      }
      if (!res.ok) {
        throw new Error(`Geocoder unavailable (HTTP ${res.status})`);
      }
      const data = (await res.json()) as {
        display_name?: string;
        address?: { country?: string; city?: string; town?: string; village?: string; state?: string };
      };
      const shortPlace =
        data.address?.city ??
        data.address?.town ??
        data.address?.village ??
        data.address?.state ??
        data.display_name?.split(',')[0] ??
        `${location.latitude.toFixed(4)}°, ${location.longitude.toFixed(4)}°`;

      setPlaceTitle(data.display_name ?? shortPlace);
      setCountryName(data.address?.country ?? '');
    } catch (err) {
      setGeoError(err instanceof Error ? err.message : 'Unable to resolve place name.');
      setPlaceTitle(`${location.latitude.toFixed(4)}°, ${location.longitude.toFixed(4)}°`);
      setCountryName('');
    } finally {
      setGeoLoading(false);
    }
  }, [location.latitude, location.longitude]);

  const loadWeather = useCallback(async () => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude.toFixed(4)}&longitude=${location.longitude.toFixed(4)}&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m&hourly=temperature_2m,weather_code&forecast_hours=6&timezone=auto`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Weather unavailable (HTTP ${res.status})`);
      }
      const data = (await res.json()) as {
        utc_offset_seconds?: number;
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          weather_code?: number;
          cloud_cover?: number;
          wind_speed_10m?: number;
        };
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          weather_code?: number[];
        };
      };

      if (!data.current) {
        throw new Error('No weather data returned.');
      }

      const offsetMs = (data.utc_offset_seconds ?? 0) * 1000;
      const localDate = new Date(Date.now() + offsetMs);
      const localTimeLabel = localDate.toISOString().slice(11, 16);

      const times = data.hourly?.time ?? [];
      const temps = data.hourly?.temperature_2m ?? [];
      const codes = data.hourly?.weather_code ?? [];
      const hourly: HourlyForecastItem[] = times.slice(0, 5).map((t, i) => ({
        hourLabel: t.slice(11, 16),
        temp: temps[i] ?? 0,
        condition: describeWmoCode(codes[i]),
      }));

      setWeather({
        temperature: data.current.temperature_2m ?? 0,
        humidity: data.current.relative_humidity_2m ?? 0,
        cloudCover: data.current.cloud_cover ?? 0,
        windSpeed: data.current.wind_speed_10m ?? 0,
        condition: describeWmoCode(data.current.weather_code),
        localTimeLabel,
        hourly,
      });
    } catch (err) {
      setWeather(null);
      setWeatherError(err instanceof Error ? err.message : 'Weather service offline.');
    } finally {
      setWeatherLoading(false);
    }
  }, [location.latitude, location.longitude]);

  useEffect(() => {
    setSaved(false);
    void loadGeocode();
    void loadWeather();
  }, [loadGeocode, loadWeather]);

  const handleCopyCoords = () => {
    void navigator.clipboard.writeText(
      `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`
    );
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 1800);
  };

  const handleShare = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('lat', location.latitude.toFixed(4));
    url.searchParams.set('lon', location.longitude.toFixed(4));
    void navigator.clipboard.writeText(url.toString());
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  const handleSave = () => {
    onSavePlace(placeTitle || 'Pinned Location', location.latitude, location.longitude);
    setSaved(true);
  };

  return (
    <aside
      className={`glass-panel-solid custom-scrollbar fixed bottom-0 left-0 right-0 z-30 flex flex-col overflow-y-auto rounded-t-2xl p-4 transition-all duration-200 sm:bottom-20 sm:left-4 sm:right-auto sm:top-[4.75rem] sm:max-h-[calc(100vh-10rem)] sm:w-[23rem] sm:rounded-2xl ${
        sheetExpanded ? 'max-h-[82vh]' : 'max-h-[56vh]'
      }`}
      aria-label="Local map and weather details"
    >
      {/* Mobile drag handle & snap toggle */}
      <button
        type="button"
        onClick={() => setSheetExpanded((e) => !e)}
        aria-label={sheetExpanded ? 'Collapse bottom sheet' : 'Expand bottom sheet'}
        className="mx-auto mb-2 flex w-16 justify-center py-1 sm:hidden"
      >
        <span className="h-1 w-10 rounded-full bg-slate-500" />
      </button>

      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
            <span>Local Map</span>
            {countryName && <span className="text-slate-400">· {countryName}</span>}
          </div>

          {geoLoading ? (
            <div className="mt-1.5 h-4 w-48 animate-pulse rounded bg-slate-800" />
          ) : (
            <h2 className="mt-0.5 line-clamp-2 text-sm font-semibold text-slate-100">
              {placeTitle}
            </h2>
          )}

          {geoError && (
            <div className="mt-1 flex items-center gap-2 text-[11px] text-amber-300">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">{geoError}</span>
              <button
                type="button"
                onClick={() => void loadGeocode()}
                className="inline-flex items-center gap-1 text-geoxis-cyan hover:underline"
              >
                <RotateCcw className="h-3 w-3" /> Retry
              </button>
            </div>
          )}

          <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-slate-400">
            <span>
              {location.latitude.toFixed(4)}°, {location.longitude.toFixed(4)}°
            </span>
            <button
              type="button"
              onClick={handleCopyCoords}
              aria-label="Copy coordinates"
              title="Copy coordinates"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-300 transition hover:bg-slate-800 hover:text-geoxis-cyan"
            >
              {copiedCoords ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              <span>{copiedCoords ? 'Copied' : 'Copy'}</span>
            </button>
            {weather && (
              <span className="ml-auto inline-flex items-center gap-1 text-slate-300" title="Local time">
                <Clock className="h-3 w-3 text-geoxis-cyan" />
                {weather.localTimeLabel}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close local map (Esc)"
          aria-label="Close local map"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 2D MapLibre GL Map (OSM vector tiles with raster fallback) */}
      <div
        ref={mapContainerRef}
        className="mt-3 h-44 w-full shrink-0 overflow-hidden rounded-xl border border-geoxis-cyan/20 sm:h-48"
      />

      {/* Open-Meteo Weather & Forecast */}
      {weatherLoading ? (
        <div className="mt-3 h-20 animate-pulse rounded-xl bg-slate-900/70" />
      ) : weatherError ? (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-300">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{weatherError}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadWeather()}
            className="inline-flex items-center gap-1 rounded bg-geoxis-cyan/20 px-2 py-1 text-[11px] text-geoxis-cyan hover:bg-geoxis-cyan/30"
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        </div>
      ) : (
        weather && (
          <div className="mt-3 space-y-2 rounded-xl bg-slate-900/70 p-2.5 text-xs">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="font-medium text-slate-100">{weather.condition}</span>
              <span className="text-slate-400">Open-Meteo</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div>
                <Thermometer className="mx-auto h-3.5 w-3.5 text-amber-300" />
                <div className="mt-0.5 font-semibold text-slate-100">
                  {weather.temperature.toFixed(1)}°C
                </div>
                <div className="text-[10px] text-slate-400">Temp</div>
              </div>
              <div>
                <Droplets className="mx-auto h-3.5 w-3.5 text-cyan-300" />
                <div className="mt-0.5 font-semibold text-slate-100">{weather.humidity}%</div>
                <div className="text-[10px] text-slate-400">Humidity</div>
              </div>
              <div>
                <Cloud className="mx-auto h-3.5 w-3.5 text-geoxis-cyan" />
                <div className="mt-0.5 font-semibold text-slate-100">{weather.cloudCover}%</div>
                <div className="text-[10px] text-slate-400">Clouds</div>
              </div>
              <div>
                <Wind className="mx-auto h-3.5 w-3.5 text-sky-300" />
                <div className="mt-0.5 font-semibold text-slate-100">
                  {Math.round(weather.windSpeed)} km/h
                </div>
                <div className="text-[10px] text-slate-400">Wind</div>
              </div>
            </div>
            {weather.hourly.length > 0 && (
              <div className="grid grid-cols-5 gap-1 border-t border-slate-800 pt-2 text-center font-mono text-[10px]">
                {weather.hourly.map((h) => (
                  <div key={h.hourLabel} className="rounded bg-slate-950/60 py-1">
                    <div className="text-slate-400">{h.hourLabel}</div>
                    <div className="font-semibold text-slate-100">{Math.round(h.temp)}°</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* Actions */}
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <button
          type="button"
          onClick={handleSave}
          aria-label="Save place"
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-900/80 py-2 text-slate-200 transition hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
        >
          {saved ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Bookmark className="h-3.5 w-3.5" />}
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
        <button
          type="button"
          onClick={handleShare}
          aria-label="Share deep link"
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-900/80 py-2 text-slate-200 transition hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
        >
          {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
          <span>{copiedShare ? 'Copied' : 'Share'}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenIn3D(location.latitude, location.longitude)}
          aria-label="Open location in 3D"
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-geoxis-cyan py-2 font-semibold text-[#0D1520] transition hover:bg-sky-300"
        >
          <Globe2 className="h-3.5 w-3.5" />
          <span>3D View</span>
        </button>
      </div>
    </aside>
  );
}

export default LocalMapPanel;
