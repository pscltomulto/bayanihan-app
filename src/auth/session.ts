import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { getCsrfToken } from '@/api/csrf';
import { isApiError } from '@/api/errors';
import { sessionEnded } from '@/api/session';
import type { Me } from '@/api/types';
import { wasSignedIn } from './keep';

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async ({ client, queryKey }): Promise<Me | null> => {
    try {
      // A session ended on another phone is refused here first, with the same 401 as /me.
      await getCsrfToken();
      return (await api<{ data: Me }>('/me', { signedOutIsAnswer: true })).data;
    } catch (error) {
      if (!isApiError(error) || error.status !== 401) throw error;
      if (client.getQueryData(queryKey)) await sessionEnded();
      return null;
    }
  },
  // Every guard reads the session; only the first one fetches it. A failed start is not retried by each
  // screen that mounts after it (that read as "booting" again), so Me can offer Try again.
  refetchOnMount: false,
  retryOnMount: false,
  refetchOnWindowFocus: (query) => query.state.data != null,
});

export type Session =
  | { kind: 'booting' }
  | { kind: 'signed-in'; me: Me | undefined }
  | { kind: 'signed-out'; expired: boolean };

export function useSession(): Session {
  const { data, fetchStatus, isError } = useQuery(meQuery);
  if (data) return { kind: 'signed-in', me: data };
  if (data === null) return { kind: 'signed-out', expired: wasSignedIn() };
  if (fetchStatus === 'fetching' && !isError) return { kind: 'booting' };
  // Offline or the API is unreachable: a device that was signed in keeps its shell.
  return wasSignedIn()
    ? { kind: 'signed-in', me: undefined }
    : { kind: 'signed-out', expired: false };
}

export function useMe() {
  return useQuery(meQuery).data ?? undefined;
}
