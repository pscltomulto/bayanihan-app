import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { renewCsrfToken } from '@/api/csrf';
import { forgetDevice } from './keep';
import { meQuery } from './session';

// A deliberate sign-out: the device forgets it was signed in and the kept number.
export async function signOut(client: QueryClient) {
  await api('/auth/token', { method: 'DELETE' });
  forgetDevice();
  await renewCsrfToken().catch(() => undefined);
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  client.setQueryData(meQuery.queryKey, null);
}
