/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { authApi } from './api/authClient';
import { LoadingScreen } from './components/LoadingScreen';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const GlobeExplorer = lazy(() => import('./pages/GlobeExplorer'));
const LoginPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.ResetPasswordPage }))
);
const VerifyEmailPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.VerifyEmailPage }))
);
const PublicTourPage = lazy(() =>
  import('./pages/PublicTourPage').then((m) => ({ default: m.PublicTourPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage }))
);

function AuthBootstrap() {
  useEffect(() => {
    void authApi.loadConfig();
    void authApi.bootstrapSession();
  }, []);
  return null;
}

export function App() {
  const routeFallback = <div className="min-h-screen bg-[#070B12]" />;

  return (
    <BrowserRouter>
      <AuthBootstrap />
      <Routes>
        <Route
          path="/"
          element={
            <Suspense fallback={routeFallback}>
              <LandingPage />
            </Suspense>
          }
        />
        <Route
          path="/app"
          element={
            <Suspense fallback={<LoadingScreen visible />}>
              <GlobeExplorer />
            </Suspense>
          }
        />
        <Route
          path="/login"
          element={
            <Suspense fallback={routeFallback}>
              <LoginPage />
            </Suspense>
          }
        />
        <Route
          path="/register"
          element={
            <Suspense fallback={routeFallback}>
              <RegisterPage />
            </Suspense>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <Suspense fallback={routeFallback}>
              <ForgotPasswordPage />
            </Suspense>
          }
        />
        <Route
          path="/reset-password"
          element={
            <Suspense fallback={routeFallback}>
              <ResetPasswordPage />
            </Suspense>
          }
        />
        <Route
          path="/verify-email"
          element={
            <Suspense fallback={routeFallback}>
              <VerifyEmailPage />
            </Suspense>
          }
        />
        <Route
          path="/public/tours/:slug"
          element={
            <Suspense fallback={routeFallback}>
              <PublicTourPage />
            </Suspense>
          }
        />
        <Route
          path="/privacy"
          element={
            <Suspense fallback={routeFallback}>
              <PrivacyPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
