import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { renewCsrfToken } from '@/api/csrf';
import { isApiError } from '@/api/errors';
import { clearDrafts } from '@/post/draft';
import { forgetPosting } from '@/post/sending';
import { forgetUploads } from '@/post/uploads';
import { forgetPosition } from '@/tasks/feed';
import { forgetDevice } from './keep';
import { meQuery } from './session';
import { forgetVisit } from './visit';

export async function signOut(client: QueryClient) {
  // The phone forgets first, so a sign-out that fails on the network still leaves nothing behind.
  forgetDevice();
  forgetVisit();
  forgetPosting();
  forgetUploads();
  forgetPosition();
  await clearDrafts().catch(() => undefined);
  try {
    await api('/auth/token', { method: 'DELETE', signedOutIsAnswer: true });
  } catch (error) {
    // A session that already ended is as signed out as one ended here.
    if (!isApiError(error) || error.status !== 401) throw error;
  }
  await renewCsrfToken().catch(() => undefined);
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  client.setQueryData(meQuery.queryKey, null);
}
