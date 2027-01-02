/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { create } from 'zustand';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  avatarColor: string;
  consentAcceptedAt: string | null;
  createdAt: string;
}

export interface PendingPlaceDraft {
  name: string;
  note?: string;
  folderId?: string | null;
  color?: string;
  latitude: number;
  longitude: number;
}

export type AuthModalView = 'login' | 'register' | 'forgot';

interface AuthState {
  accessToken: string | null;
  user: UserProfile | null;
  authInitialized: boolean;
  googleOAuthEnabled: boolean;
  authModalOpen: boolean;
  authModalView: AuthModalView;
  authModalPrompt: string | null;
  pendingGuestPlace: PendingPlaceDraft | null;
  setSession: (accessToken: string, user: UserProfile) => void;
  clearSession: () => void;
  setUser: (user: UserProfile | null) => void;
  setAuthInitialized: (ready: boolean) => void;
  setGoogleOAuthEnabled: (enabled: boolean) => void;
  openAuthModal: (view?: AuthModalView, prompt?: string | null) => void;
  closeAuthModal: () => void;
  setPendingGuestPlace: (place: PendingPlaceDraft | null) => void;
}

/**
 * Holds short-lived JWT access tokens strictly in browser memory (never localStorage).
 */
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  authInitialized: false,
  googleOAuthEnabled: false,
  authModalOpen: false,
  authModalView: 'login',
  authModalPrompt: null,
  pendingGuestPlace: null,
  setSession: (accessToken, user) =>
    set({ accessToken, user, authInitialized: true }),
  clearSession: () =>
    set({ accessToken: null, user: null, authInitialized: true }),
  setUser: (user) => set({ user }),
  setAuthInitialized: (authInitialized) => set({ authInitialized }),
  setGoogleOAuthEnabled: (googleOAuthEnabled) => set({ googleOAuthEnabled }),
  openAuthModal: (view = 'login', prompt = null) =>
    set({ authModalOpen: true, authModalView: view, authModalPrompt: prompt }),
  closeAuthModal: () => set({ authModalOpen: false, authModalPrompt: null }),
  setPendingGuestPlace: (pendingGuestPlace) => set({ pendingGuestPlace }),
}));
