/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Lock, Mail, User } from 'lucide-react';
import { authApi, AuthApiError } from '../api/authClient';
import { Panel } from '../components/ui/Panel';
import { useAuthStore } from '../store/useAuthStore';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-y-auto bg-black px-4 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,197,232,0.14),transparent_55%)]"
      />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-5 flex items-center justify-between">
          <Link
            to="/app"
            className="inline-flex items-center gap-2 rounded-xl border border-geoxis-cyan/25 bg-[#0D1520]/80 px-3 py-2 text-xs text-slate-200 transition hover:border-geoxis-cyan/60 hover:text-geoxis-cyan"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to globe
          </Link>
          <Link to="/" className="flex items-center gap-2">
            <img src="/geoxis-logo.svg" alt="GEOXIS" className="h-7 w-7" />
            <span className="text-sm font-bold tracking-[0.22em] text-slate-100">GEOXIS</span>
          </Link>
        </div>

        <Panel variant="card" className="glass-panel-solid p-6">
          <h1 className="text-lg font-semibold text-white">{title}</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{subtitle}</p>
          <div className="mt-5">{children}</div>
        </Panel>

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Guests can explore the full 3D globe without signing in.
        </p>
      </div>
    </main>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const googleOAuthEnabled = useAuthStore((s) => s.googleOAuthEnabled);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.login(email, password);
      navigate('/app');
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Sign in to GEOXIS"
      subtitle="Sync saved places, custom folders, and guided 3D tours across devices."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        <label className="block text-xs">
          <span className="mb-1.5 block font-medium text-slate-200">Email</span>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
            />
          </div>
        </label>

        <label className="block text-xs">
          <span className="mb-1.5 block font-medium text-slate-200">Password</span>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
            />
          </div>
        </label>

        <div className="flex items-center justify-between text-xs">
          <Link to="/forgot-password" className="text-geoxis-cyan hover:underline">
            Forgot password?
          </Link>
          <Link to="/register" className="text-slate-300 hover:text-white">
            Create an account
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-geoxis-cyan text-xs font-semibold text-[#0D1520] transition hover:bg-sky-300 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in
        </button>

        {googleOAuthEnabled && (
          <a
            href="/oauth2/authorization/google"
            className="flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            Continue with Google
          </a>
        )}
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.register(email, displayName, password);
      navigate('/app');
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create your GEOXIS account"
      subtitle="Free account for saving places, organizing folders, and publishing 3D tours."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        <label className="block text-xs">
          <span className="mb-1.5 block font-medium text-slate-200">Display name</span>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ayan Mondal"
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
            />
          </div>
        </label>

        <label className="block text-xs">
          <span className="mb-1.5 block font-medium text-slate-200">Email</span>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
            />
          </div>
        </label>

        <label className="block text-xs">
          <span className="mb-1.5 block font-medium text-slate-200">
            Password (8+ chars, letters &amp; number/symbol)
          </span>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Choose a strong password"
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-geoxis-cyan text-xs font-semibold text-[#0D1520] transition hover:bg-sky-300 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Create account
        </button>

        <p className="text-center text-xs text-slate-400">
          Already registered?{' '}
          <Link to="/login" className="text-geoxis-cyan hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : 'Unable to request password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email address and we will send a single-use reset link."
    >
      {sent ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>If an account matches {email}, a reset link has been sent (check MailHog at :8025 in Docker dev).</span>
          </div>
          <Link
            to="/login"
            className="flex h-11 w-full items-center justify-center rounded-xl border border-geoxis-cyan/30 text-xs font-medium text-geoxis-cyan hover:bg-geoxis-cyan/10"
          >
            Return to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          <label className="block text-xs">
            <span className="mb-1.5 block font-medium text-slate-200">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 px-3 text-sm text-white placeholder-slate-500 focus:border-geoxis-cyan focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-geoxis-cyan text-xs font-semibold text-[#0D1520] transition hover:bg-sky-300 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Send reset link
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('Reset token is missing from URL.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
      window.setTimeout(() => navigate('/login'), 1600);
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Updating your password signs out existing sessions across all devices."
    >
      {done ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Password updated. Redirecting to sign in...</span>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          <label className="block text-xs">
            <span className="mb-1.5 block font-medium text-slate-200">New password</span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 pl-9 pr-3 text-sm text-white focus:border-geoxis-cyan focus:outline-none"
              />
            </div>
          </label>
          <label className="block text-xs">
            <span className="mb-1.5 block font-medium text-slate-200">Confirm new password</span>
            <input
              type="password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="h-11 w-full rounded-xl border border-geoxis-cyan/25 bg-black/45 px-3 text-sm text-white focus:border-geoxis-cyan focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-geoxis-cyan text-xs font-semibold text-[#0D1520] transition hover:bg-sky-300 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Update password
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState<'verifying' | 'ok' | 'error'>(
    token ? 'verifying' : 'error'
  );
  const [message, setMessage] = useState<string>(
    token ? 'Verifying your email address...' : 'Missing verification token in link.'
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    authApi
      .verifyEmail(token)
      .then((profile) => {
        if (!active) return;
        setStatus('ok');
        setMessage(`Email ${profile.email} verified. Your GEOXIS account is ready.`);
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setMessage(
          err instanceof AuthApiError ? err.message : 'Verification link is invalid or expired.'
        );
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <AuthShell title="Email Verification" subtitle="Confirming ownership of your GEOXIS email address.">
      <div className="space-y-4 text-xs">
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3 ${
            status === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
              : status === 'error'
                ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                : 'border-geoxis-cyan/25 bg-geoxis-cyan/10 text-cyan-200'
          }`}
        >
          {status === 'verifying' && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
          {status === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{message}</span>
        </div>

        <Link
          to="/app"
          className="flex h-11 w-full items-center justify-center rounded-xl bg-geoxis-cyan font-semibold text-[#0D1520] hover:bg-sky-300"
        >
          Continue to GEOXIS Earth
        </Link>
      </div>
    </AuthShell>
  );
}
