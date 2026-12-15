import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import type { Me } from '@/api/types';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { emptyDraft, loadDraft, memoryStore, saveDraft, setDraftStore } from '@/post/draft';
import { locate, nearRemembered, rememberNear, usePosition } from '@/tasks/feed';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { apiUrl } from '@/test/msw/handlers';
import { meExample } from '@/test/msw/fixtures';
import { server } from '@/test/msw/server';
import { keepPhone, keptPhone, rememberSignedIn, wasSignedIn } from './keep';
import { createQueryClient } from './queryClient';
import { meQuery } from './session';
import { signOut } from './signOut';

beforeEach(async () => {
  localStorage.clear();
  setDraftStore(memoryStore());
  rememberSignedIn();
  keepPhone('9175550123');
  rememberNear(true);
  await saveDraft({ ...emptyDraft('ana'), title: 'Clean the roof gutter' });
  mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 20 });
  await locate();
});
afterEach(() => removeGeolocation());

async function onThePhone() {
  return {
    draft: await loadDraft('ana'),
    near: nearRemembered(),
    signedIn: wasSignedIn(),
    phone: keptPhone(),
  };
}

const nothing = { draft: undefined, near: false, signedIn: false, phone: null };

test('everything kept on the phone is cleared before the sign-out request leaves', async () => {
  let seen: unknown;
  server.use(
    http.delete(apiUrl('/auth/token'), async () => {
      seen = await onThePhone();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const position = renderHook(() => usePosition());
  expect(position.result.current).not.toBeNull();
  await act(() => signOut(createQueryClient()));
  expect(seen).toEqual(nothing);
  expect(position.result.current).toBeNull();
});

test('a sign-out that never reaches the API still leaves nothing on the phone', async () => {
  server.use(http.delete(apiUrl('/auth/token'), () => HttpResponse.error()));
  await expect(signOut(createQueryClient())).rejects.toThrow();
  expect(await onThePhone()).toEqual(nothing);
});

describe('a post of mine that may have gone through', () => {
  const mine = { ...emptyDraft('ana'), title: 'Clean the roof gutter', key: 'kept-key' };

  async function signedInAsAna(attempt: 'sending' | 'unconfirmed') {
    const client = createQueryClient();
    const ana: Me = { ...meExample, ulid: 'ana' };
    client.setQueryData(meQuery.queryKey, ana);
    await saveDraft({ ...mine, attempt });
    await saveDraft({ ...emptyDraft('ben'), title: 'Walk the dog' });
    return client;
  }

  test.each(['sending', 'unconfirmed'] as const)(
    'keeps its draft (%s) until the sign-out is answered, and drops other drafts first',
    async (attempt) => {
      let seen: unknown;
      server.use(
        http.delete(apiUrl('/auth/token'), async () => {
          seen = { ana: (await loadDraft('ana'))?.key, ben: await loadDraft('ben') };
          return new HttpResponse(null, { status: 204 });
        }),
      );
      await act(async () => signOut(await signedInAsAna(attempt)));
      expect(seen).toEqual({ ana: 'kept-key', ben: undefined });
      expect(await loadDraft('ana')).toBeUndefined();
    },
  );

  test('is dropped when the session had already ended', async () => {
    server.use(http.delete(apiUrl('/auth/token'), () => new HttpResponse(null, { status: 401 })));
    await act(async () => signOut(await signedInAsAna('unconfirmed')));
    expect(await loadDraft('ana')).toBeUndefined();
  });

  test('keeps its draft and key when the sign-out never reaches the API', async () => {
    server.use(http.delete(apiUrl('/auth/token'), () => HttpResponse.error()));
    await expect(signOut(await signedInAsAna('unconfirmed'))).rejects.toThrow();
    expect((await loadDraft('ana'))?.key).toBe('kept-key');
    expect(await loadDraft('ben')).toBeUndefined();
    expect(wasSignedIn()).toBe(false);
  });
});

test('signing out tells the other open tabs nobody is signed in', async () => {
  const heard: unknown[] = [];
  const other = new BroadcastChannel('bayanihan-auth');
  other.onmessage = (event) => heard.push(event.data);
  const client = createQueryClient();
  client.setQueryData(meQuery.queryKey, meExample);
  await signOut(client);
  await new Promise((resolve) => setTimeout(resolve, 50));
  other.close();
  expect(heard).toEqual([{ user: null }]);
});
