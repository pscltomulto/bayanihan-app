import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Position } from './feed';
import type { TaskDetail } from './types';

// The position is sent only when Near me already has one, for the distance; it never goes in the key's URL.
export function taskQuery(ulid: string, at: Position | null) {
  const params = new URLSearchParams();
  if (at) {
    params.set('lat', at.lat.toFixed(5));
    params.set('lng', at.lng.toFixed(5));
  }
  const query = params.size > 0 ? `?${params.toString()}` : '';
  return queryOptions({
    queryKey: ['task', ulid, at ? 'near' : 'any'],
    queryFn: async ({ signal }) =>
      (await api<{ data: TaskDetail }>(`/tasks/${encodeURIComponent(ulid)}${query}`, { signal }))
        .data,
  });
}
