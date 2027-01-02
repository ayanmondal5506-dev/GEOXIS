/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, MapPin, Play, Route } from 'lucide-react';
import { toursApi, type PublicTourDto } from '../api/userContentClient';
import { Panel } from '../components/ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';

export function PublicTourPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const startTour = useGlobeStore((s) => s.startTour);

  const [tour, setTour] = useState<PublicTourDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    toursApi
      .getPublicBySlug(slug)
      .then((data) => {
        if (active) setTour(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Public tour not found.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const handlePlayOnGlobe = () => {
    if (!tour) return;
    startTour(
      tour.title,
      tour.stops.map((s) => ({
        title: s.name,
        latitude: s.latitude,
        longitude: s.longitude,
        altitudeMeters: s.cameraHeight,
        headingDegrees: s.cameraHeading,
        pitchDegrees: s.cameraPitch,
        narration: s.narration,
      }))
    );
    navigate(`/app?tourSlug=${encodeURIComponent(tour.slug)}`);
  };

  return (
    <main className="min-h-screen bg-[#070B12] px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-2xl">
        <div className="mb-5 flex items-center justify-between">
          <Link
            to="/app"
            className="inline-flex items-center gap-2 rounded-xl border border-geoxis-cyan/25 bg-[#0D1520] px-3 py-2 text-xs text-slate-200 hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Open GEOXIS Globe
          </Link>
          <span className="text-xs font-bold tracking-[0.22em] text-geoxis-cyan">GEOXIS TOUR</span>
        </div>

        <Panel variant="card" className="glass-panel-solid p-6">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-geoxis-cyan" />
              Loading shared 3D tour...
            </div>
          ) : error || !tour ? (
            <div className="py-8 text-center text-xs text-rose-200">
              <p>{error ?? 'This shared tour is private or unavailable.'}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-geoxis-cyan/15 pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
                    <Route className="h-3.5 w-3.5" /> Read-only Public Tour
                  </div>
                  <h1 className="mt-1 text-xl font-bold text-white">{tour.title}</h1>
                  {tour.description && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">{tour.description}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={tour.stops.length === 0}
                  onClick={handlePlayOnGlobe}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-geoxis-cyan px-4 text-xs font-semibold text-[#0D1520] hover:bg-sky-300 disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  Play in 3D Globe ({tour.stops.length} stops)
                </button>
              </div>

              <ol className="space-y-2.5 text-xs">
                {tour.stops.map((stop, idx) => (
                  <li
                    key={stop.id}
                    className="rounded-xl border border-geoxis-cyan/15 bg-slate-900/60 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {idx + 1}. {stop.name}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                        <MapPin className="h-3 w-3 text-geoxis-cyan" />
                        {stop.latitude.toFixed(3)}°, {stop.longitude.toFixed(3)}°
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-300">{stop.narration}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </Panel>
      </div>
    </main>
  );
}
