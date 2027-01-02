/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { authorizedFetch, AuthApiError } from './authClient';
import type { PlaceFolder, SavedPlace } from '../store/useGlobeStore';

export interface PagedPlacesResponse {
  content: SavedPlace[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AnnotationItem {
  id: string;
  sessionCode?: string | null;
  text: string;
  color: string;
  geometryType: string;
  latitude: number;
  longitude: number;
  coordinates: number[][];
  createdAt: string;
  updatedAt: string;
}

async function ensureOk<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      if (body.error) message = body.error;
      else if (body.message) message = body.message;
    } catch {
      // keep fallback message
    }
    throw new AuthApiError(res.status, message);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const foldersApi = {
  async list(): Promise<PlaceFolder[]> {
    const res = await authorizedFetch('/api/v1/folders');
    return ensureOk<PlaceFolder[]>(res);
  },

  async create(name: string, color = '#22C5E8'): Promise<PlaceFolder> {
    const res = await authorizedFetch('/api/v1/folders', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    });
    return ensureOk<PlaceFolder>(res);
  },

  async update(id: string, patch: { name?: string; color?: string }): Promise<PlaceFolder> {
    const res = await authorizedFetch(`/api/v1/folders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return ensureOk<PlaceFolder>(res);
  },

  async remove(id: string): Promise<void> {
    const res = await authorizedFetch(`/api/v1/folders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return ensureOk<void>(res);
  },
};

export const savedPlacesApi = {
  async list(params?: { folderId?: string; q?: string; page?: number; size?: number }): Promise<PagedPlacesResponse> {
    const qs = new URLSearchParams();
    if (params?.folderId) qs.set('folderId', params.folderId);
    if (params?.q) qs.set('q', params.q);
    qs.set('page', String(params?.page ?? 0));
    qs.set('size', String(params?.size ?? 100));
    const res = await authorizedFetch(`/api/v1/saved-places?${qs.toString()}`);
    return ensureOk<PagedPlacesResponse>(res);
  },

  async nearby(lat: number, lon: number, radiusKm = 50): Promise<SavedPlace[]> {
    const res = await authorizedFetch(
      `/api/v1/saved-places/nearby?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&radius_km=${radiusKm}`
    );
    return ensureOk<SavedPlace[]>(res);
  },

  async create(payload: {
    name: string;
    note?: string;
    latitude: number;
    longitude: number;
    folderId?: string | null;
    color?: string;
  }): Promise<SavedPlace> {
    const res = await authorizedFetch('/api/v1/saved-places', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return ensureOk<SavedPlace>(res);
  },

  async update(
    id: string,
    patch: {
      name?: string;
      note?: string;
      latitude?: number;
      longitude?: number;
      folderId?: string | null;
      clearFolder?: boolean;
      color?: string;
    }
  ): Promise<SavedPlace> {
    const res = await authorizedFetch(`/api/v1/saved-places/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return ensureOk<SavedPlace>(res);
  },

  async remove(id: string): Promise<void> {
    const res = await authorizedFetch(`/api/v1/saved-places/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return ensureOk<void>(res);
  },
};

export interface TourStopDto {
  id: string;
  tourId: string;
  position: number;
  name: string;
  narration: string;
  latitude: number;
  longitude: number;
  cameraHeading: number;
  cameraPitch: number;
  cameraHeight: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TourDto {
  id: string;
  title: string;
  description?: string | null;
  isPublic: boolean;
  slug: string;
  stops: TourStopDto[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PublicTourDto {
  title: string;
  description?: string | null;
  slug: string;
  stops: TourStopDto[];
  createdAt?: string;
  updatedAt?: string;
}

export const toursApi = {
  async list(): Promise<TourDto[]> {
    const res = await authorizedFetch('/api/v1/tours');
    return ensureOk<TourDto[]>(res);
  },

  async create(payload: {
    title: string;
    description?: string;
    isPublic?: boolean;
  }): Promise<TourDto> {
    const res = await authorizedFetch('/api/v1/tours', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return ensureOk<TourDto>(res);
  },

  async update(
    id: string,
    patch: { title?: string; description?: string; isPublic?: boolean }
  ): Promise<TourDto> {
    const res = await authorizedFetch(`/api/v1/tours/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return ensureOk<TourDto>(res);
  },

  async setPublished(id: string, isPublic: boolean): Promise<TourDto> {
    const res = await authorizedFetch(`/api/v1/tours/${encodeURIComponent(id)}/publish`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublic }),
    });
    return ensureOk<TourDto>(res);
  },

  async remove(id: string): Promise<void> {
    const res = await authorizedFetch(`/api/v1/tours/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return ensureOk<void>(res);
  },

  async addStop(
    tourId: string,
    stop: {
      name: string;
      narration: string;
      latitude: number;
      longitude: number;
      cameraHeading: number;
      cameraPitch: number;
      cameraHeight: number;
    }
  ): Promise<TourDto> {
    const res = await authorizedFetch(`/api/v1/tours/${encodeURIComponent(tourId)}/stops`, {
      method: 'POST',
      body: JSON.stringify(stop),
    });
    return ensureOk<TourDto>(res);
  },

  async updateStop(
    tourId: string,
    stopId: string,
    patch: Partial<{
      name: string;
      narration: string;
      latitude: number;
      longitude: number;
      cameraHeading: number;
      cameraPitch: number;
      cameraHeight: number;
    }>
  ): Promise<TourDto> {
    const res = await authorizedFetch(
      `/api/v1/tours/${encodeURIComponent(tourId)}/stops/${encodeURIComponent(stopId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    return ensureOk<TourDto>(res);
  },

  async reorderStops(tourId: string, orderedStopIds: string[]): Promise<TourDto> {
    const res = await authorizedFetch(`/api/v1/tours/${encodeURIComponent(tourId)}/stops/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ orderedStopIds }),
    });
    return ensureOk<TourDto>(res);
  },

  async removeStop(tourId: string, stopId: string): Promise<TourDto> {
    const res = await authorizedFetch(
      `/api/v1/tours/${encodeURIComponent(tourId)}/stops/${encodeURIComponent(stopId)}`,
      { method: 'DELETE' }
    );
    return ensureOk<TourDto>(res);
  },

  async getPublicBySlug(slug: string): Promise<PublicTourDto> {
    const res = await fetch(`/api/v1/public/tours/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    return ensureOk<PublicTourDto>(res);
  },
};

export const annotationsApi = {
  async list(): Promise<AnnotationItem[]> {
    const res = await authorizedFetch('/api/v1/annotations');
    return ensureOk<AnnotationItem[]>(res);
  },

  async create(payload: {
    text: string;
    color?: string;
    latitude?: number;
    longitude?: number;
    geometry?: { type: string; coordinates: unknown };
  }): Promise<AnnotationItem> {
    const res = await authorizedFetch('/api/v1/annotations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return ensureOk<AnnotationItem>(res);
  },

  async remove(id: string): Promise<void> {
    const res = await authorizedFetch(`/api/v1/annotations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return ensureOk<void>(res);
  },
};
