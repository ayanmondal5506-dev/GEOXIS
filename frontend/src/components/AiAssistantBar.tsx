/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useState, type FormEvent } from 'react';
import { Sparkles, Volume2, VolumeX, Send, X } from 'lucide-react';
import { Panel } from './ui/Panel';
import { useGlobeStore } from '../store/useGlobeStore';
import type { GlobeApi } from '../types/globe';

interface AiAssistantBarProps {
  globeRef: React.RefObject<GlobeApi | null>;
  onToggleLayer: (layerId: string, enabled: boolean) => void;
}

export function AiAssistantBar({
  globeRef,
  onToggleLayer,
}: AiAssistantBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [speakEnabled, setSpeakEnabled] = useState(false);

  const speak = (text: string) => {
    if (!speakEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = prompt.trim();
    if (!q) return;
    const lower = q.toLowerCase();

    const state = useGlobeStore.getState();

    if (lower.includes('earthquake')) {
      state.setShowEarthquakes(true);
      onToggleLayer('earthquakes', true);
      const msg = 'Enabled live USGS Earthquakes layer.';
      setReply(msg);
      speak(msg);
      setPrompt('');
      return;
    }
    if (lower.includes('wildfire') || lower.includes('fire')) {
      state.setShowWildfires(true);
      onToggleLayer('wildfires', true);
      const msg = 'Enabled NASA EONET Wildfires layer.';
      setReply(msg);
      speak(msg);
      setPrompt('');
      return;
    }
    if (lower.includes('flight')) {
      state.setShowFlights(true);
      onToggleLayer('flights', true);
      const msg = 'Enabled live OpenSky Flights layer.';
      setReply(msg);
      speak(msg);
      setPrompt('');
      return;
    }

    // Fly to place via Nominatim
    const placeQuery = lower.replace(/^(fly to|go to|show|zoom to)\s+/i, '');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          placeQuery
        )}`
      );
      const data = (await res.json()) as Array<{
        display_name: string;
        lat: string;
        lon: string;
      }>;
      if (data[0]) {
        globeRef.current?.flyTo({
          latitude: Number.parseFloat(data[0].lat),
          longitude: Number.parseFloat(data[0].lon),
          altitudeMeters: 15_000,
          pitchDegrees: -45,
          durationSeconds: 2.0,
        });
        const msg = `Flying to ${data[0].display_name.split(',')[0]}.`;
        setReply(msg);
        speak(msg);
      } else {
        setReply('Could not find that location.');
      }
    } catch {
      setReply('AI assistant could not reach geocoder.');
    }
    setPrompt('');
  };

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label="Open GEOXIS AI assistant"
        title="Open AI assistant"
        className="glass-panel flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
      >
        <Sparkles className="h-4 w-4 text-geoxis-cyan" />
        <span>Ask GEOXIS</span>
      </button>
    );
  }

  return (
    <div className="flex w-[19rem] max-w-[calc(100vw-6rem)] flex-col gap-1.5 sm:w-[22rem]">
      {reply && (
        <Panel variant="pill" className="glass-panel-solid flex items-center justify-between gap-2 py-1.5 text-xs text-slate-200">
          <span className="truncate">{reply}</span>
          <button
            type="button"
            onClick={() => setReply(null)}
            aria-label="Dismiss reply"
            className="text-slate-400 hover:text-slate-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Panel>
      )}
      <form onSubmit={handleSubmit}>
        <Panel variant="pill" className="glass-panel-solid flex items-center gap-2 py-1.5">
          <Sparkles className="h-4 w-4 shrink-0 text-geoxis-cyan" />
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Fly to place or show layer..."
            aria-label="AI assistant command"
            autoFocus
            className="w-full min-w-0 bg-transparent text-xs text-slate-100 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setSpeakEnabled((s) => !s)}
            title={speakEnabled ? 'Mute narration' : 'Enable voice narration'}
            aria-label="Toggle voice narration"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-geoxis-cyan"
          >
            {speakEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-geoxis-cyan" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="submit"
            aria-label="Send command"
            title="Send command"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-geoxis-cyan text-[#0D1520] hover:bg-sky-300"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Collapse AI assistant"
            title="Collapse assistant"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Panel>
      </form>
    </div>
  );
}
