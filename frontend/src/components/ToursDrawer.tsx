/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Copy,
  Globe,
  GripVertical,
  Loader2,
  Play,
  Plus,
  Route,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { geoxisApi, streamAssistantChat } from '../api/geoxisClient';
import { toursApi, type TourDto, type TourStopDto } from '../api/userContentClient';
import { useAuthStore } from '../store/useAuthStore';
import { useGlobeStore } from '../store/useGlobeStore';
import type { GlobeApi, TourStop } from '../types/globe';
import { Panel } from './ui/Panel';

interface ToursDrawerProps {
  open: boolean;
  onClose: () => void;
  globeRef: React.RefObject<GlobeApi | null>;
}

interface DraftStop {
  localId: string;
  persistedId?: string;
  name: string;
  narration: string;
  latitude: number;
  longitude: number;
  cameraHeading: number;
  cameraPitch: number;
  cameraHeight: number;
}

export function ToursDrawer({ open, onClose, globeRef }: ToursDrawerProps) {
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const startTour = useGlobeStore((s) => s.startTour);

  const [tours, setTours] = useState<TourDto[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Builder draft (survives transient offline/save errors without losing stops)
  const [editingTourId, setEditingTourId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('My GEOXIS Journey');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftPublic, setDraftPublic] = useState(false);
  const [draftSlug, setDraftSlug] = useState<string | null>(null);
  const [draftStops, setDraftStops] = useState<DraftStop[]>([]);

  const [saving, setSaving] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [draftingStopId, setDraftingStopId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const loadTours = useCallback(async () => {
    if (!useAuthStore.getState().user) {
      setTours([]);
      return;
    }
    setLoadingList(true);
    setError(null);
    try {
      const list = await toursApi.list();
      setTours(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tours.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (open && user) {
      void loadTours();
    }
  }, [open, user, loadTours]);

  const selectTourForEdit = (t: TourDto) => {
    setEditingTourId(t.id);
    setDraftTitle(t.title);
    setDraftDesc(t.description ?? '');
    setDraftPublic(t.isPublic);
    setDraftSlug(t.slug);
    setDraftStops(
      t.stops.map((s: TourStopDto) => ({
        localId: s.id,
        persistedId: s.id,
        name: s.name,
        narration: s.narration,
        latitude: s.latitude,
        longitude: s.longitude,
        cameraHeading: s.cameraHeading,
        cameraPitch: s.cameraPitch,
        cameraHeight: s.cameraHeight,
      }))
    );
    setError(null);
  };

  const resetDraft = () => {
    setEditingTourId(null);
    setDraftTitle('New Guided Tour');
    setDraftDesc('');
    setDraftPublic(false);
    setDraftSlug(null);
    setDraftStops([]);
    setError(null);
  };

  const handleAddStopFromCamera = async () => {
    const cam = globeRef.current?.getCameraState();
    const lat = cam?.latitude ?? 27.9881;
    const lon = cam?.longitude ?? 86.925;
    const height = Math.max(500, Math.min(25_000_000, cam?.altitudeMeters ?? 45_000));
    const heading = ((cam?.headingDegrees ?? 0) % 360 + 360) % 360;
    const pitch = Math.max(-90, Math.min(-5, cam?.pitchDegrees ?? -45));

    let label = `Waypoint ${draftStops.length + 1} (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;
    try {
      const rev = await geoxisApi.reverseGeocode(lat, lon);
      const city =
        rev.data?.address?.city ??
        rev.data?.address?.town ??
        rev.data?.address?.country ??
        rev.data?.display_name?.split(',')[0];
      if (city) label = city;
    } catch {
      // keep fallback coordinates label
    }

    const newStop: DraftStop = {
      localId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: label,
      narration: `Exploring ${label} from ${Math.round(height / 1000)} km altitude.`,
      latitude: lat,
      longitude: lon,
      cameraHeading: heading,
      cameraPitch: pitch,
      cameraHeight: height,
    };
    setDraftStops((prev) => [...prev, newStop]);
  };

  const moveStop = (from: number, to: number) => {
    if (to < 0 || to >= draftStops.length || from === to) return;
    setDraftStops((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      if (item) copy.splice(to, 0, item);
      return copy;
    });
  };

  const handleDraftWithAi = async (stop: DraftStop) => {
    setDraftingStopId(stop.localId);
    let generated = '';
    try {
      await streamAssistantChat(
        {
          messages: [
            {
              role: 'user',
              content: `Write a concise 2-sentence travel narration for "${stop.name}" at ${stop.latitude.toFixed(2)}°, ${stop.longitude.toFixed(2)}°. Plain text only.`,
            },
          ],
          roundsUsed: 0,
        },
        {
          onTextDelta: (d) => {
            generated += d;
          },
        }
      );
      if (generated.trim()) {
        setDraftStops((prev) =>
          prev.map((s) =>
            s.localId === stop.localId ? { ...s, narration: generated.trim().slice(0, 1800) } : s
          )
        );
      }
    } catch {
      setError('AI narration unavailable right now; your manual edits remain intact.');
    } finally {
      setDraftingStopId(null);
    }
  };

  const handleSaveTour = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!user) {
      openAuthModal('login', 'Sign in to save your tour and get a shareable public link. Your draft stays here.');
      return;
    }
    if (!draftTitle.trim()) {
      setError('Tour title is required.');
      return;
    }
    if (draftStops.length === 0) {
      setError('Add at least one stop from the globe view before saving.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let currentTour: TourDto;
      if (editingTourId) {
        currentTour = await toursApi.update(editingTourId, {
          title: draftTitle.trim(),
          description: draftDesc.trim(),
          isPublic: draftPublic,
        });
        for (const existing of currentTour.stops) {
          currentTour = await toursApi.removeStop(currentTour.id, existing.id);
        }
      } else {
        currentTour = await toursApi.create({
          title: draftTitle.trim(),
          description: draftDesc.trim(),
          isPublic: draftPublic,
        });
      }

      for (const stop of draftStops) {
        currentTour = await toursApi.addStop(currentTour.id, {
          name: stop.name.trim() || 'Stop',
          narration: stop.narration.trim() || stop.name,
          latitude: stop.latitude,
          longitude: stop.longitude,
          cameraHeading: stop.cameraHeading,
          cameraPitch: stop.cameraPitch,
          cameraHeight: stop.cameraHeight,
        });
      }

      selectTourForEdit(currentTour);
      setTours((prev) => [
        currentTour,
        ...prev.filter((item) => item.id !== currentTour.id),
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} — Draft kept locally so nothing is lost.`
          : 'Save failed. Your draft is still preserved below.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async () => {
    if (!editingTourId) {
      setDraftPublic((v) => !v);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await toursApi.setPublished(editingTourId, !draftPublic);
      selectTourForEdit(updated);
      setTours((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update publish state.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTour = async (tourId: string) => {
    setError(null);
    try {
      await toursApi.remove(tourId);
      setTours((prev) => prev.filter((t) => t.id !== tourId));
      if (editingTourId === tourId) resetDraft();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete tour.');
    }
  };

  const handlePreview = () => {
    if (draftStops.length === 0) return;
    const playable: TourStop[] = draftStops.map((s) => ({
      title: s.name,
      latitude: s.latitude,
      longitude: s.longitude,
      altitudeMeters: s.cameraHeight,
      headingDegrees: s.cameraHeading,
      pitchDegrees: s.cameraPitch,
      narration: s.narration,
    }));
    startTour(draftTitle, playable);
  };

  const copyShareUrl = () => {
    if (!draftSlug) return;
    const url = `${window.location.origin}/public/tours/${draftSlug}`;
    void navigator.clipboard.writeText(url);
    setCopiedSlug(true);
    window.setTimeout(() => setCopiedSlug(false), 2000);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="custom-scrollbar fixed bottom-0 left-0 right-0 z-30 max-h-[82vh] overflow-y-auto sm:bottom-auto sm:left-auto sm:right-4 sm:top-[4.5rem] sm:max-h-[calc(100vh-5.5rem)]"
          aria-label="Tours builder and library drawer"
        >
          <Panel variant="sheet" className="glass-panel-solid text-xs text-slate-200 sm:w-[24rem]">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-600 sm:hidden" />
            <div className="flex items-center justify-between border-b border-geoxis-cyan/15 pb-2.5">
              <div className="flex items-center gap-2 font-semibold text-slate-100">
                <Route className="h-4 w-4 text-geoxis-cyan" />
                <span>Tours Builder</span>
              </div>
              <div className="flex items-center gap-1">
                {editingTourId && (
                  <button
                    type="button"
                    onClick={resetDraft}
                    className="inline-flex items-center gap-1 rounded-lg border border-geoxis-cyan/25 px-2 py-1 text-[10px] text-geoxis-cyan hover:bg-geoxis-cyan/10"
                  >
                    <Plus className="h-3 w-3" /> New
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close tours drawer"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {error && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-200">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleSaveTour()}
                  className="shrink-0 rounded bg-geoxis-cyan/20 px-2 py-0.5 text-geoxis-cyan hover:bg-geoxis-cyan/30"
                >
                  Retry
                </button>
              </div>
            )}

            <form onSubmit={(e) => void handleSaveTour(e)} className="mt-3 space-y-2.5">
              <input
                type="text"
                required
                maxLength={180}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Tour title"
                aria-label="Tour title"
                className="h-9 w-full rounded-lg border border-geoxis-cyan/25 bg-black/45 px-2.5 font-medium text-white focus:border-geoxis-cyan focus:outline-none"
              />
              <textarea
                rows={2}
                maxLength={2000}
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                placeholder="Short description (optional)"
                aria-label="Tour description"
                className="w-full rounded-lg border border-geoxis-cyan/20 bg-black/45 p-2 text-white focus:border-geoxis-cyan focus:outline-none"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleAddStopFromCamera()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-geoxis-cyan/35 bg-geoxis-cyan/10 px-3 text-[11px] font-medium text-geoxis-cyan hover:bg-geoxis-cyan/20"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Add camera stop
                </button>

                <button
                  type="button"
                  onClick={handlePreview}
                  disabled={draftStops.length === 0}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-[11px] text-slate-100 hover:bg-white/10 disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  Preview ({draftStops.length})
                </button>
              </div>

              {draftStops.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {draftStops.map((stop, idx) => (
                    <li
                      key={stop.localId}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null) moveStop(dragIndex, idx);
                        setDragIndex(null);
                      }}
                      className="space-y-1.5 rounded-xl border border-geoxis-cyan/20 bg-slate-900/60 p-2.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-500" />
                        <span className="rounded bg-geoxis-cyan/15 px-1.5 py-0.5 font-mono text-[10px] text-geoxis-cyan">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={stop.name}
                          onChange={(e) =>
                            setDraftStops((prev) =>
                              prev.map((s) =>
                                s.localId === stop.localId ? { ...s, name: e.target.value } : s
                              )
                            )
                          }
                          aria-label={`Stop ${idx + 1} name`}
                          className="h-7 min-w-0 flex-1 rounded border border-white/10 bg-black/40 px-2 text-xs text-white focus:border-geoxis-cyan focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStop(idx, idx - 1)}
                          aria-label={`Move stop ${idx + 1} up`}
                          className="rounded p-1 text-slate-400 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftStops.length - 1}
                          onClick={() => moveStop(idx, idx + 1)}
                          aria-label={`Move stop ${idx + 1} down`}
                          className="rounded p-1 text-slate-400 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftStops((prev) => prev.filter((s) => s.localId !== stop.localId))
                          }
                          aria-label={`Remove stop ${idx + 1}`}
                          className="rounded p-1 text-slate-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>

                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={stop.narration}
                        onChange={(e) =>
                          setDraftStops((prev) =>
                            prev.map((s) =>
                              s.localId === stop.localId ? { ...s, narration: e.target.value } : s
                            )
                          )
                        }
                        placeholder="Stop narration..."
                        className="w-full rounded border border-white/10 bg-black/40 p-1.5 text-[11px] text-slate-200 focus:border-geoxis-cyan focus:outline-none"
                      />

                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-mono">
                          {stop.latitude.toFixed(2)}°, {stop.longitude.toFixed(2)}° ·{' '}
                          {Math.round(stop.cameraHeight / 1000)} km
                        </span>
                        <button
                          type="button"
                          disabled={draftingStopId === stop.localId}
                          onClick={() => void handleDraftWithAi(stop)}
                          className="inline-flex items-center gap-1 rounded bg-white/5 px-2 py-0.5 text-cyan-200 hover:bg-cyan-500/15"
                        >
                          {draftingStopId === stop.localId ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-2.5 w-2.5" />
                          )}
                          AI narration
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={draftPublic}
                    onChange={() => void handleTogglePublish()}
                    className="h-4 w-4 accent-geoxis-cyan"
                  />
                  <Globe className="h-3.5 w-3.5 text-geoxis-cyan" />
                  Public share link
                </label>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-geoxis-cyan px-3.5 text-xs font-semibold text-[#0D1520] hover:bg-sky-300 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingTourId ? 'Save changes' : 'Save tour'}
                </button>
              </div>

              {draftPublic && draftSlug && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Share2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate font-mono">/public/tours/{draftSlug}</span>
                  </span>
                  <button
                    type="button"
                    onClick={copyShareUrl}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 font-semibold hover:bg-emerald-500/30"
                  >
                    {copiedSlug ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedSlug ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </form>

            {user && (
              <div className="mt-4 border-t border-geoxis-cyan/15 pt-3">
                <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                  <span>Saved Tours</span>
                  {loadingList && <Loader2 className="h-3 w-3 animate-spin" />}
                </div>
                {tours.length === 0 && !loadingList ? (
                  <p className="text-[11px] text-slate-400">
                    No saved tours yet. Capture camera stops above and click Save tour.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {tours.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/55 px-2.5 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => selectTourForEdit(t)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-medium text-slate-100 hover:text-geoxis-cyan">
                            {t.title}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t.stops.length} stops · {t.isPublic ? 'Public' : 'Private'}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startTour(
                              t.title,
                              t.stops.map((s) => ({
                                title: s.name,
                                latitude: s.latitude,
                                longitude: s.longitude,
                                altitudeMeters: s.cameraHeight,
                                headingDegrees: s.cameraHeading,
                                pitchDegrees: s.cameraPitch,
                                narration: s.narration,
                              }))
                            )
                          }
                          aria-label={`Play ${t.title}`}
                          className="rounded p-1.5 text-emerald-400 hover:bg-white/10"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTour(t.id)}
                          aria-label={`Delete ${t.title}`}
                          className="rounded p-1.5 text-slate-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Panel>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
