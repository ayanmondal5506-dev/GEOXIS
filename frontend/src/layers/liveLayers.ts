import * as Cesium from 'cesium';

export interface LiveLayerModule {
  id: string;
  enable: (viewer: Cesium.Viewer) => Promise<void> | void;
  disable: (viewer: Cesium.Viewer) => void;
  dispose: (viewer: Cesium.Viewer) => void;
}

const MAX_ENTITIES = 150;

export function createEarthquakesLayer(): LiveLayerModule {
  let entities: Cesium.Entity[] = [];
  let timer: number | null = null;

  const load = async (viewer: Cesium.Viewer) => {
    try {
      const res = await fetch(
        'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson'
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        features?: Array<{
          id: string;
          properties: { mag?: number; place?: string };
          geometry: { coordinates: [number, number, number] };
        }>;
      };
      entities.forEach((e) => viewer.entities.remove(e));
      entities = (data.features ?? []).slice(0, MAX_ENTITIES).map((f) => {
        const [lon, lat] = f.geometry.coordinates;
        const mag = f.properties.mag ?? 2.5;
        return viewer.entities.add({
          name: `M${mag.toFixed(1)} — ${f.properties.place ?? 'Earthquake'}`,
          position: Cesium.Cartesian3.fromDegrees(lon, lat),
          point: {
            pixelSize: Math.min(6 + mag * 2, 18),
            color:
              mag >= 5
                ? Cesium.Color.fromCssColorString('#ef4444').withAlpha(0.85)
                : Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.8),
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 1,
          },
        });
      });
    } catch {
      // Ignore transient network errors
    }
  };

  return {
    id: 'earthquakes',
    async enable(viewer) {
      await load(viewer);
      timer = window.setInterval(() => void load(viewer), 60_000);
    },
    disable(viewer) {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      entities.forEach((e) => viewer.entities.remove(e));
      entities = [];
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}

export function createWildfiresLayer(): LiveLayerModule {
  let entities: Cesium.Entity[] = [];

  return {
    id: 'wildfires',
    async enable(viewer) {
      try {
        const res = await fetch(
          'https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&limit=80&status=open'
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          events?: Array<{
            title: string;
            geometry?: Array<{ coordinates: [number, number] }>;
          }>;
        };
        entities.forEach((e) => viewer.entities.remove(e));
        entities = (data.events ?? []).slice(0, MAX_ENTITIES).flatMap((ev) => {
          const coords = ev.geometry?.[0]?.coordinates;
          if (!coords) return [];
          return [
            viewer.entities.add({
              name: ev.title,
              position: Cesium.Cartesian3.fromDegrees(coords[0], coords[1]),
              point: {
                pixelSize: 8,
                color: Cesium.Color.fromCssColorString('#f97316').withAlpha(0.9),
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 1,
              },
            }),
          ];
        });
      } catch {
        // Ignore transient errors
      }
    },
    disable(viewer) {
      entities.forEach((e) => viewer.entities.remove(e));
      entities = [];
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}

export function createFlightsLayer(): LiveLayerModule {
  let entities: Cesium.Entity[] = [];
  let timer: number | null = null;

  const load = async (viewer: Cesium.Viewer) => {
    try {
      const res = await fetch('https://opensky-network.org/api/states/all?lamin=25&lomin=-15&lamax=55&lomax=35');
      if (!res.ok) return;
      const data = (await res.json()) as {
        states?: Array<[string, string, string, number, number, number | null, number | null, number | null]>;
      };
      entities.forEach((e) => viewer.entities.remove(e));
      entities = (data.states ?? [])
        .filter((s) => s[5] !== null && s[6] !== null)
        .slice(0, MAX_ENTITIES)
        .map((s) =>
          viewer.entities.add({
            name: `Flight ${(s[1] || s[0]).trim()}`,
            position: Cesium.Cartesian3.fromDegrees(s[5]!, s[6]!, s[7] ?? 10_000),
            point: {
              pixelSize: 5,
              color: Cesium.Color.fromCssColorString('#38bdf8'),
              outlineColor: Cesium.Color.BLACK,
              outlineWidth: 1,
            },
          })
        );
    } catch {
      // OpenSky may rate-limit anonymous requests
    }
  };

  return {
    id: 'flights',
    async enable(viewer) {
      await load(viewer);
      timer = window.setInterval(() => void load(viewer), 30_000);
    },
    disable(viewer) {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      entities.forEach((e) => viewer.entities.remove(e));
      entities = [];
    },
    dispose(viewer) {
      this.disable(viewer);
    },
  };
}
