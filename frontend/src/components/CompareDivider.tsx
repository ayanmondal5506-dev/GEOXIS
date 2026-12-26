/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { useGlobeStore } from '../store/useGlobeStore';

export function CompareDivider() {
  const enabled = useGlobeStore((s) => s.timeMachineEnabled);
  const mode = useGlobeStore((s) => s.timeMachineMode);
  const splitPos = useGlobeStore((s) => s.compareSplitPosition);
  const compareDateA = useGlobeStore((s) => s.compareDateA);
  const compareDateB = useGlobeStore((s) => s.compareDateB);
  const primaryMeta = useGlobeStore((s) => s.timeMachinePrimaryMeta);
  const compareMeta = useGlobeStore((s) => s.timeMachineCompareMeta);
  const setSplitPos = useGlobeStore((s) => s.setCompareSplitPosition);

  const [dragging, setDragging] = useState(false);

  if (!enabled || mode !== 'compare') return null;

  const pct = Math.max(5, Math.min(95, splitPos * 100));

  const updateFromClientX = (clientX: number) => {
    const width = window.innerWidth || 1;
    const ratio = Math.max(0.05, Math.min(0.95, clientX / width));
    setSplitPos(Number(ratio.toFixed(4)));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.08 : 0.02;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplitPos(Math.max(0.05, Number((splitPos - step).toFixed(4))));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplitPos(Math.min(0.95, Number((splitPos + step).toFixed(4))));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSplitPos(0.05);
    } else if (e.key === 'End') {
      e.preventDefault();
      setSplitPos(0.95);
    }
  };

  const labelA = primaryMeta?.resolvedDate ?? compareDateA;
  const labelB = compareMeta?.resolvedDate ?? compareDateB;
  const badgeAnchorPct = Math.max(22, Math.min(78, pct));

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      aria-label="Side by side before and after comparison overlay"
    >
      {/* Left & Right Date Badges clamped inside viewport near top-center below header */}
      <div
        className="pointer-events-none absolute top-[8.25rem] flex -translate-x-full items-center gap-1.5 pr-3 sm:top-[4.5rem]"
        style={{ left: `${badgeAnchorPct}%` }}
      >
        <div className="glass-panel-solid flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-100">
          <span className="h-2 w-2 rounded-full bg-geoxis-cyan" />
          <span className="font-mono">{labelA}</span>
          {primaryMeta && (
            <span className="hidden sm:inline text-[10px] text-slate-400">
              · {primaryMeta.layerId.startsWith('BlueMarble') ? 'Blue Marble' : primaryMeta.layerId.startsWith('MODIS') ? 'MODIS' : 'VIIRS'}
            </span>
          )}
        </div>
      </div>

      <div
        className="pointer-events-none absolute top-[8.25rem] flex items-center gap-1.5 pl-3 sm:top-[4.5rem]"
        style={{ left: `${badgeAnchorPct}%` }}
      >
        <div className="glass-panel-solid flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-100">
          <span className="h-2 w-2 rounded-full bg-amber-300" />
          <span className="font-mono">{labelB}</span>
          {compareMeta && (
            <span className="hidden sm:inline text-[10px] text-slate-400">
              · {compareMeta.layerId.startsWith('BlueMarble') ? 'Blue Marble' : compareMeta.layerId.startsWith('MODIS') ? 'MODIS' : 'VIIRS'}
            </span>
          )}
        </div>
      </div>

      {/* Vertical Split Hairline + Accessible Draggable Handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Before and after swipe divider"
        aria-valuemin={5}
        aria-valuemax={95}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={`${Math.round(pct)}% before (${labelA}), ${Math.round(100 - pct)}% after (${labelB})`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{ left: `${pct}%` }}
        className="pointer-events-auto absolute bottom-0 top-0 flex w-7 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center focus:outline-none group"
        title="Drag or use Left/Right arrows to swipe between dates"
      >
        <div className="h-full w-[2px] bg-geoxis-cyan/85 shadow-[0_0_10px_rgba(34,197,232,0.6)]" />
        <div
          className={`absolute top-[42%] flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border bg-[#0D1520]/95 text-geoxis-cyan shadow-lg transition group-focus-visible:ring-2 group-focus-visible:ring-geoxis-cyan ${
            dragging ? 'scale-105 border-geoxis-cyan' : 'border-geoxis-cyan/50 hover:border-geoxis-cyan'
          }`}
        >
          <GripVertical className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}
