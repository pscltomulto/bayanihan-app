import { useEffect, useSyncExternalStore } from 'react';
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { FeedTask, Page } from './types';

export const radii = [1, 3, 5, 10] as const;
export type Radius = (typeof radii)[number];
export const lowestOffers = [200, 500, 1000] as const;

export type Filters = {
  area: 'all' | 'near' | 'barangay';
  barangay: string | null;
  radius: Radius;
  sort: 'newest' | 'nearest';
  category: string | null;
  min: number | null;
};

export const defaultFilters: Filters = {
  area: 'all',
  barangay: null,
  radius: 3,
  sort: 'newest',
  category: null,
  min: null,
};

function isRadius(value: number): value is Radius {
  return (radii as readonly number[]).includes(value);
}

// The address bar holds the choices only; a position never goes in a URL.
export function filtersFromSearch(search: URLSearchParams): Filters {
  const barangay = search.get('barangay');
  const area = search.get('area') === 'near' ? 'near' : barangay ? 'barangay' : 'all';
  const radius = Number(search.get('radius'));
  const min = Number(search.get('min'));
  return {
    area,
    barangay: area === 'barangay' ? barangay : null,
    radius: isRadius(radius) ? radius : 3,
    sort: area === 'near' && search.get('sort') !== 'newest' ? 'nearest' : 'newest',
    category: search.get('category') || null,
    min: (lowestOffers as readonly number[]).includes(min) ? min : null,
  };
}

export function searchFromFilters(filters: Filters) {
  const search = new URLSearchParams();
  if (filters.area === 'near') {
    search.set('area', 'near');
    if (filters.radius !== 3) search.set('radius', String(filters.radius));
    if (filters.sort === 'newest') search.set('sort', 'newest');
  }
  if (filters.area === 'barangay' && filters.barangay) search.set('barangay', filters.barangay);
  if (filters.category) search.set('category', filters.category);
  if (filters.min) search.set('min', String(filters.min));
  return search;
}

export function nextRadius(radius: Radius): Radius | null {
  return radii.find((value) => value > radius) ?? null;
}

export function activeFilterCount(filters: Filters) {
  return (filters.category ? 1 : 0) + (filters.min ? 1 : 0);
}

export type Position = { lat: number; lng: number };

// About 100 m: enough for distances and Nearest, without handing over the exact spot.
export function roughly(at: Position): Position {
  return { lat: Number(at.lat.toFixed(3)), lng: Number(at.lng.toFixed(3)) };
}

export function feedParams(
  filters: Filters,
  position: Position | null,
  perPage: number,
  cursor?: string | null,
) {
  const params = new URLSearchParams();
  if (filters.area === 'near' && position) {
    params.set('lat', position.lat.toFixed(3));
    params.set('lng', position.lng.toFixed(3));
    params.set('radius_km', String(filters.radius));
    params.set('sort', filters.sort);
  } else {
    if (filters.area === 'barangay' && filters.barangay) params.set('barangay', filters.barangay);
    params.set('sort', 'newest');
  }
  if (filters.category) params.set('category', filters.category);
  if (filters.min) params.set('min_points', String(filters.min));
  params.set('per_page', String(perPage));
  if (cursor) params.set('cursor', cursor);
  return params;
}

// Near me: the position lives in memory for this visit only; only "Near me is on" is kept on the device.
const nearKey = 'bayanihan.browse.near';
let position: Position | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function usePosition() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => position,
    () => null,
  );
}

export class LocateError extends Error {
  readonly reason: 'blocked' | 'off' | 'timeout' | 'unsupported';

  constructor(reason: LocateError['reason']) {
    super(`The position could not be read: ${reason}.`);
    this.name = 'LocateError';
    this.reason = reason;
  }
}

export function locate(): Promise<Position> {
  return new Promise((resolve, reject: (reason: LocateError) => void) => {
    if (!('geolocation' in navigator)) {
      reject(new LocateError('unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        position = { lat: coords.latitude, lng: coords.longitude };
        emit();
        resolve(position);
      },
      (error) =>
        reject(
          new LocateError(error.code === 1 ? 'blocked' : error.code === 3 ? 'timeout' : 'off'),
        ),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 },
    );
  });
}

export function nearRemembered() {
  try {
    return localStorage.getItem(nearKey) === '1';
  } catch {
    return false;
  }
}

export function rememberNear(on: boolean) {
  try {
    if (on) localStorage.setItem(nearKey, '1');
    else localStorage.removeItem(nearKey);
  } catch {
    // The choice still holds for this visit.
  }
}

export function forgetPosition() {
  position = null;
  rememberNear(false);
  emit();
}

function isCursorRefused(error: unknown) {
  return isApiError(error, 'VALIDATION_FAILED') && error.status === 422 && 'cursor' in error.errors;
}

export function feedKey(filters: Filters, at: Position | null, perPage: number) {
  return ['feed', feedParams(filters, at, perPage).toString()];
}

// Pull to refresh asks for the first page again; later pages would carry cursors from the old list.
export function keepFirstPage(client: QueryClient, queryKey: string[]) {
  client.setQueryData<InfiniteData<Page<FeedTask>, string | null>>(queryKey, (data) =>
    data ? { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) } : data,
  );
}

export function useFeed(filters: Filters, at: Position | null, perPage = 20) {
  const client = useQueryClient();
  const queryKey = feedKey(filters, at, perPage);
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      api<Page<FeedTask>>(`/tasks?${feedParams(filters, at, perPage, pageParam).toString()}`, {
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.next_cursor,
    enabled: filters.area !== 'near' || at !== null,
  });

  // A cursor the API no longer accepts (the list changed under it) starts over from the first page, quietly.
  const refused = query.isFetchNextPageError && isCursorRefused(query.error);
  const key = queryKey[1];
  useEffect(() => {
    if (refused) void client.resetQueries({ queryKey: ['feed', key], exact: true });
  }, [refused, client, key]);

  return query;
}
