/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const cesiumSource = 'node_modules/cesium/Build/Cesium';
const cesiumBaseUrl = 'cesiumStatic';

function liveDataDevProxyPlugin(): Plugin {
  const cache = new Map<string, { body: string; contentType: string; expiresAt: number }>();

  const fetchCached = async (
    key: string,
    url: string,
    ttlMs: number,
    contentType: string
  ): Promise<{ status: number; body: string; contentType: string }> => {
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now) {
      return { status: 200, body: hit.body, contentType: hit.contentType };
    }
    const res = await fetch(url, {
      headers: { 'User-Agent': 'GEOXIS-Explorer/1.0' },
    });
    if (res.status === 429) {
      return {
        status: 429,
        body: JSON.stringify({ error: 'Rate limit reached (HTTP 429). Please retry shortly.' }),
        contentType: 'application/json',
      };
    }
    if (!res.ok) {
      return {
        status: res.status,
        body: JSON.stringify({ error: `Upstream service returned HTTP ${res.status}` }),
        contentType: 'application/json',
      };
    }
    const body = await res.text();
    cache.set(key, { body, contentType, expiresAt: now + ttlMs });
    return { status: 200, body, contentType };
  };

  return {
    name: 'geoxis-live-data-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/live', async (req, res, next) => {
        try {
          const reqUrl = new URL(req.url ?? '/', 'http://localhost');
          let result: { status: number; body: string; contentType: string } | null = null;

          if (reqUrl.pathname === '/earthquakes') {
            const range = reqUrl.searchParams.get('range') === 'week' ? 'week' : 'day';
            const feed = range === 'week' ? '2.5_week.geojson' : '2.5_day.geojson';
            result = await fetchCached(
              `eq:${range}`,
              `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}`,
              60_000,
              'application/json'
            );
          } else if (reqUrl.pathname === '/tle') {
            const group = reqUrl.searchParams.get('group') === 'starlink' ? 'starlink' : 'stations';
            result = await fetchCached(
              `tle:${group}`,
              `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`,
              15 * 60_000,
              'text/plain'
            );
          } else if (reqUrl.pathname === '/flights') {
            const lamin = reqUrl.searchParams.get('lamin') ?? '35';
            const lomin = reqUrl.searchParams.get('lomin') ?? '-12';
            const lamax = reqUrl.searchParams.get('lamax') ?? '58';
            const lomax = reqUrl.searchParams.get('lomax') ?? '28';
            result = await fetchCached(
              `fl:${lamin},${lomin},${lamax},${lomax}`,
              `https://opensky-network.org/api/states/all?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`,
              20_000,
              'application/json'
            );
          } else if (reqUrl.pathname === '/reverse') {
            const lat = Number.parseFloat(reqUrl.searchParams.get('lat') ?? '0').toFixed(3);
            const lon = Number.parseFloat(reqUrl.searchParams.get('lon') ?? '0').toFixed(3);
            result = await fetchCached(
              `rev:${lat},${lon}`,
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`,
              3_600_000,
              'application/json'
            );
          }

          if (!result) {
            next();
            return;
          }
          res.statusCode = result.status;
          res.setHeader('Content-Type', result.contentType);
          res.end(result.body);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Proxy request failed.',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    liveDataDevProxyPlugin(),
    viteStaticCopy({
      targets: [
        { src: `${cesiumSource}/ThirdParty`, dest: cesiumBaseUrl },
        { src: `${cesiumSource}/Workers`, dest: cesiumBaseUrl },
        { src: `${cesiumSource}/Assets`, dest: cesiumBaseUrl },
        { src: `${cesiumSource}/Widgets`, dest: cesiumBaseUrl },
        {
          src: 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs',
          dest: 'maplibreStatic',
        },
      ],
    }),
  ],
  define: {
    CESIUM_BASE_URL: JSON.stringify(`/${cesiumBaseUrl}`),
    __GEOXIS_FP__: JSON.stringify('GX-2026-AM-9F4C'),
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext',
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'esnext',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          cesium: ['cesium'],
        },
      },
    },
  },
});
