import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { getCsrfToken } from '@/api/csrf';
import { isApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { wasSignedIn } from './keep';

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async (): Promise<Me | null> => {
    await getCsrfToken();
    try {
      return (await api<{ data: Me }>('/me')).data;
    } catch (error) {
      if (isApiError(error) && error.status === 401) return null;
      throw error;
    }
  },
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
