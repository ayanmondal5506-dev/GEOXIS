/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { geoxisApi, type AssistantToolResultBlock } from '../api/geoxisClient';
import { waitForIssTelemetry } from '../layers/liveLayers';
import { useGlobeStore } from '../store/useGlobeStore';
import type { AssistantToolCall, GlobeApi, TourStop } from '../types/globe';

const GIBS_MIN_DATE = '2004-01-01';
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_LAYERS = new Set([
  'earthquakes',
  'satellites',
  'flights',
  'clouds',
  'city_lights',
  'atmosphere',
  'grid',
]);

export interface ClientToolExecutionOutcome {
  toolResult: AssistantToolResultBlock;
  pendingSaveConfirmation?: {
    toolUseId: string;
    name: string;
    latitude: number;
    longitude: number;
  };
  errorMessage?: string;
}

function isFiniteNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isValidIsoDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const parsed = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed)) {
    return false;
  }
  const today = new Date().toISOString().slice(0, 10);
  return value >= GIBS_MIN_DATE && value <= today;
}

export function validateAssistantToolCall(
  name: string,
  input: Record<string, unknown>
): string | null {
  switch (name) {
    case 'fly_to': {
      if (!isFiniteNumber(input.lat, -90, 90)) return 'fly_to requires lat between -90 and 90.';
      if (!isFiniteNumber(input.lon, -180, 180)) return 'fly_to requires lon between -180 and 180.';
      if (input.height !== undefined && !isFiniteNumber(input.height, 100, 30_000_000)) {
        return 'fly_to height must be between 100 and 30,000,000 meters.';
      }
      if (input.heading !== undefined && !isFiniteNumber(input.heading, 0, 360)) {
        return 'fly_to heading must be between 0 and 360 degrees.';
      }
      if (input.pitch !== undefined && !isFiniteNumber(input.pitch, -90, -5)) {
        return 'fly_to pitch must be between -90 and -5 degrees.';
      }
      return null;
    }

    case 'search_place': {
      if (typeof input.query !== 'string' || input.query.trim().length < 2 || input.query.length > 120) {
        return 'search_place requires query between 2 and 120 characters.';
      }
      return null;
    }

    case 'set_layer': {
      if (typeof input.layer_id !== 'string' || !VALID_LAYERS.has(input.layer_id)) {
        return 'set_layer received an unsupported layer_id.';
      }
      if (typeof input.enabled !== 'boolean') {
        return 'set_layer requires a boolean enabled flag.';
      }
      if (input.options !== undefined) {
        if (typeof input.options !== 'object' || input.options === null || Array.isArray(input.options)) {
          return 'set_layer options must be an object.';
        }
        const opts = input.options as Record<string, unknown>;
        if (opts.range !== undefined && opts.range !== 'day' && opts.range !== 'week') {
          return 'set_layer options.range must be "day" or "week".';
        }
        if (opts.group !== undefined && opts.group !== 'stations' && opts.group !== 'starlink') {
          return 'set_layer options.group must be "stations" or "starlink".';
        }
        if (opts.opacity !== undefined && !isFiniteNumber(opts.opacity, 0.1, 1.0)) {
          return 'set_layer options.opacity must be between 0.1 and 1.0.';
        }
      }
      return null;
    }

    case 'set_imagery_date': {
      if (!isValidIsoDateOnly(input.date)) {
        return `set_imagery_date requires YYYY-MM-DD between ${GIBS_MIN_DATE} and today.`;
      }
      return null;
    }

    case 'set_compare': {
      if (!isValidIsoDateOnly(input.dateA) || !isValidIsoDateOnly(input.dateB)) {
        return `set_compare requires valid YYYY-MM-DD dateA and dateB between ${GIBS_MIN_DATE} and today.`;
      }
      return null;
    }

    case 'set_sun_time': {
      if (typeof input.iso !== 'string' || input.iso.trim().length < 10) {
        return 'set_sun_time requires an ISO-8601 timestamp string.';
      }
      const parsed = Date.parse(input.iso);
      if (!Number.isFinite(parsed)) {
        return 'set_sun_time received an unparseable ISO timestamp.';
      }
      return null;
    }

    case 'open_place_panel':
    case 'get_weather': {
      if (!isFiniteNumber(input.lat, -90, 90)) return `${name} requires lat between -90 and 90.`;
      if (!isFiniteNumber(input.lon, -180, 180)) return `${name} requires lon between -180 and 180.`;
      return null;
    }

    case 'get_earthquakes': {
      if (input.range !== 'day' && input.range !== 'week') {
        return 'get_earthquakes range must be "day" or "week".';
      }
      if (!isFiniteNumber(input.min_magnitude, 0, 10)) {
        return 'get_earthquakes min_magnitude must be between 0 and 10.';
      }
      if (input.bbox !== undefined) {
        if (!Array.isArray(input.bbox) || input.bbox.length !== 4) {
          return 'get_earthquakes bbox must contain 4 numbers.';
        }
        const [minLon, minLat, maxLon, maxLat] = input.bbox;
        if (
          !isFiniteNumber(minLon, -180, 180) ||
          !isFiniteNumber(maxLon, -180, 180) ||
          !isFiniteNumber(minLat, -90, 90) ||
          !isFiniteNumber(maxLat, -90, 90)
        ) {
          return 'get_earthquakes bbox coordinates are out of range.';
        }
      }
      return null;
    }

    case 'start_tour': {
      if (!Array.isArray(input.stops) || input.stops.length < 1 || input.stops.length > 10) {
        return 'start_tour requires 1 to 10 stops.';
      }
      for (const rawStop of input.stops) {
        if (typeof rawStop !== 'object' || rawStop === null || Array.isArray(rawStop)) {
          return 'Each tour stop must be an object.';
        }
        const stop = rawStop as Record<string, unknown>;
        if (typeof stop.title !== 'string' || stop.title.trim().length < 1 || stop.title.length > 80) {
          return 'Each tour stop requires a title (1-80 chars).';
        }
        if (!isFiniteNumber(stop.lat, -90, 90) || !isFiniteNumber(stop.lon, -180, 180)) {
          return 'Each tour stop requires valid lat/lon coordinates.';
        }
        if (typeof stop.narration !== 'string' || stop.narration.trim().length < 1 || stop.narration.length > 600) {
          return 'Each tour stop requires narration (1-600 chars).';
        }
        if (stop.height !== undefined && !isFiniteNumber(stop.height, 300, 25_000_000)) {
          return 'Tour stop height must be between 300 and 25,000,000 meters.';
        }
        if (stop.pitch !== undefined && !isFiniteNumber(stop.pitch, -90, -5)) {
          return 'Tour stop pitch must be between -90 and -5 degrees.';
        }
      }
      return null;
    }

    case 'stop_tour':
      return null;

    case 'save_place': {
      if (typeof input.name !== 'string' || input.name.trim().length < 1 || input.name.length > 120) {
        return 'save_place requires a name between 1 and 120 characters.';
      }
      if (!isFiniteNumber(input.lat, -90, 90) || !isFiniteNumber(input.lon, -180, 180)) {
        return 'save_place requires valid lat/lon coordinates.';
      }
      return null;
    }

    default:
      return `Tool "${name}" is not allowed.`;
  }
}

export function formatToolChipLabel(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case 'fly_to': {
      const lat = typeof input.lat === 'number' ? input.lat.toFixed(2) : '?';
      const lon = typeof input.lon === 'number' ? input.lon.toFixed(2) : '?';
      return `Flying to ${lat}°, ${lon}°`;
    }
    case 'search_place':
      return `Searching "${String(input.query ?? '')}"`;
    case 'set_layer': {
      const rawLayer = String(input.layer_id ?? 'layer');
      const labelMap: Record<string, string> = {
        earthquakes: 'Earthquakes',
        satellites: 'Satellites',
        flights: 'Flights',
        clouds: 'Clouds',
        city_lights: 'City lights',
        atmosphere: 'Atmosphere',
        grid: 'Grid',
      };
      const label = labelMap[rawLayer] ?? rawLayer;
      return `${label} layer ${input.enabled ? 'on' : 'off'}`;
    }
    case 'set_imagery_date':
      return `Time Machine: ${String(input.date ?? '')}`;
    case 'set_compare':
      return `Compare ${String(input.dateA ?? '')} vs ${String(input.dateB ?? '')}`;
    case 'set_sun_time': {
      const iso = String(input.iso ?? '');
      return `Sun time: ${iso.slice(0, 16).replace('T', ' ')} UTC`;
    }
    case 'open_place_panel': {
      const lat = typeof input.lat === 'number' ? input.lat.toFixed(2) : '?';
      const lon = typeof input.lon === 'number' ? input.lon.toFixed(2) : '?';
      return `Opening local map (${lat}°, ${lon}°)`;
    }
    case 'get_weather':
      return 'Reading Open-Meteo weather';
    case 'get_earthquakes':
      return `Querying USGS earthquakes (${String(input.range ?? 'day')})`;
    case 'start_tour': {
      const count = Array.isArray(input.stops) ? input.stops.length : 0;
      return `Starting ${count}-stop tour`;
    }
    case 'stop_tour':
      return 'Stopping tour';
    case 'save_place':
      return `Confirm save: ${String(input.name ?? 'place')}`;
    default:
      return name;
  }
}

export async function executeClientToolCall(
  call: AssistantToolCall,
  globeApi: GlobeApi | null
): Promise<ClientToolExecutionOutcome> {
  const validationError = validateAssistantToolCall(call.name, call.input);
  if (validationError) {
    return {
      toolResult: {
        type: 'tool_result',
        tool_use_id: call.id,
        content: validationError,
        is_error: true,
      },
      errorMessage: validationError,
    };
  }

  const store = useGlobeStore.getState();

  try {
    switch (call.name) {
      case 'fly_to': {
        if (!globeApi) {
          throw new Error('Globe viewer is not ready yet.');
        }
        const lat = call.input.lat as number;
        const lon = call.input.lon as number;
        const height =
          typeof call.input.height === 'number' ? call.input.height : 1_800_000;
        const heading =
          typeof call.input.heading === 'number' ? call.input.heading : 0;
        const pitch =
          typeof call.input.pitch === 'number' ? call.input.pitch : -65;
        globeApi.flyTo({
          latitude: lat,
          longitude: lon,
          altitudeMeters: height,
          headingDegrees: heading,
          pitchDegrees: pitch,
          durationSeconds: 1.8,
        });
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({
              status: 'ok',
              latitude: lat,
              longitude: lon,
              altitudeMeters: height,
            }),
          },
        };
      }

      case 'set_layer': {
        const layerId = call.input.layer_id as string;
        const enabled = call.input.enabled as boolean;
        const options = (call.input.options as Record<string, unknown> | undefined) ?? {};

        if (layerId === 'earthquakes') {
          if (options.range === 'day' || options.range === 'week') {
            store.setEarthquakeRange(options.range);
          }
          store.setShowEarthquakes(enabled);
          globeApi?.toggleLayer('earthquakes', enabled);
        } else if (layerId === 'satellites') {
          if (options.group === 'stations' || options.group === 'starlink') {
            store.setSatelliteGroup(options.group);
          }
          store.setShowSatellites(enabled);
          globeApi?.toggleLayer('satellites', enabled);
          if (enabled) {
            const issTelemetry = await waitForIssTelemetry(3200);
            return {
              toolResult: {
                type: 'tool_result',
                tool_use_id: call.id,
                content: JSON.stringify({
                  status: 'ok',
                  layer_id: layerId,
                  enabled,
                  group: useGlobeStore.getState().satelliteGroup,
                  iss: issTelemetry,
                  issTelemetry,
                }),
              },
            };
          }
        } else if (layerId === 'flights') {
          store.setShowFlights(enabled);
          globeApi?.toggleLayer('flights', enabled);
        } else if (layerId === 'clouds') {
          if (typeof options.opacity === 'number') {
            store.setCloudOpacity(options.opacity);
          }
          store.setShowClouds(enabled);
          globeApi?.toggleLayer('clouds', enabled);
        } else if (layerId === 'city_lights') {
          store.setShowNightLights(enabled);
          globeApi?.toggleLayer('nightLights', enabled);
        } else if (layerId === 'atmosphere') {
          store.setShowAtmosphere(enabled);
          globeApi?.toggleLayer('atmosphere', enabled);
        } else if (layerId === 'grid') {
          store.setShowGrid(enabled);
          globeApi?.toggleLayer('grid', enabled);
        }

        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({
              status: 'ok',
              layer_id: layerId,
              enabled,
            }),
          },
        };
      }

      case 'set_imagery_date': {
        const date = call.input.date as string;
        store.setTimeMachineOpen(true);
        store.setTimeMachineEnabled(true);
        store.setTimeMachineMode('single');
        store.setPlaybackPlaying(false);
        store.setActiveStoryId(null);
        store.setImageryDate(date);
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({ status: 'ok', mode: 'single', date }),
          },
        };
      }

      case 'set_compare': {
        const dateA = call.input.dateA as string;
        const dateB = call.input.dateB as string;
        store.setTimeMachineOpen(true);
        store.setTimeMachineEnabled(true);
        store.setTimeMachineMode('compare');
        store.setPlaybackPlaying(false);
        store.setActiveStoryId(null);
        store.setCompareDateA(dateA);
        store.setCompareDateB(dateB);
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({ status: 'ok', mode: 'compare', dateA, dateB }),
          },
        };
      }

      case 'set_sun_time': {
        const iso = new Date(Date.parse(call.input.iso as string)).toISOString();
        store.setSunLighting(true);
        globeApi?.setLighting(true);
        store.setUtcIso(iso);
        globeApi?.setTime(iso);
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({ status: 'ok', utcIso: iso, sunLighting: true }),
          },
        };
      }

      case 'open_place_panel': {
        const lat = call.input.lat as number;
        const lon = call.input.lon as number;
        if (!store.selectedLocation) {
          store.setPreviousCamera(globeApi?.getCameraState() ?? null);
        }
        store.setSelectedLocation({ latitude: lat, longitude: lon });
        globeApi?.flyTo({
          latitude: lat,
          longitude: lon,
          altitudeMeters: 18_000,
          pitchDegrees: -52,
          durationSeconds: 1.5,
        });
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({ status: 'ok', latitude: lat, longitude: lon }),
          },
        };
      }

      case 'start_tour': {
        const rawStops = call.input.stops as Array<Record<string, unknown>>;
        const stops: TourStop[] = rawStops.map((s) => ({
          title: String(s.title).trim(),
          latitude: s.lat as number,
          longitude: s.lon as number,
          altitudeMeters: typeof s.height === 'number' ? s.height : 950_000,
          pitchDegrees: typeof s.pitch === 'number' ? s.pitch : -48,
          narration: String(s.narration).trim(),
        }));
        store.startTour(null, stops);
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({
              status: 'ok',
              started: true,
              stopsCount: stops.length,
              firstStop: stops[0]?.title,
            }),
          },
        };
      }

      case 'stop_tour': {
        store.stopTour();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({ status: 'ok', stopped: true }),
          },
        };
      }

      case 'save_place': {
        const name = String(call.input.name).trim();
        const lat = call.input.lat as number;
        const lon = call.input.lon as number;
        return {
          pendingSaveConfirmation: {
            toolUseId: call.id,
            name,
            latitude: lat,
            longitude: lon,
          },
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({
              status: 'awaiting_user_confirmation',
              awaitingConfirmation: true,
              name,
              latitude: lat,
              longitude: lon,
              message: 'Prompted user in UI to confirm saving this place.',
            }),
          },
        };
      }

      case 'search_place': {
        const results = await geoxisApi.searchPlaces(call.input.query as string);
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({
              count: results.length,
              candidates: results.slice(0, 5),
            }),
          },
        };
      }

      case 'get_weather': {
        const weather = await geoxisApi.getWeather(
          call.input.lat as number,
          call.input.lon as number
        );
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify(weather.data),
          },
        };
      }

      case 'get_earthquakes': {
        const quakes = await geoxisApi.getEarthquakes(
          call.input.range as 'day' | 'week'
        );
        const minMag = call.input.min_magnitude as number;
        const filtered = (quakes.data.features ?? [])
          .filter((f) => (f.properties.mag ?? 0) >= minMag)
          .slice(0, 12);
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: JSON.stringify({ count: filtered.length, events: filtered }),
          },
        };
      }

      default:
        return {
          toolResult: {
            type: 'tool_result',
            tool_use_id: call.id,
            content: `Unsupported tool "${call.name}".`,
            is_error: true,
          },
          errorMessage: `Unsupported tool "${call.name}".`,
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Tool execution failed.';
    return {
      toolResult: {
        type: 'tool_result',
        tool_use_id: call.id,
        content: message,
        is_error: true,
      },
      errorMessage: message,
    };
  }
}
