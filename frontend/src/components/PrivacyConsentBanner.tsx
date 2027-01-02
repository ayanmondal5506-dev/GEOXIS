/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';
import { authApi } from '../api/authClient';
import { useAuthStore } from '../store/useAuthStore';

export function PrivacyConsentBanner() {
  const user = useAuthStore((s) => s.user);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('geoxis_consent_ack') === '1';
    } catch {
      return false;
    }
  });

  if (dismissed || (user && user.consentAcceptedAt)) {
    return null;
  }

  const handleAccept = async () => {
    try {
      sessionStorage.setItem('geoxis_consent_ack', '1');
    } catch {
      // ignore sessionStorage error
    }
    setDismissed(true);
    if (user) {
      try {
        await authApi.acceptConsent();
      } catch {
        // non-blocking acknowledgement
      }
    }
  };

  return (
    <div
      role="region"
      aria-label="Cookie and privacy notice"
      className="pointer-events-auto fixed bottom-16 left-4 z-20 hidden max-w-md items-center gap-2.5 rounded-xl border border-geoxis-cyan/25 bg-[#0D1520]/90 px-3 py-2 text-[11px] text-slate-300 shadow-lg backdrop-blur-md md:flex"
    >
      <ShieldCheck className="h-4 w-4 shrink-0 text-geoxis-cyan" />
      <p className="leading-snug">
        Essential session cookies only; AI prompts aren&apos;t stored.{' '}
        <Link to="/privacy" className="text-geoxis-cyan hover:underline">
          Privacy
        </Link>
      </p>
      <button
        type="button"
        onClick={() => void handleAccept()}
        className="shrink-0 rounded-lg bg-geoxis-cyan/20 px-2 py-1 font-semibold text-geoxis-cyan hover:bg-geoxis-cyan/30"
      >
        OK
      </button>
      <button
        type="button"
        onClick={() => void handleAccept()}
        aria-label="Dismiss privacy notice"
        className="rounded p-0.5 text-slate-400 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
