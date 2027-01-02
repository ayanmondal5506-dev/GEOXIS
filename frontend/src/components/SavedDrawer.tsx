/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Edit3,
  FolderPlus,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { foldersApi, savedPlacesApi } from '../api/userContentClient';
import { useAuthStore } from '../store/useAuthStore';
import { useGlobeStore, type SavedPlace } from '../store/useGlobeStore';
import { Panel } from './ui/Panel';

const COLOR_SWATCHES = ['#22C5E8', '#34D399', '#F59E0B', '#F472B6', '#A78BFA', '#FB7185'];

interface SavedDrawerProps {
  open: boolean;
  onClose: () => void;
  onFlyToPlace: (place: SavedPlace) => void;
  onReload: () => Promise<void>;
}

interface UndoToastState {
  place: SavedPlace;
}

export function SavedDrawer({ open, onClose, onFlyToPlace, onReload }: SavedDrawerProps) {
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  const savedPlaces = useGlobeStore((s) => s.savedPlaces);
  const folders = useGlobeStore((s) => s.folders);
  const loading = useGlobeStore((s) => s.savedPlacesLoading);
  const error = useGlobeStore((s) => s.savedPlacesError);
  const upsertSavedPlace = useGlobeStore((s) => s.upsertSavedPlace);
  const removeSavedPlace = useGlobeStore((s) => s.removeSavedPlace);
  const setFolders = useGlobeStore((s) => s.setFolders);

  const [query, setQuery] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('ALL');

  // Folder creation
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState('#22C5E8');
  const [folderErr, setFolderErr] = useState<string | null>(null);

  // Place inline editing
  const [editingPlaceId, setEditingPlaceId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editColor, setEditColor] = useState('#22C5E8');
  const [editFolderId, setEditFolderId] = useState<string>('');
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Undo toast
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const filteredPlaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    return savedPlaces.filter((p) => {
      if (selectedFolderId === 'UNFILED' && p.folderId) return false;
      if (selectedFolderId !== 'ALL' && selectedFolderId !== 'UNFILED' && p.folderId !== selectedFolderId) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.note ? p.note.toLowerCase().includes(q) : false)
      );
    });
  }, [savedPlaces, selectedFolderId, query]);

  const folderNameMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    folders.forEach((f) => map.set(f.id, { name: f.name, color: f.color }));
    return map;
  }, [folders]);

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setFolderErr(null);
    setBusy(true);
    try {
      const created = await foldersApi.create(newFolderName.trim(), newFolderColor);
      setFolders([...folders, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewFolderName('');
      setCreatingFolder(false);
    } catch (err) {
      setFolderErr(err instanceof Error ? err.message : 'Unable to create folder.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    setActionErr(null);
    try {
      await foldersApi.remove(folderId);
      setFolders(folders.filter((f) => f.id !== folderId));
      savedPlaces.forEach((p) => {
        if (p.folderId === folderId) upsertSavedPlace({ ...p, folderId: null });
      });
      if (selectedFolderId === folderId) setSelectedFolderId('ALL');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to delete folder.');
    }
  };

  const startEditPlace = (p: SavedPlace) => {
    setEditingPlaceId(p.id);
    setEditName(p.name);
    setEditNote(p.note ?? '');
    setEditColor(p.color ?? '#22C5E8');
    setEditFolderId(p.folderId ?? '');
    setActionErr(null);
  };

  const handleSavePlaceEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPlaceId || !editName.trim()) return;
    setBusy(true);
    setActionErr(null);
    try {
      const updated = await savedPlacesApi.update(editingPlaceId, {
        name: editName.trim(),
        note: editNote,
        color: editColor,
        folderId: editFolderId || null,
        clearFolder: !editFolderId,
      });
      upsertSavedPlace(updated);
      setEditingPlaceId(null);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to update place.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePlace = async (p: SavedPlace) => {
    setActionErr(null);
    try {
      await savedPlacesApi.remove(p.id);
      removeSavedPlace(p.id);
      setUndoToast({ place: p });
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => setUndoToast(null), 6000);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Delete failed. Retry when online.');
    }
  };

  const handleUndoDelete = async () => {
    if (!undoToast) return;
    const target = undoToast.place;
    setUndoToast(null);
    try {
      const restored = await savedPlacesApi.create({
        name: target.name,
        note: target.note ?? undefined,
        latitude: target.latitude,
        longitude: target.longitude,
        folderId: target.folderId ?? null,
        color: target.color ?? '#22C5E8',
      });
      upsertSavedPlace(restored);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Undo failed.');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="custom-scrollbar fixed bottom-0 left-0 right-0 z-30 max-h-[78vh] overflow-y-auto sm:bottom-auto sm:left-auto sm:right-4 sm:top-[4.5rem] sm:max-h-[calc(100vh-5.5rem)]"
          aria-label="Saved places drawer"
        >
          <Panel variant="sheet" className="glass-panel-solid text-xs text-slate-200 sm:w-[21rem]">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-600 sm:hidden" />
            <div className="flex items-center justify-between border-b border-geoxis-cyan/15 pb-2.5">
              <div className="flex items-center gap-2 font-semibold text-slate-100">
                <Bookmark className="h-4 w-4 text-geoxis-cyan" />
                <span>Saved Places</span>
                {user && (
                  <span className="rounded-full bg-geoxis-cyan/15 px-1.5 py-0.5 text-[10px] text-geoxis-cyan">
                    {savedPlaces.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close saved places drawer"
                title="Close (Esc)"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!user ? (
              <div className="mt-4 space-y-3 rounded-xl border border-geoxis-cyan/20 bg-black/30 p-3.5 text-center">
                <p className="text-slate-300">
                  Sign in to sync saved places, colored pins, and custom folders across devices.
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal('login', 'Sign in to view and sync your saved places.')}
                  className="inline-flex h-9 items-center justify-center rounded-lg bg-geoxis-cyan px-4 text-xs font-semibold text-[#0D1520] hover:bg-sky-300"
                >
                  Sign in or register
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {/* Search + New folder trigger */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter saved places"
                      aria-label="Filter saved places"
                      className="h-9 w-full rounded-lg border border-geoxis-cyan/20 bg-black/40 pl-8 pr-2.5 text-xs text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreatingFolder((c) => !c)}
                    title="New folder"
                    aria-label="Create folder"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-geoxis-cyan/25 bg-slate-900/70 text-geoxis-cyan hover:bg-geoxis-cyan/15"
                  >
                    <FolderPlus className="h-4 w-4" />
                  </button>
                </div>

                {creatingFolder && (
                  <form onSubmit={(e) => void handleCreateFolder(e)} className="space-y-2 rounded-xl border border-geoxis-cyan/20 bg-slate-900/70 p-2.5">
                    {folderErr && <p className="text-[11px] text-rose-300">{folderErr}</p>}
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name (e.g. Volcanoes)"
                      className="h-8 w-full rounded-lg border border-geoxis-cyan/20 bg-black/45 px-2.5 text-xs text-white focus:border-geoxis-cyan focus:outline-none"
                    />
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        {COLOR_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setNewFolderColor(c)}
                            aria-label={`Select color ${c}`}
                            className={`h-4 w-4 rounded-full border ${
                              newFolderColor === c ? 'scale-110 border-white' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md bg-geoxis-cyan px-2.5 py-1 text-[11px] font-semibold text-[#0D1520] hover:bg-sky-300"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                )}

                {/* Folder filter chips */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedFolderId('ALL')}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition ${
                      selectedFolderId === 'ALL'
                        ? 'bg-geoxis-cyan text-[#0D1520]'
                        : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    All ({savedPlaces.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFolderId('UNFILED')}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition ${
                      selectedFolderId === 'UNFILED'
                        ? 'bg-geoxis-cyan text-[#0D1520]'
                        : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    Unfiled
                  </button>
                  {folders.map((f) => (
                    <span key={f.id} className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 pr-1">
                      <button
                        type="button"
                        onClick={() => setSelectedFolderId(f.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium transition ${
                          selectedFolderId === f.id ? 'bg-geoxis-cyan text-[#0D1520]' : 'text-slate-200 hover:text-white'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: selectedFolderId === f.id ? '#0D1520' : f.color }}
                        />
                        {f.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteFolder(f.id)}
                        aria-label={`Delete folder ${f.name}`}
                        className="rounded-full p-0.5 text-slate-400 hover:text-rose-300"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>

                {(error || actionErr) && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{actionErr ?? error}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void onReload()}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-geoxis-cyan/20 px-2 py-0.5 text-geoxis-cyan hover:bg-geoxis-cyan/30"
                    >
                      <RotateCcw className="h-3 w-3" /> Retry
                    </button>
                  </div>
                )}

                {loading ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-geoxis-cyan" />
                    <span>Syncing saved places...</span>
                  </div>
                ) : filteredPlaces.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-black/25 p-4 text-center text-[11px] text-slate-400">
                    No saved places yet. Tap the globe to drop a pin.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {filteredPlaces.map((p) => {
                      const folderMeta = p.folderId ? folderNameMap.get(p.folderId) : null;
                      const isEditing = editingPlaceId === p.id;
                      return (
                        <li
                          key={p.id}
                          className="rounded-xl border border-geoxis-cyan/15 bg-slate-900/55 p-2.5 transition hover:border-geoxis-cyan/35"
                        >
                          {isEditing ? (
                            <form onSubmit={(e) => void handleSavePlaceEdit(e)} className="space-y-2">
                              <input
                                type="text"
                                required
                                maxLength={255}
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                aria-label="Edit place name"
                                className="h-8 w-full rounded-lg border border-geoxis-cyan/25 bg-black/50 px-2.5 text-xs text-white focus:border-geoxis-cyan focus:outline-none"
                              />
                              <textarea
                                rows={2}
                                maxLength={2000}
                                value={editNote}
                                onChange={(e) => setEditNote(e.target.value)}
                                placeholder="Note (optional)"
                                className="w-full rounded-lg border border-geoxis-cyan/20 bg-black/50 p-2 text-xs text-white focus:border-geoxis-cyan focus:outline-none"
                              />
                              <select
                                value={editFolderId}
                                onChange={(e) => setEditFolderId(e.target.value)}
                                aria-label="Folder"
                                className="h-8 w-full rounded-lg border border-geoxis-cyan/20 bg-black/50 px-2 text-xs text-white"
                              >
                                <option value="">Unfiled</option>
                                {folders.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.name}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center justify-between pt-1">
                                <div className="flex items-center gap-1.5">
                                  {COLOR_SWATCHES.map((c) => (
                                    <button
                                      key={c}
                                      type="button"
                                      onClick={() => setEditColor(c)}
                                      className={`h-4 w-4 rounded-full border ${
                                        editColor === c ? 'scale-110 border-white' : 'border-transparent'
                                      }`}
                                      style={{ backgroundColor: c }}
                                    />
                                  ))}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingPlaceId(null)}
                                    className="rounded px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={busy}
                                    className="inline-flex items-center gap-1 rounded bg-geoxis-cyan px-2.5 py-1 text-[11px] font-semibold text-[#0D1520]"
                                  >
                                    <Check className="h-3 w-3" /> Save
                                  </button>
                                </div>
                              </div>
                            </form>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onFlyToPlace(p)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: p.color || '#22C5E8' }}
                                  />
                                  <span className="truncate font-semibold text-slate-100 hover:text-geoxis-cyan">
                                    {p.name}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-slate-400">
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-2.5 w-2.5" />
                                    {p.latitude.toFixed(3)}°, {p.longitude.toFixed(3)}°
                                  </span>
                                  {folderMeta && (
                                    <span
                                      className="rounded px-1.5 py-0.2 bg-white/5 text-[9px] text-slate-200"
                                      style={{ borderLeft: `2px solid ${folderMeta.color}` }}
                                    >
                                      {folderMeta.name}
                                    </span>
                                  )}
                                </div>
                                {p.note && (
                                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-300">{p.note}</p>
                                )}
                              </button>

                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditPlace(p)}
                                  aria-label={`Edit ${p.name}`}
                                  title="Rename / edit"
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-geoxis-cyan"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePlace(p)}
                                  aria-label={`Delete ${p.name}`}
                                  title="Delete place"
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {undoToast && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-geoxis-cyan/30 bg-[#0D1520] px-3 py-2 text-[11px] text-slate-100 shadow-lg">
                    <span className="truncate">Deleted &ldquo;{undoToast.place.name}&rdquo;</span>
                    <button
                      type="button"
                      onClick={() => void handleUndoDelete()}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-geoxis-cyan/20 px-2 py-0.5 font-semibold text-geoxis-cyan hover:bg-geoxis-cyan/30"
                    >
                      <Undo2 className="h-3 w-3" /> Undo
                    </button>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
