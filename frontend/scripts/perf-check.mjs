/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
/**
 * Automated GEOXIS Time Machine performance & mobile-emulation regression check.
 * Uses Chrome/Edge DevTools Protocol (CDP) with zero external npm dependencies:
 * - Measures Desktop vs Mobile (390x844, DPR=3, 4x CPU throttling, Fast 3G & Slow 4G)
 * - Reports FPS, first imagery paint time, tile bytes per date change, peak memory,
 *   Compare zero-reload swipe check, and 5x open/exit lifecycle leak check.
 *
 * Usage:
 *   npm run build
 *   node scripts/perf-check.mjs [--url http://localhost:4173/app] [--assert]
 */
import { spawn } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARGS = process.argv.slice(2);
const ASSERT_MODE = ARGS.includes('--assert');
const urlIdx = ARGS.indexOf('--url');
const EXPLICIT_URL = urlIdx >= 0 ? ARGS[urlIdx + 1] : null;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function findBrowserBinary() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'];

  for (const bin of candidates) {
    if (!bin.includes(path.sep) || fs.existsSync(bin)) {
      return bin;
    }
  }
  return null;
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (err) {
            reject(err);
          }
        });
      })
      .on('error', reject);
  });
}

async function connectCdp(wsUrl) {
  const u = new URL(wsUrl);
  const socket = net.createConnection(Number(u.port), u.hostname);
  await new Promise((res, rej) => {
    socket.once('connect', res);
    socket.once('error', rej);
  });

  const key = randomBytes(16).toString('base64');
  const handshake = [
    `GET ${u.pathname}${u.search} HTTP/1.1`,
    `Host: ${u.host}`,
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Key: ${key}`,
    'Sec-WebSocket-Version: 13',
    '\r\n',
  ].join('\r\n');
  socket.write(handshake);

  let buf = Buffer.alloc(0);
  await new Promise((resolve, reject) => {
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const endIdx = buf.indexOf('\r\n\r\n');
      if (endIdx !== -1) {
        const hdr = buf.subarray(0, endIdx).toString('utf8');
        buf = buf.subarray(endIdx + 4);
        const expected = createHash('sha1')
          .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
          .digest('base64');
        if (!hdr.includes(expected)) {
          reject(new Error('WebSocket handshake failed'));
          return;
        }
        socket.off('data', onData);
        resolve();
      }
    };
    socket.on('data', onData);
    socket.once('error', reject);
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  const processFrames = () => {
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const opcode = b0 & 0x0f;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (buf.length < offset + len) return;
      const payload = buf.subarray(offset, offset + len);
      buf = buf.subarray(offset + len);

      if (opcode === 0x8) {
        socket.end();
        return;
      }
      if (opcode === 0x9) {
        sendRawFrame(0x0a, payload);
        continue;
      }
      if (opcode === 0x1 || opcode === 0x0) {
        const msg = JSON.parse(payload.toString('utf8'));
        if (msg.id && pending.has(msg.id)) {
          const { res, rej } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
        } else if (msg.method && listeners.has(msg.method)) {
          for (const cb of listeners.get(msg.method)) cb(msg.params);
        }
      }
    }
  };

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    processFrames();
  });

  const sendRawFrame = (opcode, dataBuf) => {
    const len = dataBuf.length;
    const mask = randomBytes(4);
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, 0x80 | len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) {
      masked[i] = dataBuf[i] ^ mask[i % 4];
    }
    socket.write(Buffer.concat([header, mask, masked]));
  };

  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { res, rej });
      const raw = Buffer.from(JSON.stringify({ id, method, params }), 'utf8');
      sendRawFrame(0x1, raw);
    });

  const on = (method, cb) => {
    if (!listeners.has(method)) listeners.set(method, []);
    listeners.get(method).push(cb);
    return () => {
      const list = listeners.get(method);
      if (list) {
        listeners.set(method, list.filter((fn) => fn !== cb));
      }
    };
  };

  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (out?.exceptionDetails) {
      throw new Error(out.exceptionDetails.text || 'Evaluation failed');
    }
    return out?.result?.value;
  };

  return { send, on, evaluate, close: () => socket.end() };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runProfile(cdp, url, profile) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Performance.enable');

  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuRate });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: profile.width,
    height: profile.height,
    deviceScaleFactor: profile.dpr,
    mobile: profile.mobile,
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: profile.mobile });

  if (profile.network) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.network.latencyMs,
      downloadThroughput: profile.network.downloadBps,
      uploadThroughput: profile.network.uploadBps,
    });
  } else {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  }

  let tileBytesDuringWindow = 0;
  let measuringTiles = false;
  let entryJsBytes = 0;
  let appStartupJsBytes = 0;
  let cesiumChunkBytes = 0;
  let maplibreLoadedOnBoot = false;
  const reqUrlById = new Map();

  const offResp = cdp.on('Network.responseReceived', (params) => {
    const reqUrl = params.response?.url || '';
    reqUrlById.set(params.requestId, reqUrl);
    if (reqUrl.includes('LocalMapPanel') || reqUrl.includes('maplibre')) {
      maplibreLoadedOnBoot = true;
    }
  });

  const offNetwork = cdp.on('Network.loadingFinished', (params) => {
    const reqUrl = reqUrlById.get(params.requestId) || '';
    const bytes = params.encodedDataLength || 0;
    if (reqUrl.endsWith('.js') || reqUrl.includes('.js?')) {
      if (reqUrl.includes('/cesium-')) {
        cesiumChunkBytes += bytes;
      } else if (reqUrl.includes('/index-') || reqUrl.includes('/react-vendor-')) {
        entryJsBytes += bytes;
      } else if (!reqUrl.includes('LocalMapPanel') && !reqUrl.includes('maplibre')) {
        appStartupJsBytes += bytes;
      }
    }
    if (measuringTiles) {
      tileBytesDuringWindow += bytes;
    }
  });

  await cdp.send('Page.navigate', { url });
  await cdp.evaluate(`
    new Promise((resolve) => {
      const start = performance.now();
      const check = () => {
        const canvas = document.querySelector('canvas');
        const historyBtn = document.querySelector('button[aria-label="Toggle Time Machine historical imagery"]');
        if (canvas && historyBtn && performance.now() - start > 1500) {
          resolve(true);
        } else if (performance.now() - start > 60000) {
          resolve(false);
        } else {
          setTimeout(check, 250);
        }
      };
      check();
    })
  `);

  const paintTimings = await cdp.evaluate(`
    (() => {
      const entries = performance.getEntriesByType('paint');
      const fp = entries.find((e) => e.name === 'first-paint');
      const fcp = entries.find((e) => e.name === 'first-contentful-paint');
      return {
        firstPaintMs: fp ? Math.round(fp.startTime) : null,
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
      };
    })()
  `);

  const perfBefore = await cdp.evaluate(`window.__GEOXIS_PERF__ || {}`);
  const baseMetrics = await cdp.send('Performance.getMetrics');
  const getHeapMb = (metricsList) => {
    const m = metricsList.metrics.find((x) => x.name === 'JSHeapUsedSize');
    return m ? Number((m.value / (1024 * 1024)).toFixed(1)) : 0;
  };
  const baseHeapMb = getHeapMb(baseMetrics);

  // Open Time Machine and measure First Imagery Paint + Date Switch Tile Bytes
  tileBytesDuringWindow = 0;
  measuringTiles = true;
  await cdp.evaluate(`
    document.querySelector('button[aria-label="Toggle Time Machine historical imagery"]')?.click();
  `);
  await wait(2400);

  // Switch date to 2024-08-15 and measure tile bytes transferred
  tileBytesDuringWindow = 0;
  await cdp.evaluate(`
    const inp = document.querySelector('input[aria-label="Select imagery date"]');
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '2024-08-15');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);
  await wait(3200);
  measuringTiles = false;
  const dateSwitchBytesKb = Math.round(tileBytesDuringWindow / 1024);

  // Switch to Compare mode and verify 0 tile bytes transferred when moving swipe divider
  await cdp.evaluate(`
    const btns = Array.from(document.querySelectorAll('button'));
    btns.find((b) => b.textContent?.includes('Compare'))?.click();
  `);
  await wait(2400);
  tileBytesDuringWindow = 0;
  measuringTiles = true;
  await cdp.evaluate(`
    const slider = document.querySelector('div[aria-label="Before and after swipe divider"]');
    if (slider) {
      slider.focus();
      slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    }
  `);
  await wait(600);
  measuringTiles = false;
  const swipeReloadBytes = tileBytesDuringWindow;

  // Measure FPS over 2s window
  const measuredFps = await cdp.evaluate(`
    new Promise((resolve) => {
      let frames = 0;
      const t0 = performance.now();
      const tick = (now) => {
        frames += 1;
        if (now - t0 >= 2000) {
          resolve(Math.round((frames * 1000) / (now - t0)));
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    })
  `);

  const perfAfter = await cdp.evaluate(`window.__GEOXIS_PERF__ || {}`);
  const peakMetrics = await cdp.send('Performance.getMetrics');
  const peakHeapMb = getHeapMb(peakMetrics);

  // Repeated 5x Open/Exit cycle leak verification
  const layersBeforeLoop = await cdp.evaluate(`window.__GEOXIS_PERF__?.imageryLayersCount ?? -1`);
  for (let i = 0; i < 5; i++) {
    await cdp.evaluate(`
      document.querySelector('button[aria-label="Exit Time Machine and free imagery layers"]')?.click();
    `);
    await wait(350);
    await cdp.evaluate(`
      document.querySelector('button[aria-label="Toggle Time Machine historical imagery"]')?.click();
    `);
    await wait(650);
  }
  await cdp.evaluate(`
    document.querySelector('button[aria-label="Exit Time Machine and free imagery layers"]')?.click();
  `);
  await wait(450);
  const perfFinal = await cdp.evaluate(`window.__GEOXIS_PERF__ || {}`);
  const endHeapMb = getHeapMb(await cdp.send('Performance.getMetrics'));
  offResp();
  offNetwork();

  return {
    name: profile.name,
    firstPaintMs: paintTimings?.firstPaintMs ?? null,
    fcpMs: paintTimings?.fcpMs ?? null,
    entryJsKB: Math.round(entryJsBytes / 1024),
    appUiJsKB: Math.round(appStartupJsBytes / 1024),
    cesiumChunkKB: Math.round(cesiumChunkBytes / 1024),
    maplibreLoadedOnBoot,
    fps: perfAfter.fps || measuredFps,
    rafFps: measuredFps,
    quality: perfAfter.quality || perfBefore.quality,
    qualityReason: perfAfter.qualityReason || perfBefore.qualityReason,
    resolutionScale: perfAfter.resolutionScale,
    firstImageryPaintMs: perfAfter.firstImageryPaintMs,
    dateSwitchTileKb: dateSwitchBytesKb || Math.round((perfAfter.lastDateTileBytes || 0) / 1024),
    swipeReloadBytes,
    baseHeapMb,
    peakHeapMb,
    extraHeapMb: Number((peakHeapMb - baseHeapMb).toFixed(1)),
    endHeapMb,
    layersAfterExit: perfFinal.imageryLayersCount,
    layersBeforeLoop,
    abortedRequests: perfAfter.abortedRequests || 0,
  };
}

async function measureProfileInFreshBrowser(browserBin, targetUrl, profile, debugPort) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'geoxis-perf-'));
  const chromeProc = spawn(
    browserBin,
    [
      '--headless=new',
      '--incognito',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disk-cache-size=0',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    let targets = null;
    for (let i = 0; i < 20; i++) {
      try {
        targets = await httpGetJson(`http://127.0.0.1:${debugPort}/json/list`);
        if (Array.isArray(targets) && targets.length > 0) break;
      } catch {
        await wait(250);
      }
    }
    if (!targets?.[0]?.webSocketDebuggerUrl) {
      throw new Error(`Could not connect to Chrome DevTools debugging endpoint on port ${debugPort}.`);
    }

    cdp = await connectCdp(targets[0].webSocketDebuggerUrl);
    return await runProfile(cdp, targetUrl, profile);
  } finally {
    cdp?.close();
    chromeProc.kill();
    await wait(300);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    } catch {
      // Ignore transient Windows temp lock after browser exit
    }
  }
}

async function main() {
  const browserBin = findBrowserBinary();
  if (!browserBin) {
    console.error('Chrome or Edge binary not found for headless CDP measurement.');
    process.exit(1);
  }

  let previewProc = null;
  const targetUrl = EXPLICIT_URL || 'http://127.0.0.1:4173/app';
  if (!EXPLICIT_URL) {
    const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    previewProc = spawn(
      process.execPath,
      [viteBin, 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
      { cwd: ROOT, stdio: 'ignore' }
    );
    for (let i = 0; i < 30; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(targetUrl, (r) => {
            r.resume();
            res();
          }).on('error', rej);
        });
        break;
      } catch {
        await wait(250);
      }
    }
  }

  try {
    const profiles = [
      {
        name: 'Desktop (1280x800, Unthrottled)',
        width: 1280,
        height: 800,
        dpr: 1,
        mobile: false,
        cpuRate: 1,
        network: null,
      },
      {
        name: 'Mobile (390x844, DPR 3, 4x CPU, Slow 4G)',
        width: 390,
        height: 844,
        dpr: 3,
        mobile: true,
        cpuRate: 4,
        network: { latencyMs: 150, downloadBps: 204_800, uploadBps: 96_000 },
      },
      {
        name: 'Mobile (390x844, DPR 3, 4x CPU, Fast 3G)',
        width: 390,
        height: 844,
        dpr: 3,
        mobile: true,
        cpuRate: 4,
        network: { latencyMs: 562, downloadBps: 187_500, uploadBps: 84_000 },
      },
      {
        name: 'Desktop (1280x800, 4x CPU, Fast 4G)',
        width: 1280,
        height: 800,
        dpr: 1,
        mobile: false,
        cpuRate: 4,
        network: { latencyMs: 60, downloadBps: 1_125_000, uploadBps: 375_000 },
      },
    ];

    const results = [];
    for (let i = 0; i < profiles.length; i++) {
      results.push(await measureProfileInFreshBrowser(browserBin, targetUrl, profiles[i], 9229 + i));
    }

    const outDir = path.join(ROOT, 'perf-reports');
    fs.mkdirSync(outDir, { recursive: true });
    const report = {
      generatedAt: new Date().toISOString(),
      targetUrl,
      results,
    };
    fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(report, null, 2));

    console.table(
      results.map((r) => ({
        Profile: r.name,
        FPms: r.firstPaintMs,
        FCPms: r.fcpMs,
        EntryJsKB: r.entryJsKB,
        AppUiKB: r.appUiJsKB,
        CesiumKB: r.cesiumChunkKB,
        MapLibreBoot: r.maplibreLoadedOnBoot,
        Quality: r.quality,
        FPS: r.fps,
        ImgPaintMs: r.firstImageryPaintMs,
        DateBytesKB: r.dateSwitchTileKb,
        ExtraHeapMB: r.extraHeapMb,
      }))
    );

    if (ASSERT_MODE) {
      const mobile4g = results[1];
      const failures = [];
      if (mobile4g.fps < 30) failures.push(`Mobile 4G FPS ${mobile4g.fps} < 30`);
      if ((mobile4g.firstImageryPaintMs ?? 9999) > 2000) {
        failures.push(`Mobile 4G First Paint ${mobile4g.firstImageryPaintMs}ms > 2000ms`);
      }
      if (mobile4g.extraHeapMb > 150) {
        failures.push(`Mobile Extra Heap ${mobile4g.extraHeapMb}MB > 150MB`);
      }
      if (failures.length > 0) {
        console.error('Performance regression checks failed:\n- ' + failures.join('\n- '));
        process.exitCode = 1;
      }
    }
  } finally {
    previewProc?.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
