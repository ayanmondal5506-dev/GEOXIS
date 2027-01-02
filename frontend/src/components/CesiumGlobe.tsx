/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { useGlobeStore } from '../store/useGlobeStore';
import { geoxisApi } from '../api/geoxisClient';
import { getDeviceProfile, getMaxResolutionScale } from '../utils/deviceProfile';
import {
  createEarthquakesLayer,
  createFlightsLayer,
  createSatellitesLayer,
  createWildfiresLayer,
  getEntityMeta,
  type LiveLayerModule,
} from '../layers/liveLayers';
import {
  createTimeMachineController,
  type TimeMachineController,
} from '../layers/timeMachineLayer';
import type {
  AnnotationInput,
  CameraState,
  FlyToOptions,
  GlobeApi,
  LiveLayerId,
  QualityLevel,
} from '../types/globe';

interface CesiumGlobeProps {
  retryKey: number;
}

function createStarfieldSkybox(size = 1024): Cesium.SkyBox {
  const faces = Array.from({ length: 6 }, (_, faceIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    let seed = (faceIdx + 1) * 7919;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Tiny, sharp, 1px point-like stars with natural brightness & subtle warm/cool tints
    for (let i = 0; i < 850; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const brightness = Math.pow(rand(), 2.8);
      const alpha = 0.14 + brightness * 0.72;
      const tint = rand();
      let color = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      if (tint < 0.14) {
        color = `rgba(255, 232, 205, ${alpha.toFixed(3)})`;
      } else if (tint > 0.86) {
        color = `rgba(210, 226, 255, ${alpha.toFixed(3)})`;
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
    return canvas.toDataURL('image/png');
  });

  return new Cesium.SkyBox({
    sources: {
      positiveX: faces[0]!,
      negativeX: faces[1]!,
      positiveY: faces[2]!,
      negativeY: faces[3]!,
      positiveZ: faces[4]!,
      negativeZ: faces[5]!,
    },
  });
}

/**
 * Generates a seamless, pole-pinch-free equirectangular synoptic cloud layer
 * using 3D unit-sphere periodic value noise with domain warping.
 * Rendered as a Cesium ImageryLayer so clouds receive real sun day/night lighting
 * and have zero ellipsoid mesh chord-drop/z-fighting artifacts.
 */
function createGlobalCloudTexture(width = 1024, height = 512): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;

  // Periodic 3D hash lattice (32^3) for fast seamless noise in any direction
  const N = 32;
  const MASK = N - 1;
  const grid = new Float32Array(N * N * N);
  let seed = 20261219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }

  const hash3 = (x: number, y: number, z: number): number => {
    const ix = x & MASK;
    const iy = y & MASK;
    const iz = z & MASK;
    return grid[(iz * N + iy) * N + ix]!;
  };

  const noise3 = (x: number, y: number, z: number): number => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const tx = x - fx;
    const ty = y - fy;
    const tz = z - fz;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const sz = tz * tz * (3 - 2 * tz);

    const n000 = hash3(fx, fy, fz);
    const n100 = hash3(fx + 1, fy, fz);
    const n010 = hash3(fx, fy + 1, fz);
    const n110 = hash3(fx + 1, fy + 1, fz);
    const n001 = hash3(fx, fy, fz + 1);
    const n101 = hash3(fx + 1, fy, fz + 1);
    const n011 = hash3(fx, fy + 1, fz + 1);
    const n111 = hash3(fx + 1, fy + 1, fz + 1);

    const nx00 = n000 + sx * (n100 - n000);
    const nx10 = n010 + sx * (n110 - n010);
    const nx01 = n001 + sx * (n101 - n001);
    const nx11 = n011 + sx * (n111 - n011);

    const nxy0 = nx00 + sy * (nx10 - nx00);
    const nxy1 = nx01 + sy * (nx11 - nx01);

    return nxy0 + sz * (nxy1 - nxy0);
  };

  const fbm = (x: number, y: number, z: number): number => {
    let val = 0;
    let amp = 0.52;
    let freq = 1;
    for (let o = 0; o < 5; o++) {
      val += amp * noise3(x * freq, y * freq, z * freq);
      freq *= 2.02;
      amp *= 0.5;
    }
    return val;
  };

  for (let py = 0; py < height; py++) {
    const v = (py + 0.5) / height;
    const lat = (0.5 - v) * Math.PI; // +pi/2 (north) .. -pi/2 (south)
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const absLatDeg = Math.abs(lat) * (180 / Math.PI);

    // Climatological cloud modulation:
    // - Subtle ITCZ band near equator
    // - Clearer subtropical highs (~18°-32° N/S: Sahara, Arabia, Outback)
    // - Richer mid-latitude storm tracks (~42°-66° N/S)
    const itcz = 0.07 * Math.exp(-Math.pow((absLatDeg - 4) / 9, 2));
    const subtropicDry = -0.075 * Math.exp(-Math.pow((absLatDeg - 24) / 9, 2));
    const stormTrack = 0.08 * Math.exp(-Math.pow((absLatDeg - 52) / 14, 2));
    const latBias = itcz + subtropicDry + stormTrack;

    for (let px = 0; px < width; px++) {
      const u = (px + 0.5) / width;
      const lon = (u - 0.5) * Math.PI * 2;
      // Map pixel to 3D unit sphere so there is zero longitude seam and zero polar pinching
      const sx = cosLat * Math.cos(lon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lon);

      // Gentle zonal stretch + domain warping for natural synoptic swirls
      const wx = sx * 2.8 + 0.65 * noise3(sx * 2.2 + 5.1, sy * 3.1 + 1.3, sz * 2.2 + 3.7);
      const wy = sy * 3.6 + 0.55 * noise3(sx * 2.2 + 2.3, sy * 3.1 + 7.9, sz * 2.2 + 0.9);
      const wz = sz * 2.8 + 0.65 * noise3(sx * 2.2 + 9.4, sy * 3.1 + 4.2, sz * 2.2 + 6.1);

      const n = fbm(wx + 11.2, wy + 4.7, wz + 8.3) + latBias;
      // Crisp wispy edges with transparent clear-sky gaps
      const raw = Math.max(0, (n - 0.555) / 0.27);
      const density = Math.min(1, raw * raw * (3 - 2 * Math.min(1, raw)));
      const alpha = Math.min(235, Math.floor(density * 220));
      // Subtle shading between thin wispy grey-white and thick bright cloud tops
      const shade = Math.floor(236 + density * 19);

      const idx = (py * width + px) * 4;
      data[idx] = shade;
      data[idx + 1] = shade + Math.min(2, 255 - shade);
      data[idx + 2] = 255;
      data[idx + 3] = alpha;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

function getMoonPositionEci(date: Date): Cesium.Cartesian3 {
  const daysSinceJ2000 =
    (date.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86_400_000;
  const meanLon = ((218.316 + 13.176396 * daysSinceJ2000) * Math.PI) / 180;
  const dist = 384_400_000;
  const inc = (5.145 * Math.PI) / 180;
  return new Cesium.Cartesian3(
    dist * Math.cos(meanLon),
    dist * Math.sin(meanLon) * Math.cos(inc),
    dist * Math.sin(meanLon) * Math.sin(inc)
  );
}

export const CesiumGlobe = forwardRef<GlobeApi, CesiumGlobeProps>(
  function CesiumGlobe({ retryKey }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const hiddenCreditHostRef = useRef<HTMLDivElement | null>(null);
    const creditViewportRef = useRef<HTMLDivElement | null>(null);
    const creditContainerElRef = useRef<HTMLDivElement | null>(null);
    const viewerRef = useRef<Cesium.Viewer | null>(null);
    const nightLayerRef = useRef<Cesium.ImageryLayer | null>(null);
    const cloudLayerRef = useRef<Cesium.ImageryLayer | null>(null);
    const moonEntityRef = useRef<Cesium.Entity | null>(null);
    const gridEntitiesRef = useRef<Cesium.Entity[]>([]);
    const orbitEntitiesRef = useRef<Cesium.Entity[]>([]);
    const liveLayersRef = useRef<Record<string, LiveLayerModule>>({});
    const savedPinsSourceRef = useRef<Cesium.CustomDataSource | null>(null);
    const timeMachineRef = useRef<TimeMachineController | null>(null);
    const syncCloudAlphaRef = useRef<() => void>(() => {});

    const setReady = useGlobeStore((s) => s.setReady);
    const setError = useGlobeStore((s) => s.setError);
    const setCamera = useGlobeStore((s) => s.setCamera);
    const setFps = useGlobeStore((s) => s.setFps);
    const setUtcIso = useGlobeStore((s) => s.setUtcIso);

    useImperativeHandle(ref, () => ({
      flyTo(options: FlyToOptions) {
        const viewer = viewerRef.current;
        if (!viewer) return;
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(
            options.longitude,
            options.latitude,
            options.altitudeMeters ?? 15_000
          ),
          orientation: {
            heading: Cesium.Math.toRadians(options.headingDegrees ?? 0),
            pitch: Cesium.Math.toRadians(options.pitchDegrees ?? -45),
            roll: 0,
          },
          duration: options.durationSeconds ?? 1.8,
        });
      },
      zoomIn() {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const height = viewer.camera.positionCartographic.height;
        viewer.camera.zoomIn(Math.max(height * 0.35, 250));
      },
      zoomOut() {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const height = viewer.camera.positionCartographic.height;
        viewer.camera.zoomOut(Math.max(height * 0.45, 500));
      },
      resetNorth() {
        const viewer = viewerRef.current;
        if (!viewer) return;
        viewer.camera.flyTo({
          destination: viewer.camera.position,
          orientation: {
            heading: 0,
            pitch: viewer.camera.pitch,
            roll: 0,
          },
          duration: 0.6,
        });
      },
      tiltUp() {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const nextPitch = Math.min(
          viewer.camera.pitch + Cesium.Math.toRadians(12),
          Cesium.Math.toRadians(-5)
        );
        viewer.camera.setView({
          orientation: {
            heading: viewer.camera.heading,
            pitch: nextPitch,
            roll: 0,
          },
        });
      },
      tiltDown() {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const nextPitch = Math.max(
          viewer.camera.pitch - Cesium.Math.toRadians(12),
          Cesium.Math.toRadians(-90)
        );
        viewer.camera.setView({
          orientation: {
            heading: viewer.camera.heading,
            pitch: nextPitch,
            roll: 0,
          },
        });
      },
      toggleLayer(layerId: string, enabled: boolean) {
        const viewer = viewerRef.current;
        if (layerId === 'clouds' && cloudLayerRef.current) {
          cloudLayerRef.current.show =
            enabled && useGlobeStore.getState().quality !== 'low';
        } else if (layerId === 'atmosphere' && viewer?.scene.skyAtmosphere) {
          viewer.scene.skyAtmosphere.show = enabled;
          viewer.scene.globe.showGroundAtmosphere = enabled;
        } else if (layerId === 'nightLights' && nightLayerRef.current) {
          nightLayerRef.current.show =
            enabled && useGlobeStore.getState().quality !== 'low';
        } else if (layerId === 'moon' && moonEntityRef.current) {
          moonEntityRef.current.show = enabled;
        } else if (layerId === 'grid') {
          gridEntitiesRef.current.forEach((e) => {
            e.show = enabled;
          });
        } else if (layerId === 'orbitalPaths') {
          orbitEntitiesRef.current.forEach((e) => {
            e.show = enabled;
          });
        } else if (layerId === 'savedPlaces' && savedPinsSourceRef.current) {
          savedPinsSourceRef.current.show = enabled;
        } else if (viewer && liveLayersRef.current[layerId]) {
          if (enabled) {
            void liveLayersRef.current[layerId]!.enable(viewer);
          } else {
            liveLayersRef.current[layerId]!.disable(viewer);
          }
        }
      },
      retryLiveLayer(layerId: LiveLayerId) {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const mod = liveLayersRef.current[layerId];
        if (mod?.refresh) {
          void mod.refresh(viewer);
        } else if (mod) {
          void mod.enable(viewer);
        }
      },
      setTime(isoDate: string) {
        const viewer = viewerRef.current;
        if (!viewer) return;
        viewer.clock.currentTime = Cesium.JulianDate.fromIso8601(isoDate);
      },
      addAnnotation(annotation: AnnotationInput) {
        const viewer = viewerRef.current;
        if (!viewer) return;
        viewer.entities.add({
          id: annotation.id,
          position: Cesium.Cartesian3.fromDegrees(
            annotation.longitude,
            annotation.latitude
          ),
          point: {
            pixelSize: 8,
            color: Cesium.Color.fromCssColorString('#22C5E8'),
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 1.5,
          },
          label: {
            text: annotation.label,
            font: '12px "Space Grotesk", sans-serif',
            fillColor: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 2,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: new Cesium.Cartesian2(0, -12),
          },
          description: annotation.description,
        });
      },
      setLighting(sunLightingEnabled: boolean) {
        const viewer = viewerRef.current;
        if (!viewer) return;
        viewer.scene.globe.enableLighting = sunLightingEnabled;
        if (nightLayerRef.current) {
          nightLayerRef.current.show =
            sunLightingEnabled &&
            useGlobeStore.getState().showNightLights &&
            useGlobeStore.getState().quality !== 'low';
        }
      },
      setQuality(quality: QualityLevel) {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const { isPhone } = getDeviceProfile();
        const state = useGlobeStore.getState();
        viewer.resolutionScale = getMaxResolutionScale(quality);
        if (quality === 'low') {
          viewer.scene.globe.maximumScreenSpaceError = 3.5;
          viewer.scene.globe.preloadSiblings = false;
          if (cloudLayerRef.current) cloudLayerRef.current.show = false;
          if (nightLayerRef.current) nightLayerRef.current.show = false;
        } else if (quality === 'medium') {
          viewer.scene.globe.maximumScreenSpaceError = isPhone ? 2.5 : 2.0;
          viewer.scene.globe.preloadSiblings = !isPhone;
          if (cloudLayerRef.current) cloudLayerRef.current.show = state.showClouds;
          if (nightLayerRef.current)
            nightLayerRef.current.show = state.showNightLights && state.sunLighting;
        } else {
          viewer.scene.globe.maximumScreenSpaceError = isPhone ? 1.8 : 1.5;
          viewer.scene.globe.preloadSiblings = !isPhone;
          if (cloudLayerRef.current) cloudLayerRef.current.show = state.showClouds;
          if (nightLayerRef.current)
            nightLayerRef.current.show = state.showNightLights && state.sunLighting;
        }
        syncCloudAlphaRef.current();
      },
      setTimeMachineSplit(splitPosition: number) {
        const viewer = viewerRef.current;
        if (!viewer || !timeMachineRef.current) return;
        timeMachineRef.current.setSplitPosition(viewer, splitPosition);
      },
      setTimeMachineOpacity(opacity: number) {
        timeMachineRef.current?.setOpacity(opacity);
      },
      preloadTimeMachineBatch(items: Array<{ date: string; stepSeq?: number }>) {
        const viewer = viewerRef.current;
        if (!viewer || !timeMachineRef.current) return;
        const s = useGlobeStore.getState();
        const carto = viewer.camera.positionCartographic;
        void timeMachineRef.current.preloadDates(
          viewer,
          items,
          s.timeMachineProductMode,
          Cesium.Math.toDegrees(carto.latitude),
          Cesium.Math.toDegrees(carto.longitude),
          s.quality
        );
      },
      retryTimeMachine() {
        const viewer = viewerRef.current;
        if (!viewer || !timeMachineRef.current) return;
        void timeMachineRef.current.syncFromStore(viewer);
      },
      getCameraState(): CameraState | null {
        const viewer = viewerRef.current;
        if (!viewer) return null;
        const carto = viewer.camera.positionCartographic;
        return {
          latitude: Cesium.Math.toDegrees(carto.latitude),
          longitude: Cesium.Math.toDegrees(carto.longitude),
          altitudeMeters: carto.height,
          headingDegrees: Cesium.Math.toDegrees(viewer.camera.heading),
          pitchDegrees: Cesium.Math.toDegrees(viewer.camera.pitch),
        };
      },
      mountCredits(target: HTMLElement | null) {
        const el = creditContainerElRef.current;
        if (!el) return;
        if (target) {
          target.appendChild(el);
        } else if (hiddenCreditHostRef.current) {
          hiddenCreditHostRef.current.appendChild(el);
        }
      },
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      let disposed = false;
      setReady(false);
      setError(null);

      const creditEl = document.createElement('div');
      creditContainerElRef.current = creditEl;
      hiddenCreditHostRef.current?.appendChild(creditEl);

      const initialProfile = getDeviceProfile();
      const initialQuality = useGlobeStore.getState().quality;

      let viewer: Cesium.Viewer;
      try {
        viewer = new Cesium.Viewer(container, {
          animation: false,
          baseLayerPicker: false,
          fullscreenButton: false,
          geocoder: false,
          homeButton: false,
          infoBox: false,
          sceneModePicker: false,
          selectionIndicator: false,
          timeline: false,
          navigationHelpButton: false,
          scene3DOnly: true,
          shouldAnimate: true,
          baseLayer: false,
          msaaSamples: initialProfile.isPhone || initialQuality === 'low' ? 1 : 4,
          skyBox: createStarfieldSkybox(initialProfile.isPhone ? 512 : 1024),
          creditContainer: creditEl,
          creditViewport: creditViewportRef.current ?? undefined,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'WebGL initialization failed.';
        setError(message);
        return;
      }

      viewerRef.current = viewer;
      liveLayersRef.current = {
        earthquakes: createEarthquakesLayer(),
        satellites: createSatellitesLayer(),
        wildfires: createWildfiresLayer(),
        flights: createFlightsLayer(),
      };
      timeMachineRef.current = createTimeMachineController();
      const savedPinsSource = new Cesium.CustomDataSource('geoxis-saved-places');
      savedPinsSource.show = useGlobeStore.getState().showSavedPins;
      void viewer.dataSources.add(savedPinsSource);
      savedPinsSourceRef.current = savedPinsSource;

      const syncSavedPlacePins = () => {
        const src = savedPinsSourceRef.current;
        if (!src || disposed) return;
        const st = useGlobeStore.getState();
        src.show = st.showSavedPins;
        src.entities.removeAll();
        for (const place of st.savedPlaces) {
          const pinColor = Cesium.Color.fromCssColorString(place.color || '#22C5E8');
          src.entities.add({
            id: `saved-place:${place.id}`,
            name: place.name,
            position: Cesium.Cartesian3.fromDegrees(place.longitude, place.latitude),
            point: {
              pixelSize: 10,
              color: pinColor,
              outlineColor: Cesium.Color.WHITE,
              outlineWidth: 2,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
            label: {
              text: place.name,
              font: '11px "Space Grotesk", sans-serif',
              fillColor: Cesium.Color.WHITE,
              outlineColor: Cesium.Color.BLACK,
              outlineWidth: 2,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              pixelOffset: new Cesium.Cartesian2(0, -14),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6_000_000),
            },
          });
        }
      };
      syncSavedPlacePins();
      viewer.resolutionScale = getMaxResolutionScale(initialQuality);
      viewer.scene.globe.maximumScreenSpaceError =
        initialQuality === 'low'
          ? 3.5
          : initialQuality === 'medium'
          ? initialProfile.isPhone
            ? 2.5
            : 2.0
          : initialProfile.isPhone
          ? 1.8
          : 1.5;
      viewer.scene.globe.preloadSiblings = !initialProfile.isPhone && initialQuality !== 'low';
      viewer.scene.backgroundColor = Cesium.Color.BLACK;
      viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#061529');
      viewer.scene.highDynamicRange = false;
      viewer.scene.postProcessStages.bloom.enabled = false;
      if (viewer.scene.moon) {
        viewer.scene.moon.show = false;
      }

      // Small sharp sun disk, no oversized glare or lens flare
      viewer.scene.sun = new Cesium.Sun();
      viewer.scene.sun.glowFactor = 0.0;
      viewer.scene.sunBloom = false;

      // Realistic Sun lighting & dark night side with glowing city lights
      viewer.clock.currentTime = Cesium.JulianDate.now();
      viewer.scene.light = new Cesium.SunLight();
      viewer.scene.globe.enableLighting = useGlobeStore.getState().sunLighting;
      viewer.scene.globe.dynamicAtmosphereLighting = true;
      viewer.scene.globe.dynamicAtmosphereLightingFromSun = true;
      viewer.scene.globe.showGroundAtmosphere = useGlobeStore.getState().showAtmosphere;
      viewer.scene.globe.lightingFadeInDistance = 1_500_000;
      viewer.scene.globe.lightingFadeOutDistance = 250_000;
      viewer.scene.globe.nightFadeInDistance = 36_000_000;
      viewer.scene.globe.nightFadeOutDistance = 4_000_000;
      viewer.scene.globe.atmosphereLightIntensity = 12.0;
      viewer.scene.globe.atmosphereHueShift = 0.0;
      viewer.scene.globe.atmosphereSaturationShift = 0.08;
      viewer.scene.globe.atmosphereBrightnessShift = -0.18;
      viewer.scene.globe.depthTestAgainstTerrain = true;
      viewer.scene.globe.showWaterEffect = true;
      viewer.scene.fog.enabled = true;

      // Thin blue Rayleigh atmosphere (removes orange/red fringe on sunlit limb)
      if (viewer.scene.skyAtmosphere) {
        viewer.scene.skyAtmosphere.show = useGlobeStore.getState().showAtmosphere;
        viewer.scene.skyAtmosphere.perFragmentAtmosphere = true;
        viewer.scene.skyAtmosphere.hueShift = 0.0;
        viewer.scene.skyAtmosphere.saturationShift = 0.12;
        viewer.scene.skyAtmosphere.brightnessShift = -0.16;
        viewer.scene.skyAtmosphere.atmosphereLightIntensity = 16.0;
        viewer.scene.skyAtmosphere.atmosphereRayleighScaleHeight = 7200.0;
        viewer.scene.skyAtmosphere.atmosphereMieScaleHeight = 900.0;
        viewer.scene.skyAtmosphere.atmosphereMieCoefficient = new Cesium.Cartesian3(
          2.1e-5,
          2.1e-5,
          2.1e-5
        );
      }

      const syncCloudAlpha = () => {
        const layer = cloudLayerRef.current;
        if (!layer) return;
        const state = useGlobeStore.getState();
        if (state.timeMachineEnabled) {
          layer.alpha = 0;
          return;
        }
        const h = viewer.camera.positionCartographic.height;
        const fade = Cesium.Math.clamp((h - 350_000) / 1_500_000, 0, 1);
        layer.alpha = state.cloudOpacity * fade;
      };
      syncCloudAlphaRef.current = syncCloudAlpha;

      // React to store changes without re-rendering CesiumGlobe
      const unsubscribeStore = useGlobeStore.subscribe((state, prev) => {
        if (state.cloudOpacity !== prev.cloudOpacity || state.timeMachineEnabled !== prev.timeMachineEnabled) {
          syncCloudAlpha();
        }
        if (prev.selectedLocation !== null && state.selectedLocation === null) {
          viewer.entities.removeById('geoxis-tap-pin');
        }
        if (state.savedPlaces !== prev.savedPlaces || state.showSavedPins !== prev.showSavedPins) {
          syncSavedPlacePins();
        }
        if (state.earthquakeRange !== prev.earthquakeRange && state.showEarthquakes) {
          void liveLayersRef.current.earthquakes?.refresh?.(viewer);
        }
        if (state.satelliteGroup !== prev.satelliteGroup && state.showSatellites) {
          void liveLayersRef.current.satellites?.refresh?.(viewer);
        }
        if (state.imageryOpacity !== prev.imageryOpacity) {
          timeMachineRef.current?.setOpacity(state.imageryOpacity);
        }
        if (state.compareSplitPosition !== prev.compareSplitPosition) {
          timeMachineRef.current?.setSplitPosition(viewer, state.compareSplitPosition);
        }
        const tmChanged =
          state.timeMachineEnabled !== prev.timeMachineEnabled ||
          state.timeMachineMode !== prev.timeMachineMode ||
          state.timeMachineProductMode !== prev.timeMachineProductMode ||
          state.imageryDate !== prev.imageryDate ||
          state.compareDateA !== prev.compareDateA ||
          state.compareDateB !== prev.compareDateB ||
          (state.timeMachineEnabled && state.quality !== prev.quality);
        if (tmChanged) {
          void timeMachineRef.current?.syncFromStore(viewer);
        }
        if (state.quality !== prev.quality) {
          const { isPhone } = getDeviceProfile();
          viewer.resolutionScale = getMaxResolutionScale(state.quality);
          viewer.scene.globe.preloadSiblings = !isPhone && state.quality !== 'low';
          if (state.quality === 'low') {
            viewer.scene.globe.maximumScreenSpaceError = 3.5;
            if (cloudLayerRef.current) cloudLayerRef.current.show = false;
            if (nightLayerRef.current) nightLayerRef.current.show = false;
          } else {
            viewer.scene.globe.maximumScreenSpaceError =
              state.quality === 'medium' ? (isPhone ? 2.5 : 2.0) : isPhone ? 1.8 : 1.5;
            if (cloudLayerRef.current) cloudLayerRef.current.show = state.showClouds;
            if (nightLayerRef.current)
              nightLayerRef.current.show = state.showNightLights && state.sunLighting;
          }
          syncCloudAlpha();
        }
      });

      const onResize = () => {
        if (!disposed && viewerRef.current) {
          viewerRef.current.resolutionScale = getMaxResolutionScale(
            useGlobeStore.getState().quality
          );
        }
      };
      window.addEventListener('resize', onResize, { passive: true });

      const onOnline = () => {
        useGlobeStore.getState().setTimeMachineStatus({ offline: false });
        if (useGlobeStore.getState().timeMachineEnabled) {
          void timeMachineRef.current?.syncFromStore(viewer);
        }
      };
      const onOffline = () => {
        useGlobeStore.getState().setTimeMachineStatus({
          offline: true,
          loading: false,
          error: 'Offline: historical NASA GIBS tiles require a network connection.',
        });
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);

      // Moon with real simplified ephemeris position
      const moonEntity = viewer.entities.add({
        name: 'Moon (Ephemeris)',
        show: useGlobeStore.getState().showMoon,
        position: new Cesium.CallbackProperty(
          () => getMoonPositionEci(Cesium.JulianDate.toDate(viewer.clock.currentTime)),
          false
        ) as unknown as Cesium.PositionProperty,
        ellipsoid: {
          radii: new Cesium.Cartesian3(1_737_400, 1_737_400, 1_737_400),
          material: Cesium.Color.fromCssColorString('#D2D2D0'),
        },
      });
      moonEntityRef.current = moonEntity;

      // Hairline Lat/Lon Grid (OFF by default)
      const grids: Cesium.Entity[] = [];
      for (let lat = -60; lat <= 60; lat += 30) {
        const positions: Cesium.Cartesian3[] = [];
        for (let lon = -180; lon <= 180; lon += 5) {
          positions.push(Cesium.Cartesian3.fromDegrees(lon, lat, 8000));
        }
        grids.push(
          viewer.entities.add({
            show: false,
            polyline: {
              positions,
              width: 1,
              material: Cesium.Color.WHITE.withAlpha(0.12),
            },
          })
        );
      }
      for (let lon = -180; lon < 180; lon += 30) {
        const positions: Cesium.Cartesian3[] = [];
        for (let lat = -85; lat <= 85; lat += 5) {
          positions.push(Cesium.Cartesian3.fromDegrees(lon, lat, 8000));
        }
        grids.push(
          viewer.entities.add({
            show: false,
            polyline: {
              positions,
              width: 1,
              material: Cesium.Color.WHITE.withAlpha(0.12),
            },
          })
        );
      }
      gridEntitiesRef.current = grids;

      const issOrbitPositions: Cesium.Cartesian3[] = [];
      for (let lon = -180; lon <= 180; lon += 4) {
        const lat = 51.6 * Math.sin((lon * Math.PI) / 180);
        issOrbitPositions.push(Cesium.Cartesian3.fromDegrees(lon, lat, 420_000));
      }
      const issOrbit = viewer.entities.add({
        name: 'ISS Orbit (Illustrative)',
        show: false,
        polyline: {
          positions: issOrbitPositions,
          width: 1,
          material: new Cesium.PolylineDashMaterialProperty({
            color: Cesium.Color.fromCssColorString('#22C5E8').withAlpha(0.35),
            dashLength: 12,
          }),
        },
      });
      orbitEntitiesRef.current = [issOrbit];

      // Layer stack (bottom -> top): Base imagery -> Night city lights -> Seamless clouds
      let markedReady = false;
      let removeLoadListener: (() => void) | null = null;
      const markReady = () => {
        if (markedReady || disposed) return;
        markedReady = true;
        removeLoadListener?.();
        removeLoadListener = null;
        setReady(true);
      };
      // Safety ceiling so an unreachable backend or slow tile host never traps the user on LoadingScreen
      const maxBootTimer = window.setTimeout(markReady, 6000);

      const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          const id = window.setTimeout(() => reject(new Error(label)), ms);
          promise.then(
            (val) => {
              window.clearTimeout(id);
              resolve(val);
            },
            (err) => {
              window.clearTimeout(id);
              reject(err);
            }
          );
        });

      const addFallbackBaseImagery = async () => {
        try {
          const esriImagery = await withTimeout(
            Cesium.ArcGisMapServerImageryProvider.fromUrl(
              'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer'
            ),
            4500,
            'Esri World Imagery timeout'
          );
          if (!disposed) {
            const baseLayer = viewer.imageryLayers.addImageryProvider(esriImagery);
            baseLayer.contrast = 1.16;
            baseLayer.saturation = 1.08;
            baseLayer.gamma = 0.92;
            baseLayer.brightness = 1.02;
          }
          return;
        } catch {
          // Final offline-safe fallback bundled in cesiumStatic
        }
        const localBase = await Cesium.TileMapServiceImageryProvider.fromUrl(
          Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII')
        );
        if (!disposed) {
          viewer.imageryLayers.addImageryProvider(localBase);
        }
      };

      const initLayers = async () => {
        try {
          const [ionToken, cloudMetaResult] = await Promise.all([
            geoxisApi.getCesiumToken(),
            geoxisApi.getCloudMetadata().catch(() => null),
          ]);
          if (disposed) return;

          viewer.camera.setView({
            destination: Cesium.Cartesian3.fromDegrees(15, 22, 14_500_000),
          });

          let ionLoaded = false;
          if (ionToken.length > 0) {
            Cesium.Ion.defaultAccessToken = ionToken;
            try {
              const worldImagery = await withTimeout(
                Cesium.createWorldImageryAsync({
                  style: Cesium.IonWorldImageryStyle.AERIAL,
                }),
                5000,
                'Cesium Ion World Imagery timeout'
              );
              if (!disposed) {
                const baseLayer = viewer.imageryLayers.addImageryProvider(worldImagery);
                baseLayer.contrast = 1.12;
                baseLayer.saturation = 1.04;
                baseLayer.gamma = 0.94;
                baseLayer.brightness = 1.0;
                ionLoaded = true;
              }

              const terrain = await withTimeout(
                Cesium.createWorldTerrainAsync({
                  requestVertexNormals: true,
                  requestWaterMask: true,
                }),
                5000,
                'Cesium Ion World Terrain timeout'
              );
              if (!disposed) viewer.terrainProvider = terrain;
            } catch {
              ionLoaded = false;
            }
          }
          useGlobeStore.getState().setHasIonToken(ionLoaded);

          if (!ionLoaded && !disposed) {
            await addFallbackBaseImagery();
          }

          // Night-side city lights (ion Black Marble 3812 or free NASA GIBS Black Marble)
          if (!disposed) {
            try {
              const nightProvider =
                ionLoaded
                  ? await withTimeout(
                      Cesium.IonImageryProvider.fromAssetId(3812),
                      4500,
                      'Black Marble timeout'
                    )
                  : new Cesium.UrlTemplateImageryProvider({
                      url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg',
                      tilingScheme: new Cesium.WebMercatorTilingScheme(),
                      maximumLevel: 8,
                      credit: new Cesium.Credit('NASA EOSDIS GIBS / Black Marble'),
                    });
              if (!disposed) {
                const nightLayer = viewer.imageryLayers.addImageryProvider(nightProvider);
                nightLayer.dayAlpha = 0.0;
                nightLayer.nightAlpha = 1.0;
                nightLayer.brightness = 3.2;
                nightLayer.contrast = 1.25;
                nightLayer.gamma = 0.68;
                nightLayer.colorToAlpha = Cesium.Color.BLACK;
                nightLayer.colorToAlphaThreshold = 0.05;
                nightLayer.show =
                  useGlobeStore.getState().showNightLights &&
                  useGlobeStore.getState().sunLighting &&
                  useGlobeStore.getState().quality !== 'low';
                nightLayerRef.current = nightLayer;
              }
            } catch {
              // Optional if network or asset is unavailable
            }
          }

          // Seamless global cloud ImageryLayer from backend NOAA GFS PNG (with local procedural fallback)
          if (!disposed) {
            let cloudProvider: Cesium.SingleTileImageryProvider;
            try {
              if (!cloudMetaResult) {
                throw new Error('Cloud metadata unavailable');
              }
              if (!disposed && cloudMetaResult.updatedLabel) {
                useGlobeStore
                  .getState()
                  .setCloudMeta(cloudMetaResult.updatedLabel, cloudMetaResult.source);
              }
              cloudProvider = await withTimeout(
                Cesium.SingleTileImageryProvider.fromUrl(geoxisApi.getCloudTextureUrl(), {
                  rectangle: Cesium.Rectangle.MAX_VALUE,
                  credit: new Cesium.Credit(cloudMetaResult.source || 'NOAA GFS Cloud Cover'),
                }),
                4000,
                'Cloud texture timeout'
              );
            } catch {
              const cw = initialProfile.isPhone ? 512 : 1024;
              const ch = initialProfile.isPhone ? 256 : 512;
              const cloudDataUrl = createGlobalCloudTexture(cw, ch);
              cloudProvider = await Cesium.SingleTileImageryProvider.fromUrl(
                cloudDataUrl,
                {
                  rectangle: Cesium.Rectangle.MAX_VALUE,
                  credit: new Cesium.Credit('GEOXIS Cloud Layer (Procedural Fallback)'),
                }
              );
            }
            if (!disposed) {
              const cloudLayer = viewer.imageryLayers.addImageryProvider(cloudProvider);
              cloudLayer.dayAlpha = 1.0;
              cloudLayer.nightAlpha = 0.08;
              cloudLayer.brightness = 1.05;
              cloudLayer.show =
                useGlobeStore.getState().showClouds &&
                useGlobeStore.getState().quality !== 'low';
              cloudLayerRef.current = cloudLayer;
              syncCloudAlpha();
            }
          }

          if (!disposed) {
            syncCloudAlpha();
            // Dismiss loading screen once initial tiles finish loading (or within 4s)
            removeLoadListener = viewer.scene.globe.tileLoadProgressEvent.addEventListener(
              (remaining: number) => {
                if (remaining === 0) {
                  markReady();
                }
              }
            );
            window.setTimeout(markReady, 4000);
          }
        } catch (err) {
          if (!disposed) {
            try {
              await addFallbackBaseImagery();
              markReady();
            } catch {
              const message =
                err instanceof Error ? err.message : 'Failed to load globe imagery.';
              setError(message);
            }
          }
        } finally {
          window.clearTimeout(maxBootTimer);
        }
      };

      void initLayers();

      let lastInteraction = 0;
      let lastHudUpdate = 0;
      let downPos: { x: number; y: number; t: number } | null = null;
      const markInteracted = () => {
        lastInteraction = Date.now();
      };
      const onPointerDown = (e: PointerEvent) => {
        markInteracted();
        downPos = { x: e.clientX, y: e.clientY, t: Date.now() };
      };
      const onPointerUp = (e: PointerEvent) => {
        if (!downPos) return;
        const dx = e.clientX - downPos.x;
        const dy = e.clientY - downPos.y;
        const dt = Date.now() - downPos.t;
        downPos = null;
        if (Math.hypot(dx, dy) < 5 && dt < 300) {
          const rect = container.getBoundingClientRect();
          const screenPt = new Cesium.Cartesian2(e.clientX - rect.left, e.clientY - rect.top);
          const picked = viewer.scene.pick(screenPt) as { id?: unknown } | undefined;
          if (
            picked?.id instanceof Cesium.Entity &&
            typeof picked.id.id === 'string' &&
            picked.id.id.startsWith('saved-place:')
          ) {
            const targetId = picked.id.id.slice('saved-place:'.length);
            const found = useGlobeStore
              .getState()
              .savedPlaces.find((p) => p.id === targetId);
            if (found) {
              const store = useGlobeStore.getState();
              if (!store.previousCamera) {
                const cur = viewer.camera.positionCartographic;
                store.setPreviousCamera({
                  latitude: Cesium.Math.toDegrees(cur.latitude),
                  longitude: Cesium.Math.toDegrees(cur.longitude),
                  altitudeMeters: Math.max(1000, cur.height),
                  headingDegrees: Cesium.Math.toDegrees(viewer.camera.heading),
                  pitchDegrees: Cesium.Math.toDegrees(viewer.camera.pitch),
                });
              }
              store.setSelectedLocation({
                latitude: found.latitude,
                longitude: found.longitude,
              });
              viewer.camera.flyTo({
                destination: Cesium.Cartesian3.fromDegrees(
                  found.longitude,
                  found.latitude,
                  45_000
                ),
                duration: 1.4,
              });
              return;
            }
          }
          const meta = getEntityMeta(picked?.id);
          if (meta) {
            useGlobeStore.getState().setSelectedEntityInfo(meta);
            return;
          }

          const cartesian = viewer.camera.pickEllipsoid(
            screenPt,
            viewer.scene.globe.ellipsoid
          );
          if (cartesian) {
            const store = useGlobeStore.getState();
            store.setSelectedEntityInfo(null);
            if (!store.previousCamera) {
              const cur = viewer.camera.positionCartographic;
              store.setPreviousCamera({
                latitude: Cesium.Math.toDegrees(cur.latitude),
                longitude: Cesium.Math.toDegrees(cur.longitude),
                altitudeMeters: Math.max(1000, cur.height),
                headingDegrees: Cesium.Math.toDegrees(viewer.camera.heading),
                pitchDegrees: Cesium.Math.toDegrees(viewer.camera.pitch),
              });
            }
            const carto = Cesium.Cartographic.fromCartesian(cartesian);
            const lat = Cesium.Math.toDegrees(carto.latitude);
            const lon = Cesium.Math.toDegrees(carto.longitude);
            store.setSelectedLocation({ latitude: lat, longitude: lon });
            viewer.entities.removeById('geoxis-tap-pin');
            viewer.entities.add({
              id: 'geoxis-tap-pin',
              position: Cesium.Cartesian3.fromDegrees(lon, lat),
              point: {
                pixelSize: 10,
                color: Cesium.Color.fromCssColorString('#22C5E8'),
                outlineColor: Cesium.Color.WHITE,
                outlineWidth: 2,
              },
            });
            viewer.camera.flyTo({
              destination: Cesium.Cartesian3.fromDegrees(lon, lat, 45_000),
              duration: 1.4,
            });
          }
        }
      };
      container.addEventListener('pointerdown', onPointerDown);
      container.addEventListener('pointerup', onPointerUp);
      container.addEventListener('wheel', markInteracted, { passive: true });

      const onVisibilityChange = () => {
        if (disposed || !viewerRef.current) return;
        const visible = document.visibilityState === 'visible';
        viewerRef.current.useDefaultRenderLoop = visible;
        const s = useGlobeStore.getState();
        s.setTabVisible(visible);
        if (!visible && s.playbackPlaying) {
          s.setPlaybackPlaying(false);
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      const onTick = () => {
        if (disposed || !viewerRef.current) return;
        const now = Date.now();
        const alt = viewer.camera.positionCartographic.height;
        const s = useGlobeStore.getState();
        const hasSelection = s.selectedLocation !== null;
        if (
          !initialProfile.isPhone &&
          s.quality !== 'low' &&
          now - lastInteraction > 8000 &&
          alt > 2_000_000 &&
          !hasSelection &&
          !s.timeMachineEnabled
        ) {
          viewer.scene.camera.rotate(Cesium.Cartesian3.UNIT_Z, -0.00018);
        }
        // Throttle UTC clock string updates to ~2 Hz to avoid unnecessary UI re-renders
        if (now - lastHudUpdate > 500) {
          lastHudUpdate = now;
          setUtcIso(
            Cesium.JulianDate.toIso8601(viewer.clock.currentTime).slice(0, 19) + 'Z'
          );
        }
      };
      const removeTick = viewer.clock.onTick.addEventListener(onTick);

      let lastCamUpdate = 0;
      const updateTelemetry = (force = false) => {
        if (disposed || !viewerRef.current) return;
        const now = Date.now();
        if (!force && now - lastCamUpdate < 80) return;
        lastCamUpdate = now;
        syncCloudAlpha();
        const carto = viewer.camera.positionCartographic;
        setCamera({
          latitude: Cesium.Math.toDegrees(carto.latitude),
          longitude: Cesium.Math.toDegrees(carto.longitude),
          altitudeMeters: Math.max(0, carto.height),
          headingDegrees: Cesium.Math.toDegrees(viewer.camera.heading),
          pitchDegrees: Cesium.Math.toDegrees(viewer.camera.pitch),
        });
      };

      let frameCount = 0;
      let lastFpsSample = performance.now();
      let probeStartMs: number | null = null;
      let probeFrames = 0;
      let probeEvaluated = false;

      const removePostRender = viewer.scene.postRender.addEventListener(() => {
        if (disposed) return;
        frameCount += 1;
        const now = performance.now();
        const s = useGlobeStore.getState();

        // Short 2.5s startup FPS probe after globe becomes ready: downgrade to Low if FPS < 24
        if (!probeEvaluated && s.isReady && s.tabVisible) {
          if (probeStartMs === null) {
            probeStartMs = now;
            probeFrames = 0;
          } else {
            probeFrames += 1;
            const probeElapsed = now - probeStartMs;
            if (probeElapsed >= 2500) {
              probeEvaluated = true;
              const avgProbeFps = (probeFrames * 1000) / probeElapsed;
              if (!s.qualityUserOverride && avgProbeFps < 24 && s.quality !== 'low') {
                s.setQuality(
                  'low',
                  false,
                  `Auto: Low (${Math.round(avgProbeFps)} fps startup probe)`
                );
              }
            }
          }
        }

        if (now - lastFpsSample >= 1000) {
          const measured = Math.round((frameCount * 1000) / (now - lastFpsSample));
          setFps(measured);
          if (window.__GEOXIS_PERF__) {
            window.__GEOXIS_PERF__.fps = measured;
            window.__GEOXIS_PERF__.quality = s.quality;
            window.__GEOXIS_PERF__.qualityReason = s.qualityAutoReason;
            window.__GEOXIS_PERF__.resolutionScale = viewer.resolutionScale;
          }
          frameCount = 0;
          lastFpsSample = now;
        }
      });

      const removeChanged = viewer.camera.changed.addEventListener(() => updateTelemetry(false));
      const removeMoveEnd = viewer.camera.moveEnd.addEventListener(() => updateTelemetry(true));
      updateTelemetry(true);

      return () => {
        disposed = true;
        window.clearTimeout(maxBootTimer);
        removeLoadListener?.();
        removeLoadListener = null;
        unsubscribeStore();
        container.removeEventListener('pointerdown', onPointerDown);
        container.removeEventListener('pointerup', onPointerUp);
        container.removeEventListener('wheel', markInteracted);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        removeTick();
        removePostRender();
        removeChanged();
        removeMoveEnd();
        Object.values(liveLayersRef.current).forEach((layer) => layer.dispose(viewer));
        liveLayersRef.current = {};
        if (savedPinsSourceRef.current) {
          viewer.dataSources.remove(savedPinsSourceRef.current, true);
          savedPinsSourceRef.current = null;
        }
        timeMachineRef.current?.dispose(viewer);
        timeMachineRef.current = null;
        viewer.destroy();
        viewerRef.current = null;
        creditContainerElRef.current?.remove();
        creditContainerElRef.current = null;
      };
    }, [retryKey, setCamera, setError, setReady, setUtcIso]);

    return (
      <>
        <div
          ref={containerRef}
          className="h-full w-full"
          aria-label="GEOXIS 3D Earth Globe"
        />
        <div ref={hiddenCreditHostRef} className="hidden" aria-hidden="true" />
        <div ref={creditViewportRef} />
      </>
    );
  }
);

export default CesiumGlobe;
