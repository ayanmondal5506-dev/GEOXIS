/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  WifiOff,
  SplitSquareHorizontal,
  Calendar,
  EyeOff,
  ArrowLeftRight,
  Share2,
  Check,
  Compass,
} from 'lucide-react';
import { Panel } from './ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import {
  TIME_MACHINE_STORIES,
  dateToTimelineIndex,
  getTimelineMaxIndex,
  getTodayUtcDate,
  shiftDateByDays,
  shiftDateByMonths,
  shiftDateByYears,
  timelineIndexToDate,
} from '../utils/timeMachine';
import type { QualityLevel, TimeMachineSpeed, TimeMachineStep, TimeMachineStory } from '../types/globe';

interface TimeMachinePanelProps {
  onRetry: () => void;
  onPreloadBatch: (items: Array<{ date: string }>) => void;
  onSelectStory: (story: TimeMachineStory) => void;
}

const SPEED_MS: Record<TimeMachineSpeed, number> = {
  slow: 1800,
  normal: 950,
  fast: 450,
};

export function TimeMachinePanel({ onRetry, onPreloadBatch, onSelectStory }: TimeMachinePanelProps) {
  const open = useGlobeStore((s) => s.timeMachineOpen);
  const enabled = useGlobeStore((s) => s.timeMachineEnabled);
  const mode = useGlobeStore((s) => s.timeMachineMode);
  const imageryDate = useGlobeStore((s) => s.imageryDate);
  const compareDateA = useGlobeStore((s) => s.compareDateA);
  const compareDateB = useGlobeStore((s) => s.compareDateB);
  const compareSplit = useGlobeStore((s) => s.compareSplitPosition);
  const imageryOpacity = useGlobeStore((s) => s.imageryOpacity);
  const playbackPlaying = useGlobeStore((s) => s.playbackPlaying);
  const playbackSpeed = useGlobeStore((s) => s.playbackSpeed);
  const playbackStep = useGlobeStore((s) => s.playbackStep);
  const activeStoryId = useGlobeStore((s) => s.activeStoryId);
  const quality = useGlobeStore((s) => s.quality);
  const qualityAutoReason = useGlobeStore((s) => s.qualityAutoReason);
  const tabVisible = useGlobeStore((s) => s.tabVisible);
  const loading = useGlobeStore((s) => s.timeMachineLoading);
  const remainingTiles = useGlobeStore((s) => s.timeMachineRemainingTiles);
  const error = useGlobeStore((s) => s.timeMachineError);
  const offline = useGlobeStore((s) => s.timeMachineOffline);
  const primaryMeta = useGlobeStore((s) => s.timeMachinePrimaryMeta);
  const compareMeta = useGlobeStore((s) => s.timeMachineCompareMeta);

  const [copiedLink, setCopiedLink] = useState(false);

  const setOpen = useGlobeStore((s) => s.setTimeMachineOpen);
  const setEnabled = useGlobeStore((s) => s.setTimeMachineEnabled);
  const setMode = useGlobeStore((s) => s.setTimeMachineMode);
  const setImageryDate = useGlobeStore((s) => s.setImageryDate);
  const setCompareDateA = useGlobeStore((s) => s.setCompareDateA);
  const setCompareDateB = useGlobeStore((s) => s.setCompareDateB);
  const setCompareSplit = useGlobeStore((s) => s.setCompareSplitPosition);
  const setImageryOpacity = useGlobeStore((s) => s.setImageryOpacity);
  const setPlaybackPlaying = useGlobeStore((s) => s.setPlaybackPlaying);
  const setPlaybackSpeed = useGlobeStore((s) => s.setPlaybackSpeed);
  const setPlaybackStep = useGlobeStore((s) => s.setPlaybackStep);
  const setActiveStoryId = useGlobeStore((s) => s.setActiveStoryId);
  const setQuality = useGlobeStore((s) => s.setQuality);

  const today = useMemo(() => getTodayUtcDate(), []);
  const maxIndex = useMemo(() => getTimelineMaxIndex(), []);
  const [sliderDraftIdx, setSliderDraftIdx] = useState<number | null>(null);
  const commitDebounceRef = useRef<number | null>(null);

  const committedIndex = useMemo(() => dateToTimelineIndex(imageryDate), [imageryDate]);
  const displayIndex = sliderDraftIdx ?? committedIndex;
  const previewDate = useMemo(() => timelineIndexToDate(displayIndex), [displayIndex]);

  const commitDate = (date: string) => {
    setActiveStoryId(null);
    if (!enabled) setEnabled(true);
    setImageryDate(date);
  };

  // Throttled slider drag commit (applies after short pause or on release)
  const handleSliderInput = (nextIdx: number) => {
    setSliderDraftIdx(nextIdx);
    if (commitDebounceRef.current !== null) {
      window.clearTimeout(commitDebounceRef.current);
    }
    commitDebounceRef.current = window.setTimeout(() => {
      commitDate(timelineIndexToDate(nextIdx));
      setSliderDraftIdx(null);
      commitDebounceRef.current = null;
    }, 250);
  };

  const handleSliderCommit = () => {
    if (commitDebounceRef.current !== null) {
      window.clearTimeout(commitDebounceRef.current);
      commitDebounceRef.current = null;
    }
    if (sliderDraftIdx !== null) {
      commitDate(timelineIndexToDate(sliderDraftIdx));
      setSliderDraftIdx(null);
    }
  };

  useEffect(() => {
    return () => {
      if (commitDebounceRef.current !== null) {
        window.clearTimeout(commitDebounceRef.current);
      }
    };
  }, []);

  // Pause playback automatically whenever panel is closed/collapsed or tab is hidden
  useEffect(() => {
    if ((!open || !tabVisible) && playbackPlaying) {
      setPlaybackPlaying(false);
    }
  }, [open, tabVisible, playbackPlaying, setPlaybackPlaying]);

  // Playback timer with next-3 frame preloading (skipped on Low quality, closed panel, or hidden tab)
  useEffect(() => {
    if (!playbackPlaying || !enabled || !open || !tabVisible || mode !== 'single') return;

    const buildNext3 = (anchor: string, stepFn: (d: string) => string) => {
      const f1 = stepFn(anchor);
      const f2 = stepFn(f1);
      const f3 = stepFn(f2);
      return [f1, f2, f3]
        .filter((d, idx, arr) => d !== anchor && arr.indexOf(d) === idx)
        .map((date) => ({ date }));
    };

    const advanceOnce = () => {
      const s = useGlobeStore.getState();
      if (!s.tabVisible || !s.timeMachineOpen) return;
      const curr = s.imageryDate;
      const stepFn =
        playbackStep === 'day'
          ? (d: string) => shiftDateByDays(d, 1)
          : (d: string) => shiftDateByMonths(d, 1);
      const next = stepFn(curr);
      if (next === curr || next >= today) {
        setImageryDate(today);
        setPlaybackPlaying(false);
        return;
      }
      setImageryDate(next);
      if (s.quality !== 'low') {
        const next3 = buildNext3(next, stepFn);
        if (next3.length > 0) onPreloadBatch(next3);
      }
    };

    if (quality !== 'low') {
      const stepFn =
        playbackStep === 'day'
          ? (d: string) => shiftDateByDays(d, 1)
          : (d: string) => shiftDateByMonths(d, 1);
      const next3 = buildNext3(imageryDate, stepFn);
      if (next3.length > 0) onPreloadBatch(next3);
    }

    const id = window.setInterval(advanceOnce, SPEED_MS[playbackSpeed]);
    return () => window.clearInterval(id);
  }, [
    enabled,
    imageryDate,
    mode,
    onPreloadBatch,
    open,
    playbackPlaying,
    playbackSpeed,
    playbackStep,
    quality,
    setImageryDate,
    setPlaybackPlaying,
    tabVisible,
    today,
  ]);

  const stepDate = (unit: TimeMachineStep, dir: -1 | 1) => {
    setPlaybackPlaying(false);
    const next =
      unit === 'day'
        ? shiftDateByDays(imageryDate, dir)
        : shiftDateByMonths(imageryDate, dir);
    commitDate(next);
  };

  if (!open) {
    return (
      <div className="pointer-events-auto flex justify-center">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            if (!enabled) setEnabled(true);
          }}
          title="Open Time Machine (T)"
          aria-label="Open Time Machine timeline"
          className={`glass-panel flex min-h-[42px] items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan ${
            enabled ? 'border-geoxis-cyan/60 text-geoxis-cyan' : 'text-slate-200'
          }`}
        >
          <History className="h-4 w-4 text-geoxis-cyan" />
          <span>Time Machine</span>
          {enabled && (
            <span className="rounded bg-geoxis-cyan/15 px-1.5 py-0.5 font-mono text-[10px] text-geoxis-cyan">
              {mode === 'compare' ? `${compareDateA} ↔ ${compareDateB}` : primaryMeta?.resolvedDate ?? imageryDate}
            </span>
          )}
          <ChevronUp className="h-3.5 w-3.5 opacity-75" />
        </button>
      </div>
    );
  }

  return (
    <section
      className="pointer-events-auto mx-auto w-full max-w-[46rem]"
      aria-label="Time Machine imagery timeline"
    >
      <Panel variant="card" className="glass-panel-solid custom-scrollbar max-h-[46vh] space-y-2 overflow-y-auto p-2.5 text-xs text-slate-200 sm:max-h-none sm:overflow-visible">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-geoxis-cyan/15 pb-1.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-geoxis-cyan" />
            <span className="font-semibold text-slate-100">Time Machine</span>
            <span className="rounded-md bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-geoxis-cyan">
              {mode === 'compare' ? 'Compare Swipe' : 'Imagery date'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Single / Compare Mode Toggle */}
            <div className="flex rounded-lg border border-geoxis-cyan/25 bg-slate-950/70 p-0.5" role="group" aria-label="Time Machine view mode">
              <button
                type="button"
                onClick={() => {
                  setMode('single');
                  if (!enabled) setEnabled(true);
                }}
                aria-pressed={mode === 'single'}
                className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium transition ${
                  mode === 'single'
                    ? 'bg-geoxis-cyan text-[#0D1520]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Single date
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaybackPlaying(false);
                  setMode('compare');
                  if (!enabled) setEnabled(true);
                }}
                aria-pressed={mode === 'compare'}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition ${
                  mode === 'compare'
                    ? 'bg-geoxis-cyan text-[#0D1520]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <SplitSquareHorizontal className="h-3 w-3" />
                <span>Compare</span>
              </button>
            </div>

            {enabled && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(window.location.href);
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  title="Copy shareable Time Machine deep link"
                  aria-label="Copy Time Machine link"
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 px-2 text-[11px] text-slate-300 hover:border-geoxis-cyan/50 hover:text-geoxis-cyan"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{copiedLink ? 'Copied' : 'Share'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaybackPlaying(false);
                    setEnabled(false);
                    setOpen(false);
                  }}
                  title="Exit Time Machine and dispose imagery layers"
                  aria-label="Exit Time Machine and free imagery layers"
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 px-2 text-[11px] text-slate-300 hover:border-geoxis-cyan/50 hover:text-geoxis-cyan"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Exit</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              title="Collapse Time Machine"
              aria-label="Collapse Time Machine panel"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Non-blocking Thin Tile Progress Bar */}
        {(loading || remainingTiles > 0) && (
          <div className="pointer-events-none space-y-1" role="status" aria-live="polite">
            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className="h-full rounded-full bg-geoxis-cyan/80 transition-all duration-150"
                style={{
                  width: remainingTiles > 0 ? `${Math.max(25, Math.min(92, 100 - remainingTiles * 4))}%` : '65%',
                }}
              />
            </div>
            <div className="text-[10px] text-geoxis-cyan">
              Streaming low-res preview first ({remainingTiles > 0 ? `${remainingTiles} tiles queued` : 'resolving'}) — globe stays interactive
            </div>
          </div>
        )}

        {/* Offline / Error State */}
        {(offline || error) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
            <span className="flex items-center gap-1.5">
              {offline ? <WifiOff className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
              <span>{error ?? 'Offline: connect to stream historical NASA GIBS tiles.'}</span>
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-geoxis-cyan/20 px-2.5 py-0.5 text-geoxis-cyan hover:bg-geoxis-cyan/30"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {/* Missing / Fallback Date Notice */}
        {enabled && (primaryMeta?.fallbackApplied || compareMeta?.fallbackApplied) && !error && (
          <div className="flex items-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-950/35 px-2.5 py-1 text-[11px] text-sky-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>
              {primaryMeta?.fallbackReason ?? compareMeta?.fallbackReason}
            </span>
          </div>
        )}

        {mode === 'single' ? (
          <>
            {/* Date Picker + Stepper + Playback Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepDate('month', -1)}
                  title="Previous month"
                  aria-label="Previous month"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/80 text-slate-200 hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepDate('day', -1)}
                  title="Previous day"
                  aria-label="Previous day"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/80 text-slate-200 hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <label className="relative flex items-center gap-1.5 rounded-lg border border-geoxis-cyan/30 bg-slate-950 px-2.5 py-1.5">
                  <Calendar className="h-3.5 w-3.5 text-geoxis-cyan" />
                  <span className="sr-only">Imagery date</span>
                  <input
                    type="date"
                    min="2004-01-01"
                    max={today}
                    value={previewDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        setPlaybackPlaying(false);
                        commitDate(e.target.value);
                      }
                    }}
                    aria-label="Select imagery date"
                    className="bg-transparent font-mono text-xs text-slate-100 outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => stepDate('day', 1)}
                  title="Next day"
                  aria-label="Next day"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/80 text-slate-200 hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepDate('month', 1)}
                  title="Next month"
                  aria-label="Next month"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/80 text-slate-200 hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>

              {/* Playback + Reset */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!enabled) setEnabled(true);
                    setPlaybackPlaying(!playbackPlaying);
                  }}
                  aria-label={playbackPlaying ? 'Pause timeline playback' : 'Play timeline animation'}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 font-medium transition ${
                    playbackPlaying
                      ? 'bg-amber-400 text-[#0D1520]'
                      : 'bg-geoxis-cyan text-[#0D1520] hover:bg-sky-300'
                  }`}
                >
                  {playbackPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{playbackPlaying ? 'Pause' : 'Play'}</span>
                </button>

                <select
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(e.target.value as TimeMachineSpeed)}
                  aria-label="Animation speed"
                  className="h-9 rounded-lg border border-geoxis-cyan/25 bg-slate-950 px-2 py-1 text-[11px] leading-normal text-slate-200"
                >
                  <option value="slow">Slow</option>
                  <option value="normal">Normal</option>
                  <option value="fast">Fast</option>
                </select>

                <select
                  value={playbackStep}
                  onChange={(e) => setPlaybackStep(e.target.value as TimeMachineStep)}
                  aria-label="Animation step size"
                  className="h-9 rounded-lg border border-geoxis-cyan/25 bg-slate-950 px-2 py-1 text-[11px] leading-normal text-slate-200"
                >
                  <option value="day">1 day/step</option>
                  <option value="month">1 mo/step</option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setPlaybackPlaying(false);
                    commitDate(today);
                  }}
                  title="Reset to today's imagery"
                  aria-label="Reset imagery date to today"
                  className="min-h-[36px] rounded-lg bg-slate-900/80 px-2.5 text-[11px] text-slate-200 hover:bg-geoxis-cyan/20 hover:text-geoxis-cyan"
                >
                  Today
                </button>
              </div>
            </div>

            {/* Timeline Scrubber Slider */}
            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={maxIndex}
                step={1}
                value={displayIndex}
                onChange={(e) => handleSliderInput(Number.parseInt(e.target.value, 10))}
                onPointerUp={handleSliderCommit}
                onTouchEnd={handleSliderCommit}
                onKeyUp={handleSliderCommit}
                onBlur={handleSliderCommit}
                aria-label="Historical imagery date slider"
                className="w-full cursor-pointer accent-geoxis-cyan"
              />
              <div className="flex justify-between font-mono text-[10px] text-slate-400">
                <span>2004 (Blue Marble Monthly)</span>
                <span>2012 (MODIS Daily)</span>
                <span>2016 (VIIRS)</span>
                <span>{today}</span>
              </div>
            </div>
          </>
        ) : (
          /* Compare Dates Selector Strip (synchronized with CompareDivider) */
          <div className="space-y-1.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              <div className="rounded-xl bg-slate-900/75 px-2.5 py-1.5">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  <span>Imagery A (Left)</span>
                  {compareDateA < '2012-01-01' && <span className="text-slate-400">Blue Marble Monthly</span>}
                </div>
                <input
                  type="date"
                  min="2004-01-01"
                  max={today}
                  value={compareDateA}
                  onChange={(e) => {
                    if (e.target.value) {
                      setActiveStoryId(null);
                      setCompareDateA(e.target.value);
                    }
                  }}
                  aria-label="Compare date A (left)"
                  className="w-full rounded-lg border border-geoxis-cyan/25 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  const a = compareDateA;
                  setCompareDateA(compareDateB);
                  setCompareDateB(a);
                }}
                title="Swap left and right dates"
                aria-label="Swap comparison dates A and B"
                className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-geoxis-cyan/25 bg-slate-900/80 text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>

              <div className="rounded-xl bg-slate-900/75 px-2.5 py-1.5">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  <span>Imagery B (Right)</span>
                  {compareDateB < '2012-01-01' && <span className="text-slate-400">Blue Marble Monthly</span>}
                </div>
                <input
                  type="date"
                  min="2004-01-01"
                  max={today}
                  value={compareDateB}
                  onChange={(e) => {
                    if (e.target.value) {
                      setActiveStoryId(null);
                      setCompareDateB(e.target.value);
                    }
                  }}
                  aria-label="Compare date B (right)"
                  className="w-full rounded-lg border border-geoxis-cyan/25 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-slate-900/50 px-2.5 py-1 text-[11px]">
              <span className="text-slate-400">Swipe</span>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number.parseFloat(e.target.value))}
                aria-label="Compare split position"
                className="flex-1 accent-geoxis-cyan"
              />
              <span className="w-9 text-right font-mono text-slate-200">{Math.round(compareSplit * 100)}%</span>
            </div>
          </div>
        )}

        {/* Quick Presets + Opacity + Source Metadata Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-geoxis-cyan/15 pt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '1 year ago', date: shiftDateByYears(today, -1) },
              { label: '5 years ago', date: shiftDateByYears(today, -5) },
              { label: 'Since 2012', date: '2012-07-15' },
              { label: 'Blue Marble 2004', date: '2004-07-01' },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setPlaybackPlaying(false);
                  if (mode === 'compare') {
                    setCompareDateA(p.date);
                  } else {
                    commitDate(p.date);
                  }
                }}
                className="min-h-[28px] rounded-lg border border-slate-700/80 bg-slate-900/75 px-2 text-[11px] text-slate-300 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <label className="flex items-center gap-1 text-slate-400" title={qualityAutoReason}>
              <span>Quality</span>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as QualityLevel, true)}
                aria-label="Time Machine render quality override"
                className="rounded-md border border-geoxis-cyan/25 bg-slate-950 px-1.5 py-0.5 text-[11px] capitalize text-slate-200"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              <span>Opacity</span>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={imageryOpacity}
                onChange={(e) => setImageryOpacity(Number.parseFloat(e.target.value))}
                aria-label="Time Machine imagery opacity"
                className="w-20 accent-geoxis-cyan"
              />
              <span className="w-8 text-right font-mono">{Math.round(imageryOpacity * 100)}%</span>
            </label>
          </div>
        </div>

        {/* Curated Stories Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-geoxis-cyan/15 pt-1.5">
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
            <Compass className="h-3 w-3" />
            Stories
          </span>
          {TIME_MACHINE_STORIES.map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => onSelectStory(story)}
              title={story.subtitle}
              aria-pressed={activeStoryId === story.id}
              className={`min-h-[28px] shrink-0 rounded-lg border px-2 text-[11px] transition ${
                activeStoryId === story.id
                  ? 'border-geoxis-cyan bg-geoxis-cyan/20 font-medium text-geoxis-cyan'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-geoxis-cyan/50 hover:text-slate-100'
              }`}
            >
              {story.title}
            </button>
          ))}
        </div>

        {/* Imagery Source Footer */}
        {primaryMeta && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
            <span>
              {mode === 'compare' && compareMeta
                ? `Left (${primaryMeta.resolvedDate}): ${primaryMeta.sourceLabel} · Right (${compareMeta.resolvedDate}): ${compareMeta.sourceLabel}`
                : `${primaryMeta.resolvedDate} · ${primaryMeta.sourceLabel}`}
            </span>
            <span className="font-mono">{primaryMeta.tileMatrixSet}</span>
          </div>
        )}
      </Panel>
    </section>
  );
}
