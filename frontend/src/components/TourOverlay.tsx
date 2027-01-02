/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Navigation,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Panel } from './ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import type { GlobeApi } from '../types/globe';

interface TourOverlayProps {
  globeRef: React.RefObject<GlobeApi | null>;
}

export function TourOverlay({ globeRef }: TourOverlayProps) {
  const tourActive = useGlobeStore((s) => s.tourActive);
  const tourStops = useGlobeStore((s) => s.tourStops);
  const tourIndex = useGlobeStore((s) => s.tourIndex);
  const tourPaused = useGlobeStore((s) => s.tourPaused);
  const tourMuted = useGlobeStore((s) => s.tourMuted);
  const setTourPaused = useGlobeStore((s) => s.setTourPaused);
  const setTourIndex = useGlobeStore((s) => s.setTourIndex);
  const setTourMuted = useGlobeStore((s) => s.setTourMuted);
  const stopTour = useGlobeStore((s) => s.stopTour);

  const advanceTimerRef = useRef<number | null>(null);
  const currentStop = tourActive ? tourStops[tourIndex] ?? null : null;

  useEffect(() => {
    const clearAdvanceTimer = () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };

    if (!tourActive || !currentStop) {
      clearAdvanceTimer();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    globeRef.current?.flyTo({
      latitude: currentStop.latitude,
      longitude: currentStop.longitude,
      altitudeMeters: currentStop.altitudeMeters ?? 950_000,
      headingDegrees: currentStop.headingDegrees ?? 0,
      pitchDegrees: currentStop.pitchDegrees ?? -48,
      durationSeconds: prefersReducedMotion ? 0.15 : 2.3,
    });

    if (tourPaused) {
      clearAdvanceTimer();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    const scheduleNext = (delayMs: number) => {
      clearAdvanceTimer();
      advanceTimerRef.current = window.setTimeout(() => {
        const state = useGlobeStore.getState();
        if (!state.tourActive || state.tourPaused) return;
        if (state.tourIndex + 1 < state.tourStops.length) {
          state.setTourIndex(state.tourIndex + 1);
        } else {
          state.stopTour();
        }
      }, delayMs);
    };

    const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
    if (hasSpeech && !tourMuted) {
      window.speechSynthesis.cancel();
      let settled = false;
      const utterance = new SpeechSynthesisUtterance(
        `${currentStop.title}. ${currentStop.narration}`
      );
      utterance.rate = 1.02;
      utterance.onend = () => {
        if (settled) return;
        settled = true;
        scheduleNext(1400);
      };
      utterance.onerror = () => {
        if (settled) return;
        settled = true;
        scheduleNext(6000);
      };
      window.speechSynthesis.speak(utterance);
      // Fallback guard in case speechSynthesis stalls in headless browsers
      advanceTimerRef.current = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          const state = useGlobeStore.getState();
          if (!state.tourActive || state.tourPaused) return;
          if (state.tourIndex + 1 < state.tourStops.length) {
            state.setTourIndex(state.tourIndex + 1);
          } else {
            state.stopTour();
          }
        }
      }, 20_000);
    } else {
      if (hasSpeech) window.speechSynthesis.cancel();
      const readingMs = Math.max(4500, Math.min(9500, currentStop.narration.length * 55));
      scheduleNext(readingMs);
    }

    return () => {
      clearAdvanceTimer();
      if (hasSpeech) window.speechSynthesis.cancel();
    };
  }, [currentStop, globeRef, tourActive, tourIndex, tourMuted, tourPaused]);

  if (!tourActive || !currentStop) return null;

  return (
    <div className="pointer-events-auto fixed inset-x-3 top-20 z-30 mx-auto max-w-xl sm:top-20">
      <Panel variant="card" className="p-3.5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-cyan-300">
              <span className="inline-flex items-center gap-1 font-medium">
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                Guided Tour
              </span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-200 tabular-nums">
                Stop {tourIndex + 1} / {tourStops.length}
              </span>
            </div>
            <h2 className="mt-1 truncate text-sm font-semibold text-white">
              {currentStop.title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setTourMuted(!tourMuted)}
              aria-label={tourMuted ? 'Unmute tour narration' : 'Mute tour narration'}
              title={tourMuted ? 'Unmute narration' : 'Mute narration'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/20 bg-white/5 text-slate-200 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {tourMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
            </button>
            <button
              type="button"
              onClick={() => setTourIndex(tourIndex - 1)}
              disabled={tourIndex === 0}
              aria-label="Previous tour stop"
              title="Previous stop"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/20 bg-white/5 text-slate-200 transition hover:bg-white/10 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setTourPaused(!tourPaused)}
              aria-label={tourPaused ? 'Resume tour' : 'Pause tour'}
              title={tourPaused ? 'Resume tour' : 'Pause tour'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/15 text-cyan-200 transition hover:bg-cyan-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {tourPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (tourIndex + 1 < tourStops.length) {
                  setTourIndex(tourIndex + 1);
                } else {
                  stopTour();
                }
              }}
              aria-label={tourIndex + 1 < tourStops.length ? 'Skip to next stop' : 'Finish tour'}
              title={tourIndex + 1 < tourStops.length ? 'Next stop' : 'Finish tour'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/20 bg-white/5 text-slate-200 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                stopTour();
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              aria-label="Stop tour"
              title="Stop tour"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/15 text-rose-200 transition hover:bg-rose-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <p
          className="mt-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-slate-100"
          aria-live="polite"
        >
          {currentStop.narration}
        </p>
      </Panel>
    </div>
  );
}
