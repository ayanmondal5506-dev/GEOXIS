/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Globe2, Layers, Sparkles, Compass, MapPin, ShieldCheck, ArrowRight } from 'lucide-react';

export function LandingPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Preserve root deep links (?lat=...&lon=... or ?tm=1) by forwarding to /app without eager-loading Cesium on /
  useEffect(() => {
    if ((searchParams.has('lat') && searchParams.has('lon')) || searchParams.get('tm') === '1') {
      navigate(`/app?${searchParams.toString()}`, { replace: true });
    }
  }, [navigate, searchParams]);

  return (
    <div className="h-screen overflow-y-auto bg-[#070B12] text-slate-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <img src="/geoxis-logo.svg" alt="GEOXIS logo" className="h-9 w-9" />
          <span className="text-base font-bold tracking-[0.26em] text-slate-100">
            GEOXIS
          </span>
        </div>
        <Link
          to="/app"
          className="inline-flex items-center gap-2 rounded-xl bg-geoxis-cyan px-4 py-2 text-xs font-semibold text-[#0D1520] transition hover:bg-sky-300"
        >
          <span>Launch Explorer</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20 pt-10">
        <section className="rounded-3xl border border-geoxis-cyan/20 bg-gradient-to-b from-[#0D1520] to-[#070B12] p-8 sm:p-14">
          <p className="inline-flex items-center gap-2 rounded-full border border-geoxis-cyan/30 bg-geoxis-cyan/10 px-3 py-1 text-[11px] font-medium text-geoxis-cyan">
            Real-time 3D Earth Explorer
          </p>
          <h1 className="mt-5 max-w-3xl text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Explore Earth in real-time sunlight, weather, and live global telemetry.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            GEOXIS (Geo + Axis) combines a physically inspired 3D CesiumJS globe, real sun-driven
            day/night terminators, seamless cloud cover, tap-to-open local 2D OpenStreetMap panels,
            and live USGS, NASA EONET, and OpenSky feeds.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              to="/app"
              className="inline-flex items-center gap-2 rounded-xl bg-geoxis-cyan px-6 py-3 text-sm font-semibold text-[#0D1520] transition hover:bg-sky-300"
            >
              <Globe2 className="h-4 w-4" />
              <span>Open 3D Globe</span>
            </Link>
            <a
              href="#features"
              className="inline-flex items-center gap-2 rounded-xl border border-geoxis-cyan/30 px-5 py-3 text-sm font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
            >
              Explore Features
            </a>
          </div>
        </section>

        <section id="features" className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: <Compass className="h-5 w-5 text-geoxis-cyan" />,
              title: 'True Day/Night & Atmosphere',
              desc: 'Real UTC subsolar lighting, Rayleigh horizon limb, pitch-black starfield, and Black Marble night city lights.',
            },
            {
              icon: <MapPin className="h-5 w-5 text-geoxis-cyan" />,
              title: 'Tap-to-Open Local Map',
              desc: 'Tap anywhere on Earth to inspect a 2D MapLibre OpenStreetMap view, reverse-geocoded place name, and live Open-Meteo weather.',
            },
            {
              icon: <Layers className="h-5 w-5 text-geoxis-cyan" />,
              title: 'Modular Live Data Layers',
              desc: 'Toggle USGS Earthquakes, NASA EONET Wildfires, OpenSky Flights, clouds, and adaptive Low/Medium/High quality presets.',
            },
            {
              icon: <Sparkles className="h-5 w-5 text-geoxis-cyan" />,
              title: 'Command Palette & AI Bar',
              desc: 'Navigate via Ctrl+K fuzzy search, keyboard shortcuts, natural-language flight commands, and Web Speech narration.',
            },
            {
              icon: <ShieldCheck className="h-5 w-5 text-geoxis-cyan" />,
              title: 'Open & Licensed Data',
              desc: 'Built strictly with legal open/licensed feeds from Cesium ion, NASA, NOAA, OpenStreetMap, USGS, and Open-Meteo.',
            },
            {
              icon: <Globe2 className="h-5 w-5 text-geoxis-cyan" />,
              title: 'Spring Boot 3 + PostGIS Backend',
              desc: 'JWT auth, Redis caching, rate limiting, WebSocket collaboration rooms, and Claude tool-calling endpoints.',
            },
          ].map((f) => (
            <article
              key={f.title}
              className="rounded-2xl border border-geoxis-cyan/15 bg-[#0D1520]/80 p-5"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-geoxis-cyan/10">
                {f.icon}
              </div>
              <h2 className="mt-4 text-sm font-semibold text-white">{f.title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{f.desc}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="border-t border-geoxis-cyan/15 bg-[#05080E] px-6 py-8 text-xs text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-4">
            <p>© 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.</p>
            <Link to="/privacy" className="text-geoxis-cyan hover:underline">
              Privacy &amp; Data Export
            </Link>
          </div>
          <p className="text-[11px] text-slate-500">
            Data &amp; Imagery Attributions: Cesium ion · NASA EOSDIS GIBS / Black Marble · NOAA GFS · OpenStreetMap contributors · USGS · Open-Meteo · OpenSky Network
          </p>
        </div>
      </footer>
    </div>
  );
}
