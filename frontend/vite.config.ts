/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { createHash } from 'node:crypto';
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const cesiumSource = 'node_modules/cesium/Build/Cesium';
const cesiumBaseUrl = 'cesiumStatic';

function liveDataDevProxyPlugin(): Plugin {
  const cache = new Map<string, { body: string | Buffer; contentType: string; expiresAt: number }>();

  const GIBS_ALLOWED_LAYERS = new Set([
    'VIIRS_SNPP_CorrectedReflectance_TrueColor',
    'VIIRS_NOAA20_CorrectedReflectance_TrueColor',
    'MODIS_Terra_CorrectedReflectance_TrueColor',
    'MODIS_Aqua_CorrectedReflectance_TrueColor',
    'BlueMarble_NextGeneration',
  ]);
  const GIBS_BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';

  const fetchBinaryCached = async (
    key: string,
    url: string,
    ttlMs: number
  ): Promise<{ status: number; body: Buffer; contentType: string; etag?: string; cacheControl?: string }> => {
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now && Buffer.isBuffer(hit.body)) {
      const etag = `"${createHash('sha256').update(hit.body).digest('hex').slice(0, 16)}"`;
      return { status: 200, body: hit.body, contentType: hit.contentType, etag };
    }
    const res = await fetch(url, {
      headers: { 'User-Agent': 'GEOXIS-Explorer/1.0' },
    });
    if (!res.ok) {
      return { status: res.status, body: Buffer.alloc(0), contentType: 'text/plain' };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    cache.set(key, { body: buf, contentType: 'image/jpeg', expiresAt: now + ttlMs });
    const etag = `"${createHash('sha256').update(buf).digest('hex').slice(0, 16)}"`;
    return { status: 200, body: buf, contentType: 'image/jpeg', etag };
  };

  const layerLabel = (layer: string) => {
    switch (layer) {
      case 'VIIRS_SNPP_CorrectedReflectance_TrueColor':
        return 'NASA GIBS · Suomi NPP VIIRS True Color';
      case 'VIIRS_NOAA20_CorrectedReflectance_TrueColor':
        return 'NASA GIBS · NOAA-20 VIIRS True Color';
      case 'MODIS_Terra_CorrectedReflectance_TrueColor':
        return 'NASA GIBS · Terra MODIS True Color';
      case 'MODIS_Aqua_CorrectedReflectance_TrueColor':
        return 'NASA GIBS · Aqua MODIS True Color';
      default:
        return 'NASA Blue Marble: Next Generation (Monthly Seasonal)';
    }
  };

  const layerCredit = (layer: string) => {
    if (layer.startsWith('VIIRS_')) return 'NASA EOSDIS GIBS / VIIRS Land SIPS';
    if (layer.startsWith('MODIS_')) return 'NASA EOSDIS GIBS / MODIS Adaptive Processing System (MODAPS)';
    return 'NASA Earth Observatory / Blue Marble Next Generation';
  };

  const shiftIsoDate = (iso: string, deltaDays: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return d.toISOString().slice(0, 10);
  };

  const latLonToZ2 = (lat: number, lon: number) => {
    const clampedLat = Math.max(-80, Math.min(80, lat));
    const normX = (lon + 180) / 360;
    const rad = (clampedLat * Math.PI) / 180;
    const normY = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
    return {
      x: Math.max(0, Math.min(3, Math.floor(normX * 4))),
      y: Math.max(0, Math.min(3, Math.floor(normY * 4))),
    };
  };

  const fetchCached = async (
    key: string,
    url: string,
    ttlMs: number,
    contentType: string
  ): Promise<{ status: number; body: string; contentType: string }> => {
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now && typeof hit.body === 'string') {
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

  const attachMiddleware = (middlewares: Connect.Server) => {
    middlewares.use(async (req, res, next) => {
        try {
            const reqUrl = new URL(req.url ?? '/', 'http://localhost');
          if (!reqUrl.pathname.startsWith('/api/live/') && !reqUrl.pathname.startsWith('/api/v1/')) {
            next();
            return;
          }
          const targetBackend = process.env.BACKEND_URL?.replace(/\/$/, '');
          if (targetBackend && reqUrl.pathname.startsWith('/api/v1/')) {
            const upstream = await fetch(`${targetBackend}${req.url ?? ''}`, {
              method: req.method ?? 'GET',
              headers: {
                Accept: req.headers.accept ?? '*/*',
                ...(req.headers['if-none-match']
                  ? { 'If-None-Match': String(req.headers['if-none-match']) }
                  : {}),
                ...(req.headers.origin ? { Origin: String(req.headers.origin) } : {}),
              },
            });
            res.statusCode = upstream.status;
            upstream.headers.forEach((value, key) => {
              if (key.toLowerCase() !== 'transfer-encoding') {
                res.setHeader(key, value);
              }
            });
            const buf = Buffer.from(await upstream.arrayBuffer());
            res.end(buf);
            return;
          }
          const sub = reqUrl.pathname.replace(/^\/api\/(v1|live)/, '');
          let result: { status: number; body: string | Buffer; contentType: string; etag?: string; cacheControl?: string } | null = null;

          if (sub === '/earthquakes') {
            const range = reqUrl.searchParams.get('range') === 'week' ? 'week' : 'day';
            const feed = range === 'week' ? '2.5_week.geojson' : '2.5_day.geojson';
            result = await fetchCached(
              `eq:${range}`,
              `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}`,
              120_000,
              'application/json'
            );
          } else if (sub === '/wildfires') {
            result = await fetchCached(
              'wf:open',
              'https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&limit=80&status=open',
              300_000,
              'application/json'
            );
          } else if (sub === '/tle' || sub === '/satellites') {
            const group = reqUrl.searchParams.get('group') === 'starlink' ? 'starlink' : 'stations';
            result = await fetchCached(
              `tle:${group}`,
              `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`,
              6 * 3600_000,
              'text/plain'
            );
          } else if (sub === '/flights') {
            const bbox = reqUrl.searchParams.get('bbox');
            const [lamin, lomin, lamax, lomax] = bbox
              ? bbox.split(',')
              : [
                  reqUrl.searchParams.get('lamin') ?? '35',
                  reqUrl.searchParams.get('lomin') ?? '-12',
                  reqUrl.searchParams.get('lamax') ?? '58',
                  reqUrl.searchParams.get('lomax') ?? '28',
                ];
            result = await fetchCached(
              `fl:${lamin},${lomin},${lamax},${lomax}`,
              `https://opensky-network.org/api/states/all?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`,
              20_000,
              'application/json'
            );
          } else if (sub === '/weather') {
            const lat = Number.parseFloat(reqUrl.searchParams.get('lat') ?? '0').toFixed(4);
            const lon = Number.parseFloat(reqUrl.searchParams.get('lon') ?? '0').toFixed(4);
            result = await fetchCached(
              `wx:${lat},${lon}`,
              `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m&hourly=temperature_2m,weather_code&forecast_hours=6&timezone=auto`,
              600_000,
              'application/json'
            );
          } else if (sub === '/geocode/search') {
            const q = (reqUrl.searchParams.get('q') ?? '').trim();
            result = await fetchCached(
              `geo:${q.toLowerCase()}`,
              `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
              3600_000,
              'application/json'
            );
          } else if (sub === '/reverse' || sub === '/geocode/reverse') {
            const lat = Number.parseFloat(reqUrl.searchParams.get('lat') ?? '0').toFixed(3);
            const lon = Number.parseFloat(reqUrl.searchParams.get('lon') ?? '0').toFixed(3);
            result = await fetchCached(
              `rev:${lat},${lon}`,
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`,
              3_600_000,
              'application/json'
            );
          } else if (sub === '/clouds/latest') {
            result = {
              status: 200,
              body: JSON.stringify({
                updatedAt: new Date().toISOString(),
                updatedLabel: `${new Date().toISOString().slice(11, 16)} UTC`,
                source: 'Procedural synoptic fallback',
                stale: 'false',
              }),
              contentType: 'application/json',
            };
          } else if (sub === '/gibs/resolve') {
            const reqDate = reqUrl.searchParams.get('date') ?? new Date().toISOString().slice(0, 10);
            const mode = reqUrl.searchParams.get('mode') ?? 'auto';
            const lat = Number.parseFloat(reqUrl.searchParams.get('lat') ?? '0') || 0;
            const lon = Number.parseFloat(reqUrl.searchParams.get('lon') ?? '0') || 0;
            const isMonthly = mode === 'monthly' || reqDate < '2012-01-01';
            const todayIso = new Date().toISOString().slice(0, 10);

            if (isMonthly) {
              const clamped = reqDate < '2004-01-01' ? '2004-01-01' : reqDate;
              const bmDate = `2004-${clamped.slice(5, 7)}-01`;
              const probeUrl = `${GIBS_BASE}/BlueMarble_NextGeneration/default/${bmDate}/GoogleMapsCompatible_Level8/1/0/1.jpeg`;
              const probe = await fetchBinaryCached(`bm:probe:${bmDate}`, probeUrl, 86_400_000);
              const effDate = probe.status === 200 && probe.body.length > 1000 ? bmDate : 'default';
              result = {
                status: 200,
                body: JSON.stringify({
                  requestedDate: reqDate,
                  resolvedDate: clamped,
                  effectiveLayerDate: effDate,
                  fallbackApplied: clamped !== reqDate,
                  fallbackReason:
                    clamped !== reqDate
                      ? 'Dates before 2004 map to Blue Marble Next Generation monthly seasonal mosaics.'
                      : null,
                  layerId: 'BlueMarble_NextGeneration',
                  sourceLabel: 'NASA Blue Marble: Next Generation (Monthly Seasonal)',
                  instrumentCredit: 'NASA Earth Observatory / Blue Marble Next Generation',
                  tileMatrixSet: 'GoogleMapsCompatible_Level8',
                  format: 'jpeg',
                  maxLevel: 8,
                  mode: 'monthly',
                  tileUrlTemplate: `/api/v1/gibs/tiles/BlueMarble_NextGeneration/${effDate}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`,
                  fetchedAt: new Date().toISOString(),
                }),
                contentType: 'application/json',
              };
            } else {
              const startDate = reqDate > todayIso ? todayIso : reqDate;
              const { x, y } = latLonToZ2(lat, lon);
              const offsets = [0, -1, -2, -3, -5, -7, 1, -14];
              const candidateDates: string[] = [];
              for (const off of offsets) {
                const d = shiftIsoDate(startDate, off);
                if (d >= '2012-01-01' && !candidateDates.includes(d)) candidateDates.push(d);
              }

              const probeList = async (dates: string[]): Promise<Record<string, unknown> | null> => {
                for (const cand of dates) {
                  const layers =
                    cand < '2015-11-24'
                      ? ['MODIS_Terra_CorrectedReflectance_TrueColor', 'MODIS_Aqua_CorrectedReflectance_TrueColor']
                      : [
                          'VIIRS_SNPP_CorrectedReflectance_TrueColor',
                          'MODIS_Aqua_CorrectedReflectance_TrueColor',
                          'VIIRS_NOAA20_CorrectedReflectance_TrueColor',
                        ];
                  for (let li = 0; li < layers.length; li++) {
                    const layer = layers[li]!;
                    const probeUrl = `${GIBS_BASE}/${layer}/default/${cand}/GoogleMapsCompatible_Level9/2/${y}/${x}.jpg`;
                    const probe = await fetchBinaryCached(`probe:${layer}:${cand}:${y}:${x}`, probeUrl, 1_800_000);
                    if (probe.status === 200 && probe.body.length > 1350) {
                      const fallbackApplied = cand !== reqDate || li > 0;
                      let fallbackReason: string | null = null;
                      if (cand !== reqDate) {
                        fallbackReason = `No complete GIBS imagery for ${reqDate}; showing nearest available date (${cand}).`;
                      } else if (li > 0) {
                        fallbackReason = `Primary sensor gap on ${cand}; switched to ${layerLabel(layer)}.`;
                      }
                      return {
                        requestedDate: reqDate,
                        resolvedDate: cand,
                        effectiveLayerDate: cand,
                        fallbackApplied,
                        fallbackReason,
                        layerId: layer,
                        sourceLabel: layerLabel(layer),
                        instrumentCredit: layerCredit(layer),
                        tileMatrixSet: 'GoogleMapsCompatible_Level9',
                        format: 'jpg',
                        maxLevel: 9,
                        mode: 'daily',
                        tileUrlTemplate: `/api/v1/gibs/tiles/${layer}/${cand}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
                        fetchedAt: new Date().toISOString(),
                      };
                    }
                  }
                }
                return null;
              };

              let resolvedPayload = await probeList(candidateDates);
              if (!resolvedPayload) {
                try {
                  const domRes = await fetch(
                    `${GIBS_BASE}/wmts.cgi?SERVICE=WMTS&REQUEST=DescribeDomains&VERSION=1.0.0&LAYER=VIIRS_SNPP_CorrectedReflectance_TrueColor`
                  );
                  if (domRes.ok) {
                    const xml = await domRes.text();
                    const matches = xml.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
                    const latest = matches.sort().at(-1);
                    if (latest && latest >= '2012-01-01') {
                      const anchor = startDate > latest ? latest : startDate;
                      const remoteDates = [0, -1, -2, -3, -7]
                        .map((o) => shiftIsoDate(anchor, o))
                        .filter((d) => d >= '2012-01-01');
                      resolvedPayload = await probeList(remoteDates);
                    }
                  }
                } catch {
                  // Ignore remote DescribeDomains errors
                }
              }

              if (resolvedPayload) {
                result = {
                  status: 200,
                  body: JSON.stringify(resolvedPayload),
                  contentType: 'application/json',
                };
              } else {
                result = {
                  status: 502,
                  body: JSON.stringify({ error: `No NASA GIBS imagery available near ${reqDate}.` }),
                  contentType: 'application/json',
                };
              }
            }
          } else if (sub.startsWith('/gibs/tiles/')) {
            const parts = sub.replace('/gibs/tiles/', '').split('/');
            if (parts.length === 6) {
              const [layer, dateTok, tms, zStr, yStr, xExt] = parts as [string, string, string, string, string, string];
              const [xStr, ext = 'jpg'] = xExt.split('.');
              if (GIBS_ALLOWED_LAYERS.has(layer)) {
                const todayIso = new Date().toISOString().slice(0, 10);
                const isHistorical = layer === 'BlueMarble_NextGeneration' || (dateTok !== 'default' && dateTok < todayIso);
                const upstreamUrl =
                  layer === 'BlueMarble_NextGeneration' && dateTok === 'default'
                    ? `${GIBS_BASE}/${layer}/default/${tms}/${zStr}/${yStr}/${xStr}.${ext}`
                    : `${GIBS_BASE}/${layer}/default/${dateTok}/${tms}/${zStr}/${yStr}/${xStr}.${ext}`;
                const ttl = isHistorical ? 30 * 86_400_000 : 1_800_000;
                const tileRes = await fetchBinaryCached(`tile:${sub}`, upstreamUrl, ttl);
                if (tileRes.status === 200) {
                  tileRes.cacheControl = isHistorical ? 'public, max-age=31536000, immutable' : 'public, max-age=900';
                }
                result = tileRes;
              }
            }
          } else if (sub === '/cesium/token') {
            result = {
              status: 200,
              body: JSON.stringify({ token: '', expiresInSeconds: 900 }),
              contentType: 'application/json',
            };
          }

          if (!result) {
            next();
            return;
          }
          if (result.etag && req.headers['if-none-match'] === result.etag) {
            res.statusCode = 304;
            res.setHeader('ETag', result.etag);
            if (result.cacheControl) res.setHeader('Cache-Control', result.cacheControl);
            res.end();
            return;
          }
          res.statusCode = result.status;
          res.setHeader('Content-Type', result.contentType);
          if (result.etag) res.setHeader('ETag', result.etag);
          if (result.cacheControl) res.setHeader('Cache-Control', result.cacheControl);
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
  };

  return {
    name: 'geoxis-live-data-dev-proxy',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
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
