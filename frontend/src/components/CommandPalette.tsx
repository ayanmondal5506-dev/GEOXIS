import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Compass, Layers, Sun, LocateFixed, RotateCcw, MapPin } from 'lucide-react';
import { Panel } from './ui/Panel';
import type { GeocodeResult } from '../types/globe';

interface CommandAction {
  id: string;
  group: 'Actions' | 'Layers' | 'Places';
  label: string;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectPlace: (result: GeocodeResult) => void;
  onResetCamera: () => void;
  onLocateMe: () => void;
  onToggleSun: () => void;
  onToggleLayers: () => void;
  onToggleLayer: (layerId: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  onSelectPlace,
  onResetCamera,
  onLocateMe,
  onToggleSun,
  onToggleLayers,
  onToggleLayer,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [places, setPlaces] = useState<GeocodeResult[]>([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setPlaces([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  // Debounced Nominatim search when query >= 2 chars
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setPlaces([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoadingPlaces(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=4&q=${encodeURIComponent(
            trimmed
          )}`
        );
        if (res.ok) {
          const data = (await res.json()) as Array<{
            place_id: number;
            display_name: string;
            lat: string;
            lon: string;
            type?: string;
          }>;
          setPlaces(
            data.map((d) => ({
              id: String(d.place_id),
              displayName: d.display_name,
              latitude: Number.parseFloat(d.lat),
              longitude: Number.parseFloat(d.lon),
              type: d.type ?? 'place',
            }))
          );
        }
      } catch {
        // Ignore network errors in palette
      } finally {
        setLoadingPlaces(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [open, query]);

  const staticActions: CommandAction[] = useMemo(
    () => [
      { id: 'reset-cam', group: 'Actions', label: 'Reset camera to orbit', hint: 'R', run: onResetCamera },
      { id: 'locate-me', group: 'Actions', label: 'Fly to my location', run: onLocateMe },
      { id: 'toggle-sun', group: 'Actions', label: 'Toggle sun lighting', hint: 'S', run: onToggleSun },
      { id: 'toggle-layers', group: 'Actions', label: 'Open layers drawer', hint: 'L', run: onToggleLayers },
      { id: 'layer-clouds', group: 'Layers', label: 'Toggle Clouds layer', run: () => onToggleLayer('clouds') },
      { id: 'layer-night', group: 'Layers', label: 'Toggle City lights layer', run: () => onToggleLayer('nightLights') },
      { id: 'layer-quakes', group: 'Layers', label: 'Toggle Earthquakes layer (USGS)', run: () => onToggleLayer('earthquakes') },
      { id: 'layer-fires', group: 'Layers', label: 'Toggle Wildfires layer (NASA EONET)', run: () => onToggleLayer('wildfires') },
      { id: 'layer-flights', group: 'Layers', label: 'Toggle Flights layer (OpenSky)', run: () => onToggleLayer('flights') },
      { id: 'layer-moon', group: 'Layers', label: 'Toggle Moon', run: () => onToggleLayer('moon') },
      { id: 'layer-sats', group: 'Layers', label: 'Toggle Satellites (ISS)', run: () => onToggleLayer('satellites') },
      { id: 'layer-grid', group: 'Layers', label: 'Toggle Holographic Grid', run: () => onToggleLayer('grid') },
    ],
    [onLocateMe, onResetCamera, onToggleLayer, onToggleLayers, onToggleSun]
  );

  const items: CommandAction[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? staticActions.filter((a) => a.label.toLowerCase().includes(q))
      : staticActions;
    const placeItems: CommandAction[] = places.map((p) => ({
      id: `place-${p.id}`,
      group: 'Places',
      label: p.displayName,
      run: () => onSelectPlace(p),
    }));
    return [...placeItems, ...filtered];
  }, [places, query, staticActions, onSelectPlace]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].run();
      onClose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const iconFor = (action: CommandAction) => {
    if (action.group === 'Places') return <MapPin className="h-4 w-4 text-geoxis-cyan" />;
    if (action.group === 'Layers') return <Layers className="h-4 w-4 text-geoxis-cyan" />;
    if (action.id === 'toggle-sun') return <Sun className="h-4 w-4 text-amber-300" />;
    if (action.id === 'locate-me') return <LocateFixed className="h-4 w-4 text-geoxis-cyan" />;
    if (action.id === 'reset-cam') return <RotateCcw className="h-4 w-4 text-geoxis-cyan" />;
    return <Compass className="h-4 w-4 text-geoxis-cyan" />;
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-20"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-full max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <Panel variant="card" className="glass-panel-solid overflow-hidden p-0">
              <div className="flex items-center border-b border-geoxis-cyan/20 px-4 py-3">
                <Search className="h-4 w-4 shrink-0 text-geoxis-cyan" />
                <input
                  ref={inputRef}
                  type="text"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="command-palette-list"
                  aria-label="Search places, layers, or actions"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Search places, layers, or actions..."
                  className="ml-3 w-full bg-transparent text-sm text-slate-100 placeholder-slate-400 focus:outline-none"
                />
                <kbd className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  Esc
                </kbd>
              </div>

              <ul
                id="command-palette-list"
                role="listbox"
                className="max-h-80 overflow-y-auto py-2"
              >
                {loadingPlaces && (
                  <li className="px-4 py-2 text-xs text-slate-400">Searching places...</li>
                )}
                {!loadingPlaces && items.length === 0 && (
                  <li className="px-4 py-6 text-center text-xs text-slate-400">
                    No matching places, layers, or actions.
                  </li>
                )}
                {items.map((item, idx) => (
                  <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                    <button
                      type="button"
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between px-4 py-2 text-left text-xs transition ${
                        idx === activeIndex
                          ? 'bg-geoxis-cyan/20 text-slate-100'
                          : 'text-slate-300 hover:bg-slate-900/60'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        {iconFor(item)}
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.hint && (
                        <kbd className="ml-2 shrink-0 rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                          {item.hint}
                        </kbd>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
