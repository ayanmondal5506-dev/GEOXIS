/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Cookie, Database, Download, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { authorizedFetch, authApi, AuthApiError } from '../api/authClient';
import { Panel } from '../components/ui/Panel';
import { useAuthStore } from '../store/useAuthStore';

export function PrivacyPage() {
  const user = useAuthStore((s) => s.user);
  const [exporting, setExporting] = useState(false);
  const [exportErr, setExportErr] = useState<string | null>(null);
  const [delPassword, setDelPassword] = useState('');
  const [delConfirm, setDelConfirm] = useState('');
  const [delErr, setDelErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDownloadExport = async () => {
    setExporting(true);
    setExportErr(null);
    try {
      const res = await authorizedFetch('/api/v1/privacy/export');
      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `geoxis-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : 'Unable to export account data.');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDelErr(null);
    setDeleting(true);
    try {
      await authApi.deleteAccount(delPassword, delConfirm);
      setDelPassword('');
      setDelConfirm('');
    } catch (err) {
      setDelErr(err instanceof AuthApiError ? err.message : 'Unable to delete account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#070B12] px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/app"
            className="inline-flex items-center gap-2 rounded-xl border border-geoxis-cyan/25 bg-[#0D1520] px-3 py-2 text-xs text-slate-200 hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to GEOXIS Globe
          </Link>
          <span className="text-xs font-bold tracking-[0.22em] text-geoxis-cyan">PRIVACY &amp; DATA</span>
        </div>

        <Panel variant="card" className="glass-panel-solid space-y-6 p-6 text-xs leading-relaxed text-slate-300">
          <header className="border-b border-geoxis-cyan/15 pb-4">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-geoxis-cyan">
              <ShieldCheck className="h-4 w-4" /> GEOXIS Privacy &amp; Cookie Notice
            </div>
            <h1 className="mt-1 text-xl font-bold text-white">Your Data, Security &amp; Controls</h1>
            <p className="mt-1 text-slate-400">
              Guests can explore all 3D layers, Time Machine imagery, weather, and public shared tours without creating an account.
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-geoxis-cyan" />
              What we store when you sign in
            </h2>
            <ul className="list-disc space-y-1 pl-5 text-slate-300">
              <li>
                <strong>Account details:</strong> Email, display name, bcrypt password hash, verification status, and SHA-256 hashes of active rotating refresh tokens.
              </li>
              <li>
                <strong>Your saved geographic content:</strong> Saved places (`Point` coordinates, names, notes, folder links), folders, custom guided tours/stops, and globe annotations.
              </li>
              <li>
                <strong>AI Assistant privacy:</strong> GEOXIS stores only your daily aggregate token counter (`assistant_usage`) to enforce fair usage budgets. <strong>Chat prompts and AI responses are never saved or logged by default.</strong>
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cookie className="h-4 w-4 text-geoxis-cyan" />
              Cookies &amp; Browser Storage
            </h2>
            <p>
              GEOXIS uses a single strictly necessary <code className="text-geoxis-cyan">httpOnly</code> cookie (`geoxis_refresh`, scoped to `/api`) to rotate your session safely across page reloads without placing long-lived tokens in `localStorage`. Short-lived access tokens stay in browser memory only. No third-party advertising or analytics trackers are used.
            </p>
          </section>

          <section className="space-y-3 border-t border-geoxis-cyan/15 pt-5">
            <h2 className="text-sm font-semibold text-white">Export or Delete Your Data</h2>
            {!user ? (
              <div className="rounded-xl border border-geoxis-cyan/20 bg-black/30 p-4">
                <p>Sign in to download a complete JSON archive of your account or permanently delete your account.</p>
                <Link
                  to="/login"
                  className="mt-3 inline-flex h-9 items-center rounded-lg bg-geoxis-cyan px-4 font-semibold text-[#0D1520] hover:bg-sky-300"
                >
                  Sign in
                </Link>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-geoxis-cyan/20 bg-slate-900/60 p-4">
                  <div className="font-semibold text-white">Export my data (JSON)</div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Downloads your profile, folders, saved places, tours, annotations, and daily token counts.
                  </p>
                  {exportErr && <p className="mt-2 text-rose-300">{exportErr}</p>}
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleDownloadExport()}
                    className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-geoxis-cyan px-3.5 font-semibold text-[#0D1520] hover:bg-sky-300 disabled:opacity-50"
                  >
                    {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    Download JSON archive
                  </button>
                </div>

                <form
                  onSubmit={(e) => void handleDeleteAccount(e)}
                  className="space-y-2 rounded-xl border border-rose-500/25 bg-rose-950/20 p-4"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                    <Trash2 className="h-3.5 w-3.5" /> Delete account permanently
                  </div>
                  {delErr && <p className="text-[11px] text-rose-200">{delErr}</p>}
                  <input
                    type="password"
                    required
                    value={delPassword}
                    onChange={(e) => setDelPassword(e.target.value)}
                    placeholder="Current password"
                    className="h-8 w-full rounded-lg border border-rose-400/25 bg-black/45 px-2.5 text-white"
                  />
                  <input
                    type="text"
                    required
                    value={delConfirm}
                    onChange={(e) => setDelConfirm(e.target.value)}
                    placeholder="Type DELETE"
                    className="h-8 w-full rounded-lg border border-rose-400/25 bg-black/45 px-2.5 text-white"
                  />
                  <button
                    type="submit"
                    disabled={deleting || delConfirm.trim() !== 'DELETE'}
                    className="h-8 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-40"
                  >
                    Delete account
                  </button>
                </form>
              </div>
            )}
          </section>
        </Panel>
      </div>
    </main>
  );
}
