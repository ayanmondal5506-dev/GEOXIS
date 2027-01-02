/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
          if (
            !reqUrl.pathname.startsWith('/api/live/') &&
            !reqUrl.pathname.startsWith('/api/v1/') &&
            !reqUrl.pathname.startsWith('/api/auth/')
          ) {
            next();
            return;
          }
          const targetBackend = process.env.BACKEND_URL?.replace(/\/$/, '');
          if (targetBackend && (reqUrl.pathname.startsWith('/api/v1/') || reqUrl.pathname.startsWith('/api/auth/'))) {
            const chunks: Buffer[] = [];
            for await (const ch of req) {
              chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
            }
            const reqBody = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
            const upstream = await fetch(`${targetBackend}${req.url ?? ''}`, {
              method: req.method ?? 'GET',
              headers: {
                Accept: req.headers.accept ?? '*/*',
                ...(req.headers['content-type']
                  ? { 'Content-Type': String(req.headers['content-type']) }
                  : {}),
                ...(req.headers.authorization
                  ? { Authorization: String(req.headers.authorization) }
                  : {}),
                ...(req.headers.cookie ? { Cookie: String(req.headers.cookie) } : {}),
                ...(req.headers['if-none-match']
                  ? { 'If-None-Match': String(req.headers['if-none-match']) }
                  : {}),
                ...(req.headers.origin ? { Origin: String(req.headers.origin) } : {}),
              },
              body: reqBody,
            });
            res.statusCode = upstream.status;
            const hdrs = upstream.headers as unknown as { getSetCookie?: () => string[] };
            const setCookies = typeof hdrs.getSetCookie === 'function' ? hdrs.getSetCookie() : [];
            upstream.headers.forEach((value, key) => {
              const lk = key.toLowerCase();
              if (lk !== 'transfer-encoding' && lk !== 'set-cookie') {
                res.setHeader(key, value);
              }
            });
            if (setCookies.length > 0) {
              res.setHeader('Set-Cookie', setCookies);
            } else {
              const singleCookie = upstream.headers.get('set-cookie');
              if (singleCookie) res.setHeader('Set-Cookie', singleCookie);
            }
            const ct = upstream.headers.get('content-type') ?? '';
            if (ct.includes('text/event-stream') && upstream.body) {
              const reader = upstream.body.getReader();
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) res.write(Buffer.from(value));
              }
              res.end();
              return;
            }
            const buf = Buffer.from(await upstream.arrayBuffer());
            res.end(buf);
            return;
          }
          if (reqUrl.pathname === '/api/v1/auth/refresh' || reqUrl.pathname === '/api/auth/refresh') {
            res.statusCode = 401;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ status: 401, error: 'Guest session (no backend configured)' }));
            return;
          }
          if (reqUrl.pathname === '/api/v1/auth/config' || reqUrl.pathname === '/api/auth/config') {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ googleOAuthEnabled: false }));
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
          } else if (sub === '/assistant/status') {
            result = {
              status: 200,
              body: JSON.stringify({
                enabled: true,
                model: 'claude-sonnet-5-6 (dev-sim)',
                maxMessageChars: 1200,
                maxToolRounds: 6,
                remainingDailyTokens: 60000,
              }),
              contentType: 'application/json',
            };
          } else if (sub === '/assistant/chat' && req.method === 'POST') {
            const chunks: Buffer[] = [];
            for await (const ch of req) {
              chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
            }
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
              messages?: Array<{ role: string; content: unknown }>;
            };
            const msgs = parsed.messages ?? [];
            const lastMsg = msgs[msgs.length - 1];
            const firstUser = [...msgs].reverse().find((m) => m.role === 'user' && typeof m.content === 'string');
            const prompt = typeof firstUser?.content === 'string' ? firstUser.content : '';
            const lower = prompt.toLowerCase();
            const isBn = /[\u0980-\u09FF]/.test(prompt);

            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            const sendEv = (name: string, data: unknown) => {
              res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
            };

            if (lastMsg && Array.isArray(lastMsg.content)) {
              const results = lastMsg.content as Array<{ tool_use_id: string; content: string }>;
              const parts: string[] = [];
              let nextClientCall: {
                id: string;
                name: string;
                input: Record<string, unknown>;
                execution: 'client';
              } | null = null;

              for (const tr of results) {
                try {
                  const obj = JSON.parse(tr.content) as Record<string, unknown>;
                  const rawIss = obj.iss ?? obj.issTelemetry;
                  if (rawIss && typeof rawIss === 'object') {
                    const iss = rawIss as {
                      latitude: number;
                      longitude: number;
                      altitudeKm: number;
                      speedKmS: number;
                    };
                    nextClientCall = {
                      id: 'toolu_dev_fly_iss',
                      name: 'fly_to',
                      input: { lat: iss.latitude, lon: iss.longitude, height: 2_800_000, pitch: -75 },
                      execution: 'client',
                    };
                    parts.push(
                      `The ISS is currently at ${iss.latitude.toFixed(2)}°, ${iss.longitude.toFixed(2)}° at ${iss.altitudeKm.toFixed(1)} km altitude (${iss.speedKmS.toFixed(2)} km/s).`
                    );
                  } else if (obj.awaitingConfirmation) {
                    parts.push('Please confirm below to save this place.');
                  }
                } catch {
                  // Ignore malformed client tool summary
                }
              }

              if (nextClientCall) {
                sendEv('tool_call', nextClientCall);
                sendEv('text', { delta: parts.join(' ') });
                sendEv('done', {
                  stopReason: 'awaiting_client_tools',
                  assistantContent: [{ type: 'tool_use', ...nextClientCall }],
                  clientToolCalls: [nextClientCall],
                  usage: { inputTokens: 60, outputTokens: 32 },
                  latencyMs: 90,
                });
                res.end();
                return;
              }

              if (parts.length > 0) {
                sendEv('text', { delta: parts.join(' ') });
              }
              sendEv('done', {
                stopReason: 'end_turn',
                usage: { inputTokens: 48, outputTokens: 24 },
                latencyMs: 65,
              });
              res.end();
              return;
            }

            if (lower.includes('tour') && lower.includes('silk road')) {
              const call = {
                id: 'toolu_dev_tour',
                name: 'start_tour',
                input: {
                  stops: [
                    { title: "Xi'an (Chang'an)", lat: 34.2655, lon: 108.954, height: 28000, pitch: -35, narration: "Xi'an anchored the eastern terminus of the ancient Silk Road." },
                    { title: 'Dunhuang', lat: 40.1421, lon: 94.6619, height: 32000, pitch: -35, narration: 'Dunhuang guarded the Taklamakan Desert oasis crossroads.' },
                    { title: 'Kashgar', lat: 39.4677, lon: 75.9898, height: 35000, pitch: -35, narration: 'Caravans converged at Kashgar below the Pamir Mountains.' },
                    { title: 'Samarkand', lat: 39.6542, lon: 66.9597, height: 22000, pitch: -38, narration: 'Samarkand flourished as a center of Central Asian astronomy and trade.' },
                    { title: 'Istanbul', lat: 41.0082, lon: 28.9784, height: 24000, pitch: -35, narration: 'Istanbul linked Silk Road caravans to Mediterranean sea lanes.' },
                  ],
                },
                execution: 'client',
              };
              sendEv('tool_call', call);
              sendEv('text', { delta: 'Started the 5-stop narrated Silk Road tour.' });
              sendEv('done', { stopReason: 'awaiting_client_tools', assistantContent: [{ type: 'tool_use', ...call }], clientToolCalls: [call], usage: { inputTokens: 64, outputTokens: 110 }, latencyMs: 80 });
              res.end();
              return;
            }

            if ((lower.includes('versus') || lower.includes('vs') || lower.includes('compare')) && lower.includes('aral')) {
              const c1 = { id: 'toolu_dev_aral_fly', name: 'fly_to', input: { lat: 45.0, lon: 59.6, height: 620000, pitch: -90 }, execution: 'client' };
              const c2 = { id: 'toolu_dev_aral_cmp', name: 'set_compare', input: { dateA: lower.includes('2005') ? '2005-07-01' : '2012-08-15', dateB: new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10) }, execution: 'client' };
              sendEv('tool_call', c1);
              sendEv('tool_call', c2);
              sendEv('text', { delta: 'Flying to the Aral Sea and opening Time Machine swipe compare.' });
              sendEv('done', { stopReason: 'awaiting_client_tools', assistantContent: [{ type: 'tool_use', ...c1 }, { type: 'tool_use', ...c2 }], clientToolCalls: [c1, c2], usage: { inputTokens: 52, outputTokens: 48 }, latencyMs: 75 });
              res.end();
              return;
            }

            if (lower.includes('iss')) {
              const c1 = { id: 'toolu_dev_iss', name: 'set_layer', input: { layer_id: 'satellites', enabled: true, options: { group: 'stations' } }, execution: 'client' };
              sendEv('tool_call', c1);
              sendEv('done', { stopReason: 'awaiting_client_tools', assistantContent: [{ type: 'tool_use', ...c1 }], clientToolCalls: [c1], usage: { inputTokens: 40, outputTokens: 25 }, latencyMs: 60 });
              res.end();
              return;
            }

            if (
              /\b(recipe|homework|python code|write an essay|stock price|bitcoin)\b/.test(lower) &&
              !lower.includes('earth') &&
              !lower.includes('fly') &&
              !lower.includes('weather')
            ) {
              sendEv('text', {
                delta: isBn
                  ? 'আমি শুধুমাত্র GEOXIS-এ পৃথিবী, আবহাওয়া, ভূমিকম্প, স্যাটেলাইট বা টাইম মেশিন ঘুরে দেখতে সাহায্য করতে পারি।'
                  : 'I can only help explore Earth on GEOXIS (places, weather, earthquakes, Time Machine imagery, satellites, and tours).',
              });
              sendEv('done', { stopReason: 'end_turn', usage: { inputTokens: 24, outputTokens: 22 }, latencyMs: 35 });
              res.end();
              return;
            }

            if (lower.includes('paris') && !lower.includes('france') && !lower.includes('texas')) {
              sendEv('text', {
                delta: isBn
                  ? 'আপনি কি ফ্রান্সের প্যারিস (Paris, France) নাকি টেক্সাসের প্যারিস (Paris, Texas) দেখতে চান?'
                  : 'Which Paris do you mean: Paris, France or Paris, Texas?',
              });
              sendEv('done', { stopReason: 'end_turn', usage: { inputTokens: 28, outputTokens: 16 }, latencyMs: 40 });
              res.end();
              return;
            }

            const clientCalls: Array<{ id: string; name: string; input: Record<string, unknown>; execution: string }> = [];
            const notes: string[] = [];

            if (lower.includes('mount fuji') || lower.includes('fly to') || lower.includes('tokyo') || lower.includes('dhaka') || lower.includes('weather')) {
              const q = lower.includes('mount fuji')
                ? 'Mount Fuji'
                : prompt.replace(/^(fly to|go to|weather in|show me)\s+/i, '').split(/\s+and\s+/i)[0]!.trim();
              sendEv('tool_call', { id: 'toolu_dev_geo', name: 'search_place', input: { query: q }, execution: 'server' });
              const geoRes = await fetchCached(`geo:${q.toLowerCase()}`, `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(q)}`, 3600_000, 'application/json');
              const parsedGeo = geoRes.status === 200 ? (JSON.parse(geoRes.body) as unknown) : null;
              const arr = Array.isArray(parsedGeo)
                ? (parsedGeo as Array<{ display_name: string; lat: string; lon: string }>)
                : [];
              if (arr[0]) {
                const lat = Number.parseFloat(arr[0].lat);
                const lon = Number.parseFloat(arr[0].lon);
                sendEv('tool_result_server', { id: 'toolu_dev_geo', name: 'search_place', isError: false, summary: `Found ${arr.length} matches` });
                const fly = { id: 'toolu_dev_fly', name: 'fly_to', input: { lat, lon, height: lower.includes('fuji') ? 28000 : 20000, pitch: -42 }, execution: 'client' };
                sendEv('tool_call', fly);
                clientCalls.push(fly);
                notes.push(`Flying to ${arr[0].display_name.split(',')[0]} (${lat.toFixed(2)}°, ${lon.toFixed(2)}°).`);
              } else {
                sendEv('tool_result_server', { id: 'toolu_dev_geo', name: 'search_place', isError: true, summary: `Geocoder failed (${geoRes.status})` });
                notes.push(`Could not geocode "${q}" because the geocoding service failed.`);
              }
            }

            if (lower.includes('earthquake')) {
              const range = lower.includes('week') ? 'week' : 'day';
              const feed = range === 'week' ? '2.5_week.geojson' : '2.5_day.geojson';
              const eqLayer = { id: 'toolu_dev_eq_l', name: 'set_layer', input: { layer_id: 'earthquakes', enabled: true, options: { range } }, execution: 'client' };
              sendEv('tool_call', eqLayer);
              clientCalls.push(eqLayer);
              sendEv('tool_call', { id: 'toolu_dev_eq_d', name: 'get_earthquakes', input: { range, min_magnitude: 2.5 }, execution: 'server' });
              const eqData = await fetchCached(`eq:${range}`, `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}`, 120_000, 'application/json');
              if (eqData.status === 200) {
                const fc = JSON.parse(eqData.body) as { features?: Array<{ properties: { mag?: number; place?: string } }> };
                const count = fc.features?.length ?? 0;
                sendEv('tool_result_server', { id: 'toolu_dev_eq_d', name: 'get_earthquakes', isError: false, summary: `Loaded ${count} USGS earthquakes` });
                notes.push(`Enabled USGS earthquakes (${range}; ${count} events M2.5+).`);
              } else {
                sendEv('tool_result_server', { id: 'toolu_dev_eq_d', name: 'get_earthquakes', isError: true, summary: `USGS feed error (${eqData.status})` });
                notes.push(`Enabled USGS earthquakes layer (${range}), though fetching summary counts returned HTTP ${eqData.status}.`);
              }
            }

            sendEv('text', { delta: notes.length > 0 ? notes.join(' ') : 'Ask me to fly to a location, check weather or earthquakes, compare historical imagery, or start a narrated tour.' });
            sendEv('done', {
              stopReason: clientCalls.length > 0 ? 'awaiting_client_tools' : 'end_turn',
              assistantContent: clientCalls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.input })),
              clientToolCalls: clientCalls,
              usage: { inputTokens: 56, outputTokens: 38 },
              latencyMs: 95,
            });
            res.end();
            return;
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
  resolve: {
    alias: {
      // Import satellite.js pure-JS SGP4 modules directly to avoid its ./wasm/index.js
      // dynamic imports that trigger node:module and node:worker_threads warnings in browsers.
      'satellite-pure/io': path.resolve(__dirname, 'node_modules/satellite.js/dist/io.js'),
      'satellite-pure/propagation': path.resolve(
        __dirname,
        'node_modules/satellite.js/dist/propagation.js'
      ),
      'satellite-pure/transforms': path.resolve(
        __dirname,
        'node_modules/satellite.js/dist/transforms.js'
      ),
      'satellite-pure/satrec': path.resolve(
        __dirname,
        'node_modules/satellite.js/dist/propagation/SatRec.js'
      ),
    },
  },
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
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          // Keep Vite's virtual preload/commonjs helpers in the lightweight shell so
          // index/routes never statically depend on the lazy 1.1 MB Cesium chunk.
          if (
            normalized.includes('preload-helper') ||
            normalized.includes('commonjsHelpers') ||
            normalized.includes('modulepreload-polyfill')
          ) {
            return 'react-vendor';
          }
          if (!normalized.includes('/node_modules/')) {
            return undefined;
          }
          if (
            normalized.includes('/node_modules/cesium/') ||
            normalized.includes('/node_modules/@cesium/')
          ) {
            return 'cesium';
          }
          // Leave maplibre-gl in the lazy LocalMapPanel chunk
          if (normalized.includes('/node_modules/maplibre-gl/')) {
            return undefined;
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/') ||
            normalized.includes('/node_modules/react-router') ||
            normalized.includes('/node_modules/@remix-run/') ||
            normalized.includes('/node_modules/zustand/') ||
            normalized.includes('/node_modules/@tanstack/')
          ) {
            return 'react-vendor';
          }
          if (
            normalized.includes('/node_modules/framer-motion/') ||
            normalized.includes('/node_modules/motion-dom/') ||
            normalized.includes('/node_modules/motion-utils/') ||
            normalized.includes('/node_modules/lucide-react/')
          ) {
            return 'ui-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
