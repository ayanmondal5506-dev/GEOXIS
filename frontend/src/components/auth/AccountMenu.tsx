/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  MailWarning,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { authApi, authorizedFetch, AuthApiError } from '../../api/authClient';
import { useAuthStore } from '../../store/useAuthStore';
import { Panel } from '../ui/Panel';

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'GX';
}

export function AccountMenu() {
  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState<string | null>(null);

  // Change password state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  // Delete account state
  const [delPw, setDelPw] = useState('');
  const [delConfirm, setDelConfirm] = useState('');
  const [delErr, setDelErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleResendVerification = async () => {
    setResending(true);
    setResendNote(null);
    try {
      await authApi.resendVerification();
      setResendNote('Verification email sent. Check your inbox (or MailHog :8025 in dev).');
    } catch {
      setResendNote('Unable to dispatch verification email right now.');
    } finally {
      setResending(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);
    setBusy(true);
    try {
      await authApi.changePassword(curPw, newPw);
      setCurPw('');
      setNewPw('');
      setPwMsg('Password updated across your account.');
    } catch (err) {
      setPwErr(err instanceof AuthApiError ? err.message : 'Unable to update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDelErr(null);
    setBusy(true);
    try {
      await authApi.deleteAccount(delPw, delConfirm);
      setSettingsOpen(false);
      setMenuOpen(false);
    } catch (err) {
      setDelErr(err instanceof AuthApiError ? err.message : 'Account deletion failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => openAuthModal('login')}
        title="Sign in or create an account"
        aria-label="Sign in"
        className="glass-panel flex h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
      >
        <LogIn className="h-4 w-4 text-geoxis-cyan" />
        <span className="hidden sm:inline">Sign in</span>
      </button>
    );
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-expanded={menuOpen}
        aria-label={`Account menu for ${user.displayName}`}
        title={user.email}
        className="glass-panel flex h-11 items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-slate-100 transition hover:border-geoxis-cyan/60"
      >
        <span
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[11px] font-bold text-[#07111A]"
          style={{ backgroundColor: user.avatarColor || '#22C5E8' }}
        >
          {initialsFor(user.displayName)}
        </span>
        <span className="hidden max-w-[7rem] truncate md:inline">{user.displayName}</span>
      </button>

      {menuOpen && (
        <Panel
          variant="card"
          className="glass-panel-solid absolute right-0 top-[3.25rem] z-40 w-64 p-3 text-xs text-slate-200"
        >
          <div className="border-b border-geoxis-cyan/15 pb-2.5">
            <div className="truncate font-semibold text-white">{user.displayName}</div>
            <div className="truncate text-[11px] text-slate-400">{user.email}</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[10px]">
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> Email verified
                </span>
              ) : (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void handleResendVerification()}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-amber-200 hover:bg-amber-500/25"
                >
                  <MailWarning className="h-3 w-3" />
                  {resending ? 'Sending…' : 'Verify email'}
                </button>
              )}
            </div>
            {resendNote && <p className="mt-1 text-[10px] text-cyan-200">{resendNote}</p>}
          </div>

          <div className="mt-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setSettingsOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-slate-200 transition hover:bg-white/10"
            >
              <Shield className="h-3.5 w-3.5 text-geoxis-cyan" />
              Account &amp; security
            </button>
            <Link
              to="/privacy"
              onClick={() => setMenuOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-slate-200 transition hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5 text-geoxis-cyan" />
              Privacy &amp; data policy
            </Link>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void authApi.logout(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-rose-200 transition hover:bg-rose-500/15"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </Panel>
      )}

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Account security settings"
          onClick={() => setSettingsOpen(false)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <Panel variant="card" className="glass-panel-solid max-h-[85vh] overflow-y-auto p-5 text-xs text-slate-200">
              <div className="flex items-center justify-between border-b border-geoxis-cyan/20 pb-2.5">
                <h2 className="text-sm font-semibold text-white">Account &amp; Security</h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close account settings"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 space-y-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <KeyRound className="h-3.5 w-3.5 text-geoxis-cyan" />
                  Change password
                </div>
                {pwErr && <p className="rounded bg-rose-500/15 px-2.5 py-1.5 text-rose-200">{pwErr}</p>}
                {pwMsg && <p className="rounded bg-emerald-500/15 px-2.5 py-1.5 text-emerald-200">{pwMsg}</p>}
                <input
                  type="password"
                  required
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  placeholder="Current password"
                  className="h-9 w-full rounded-lg border border-geoxis-cyan/20 bg-black/45 px-3 text-white focus:border-geoxis-cyan focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="New password (8+ chars)"
                  className="h-9 w-full rounded-lg border border-geoxis-cyan/20 bg-black/45 px-3 text-white focus:border-geoxis-cyan focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-lg bg-geoxis-cyan px-3.5 font-semibold text-[#0D1520] hover:bg-sky-300 disabled:opacity-50"
                >
                  Update password
                </button>
              </form>

              <div className="mt-5 space-y-2 border-t border-geoxis-cyan/20 pt-4">
                <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <Download className="h-3.5 w-3.5 text-geoxis-cyan" />
                  Export your data (JSON)
                </div>
                <p className="text-[11px] text-slate-400">
                  Download your profile, folders, saved places, tours, annotations, and daily token counts. AI chat messages are never stored.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await authorizedFetch('/api/v1/privacy/export');
                    if (!res.ok) return;
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `geoxis-data-export-${new Date().toISOString().slice(0, 10)}.json`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-geoxis-cyan/35 bg-geoxis-cyan/10 px-3.5 font-medium text-geoxis-cyan hover:bg-geoxis-cyan/20"
                >
                  <Download className="h-3.5 w-3.5" /> Download JSON archive
                </button>
              </div>

              <form onSubmit={(e) => void handleDeleteAccount(e)} className="mt-6 space-y-2.5 border-t border-rose-500/20 pt-4">
                <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete account permanently
                </div>
                <p className="text-[11px] text-slate-400">
                  Deletes your profile, saved places, folders, tours, annotations, and usage history.
                </p>
                {delErr && <p className="rounded bg-rose-500/15 px-2.5 py-1.5 text-rose-200">{delErr}</p>}
                <input
                  type="password"
                  required
                  value={delPw}
                  onChange={(e) => setDelPw(e.target.value)}
                  placeholder="Confirm current password"
                  className="h-9 w-full rounded-lg border border-rose-400/25 bg-black/45 px-3 text-white focus:border-rose-400 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={delConfirm}
                  onChange={(e) => setDelConfirm(e.target.value)}
                  placeholder="Type DELETE to confirm"
                  className="h-9 w-full rounded-lg border border-rose-400/25 bg-black/45 px-3 text-white focus:border-rose-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || delConfirm.trim() !== 'DELETE'}
                  className="h-9 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3.5 font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-40"
                >
                  Delete account
                </button>
              </form>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
