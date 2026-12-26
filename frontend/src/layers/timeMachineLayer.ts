/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import * as Cesium from 'cesium';
import { geoxisApi, type GibsResolvedLayer } from '../api/geoxisClient';
import { useGlobeStore } from '../store/useGlobeStore';
import { getDeviceProfile } from '../utils/deviceProfile';
import type { QualityLevel, TimeMachinePerfSnapshot } from '../types/globe';

interface CachedFrameEntry {
  cacheKey: string;
  dateToken: string;
  meta: GibsResolvedLayer;
  layer: Cesium.ImageryLayer;
  stepSeq?: number;
  coarseReady: boolean;
  readyListeners: Array<() => void>;
  lastUsed: number;
}

export interface TimeMachinePreloadItem {
  date: string;
  stepSeq?: number;
}

export interface TimeMachineController {
  syncFromStore: (viewer: Cesium.Viewer, stepSeq?: number) => Promise<void>;
  preloadDates: (
    viewer: Cesium.Viewer,
    items: TimeMachinePreloadItem[],
    mode: 'auto' | 'daily' | 'monthly',
    lat: number,
    lon: number,
    quality: QualityLevel
  ) => Promise<void>;
  setOpacity: (opacity: number) => void;
  setSplitPosition: (viewer: Cesium.Viewer, pos: number) => void;
  onTileProgress: (remaining: number) => void;
  disable: (viewer: Cesium.Viewer) => void;
  dispose: (viewer: Cesium.Viewer) => void;
}

declare global {
  interface Window {
    __GEOXIS_PERF__?: TimeMachinePerfSnapshot;
  }
}

function getLatLonZoomTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-80, Math.min(80, lat));
  const x = Math.max(0, Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)));
  const rad = (clampedLat * Math.PI) / 180;
  const y = Math.max(
    0,
    Math.min(n - 1, Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n))
  );
  return { x, y };
}

export function createTimeMachineController(): TimeMachineController {
  const MAX_FRAMES_DESKTOP = 8;
  const MAX_FRAMES_MOBILE = 4;
  const MAX_TILE_LRU_DESKTOP = 180;
  const MAX_TILE_LRU_MOBILE = 72;

  let cachedFrames: CachedFrameEntry[] = [];
  const lruTileCache = new Map<string, Blob>();
  const inFlightTiles = new Map<string, { dateToken: string; controller: AbortController }>();

  let resolveAbortController: AbortController | null = null;
  let activePrimaryLayer: Cesium.ImageryLayer | null = null;
  let activeCompareLeftLayer: Cesium.ImageryLayer | null = null;
  let activeCompareRightLayer: Cesium.ImageryLayer | null = null;
  let fadeRaf: number | null = null;
  let loadTimeoutId: number | null = null;
  let syncSeq = 0;
  let playbackStepCounter = 0;

  let activationStartMs: number | null = null;
  let firstImageryPaintMs: number | null = null;
  let lastDateTileBytes = 0;
  let lastDateTileCount = 0;
  let lruHits = 0;
  let abortedRequests = 0;

  const publishPerf = (viewer?: Cesium.Viewer) => {
    const s = useGlobeStore.getState();
    window.__GEOXIS_PERF__ = {
      fps: s.fps,
      quality: s.quality,
      qualityReason: s.qualityAutoReason,
      resolutionScale: viewer ? viewer.resolutionScale : 1,
      firstImageryPaintMs,
      lastDateTileBytes,
      lastDateTileCount,
      lruHits,
      lruSize: lruTileCache.size,
      abortedRequests,
      cachedFramesCount: cachedFrames.length,
      imageryLayersCount: viewer ? viewer.imageryLayers.length : 0,
    };
  };

  const cancelFade = () => {
    if (fadeRaf !== null) {
      cancelAnimationFrame(fadeRaf);
      fadeRaf = null;
    }
  };

  const clearLoadTimeout = () => {
    if (loadTimeoutId !== null) {
      window.clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
  };

  const cancelOutdatedTiles = (keepDateTokens: Set<string>) => {
    for (const [key, entry] of inFlightTiles.entries()) {
      if (!keepDateTokens.has(entry.dateToken)) {
        entry.controller.abort();
        inFlightTiles.delete(key);
        abortedRequests += 1;
      }
    }
  };

  const putTileLru = (url: string, blob: Blob) => {
    const maxLru = getDeviceProfile().isPhone ? MAX_TILE_LRU_MOBILE : MAX_TILE_LRU_DESKTOP;
    if (lruTileCache.has(url)) {
      lruTileCache.delete(url);
    }
    lruTileCache.set(url, blob);
    while (lruTileCache.size > maxLru) {
      const oldestKey = lruTileCache.keys().next().value;
      if (!oldestKey) break;
      lruTileCache.delete(oldestKey);
    }
  };

  const removeLayerSafely = (viewer: Cesium.Viewer, layer: Cesium.ImageryLayer | null) => {
    if (!layer) return;
    try {
      viewer.imageryLayers.remove(layer, true);
    } catch {
      // Layer already destroyed
    }
  };

  const disposeFrameEntry = (viewer: Cesium.Viewer, entry: CachedFrameEntry) => {
    entry.readyListeners.forEach((fn) => fn());
    entry.readyListeners = [];
    cachedFrames = cachedFrames.filter((f) => f !== entry);
    removeLayerSafely(viewer, entry.layer);
  };

  const evictOverflow = (viewer: Cesium.Viewer, quality: QualityLevel) => {
    const isPhone = getDeviceProfile().isPhone;
    const cap = isPhone || quality === 'low' ? MAX_FRAMES_MOBILE : MAX_FRAMES_DESKTOP;
    const pinned = new Set<Cesium.ImageryLayer>();
    if (activePrimaryLayer) pinned.add(activePrimaryLayer);
    if (activeCompareLeftLayer) pinned.add(activeCompareLeftLayer);
    if (activeCompareRightLayer) pinned.add(activeCompareRightLayer);

    if (cachedFrames.length <= cap) return;
    const sorted = [...cachedFrames].sort((a, b) => a.lastUsed - b.lastUsed);
    for (const item of sorted) {
      if (cachedFrames.length <= cap) break;
      if (pinned.has(item.layer)) continue;
      disposeFrameEntry(viewer, item);
    }
  };

  const pruneBehindStep = (viewer: Cesium.Viewer, currentStepSeq: number) => {
    const pinned = new Set<Cesium.ImageryLayer>();
    if (activePrimaryLayer) pinned.add(activePrimaryLayer);
    if (activeCompareLeftLayer) pinned.add(activeCompareLeftLayer);
    if (activeCompareRightLayer) pinned.add(activeCompareRightLayer);

    const staleFrames = cachedFrames.filter(
      (f) =>
        f.stepSeq !== undefined &&
        currentStepSeq - f.stepSeq > 2 &&
        !pinned.has(f.layer)
    );
    for (const item of staleFrames) {
      disposeFrameEntry(viewer, item);
    }
  };

  const decodeBlobToBitmap = async (blob: Blob): Promise<ImageBitmap | HTMLImageElement> => {
    if (typeof createImageBitmap === 'function') {
      try {
        return await createImageBitmap(blob);
      } catch {
        // Fallback to HTMLImageElement
      }
    }
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(objUrl);
        reject(err);
      };
      img.src = objUrl;
    });
  };

  const fetchAndCacheTile = async (
    url: string,
    dateToken: string,
    countBytesForDate: boolean,
    signal?: AbortSignal
  ): Promise<ImageBitmap | HTMLImageElement> => {
    const cachedBlob = lruTileCache.get(url);
    if (cachedBlob) {
      lruTileCache.delete(url);
      lruTileCache.set(url, cachedBlob);
      lruHits += 1;
      if (countBytesForDate && firstImageryPaintMs === null && activationStartMs !== null) {
        firstImageryPaintMs = Math.round(performance.now() - activationStartMs);
      }
      return decodeBlobToBitmap(cachedBlob);
    }

    const controller = new AbortController();
    const flightKey = `${dateToken}|${url}`;
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    inFlightTiles.set(flightKey, { dateToken, controller });

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`GIBS tile HTTP ${res.status}`);
      }
      const blob = await res.blob();
      putTileLru(url, blob);
      if (countBytesForDate) {
        lastDateTileBytes += blob.size;
        lastDateTileCount += 1;
        if (firstImageryPaintMs === null && activationStartMs !== null) {
          firstImageryPaintMs = Math.round(performance.now() - activationStartMs);
        }
      }
      return decodeBlobToBitmap(blob);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        abortedRequests += 1;
      }
      throw err;
    } finally {
      inFlightTiles.delete(flightKey);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  const buildLayerEntry = (
    viewer: Cesium.Viewer,
    meta: GibsResolvedLayer,
    splitDir: Cesium.SplitDirection,
    quality: QualityLevel,
    stepSeq?: number
  ): CachedFrameEntry => {
    let failedTiles = 0;
    const isLow = quality === 'low' || getDeviceProfile().saveData;
    const effectiveMaxLevel = isLow ? Math.min(meta.maxLevel, 7) : meta.maxLevel;

    const provider = new Cesium.UrlTemplateImageryProvider({
      url: meta.tileUrlTemplate,
      tilingScheme: new Cesium.WebMercatorTilingScheme(),
      minimumLevel: 0,
      maximumLevel: effectiveMaxLevel,
      tileWidth: 256,
      tileHeight: 256,
      credit: new Cesium.Credit(meta.instrumentCredit || 'NASA EOSDIS GIBS'),
    });

    const entry: CachedFrameEntry = {
      cacheKey: `${meta.layerId}|${meta.effectiveLayerDate}|${splitDir}`,
      dateToken: meta.effectiveLayerDate,
      meta,
      layer: null as unknown as Cesium.ImageryLayer,
      stepSeq,
      coarseReady: false,
      readyListeners: [],
      lastUsed: Date.now(),
    };

    const origRequestImage = provider.requestImage.bind(provider);
    provider.requestImage = (
      x: number,
      y: number,
      level: number,
      request?: Cesium.Request
    ) => {
      if (!meta.tileUrlTemplate.includes('{x}')) {
        return origRequestImage(x, y, level, request);
      }
      const tileUrl = meta.tileUrlTemplate
        .replace('{z}', String(level))
        .replace('{y}', String(y))
        .replace('{x}', String(x));

      return fetchAndCacheTile(tileUrl, meta.effectiveLayerDate, true).then((img) => {
        if (level <= 2 && !entry.coarseReady) {
          entry.coarseReady = true;
          const listeners = entry.readyListeners;
          entry.readyListeners = [];
          listeners.forEach((fn) => fn());
        }
        publishPerf(viewer);
        return img;
      });
    };

    provider.errorEvent.addEventListener(() => {
      failedTiles += 1;
      if (!navigator.onLine) {
        useGlobeStore.getState().setTimeMachineStatus({
          offline: true,
          loading: false,
          error: 'Offline: historical NASA GIBS tiles require a network connection.',
        });
      } else if (failedTiles >= 6) {
        useGlobeStore.getState().setTimeMachineStatus({
          loading: false,
          error: `Multiple NASA GIBS tiles failed to load for ${meta.resolvedDate}.`,
        });
      }
    });

    const insertIdx = Math.min(1, viewer.imageryLayers.length);
    const layer = viewer.imageryLayers.addImageryProvider(provider, insertIdx);
    layer.splitDirection = splitDir;
    layer.show = false;
    layer.alpha = 0;
    layer.brightness = 1.04;
    layer.contrast = 1.06;
    layer.gamma = 0.96;
    entry.layer = layer;
    return entry;
  };

  const getOrCreateEntry = async (
    viewer: Cesium.Viewer,
    date: string,
    mode: 'auto' | 'daily' | 'monthly',
    lat: number,
    lon: number,
    splitDir: Cesium.SplitDirection,
    quality: QualityLevel,
    signal?: AbortSignal,
    stepSeq?: number
  ): Promise<CachedFrameEntry> => {
    const meta = await geoxisApi.resolveGibsImagery(date, mode, lat, lon, signal);
    const cacheKey = `${meta.layerId}|${meta.effectiveLayerDate}|${splitDir}`;
    const existing = cachedFrames.find((f) => f.cacheKey === cacheKey);
    if (existing) {
      existing.lastUsed = Date.now();
      if (stepSeq !== undefined) existing.stepSeq = stepSeq;
      return existing;
    }
    const entry = buildLayerEntry(viewer, meta, splitDir, quality, stepSeq);
    cachedFrames.push(entry);
    evictOverflow(viewer, quality);
    return entry;
  };

  const waitForCoarseReady = (entry: CachedFrameEntry, timeoutMs = 1500): Promise<void> => {
    if (entry.coarseReady) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(() => {
        entry.readyListeners = entry.readyListeners.filter((fn) => fn !== done);
        resolve();
      }, timeoutMs);
      entry.readyListeners.push(done);
    });
  };

  const hideOtherLayers = (keep: Set<Cesium.ImageryLayer>) => {
    for (const f of cachedFrames) {
      if (!keep.has(f.layer)) {
        f.layer.show = false;
        f.layer.alpha = 0;
      }
    }
  };

  const crossFadeSingle = (
    prevLayer: Cesium.ImageryLayer | null,
    nextLayer: Cesium.ImageryLayer,
    targetAlpha: number,
    animate: boolean
  ) => {
    cancelFade();
    nextLayer.splitDirection = Cesium.SplitDirection.NONE;
    nextLayer.show = true;

    if (!animate || !prevLayer || prevLayer === nextLayer) {
      if (prevLayer && prevLayer !== nextLayer) {
        prevLayer.show = false;
        prevLayer.alpha = 0;
      }
      nextLayer.alpha = targetAlpha;
      return;
    }

    const start = performance.now();
    const durationMs = 240;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      nextLayer.alpha = targetAlpha * t;
      prevLayer.alpha = targetAlpha * (1 - t);
      if (t < 1) {
        fadeRaf = requestAnimationFrame(step);
      } else {
        fadeRaf = null;
        prevLayer.show = false;
        prevLayer.alpha = 0;
        nextLayer.alpha = targetAlpha;
      }
    };
    fadeRaf = requestAnimationFrame(step);
  };

  const trackTileSettling = (viewer: Cesium.Viewer, token: number) => {
    clearLoadTimeout();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearLoadTimeout();
      if (token === syncSeq) {
        useGlobeStore.getState().setTimeMachineStatus({
          loading: false,
          remainingTiles: 0,
        });
        publishPerf(viewer);
      }
    };
    const removeListener = viewer.scene.globe.tileLoadProgressEvent.addEventListener(
      (remaining: number) => {
        if (token === syncSeq) {
          useGlobeStore.getState().setTimeMachineStatus({ remainingTiles: remaining });
        }
        if (remaining === 0) {
          removeListener();
          finish();
        }
      }
    );
    loadTimeoutId = window.setTimeout(() => {
      removeListener();
      finish();
    }, 3800);
  };

  return {
    async syncFromStore(viewer: Cesium.Viewer, stepSeq?: number) {
      const mySeq = ++syncSeq;
      const s = useGlobeStore.getState();

      resolveAbortController?.abort();
      resolveAbortController = new AbortController();
      const signal = resolveAbortController.signal;

      if (!s.timeMachineEnabled) {
        this.disable(viewer);
        return;
      }

      if (!navigator.onLine) {
        s.setTimeMachineStatus({
          loading: false,
          remainingTiles: 0,
          offline: true,
          error: 'Offline: historical NASA GIBS tiles require a network connection.',
        });
        return;
      }

      if (activationStartMs === null) {
        activationStartMs = performance.now();
        firstImageryPaintMs = null;
      }
      lastDateTileBytes = 0;
      lastDateTileCount = 0;

      s.setTimeMachineStatus({ loading: true, error: null, offline: false });

      const carto = viewer.camera.positionCartographic;
      const camLat = Cesium.Math.toDegrees(carto.latitude);
      const camLon = Cesium.Math.toDegrees(carto.longitude);

      try {
        if (s.timeMachineMode === 'single') {
          viewer.scene.splitPosition = 0.5;
          cancelOutdatedTiles(new Set([s.imageryDate]));
          const activeStepSeq =
            stepSeq ?? (s.playbackPlaying ? ++playbackStepCounter : undefined);
          const entry = await getOrCreateEntry(
            viewer,
            s.imageryDate,
            s.timeMachineProductMode,
            camLat,
            camLon,
            Cesium.SplitDirection.NONE,
            s.quality,
            signal,
            activeStepSeq
          );
          if (mySeq !== syncSeq) return;

          // Prune Compare layers when leaving Compare mode
          for (const item of [...cachedFrames]) {
            if (item.layer.splitDirection !== Cesium.SplitDirection.NONE) {
              disposeFrameEntry(viewer, item);
            }
          }
          activeCompareLeftLayer = null;
          activeCompareRightLayer = null;

          const prev = activePrimaryLayer;
          // Show incoming layer invisibly first so Cesium immediately requests tiles
          entry.layer.splitDirection = Cesium.SplitDirection.NONE;
          entry.layer.show = true;
          if (prev && prev !== entry.layer) {
            entry.layer.alpha = 0.01;
            prev.show = true;
            prev.alpha = s.imageryOpacity;
            await waitForCoarseReady(entry, 1500);
            if (mySeq !== syncSeq) return;
          }

          activePrimaryLayer = entry.layer;
          hideOtherLayers(new Set([entry.layer, ...(prev ? [prev] : [])]));

          const animate = s.quality !== 'low' && s.playbackPlaying;
          crossFadeSingle(prev, entry.layer, s.imageryOpacity, animate);
          if (activeStepSeq !== undefined) {
            pruneBehindStep(viewer, activeStepSeq);
          }
          evictOverflow(viewer, s.quality);

          s.setTimeMachineStatus({
            primaryMeta: entry.meta,
            compareMeta: null,
            error: null,
          });
          publishPerf(viewer);
          trackTileSettling(viewer, mySeq);
        } else {
          cancelOutdatedTiles(new Set([s.compareDateA, s.compareDateB]));
          const [leftEntry, rightEntry] = await Promise.all([
            getOrCreateEntry(
              viewer,
              s.compareDateA,
              s.timeMachineProductMode,
              camLat,
              camLon,
              Cesium.SplitDirection.LEFT,
              s.quality,
              signal
            ),
            getOrCreateEntry(
              viewer,
              s.compareDateB,
              s.timeMachineProductMode,
              camLat,
              camLon,
              Cesium.SplitDirection.RIGHT,
              s.quality,
              signal
            ),
          ]);
          if (mySeq !== syncSeq) return;

          cancelFade();
          activePrimaryLayer = null;
          activeCompareLeftLayer = leftEntry.layer;
          activeCompareRightLayer = rightEntry.layer;

          // Strictly keep only the 2 active Compare imagery layers
          const keep = new Set([leftEntry.layer, rightEntry.layer]);
          for (const item of [...cachedFrames]) {
            if (!keep.has(item.layer)) {
              disposeFrameEntry(viewer, item);
            }
          }

          leftEntry.layer.splitDirection = Cesium.SplitDirection.LEFT;
          rightEntry.layer.splitDirection = Cesium.SplitDirection.RIGHT;
          leftEntry.layer.alpha = s.imageryOpacity;
          rightEntry.layer.alpha = s.imageryOpacity;
          leftEntry.layer.show = true;
          rightEntry.layer.show = true;
          viewer.scene.splitPosition = s.compareSplitPosition;

          s.setTimeMachineStatus({
            primaryMeta: leftEntry.meta,
            compareMeta: rightEntry.meta,
            error: null,
          });
          publishPerf(viewer);
          trackTileSettling(viewer, mySeq);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (mySeq !== syncSeq) return;
        s.setTimeMachineStatus({
          loading: false,
          remainingTiles: 0,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to load NASA GIBS historical imagery.',
        });
        publishPerf(viewer);
      }
    },

    async preloadDates(viewer, items, mode, lat, lon, quality) {
      const s = useGlobeStore.getState();
      if (quality === 'low' || !s.tabVisible || !s.timeMachineOpen || !navigator.onLine) {
        return;
      }
      const nextStepBase = playbackStepCounter;
      for (let i = 0; i < Math.min(3, items.length); i++) {
        const item = items[i]!;
        if (!useGlobeStore.getState().tabVisible || !useGlobeStore.getState().timeMachineOpen) {
          return;
        }
        try {
          const entry = await getOrCreateEntry(
            viewer,
            item.date,
            mode,
            lat,
            lon,
            Cesium.SplitDirection.NONE,
            quality,
            undefined,
            item.stepSeq ?? nextStepBase + i + 1
          );
          if (!entry.coarseReady && entry.meta.tileUrlTemplate.includes('{x}')) {
            const { x, y } = getLatLonZoomTile(lat, lon, 2);
            const warmUrl = entry.meta.tileUrlTemplate
              .replace('{z}', '2')
              .replace('{y}', String(y))
              .replace('{x}', String(x));
            await fetchAndCacheTile(warmUrl, entry.dateToken, false);
            entry.coarseReady = true;
          }
        } catch {
          // Best-effort prefetch
        }
      }
      publishPerf(viewer);
    },

    setOpacity(opacity: number) {
      if (activePrimaryLayer) activePrimaryLayer.alpha = opacity;
      if (activeCompareLeftLayer) activeCompareLeftLayer.alpha = opacity;
      if (activeCompareRightLayer) activeCompareRightLayer.alpha = opacity;
    },

    setSplitPosition(viewer: Cesium.Viewer, pos: number) {
      viewer.scene.splitPosition = Math.max(0.05, Math.min(0.95, pos));
    },

    onTileProgress(remaining: number) {
      useGlobeStore.getState().setTimeMachineStatus({ remainingTiles: remaining });
    },

    disable(viewer: Cesium.Viewer) {
      cancelFade();
      clearLoadTimeout();
      resolveAbortController?.abort();
      resolveAbortController = null;
      cancelOutdatedTiles(new Set());
      syncSeq += 1;
      playbackStepCounter = 0;
      activationStartMs = null;
      activePrimaryLayer = null;
      activeCompareLeftLayer = null;
      activeCompareRightLayer = null;
      viewer.scene.splitPosition = 0.5;
      for (const item of [...cachedFrames]) {
        disposeFrameEntry(viewer, item);
      }
      cachedFrames = [];
      lruTileCache.clear();
      useGlobeStore.getState().setTimeMachineStatus({
        loading: false,
        remainingTiles: 0,
        error: null,
      });
      publishPerf(viewer);
    },

    dispose(viewer: Cesium.Viewer) {
      this.disable(viewer);
    },
  };
}
