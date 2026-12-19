/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */

export interface SubsolarPoint {
  latitude: number;
  longitude: number;
}

/**
 * Computes the approximate subsolar point (where the Sun is directly overhead)
 * using NOAA solar declination and equation-of-time formulas (accurate to < 0.05 deg).
 */
export function getSubsolarPoint(date: Date): SubsolarPoint {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1, 0, 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86_400_000) + 1;
  const utcHours =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600;

  // Fractional year in radians
  const gamma =
    ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latitude = (decl * 180) / Math.PI;
  let longitude = 180 - utcHours * 15 - eqTime / 4;
  while (longitude > 180) longitude -= 360;
  while (longitude < -180) longitude += 360;

  return { latitude, longitude };
}
