/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import type { QualityLevel } from '../types/globe';

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorDeviceInfo extends Navigator {
  deviceMemory?: number;
  connection?: NetworkInformationLike;
}

export interface DeviceProfile {
  isPhone: boolean;
  isTablet: boolean;
  deviceMemoryGb: number | null;
  cores: number | null;
  saveData: boolean;
  effectiveType: string | null;
}

export function getDeviceProfile(): DeviceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isPhone: false,
      isTablet: false,
      deviceMemoryGb: null,
      cores: null,
      saveData: false,
      effectiveType: null,
    };
  }
  const nav = navigator as NavigatorDeviceInfo;
  const minDim = Math.min(window.innerWidth || 1280, window.innerHeight || 800);
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const mobileUa = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
  const tabletUa = /iPad|Tablet/i.test(navigator.userAgent);

  const isPhone = minDim < 600 && (coarsePointer || mobileUa || window.innerWidth < 640);
  const isTablet = !isPhone && (tabletUa || (coarsePointer && minDim >= 600));

  return {
    isPhone,
    isTablet,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    cores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
    saveData: Boolean(nav.connection?.saveData),
    effectiveType: nav.connection?.effectiveType ?? null,
  };
}

export function getMaxResolutionScale(quality: QualityLevel): number {
  const { isPhone } = getDeviceProfile();
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  // Cap DPR at 1.5 on phones, 2.0 on tablets & desktop
  const platformCap = isPhone ? 1.5 : 2.0;

  if (quality === 'low') {
    return Math.min(dpr, isPhone ? 0.85 : 1.0);
  }
  if (quality === 'medium') {
    return Math.min(dpr, isPhone ? 1.25 : 1.35);
  }
  return Math.min(dpr, platformCap);
}

export function detectInitialDeviceQuality(): {
  quality: QualityLevel;
  reason: string;
} {
  const profile = getDeviceProfile();
  const reasons: string[] = [];

  if (profile.saveData) reasons.push('Save-Data');
  if (profile.effectiveType === 'slow-2g' || profile.effectiveType === '2g') {
    reasons.push(profile.effectiveType);
  }
  if (profile.deviceMemoryGb !== null && profile.deviceMemoryGb <= 4) {
    reasons.push(`${profile.deviceMemoryGb}GB RAM`);
  }
  if (profile.cores !== null && profile.cores <= 4 && profile.isPhone) {
    reasons.push(`${profile.cores} cores`);
  }

  if (
    profile.saveData ||
    profile.effectiveType === 'slow-2g' ||
    profile.effectiveType === '2g' ||
    (profile.deviceMemoryGb !== null && profile.deviceMemoryGb <= 3) ||
    (profile.isPhone && profile.cores !== null && profile.cores <= 4)
  ) {
    return {
      quality: 'low',
      reason: `Auto: Low (${reasons.join(', ') || 'low-end device'})`,
    };
  }

  if (profile.isPhone || profile.isTablet || profile.effectiveType === '3g' || reasons.length > 0) {
    const label = reasons.length > 0 ? reasons.join(', ') : profile.isPhone ? 'mobile screen' : 'tablet';
    return {
      quality: 'medium',
      reason: `Auto: Medium (${label})`,
    };
  }

  return {
    quality: 'high',
    reason: 'Auto: High (desktop)',
  };
}
