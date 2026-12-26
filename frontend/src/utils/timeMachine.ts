/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import type { TimeMachineStory } from '../types/globe';

export const MONTHLY_START_YEAR = 2004;
export const DAILY_START_DATE = '2012-01-01';
export const MONTHLY_MONTH_COUNT = (2012 - MONTHLY_START_YEAR) * 12; // 96 months: 2004-01 .. 2011-12

export function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function clampDate(iso: string): string {
  const today = getTodayUtcDate();
  if (iso < '2004-01-01') return '2004-01-01';
  if (iso > today) return today;
  return iso;
}

export function shiftDateByDays(iso: string, deltaDays: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return clampDate(d.toISOString().slice(0, 10));
}

export function shiftDateByMonths(iso: string, deltaMonths: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + deltaMonths);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return clampDate(d.toISOString().slice(0, 10));
}

export function shiftDateByYears(iso: string, deltaYears: number): string {
  return shiftDateByMonths(iso, deltaYears * 12);
}

function daysBetween(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  return Math.max(0, Math.round((e - s) / 86_400_000));
}

export function getTimelineMaxIndex(): number {
  return MONTHLY_MONTH_COUNT + daysBetween(DAILY_START_DATE, getTodayUtcDate());
}

/**
 * Maps YYYY-MM-DD onto a continuous slider index:
 * [0 .. 95] = Monthly Blue Marble (2004-01 .. 2011-12)
 * [96 .. max] = Daily MODIS/VIIRS (2012-01-01 .. today)
 */
export function dateToTimelineIndex(iso: string): number {
  const c = clampDate(iso);
  if (c < DAILY_START_DATE) {
    const year = Number.parseInt(c.slice(0, 4), 10);
    const month = Number.parseInt(c.slice(5, 7), 10);
    return Math.max(0, Math.min(MONTHLY_MONTH_COUNT - 1, (year - MONTHLY_START_YEAR) * 12 + (month - 1)));
  }
  return MONTHLY_MONTH_COUNT + daysBetween(DAILY_START_DATE, c);
}

export function timelineIndexToDate(index: number): string {
  const maxIdx = getTimelineMaxIndex();
  const clamped = Math.max(0, Math.min(maxIdx, Math.round(index)));
  if (clamped < MONTHLY_MONTH_COUNT) {
    const year = MONTHLY_START_YEAR + Math.floor(clamped / 12);
    const month = (clamped % 12) + 1;
    return `${year}-${String(month).padStart(2, '0')}-01`;
  }
  const offsetDays = clamped - MONTHLY_MONTH_COUNT;
  return shiftDateByDays(DAILY_START_DATE, offsetDays);
}

// Curated Time Machine stories (all verified via /api/v1/gibs/resolve + z=4 tile probes)
export const TIME_MACHINE_STORIES: TimeMachineStory[] = [
  {
    id: 'aral-sea',
    title: 'Aral Sea Shrinking',
    subtitle: '2012–2024 desiccation in Central Asia',
    latitude: 45.0,
    longitude: 59.6,
    altitudeMeters: 620_000,
    dateA: '2012-08-15',
    dateB: '2024-08-15',
    defaultMode: 'compare',
  },
  {
    id: 'amazon',
    title: 'Amazon Deforestation',
    subtitle: 'Rondonia clearing corridors (dry season)',
    latitude: -10.5,
    longitude: -63.0,
    altitudeMeters: 480_000,
    dateA: '2012-08-15',
    dateB: '2024-08-15',
    defaultMode: 'compare',
  },
  {
    id: 'great-barrier-reef',
    title: 'Great Barrier Reef',
    subtitle: 'Queensland Coral Sea shelf (2016 vs 2024)',
    latitude: -18.3,
    longitude: 147.2,
    altitudeMeters: 680_000,
    dateA: '2016-06-15',
    dateB: '2024-06-03',
    defaultMode: 'compare',
  },
  {
    id: 'arctic-sea-ice',
    title: 'Arctic Sea Ice Minimum',
    subtitle: 'September sea ice extent (2012 low vs 2024)',
    latitude: 78.5,
    longitude: 140.0,
    altitudeMeters: 2_600_000,
    dateA: '2012-09-16',
    dateB: '2024-09-15',
    defaultMode: 'compare',
  },
  {
    id: 'wildfires-aus',
    title: 'Black Summer Bushfires',
    subtitle: 'SE Australia smoke plumes (Jan 2019 vs Jan 2020)',
    latitude: -35.8,
    longitude: 150.2,
    altitudeMeters: 1_150_000,
    dateA: '2019-01-04',
    dateB: '2020-01-04',
    defaultMode: 'compare',
  },
];
