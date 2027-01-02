/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { useAuthStore, type UserProfile } from '../store/useAuthStore';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(
  /\/$/,
  ''
);

export interface AuthTokenResponse {
  accessToken: string;
  expiresInSeconds: number;
  email: string;
  displayName: string;
  user: UserProfile;
}

export class AuthApiError extends Error {
  status: number;
  fields?: Record<string, string>;

  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.fields = fields;
  }
}

async function parseErrorResponse(res: Response): Promise<AuthApiError> {
  let msg = `Request failed (${res.status})`;
  let fields: Record<string, string> | undefined;
  try {
    const data = (await res.json()) as {
      error?: string;
      message?: string;
      fields?: Record<string, string>;
    };
    if (data.error) msg = data.error;
    else if (data.message) msg = data.message;
    fields = data.fields;
  } catch {
    // Keep fallback status message
  }
  return new AuthApiError(res.status, msg, fields);
}

let inflightRefresh: Promise<string | null> | null = null;

export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) {
        useAuthStore.getState().clearSession();
        return null;
      }
      const data = (await res.json()) as AuthTokenResponse;
      useAuthStore.getState().setSession(data.accessToken, data.user);
      return data.accessToken;
    } catch {
      useAuthStore.getState().setAuthInitialized(true);
      return null;
    } finally {
      window.clearTimeout(timer);
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

export async function authorizedFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const buildHeaders = (token: string | null): Headers => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    return headers;
  };

  let token = useAuthStore.getState().accessToken;
  let res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: buildHeaders(token),
  });

  if (res.status === 401) {
    token = await refreshAccessTokenSingleFlight();
    if (token) {
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        credentials: 'include',
        headers: buildHeaders(token),
      });
    }
  }
  return res;
}

export const authApi = {
  async loadConfig(): Promise<void> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/config`, {
        credentials: 'include',
        signal: controller.signal,
      });
      if (res.ok) {
        const cfg = (await res.json()) as { googleOAuthEnabled?: boolean };
        useAuthStore.getState().setGoogleOAuthEnabled(Boolean(cfg.googleOAuthEnabled));
      }
    } catch {
      // Optional config check
    } finally {
      window.clearTimeout(timer);
    }
  },

  async bootstrapSession(): Promise<void> {
    await refreshAccessTokenSingleFlight();
  },

  async register(email: string, displayName: string, password: string): Promise<AuthTokenResponse> {
    const res = await fetch(`${API_BASE}/api/v1/auth/register`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, displayName, password }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    const data = (await res.json()) as AuthTokenResponse;
    useAuthStore.getState().setSession(data.accessToken, data.user);
    return data;
  },

  async login(email: string, password: string): Promise<AuthTokenResponse> {
    const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    const data = (await res.json()) as AuthTokenResponse;
    useAuthStore.getState().setSession(data.accessToken, data.user);
    return data;
  },

  async logout(allDevices = false): Promise<void> {
    try {
      await authorizedFetch(
        `/api/v1/auth/logout?allDevices=${allDevices ? 'true' : 'false'}`,
        { method: 'POST' }
      );
    } finally {
      useAuthStore.getState().clearSession();
    }
  },

  async verifyEmail(token: string): Promise<UserProfile> {
    const res = await fetch(`${API_BASE}/api/v1/auth/verify-email`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    const profile = (await res.json()) as UserProfile;
    if (useAuthStore.getState().user?.id === profile.id) {
      useAuthStore.getState().setUser(profile);
    }
    return profile;
  },

  async resendVerification(email?: string): Promise<void> {
    const res = await authorizedFetch('/api/v1/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify(email ? { email } : {}),
    });
    if (!res.ok) throw await parseErrorResponse(res);
  },

  async forgotPassword(email: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/v1/auth/forgot-password`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/v1/auth/reset-password`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const res = await authorizedFetch('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    const data = (await res.json()) as AuthTokenResponse;
    useAuthStore.getState().setSession(data.accessToken, data.user);
  },

  async acceptConsent(): Promise<UserProfile> {
    const res = await authorizedFetch('/api/v1/auth/consent', { method: 'POST' });
    if (!res.ok) throw await parseErrorResponse(res);
    const profile = (await res.json()) as UserProfile;
    useAuthStore.getState().setUser(profile);
    return profile;
  },

  async deleteAccount(password: string, confirmationText: string): Promise<void> {
    const res = await authorizedFetch('/api/v1/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password, confirmationText }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    useAuthStore.getState().clearSession();
  },
};
