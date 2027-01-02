/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { KeyRound, Loader2, Lock, Mail, User, X } from 'lucide-react';
import { authApi, AuthApiError } from '../../api/authClient';
import { useAuthStore } from '../../store/useAuthStore';
import { Panel } from '../ui/Panel';

export function AuthModal() {
  const open = useAuthStore((s) => s.authModalOpen);
  const view = useAuthStore((s) => s.authModalView);
  const prompt = useAuthStore((s) => s.authModalPrompt);
  const googleOAuthEnabled = useAuthStore((s) => s.googleOAuthEnabled);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const closeAuthModal = useAuthStore((s) => s.closeAuthModal);

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError(null);
    setInfo(null);
  }, [view, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeAuthModal]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (view === 'login') {
        await authApi.login(email, password);
        closeAuthModal();
      } else if (view === 'register') {
        await authApi.register(email, displayName, password);
        closeAuthModal();
      } else {
        await authApi.forgotPassword(email);
        setInfo('If an account matches that email, a password reset link has been sent.');
      }
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : 'Authentication request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="GEOXIS account sign in"
          onClick={closeAuthModal}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <Panel variant="card" className="glass-panel-solid p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    {view === 'login'
                      ? 'Sign in to GEOXIS'
                      : view === 'register'
                        ? 'Create GEOXIS account'
                        : 'Reset password'}
                  </h2>
                  {prompt ? (
                    <p className="mt-1 text-xs text-geoxis-cyan">{prompt}</p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-400">
                      Save places, organize folders, and build shareable 3D tours.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeAuthModal}
                  aria-label="Close sign-in dialog"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5 text-xs">
                {error && (
                  <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-rose-200">
                    {error}
                  </div>
                )}
                {info && (
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-emerald-200">
                    {info}
                  </div>
                )}

                {view === 'register' && (
                  <label className="block">
                    <span className="mb-1 block font-medium text-slate-200">Display name</span>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Ayan Mondal"
                        className="h-10 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-white focus:border-geoxis-cyan focus:outline-none"
                      />
                    </div>
                  </label>
                )}

                <label className="block">
                  <span className="mb-1 block font-medium text-slate-200">Email</span>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-10 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-white focus:border-geoxis-cyan focus:outline-none"
                    />
                  </div>
                </label>

                {view !== 'forgot' && (
                  <label className="block">
                    <span className="mb-1 block font-medium text-slate-200">Password</span>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="password"
                        required
                        minLength={view === 'register' ? 8 : 1}
                        autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={view === 'register' ? '8+ chars with letters & numbers' : 'Password'}
                        className="h-10 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-white focus:border-geoxis-cyan focus:outline-none"
                      />
                    </div>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-geoxis-cyan font-semibold text-[#0D1520] transition hover:bg-sky-300 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {view === 'login'
                    ? 'Sign in'
                    : view === 'register'
                      ? 'Create account'
                      : 'Send reset link'}
                </button>

                {googleOAuthEnabled && view === 'login' && (
                  <a
                    href="/oauth2/authorization/google"
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Continue with Google
                  </a>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                  {view !== 'login' ? (
                    <button
                      type="button"
                      onClick={() => openAuthModal('login', prompt)}
                      className="text-geoxis-cyan hover:underline"
                    >
                      Already have an account? Sign in
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openAuthModal('register', prompt)}
                      className="text-geoxis-cyan hover:underline"
                    >
                      Create an account
                    </button>
                  )}

                  {view !== 'forgot' && (
                    <button
                      type="button"
                      onClick={() => openAuthModal('forgot', prompt)}
                      className="hover:text-slate-200"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
              </form>
            </Panel>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
