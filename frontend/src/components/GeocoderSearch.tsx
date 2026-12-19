import { useState, type FormEvent } from 'react';
import { Search, Loader2, MapPin, X } from 'lucide-react';
import type { GeocodeResult } from '../types/globe';

interface GeocoderSearchProps {
  onSelectLocation: (result: GeocodeResult) => void;
}

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
}

export function GeocoderSearch({ onSelectLocation }: GeocoderSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setIsLoading(true);
    setError(null);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
        trimmed
      )}`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        throw new Error(`Search failed (${res.status})`);
      }
      const data = (await res.json()) as NominatimItem[];
      const mapped: GeocodeResult[] = data.map((item) => ({
        id: String(item.place_id),
        displayName: item.display_name,
        latitude: Number.parseFloat(item.lat),
        longitude: Number.parseFloat(item.lon),
        type: item.type ?? 'location',
      }));
      setResults(mapped);
      if (mapped.length === 0) {
        setError('No locations found.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Geocoder unavailable.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelect = (item: GeocodeResult) => {
    onSelectLocation(item);
    setResults([]);
    setQuery(item.displayName.split(',')[0] ?? item.displayName);
  };

  return (
    <div className="relative w-64 sm:w-72">
      <form onSubmit={handleSearch} className="glass-panel flex items-center rounded-xl px-3 py-2">
        <Search className="h-4 w-4 shrink-0 text-geoxis-cyan" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search places"
          aria-label="Search places"
          className="ml-2.5 w-full bg-transparent text-sm text-slate-100 placeholder-slate-400 focus:outline-none"
        />
        {!query && (
          <kbd className="ml-1.5 hidden shrink-0 rounded border border-geoxis-cyan/25 bg-slate-900/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
            Ctrl+K
          </kbd>
        )}
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setError(null);
            }}
            aria-label="Clear search"
            title="Clear search"
            className="ml-1 rounded p-0.5 text-slate-400 hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {isLoading && <Loader2 className="ml-2 h-4 w-4 animate-spin text-geoxis-cyan" />}
      </form>

      {error && (
        <div className="glass-panel mt-2 rounded-xl px-3 py-2 text-xs text-amber-300">
          {error}
        </div>
      )}

      {results.length > 0 && (
        <ul
          className="glass-panel mt-2 max-h-64 overflow-y-auto rounded-xl py-1"
          role="listbox"
          aria-label="Search results"
        >
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleSelect(item)}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-geoxis-cyan/15"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-geoxis-cyan" />
                <span className="line-clamp-2">{item.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
