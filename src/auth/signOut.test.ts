import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { emptyDraft, loadDraft, memoryStore, saveDraft, setDraftStore } from '@/post/draft';
import { locate, nearRemembered, rememberNear, usePosition } from '@/tasks/feed';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { keepPhone, keptPhone, rememberSignedIn, wasSignedIn } from './keep';
import { createQueryClient } from './queryClient';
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
