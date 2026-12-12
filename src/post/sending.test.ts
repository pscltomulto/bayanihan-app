import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test } from 'vitest';
import { setCsrfToken } from '@/api/csrf';
import { completeSignIn } from '@/auth/signIn';
import { createQueryClient } from '@/auth/queryClient';
import { meQuery } from '@/auth/session';
import { signOut } from '@/auth/signOut';
import { csrfToken, meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { emptyDraft, loadDraft, memoryStore, setDraftStore, type Draft } from './draft';
import { postingAs, sendTask } from './sending';

const ana = '01JB3X5V8Y2K4M6N8P0Q2R4S6A';
const draftOf = (user: string): Draft => ({
  ...emptyDraft(user),
  step: 'review',
  title: 'Clean the roof gutter before the rains',
  deadline: `${new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)}T17:00`,
});

function heldPost() {
  let release = () => {};
  let arrived = () => {};
  const reached = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  server.use(
    http.post(apiUrl('/tasks'), async () => {
      arrived();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return HttpResponse.error();
    }),
  );
  return { reached, release: () => release() };
}

beforeEach(() => {
  setDraftStore(memoryStore());
  setCsrfToken(csrfToken);
});

test('a post that answers after another account signed in writes no draft for the first', async () => {
  postingAs(ana);
  const post = heldPost();
  const work = sendTask(draftOf(ana), 'key-a');
  await post.reached;
  await completeSignIn(createQueryClient(), '9175550123', {
    is_new: false,
    csrf_token: csrfToken,
    user: meExample,
  });
  post.release();
  expect((await work).kind).toBe('unconfirmed');
  expect(await loadDraft(ana)).toBeUndefined();
});

test('an answer for an account that is no longer the one signed in is not saved', async () => {
  postingAs(ana);
  const post = heldPost();
  const work = sendTask(draftOf(ana), 'key-a');
  await post.reached;
  postingAs(meExample.ulid);
  post.release();
  await work;
  expect(await loadDraft(ana)).toBeUndefined();
});

test('the signed-in account’s own unconfirmed post is saved with its key', async () => {
  postingAs(ana);
  const post = heldPost();
  const work = sendTask(draftOf(ana), 'key-a');
  await post.reached;
  post.release();
  await work;
  expect(await loadDraft(ana)).toMatchObject({ key: 'key-a', attempt: 'unconfirmed' });
});

describe('signing out', () => {
  const me = meExample.ulid;

  function signedIn() {
    const client = createQueryClient();
    client.setQueryData(meQuery.queryKey, meExample);
    postingAs(me);
    return client;
  }

  test('that fails on the network leaves the post in flight to be recorded for the same account', async () => {
    const client = signedIn();
    const post = heldPost();
    const work = sendTask(draftOf(me), 'key-a');
    await post.reached;
    server.use(http.delete(apiUrl('/auth/token'), () => HttpResponse.error()));
    await expect(signOut(client)).rejects.toThrow();
    post.release();
    expect((await work).kind).toBe('unconfirmed');
    expect(await loadDraft(me)).toMatchObject({ key: 'key-a', attempt: 'unconfirmed' });
  });

  test('that fails on the network still records a post sent afterwards', async () => {
    const client = signedIn();
    server.use(http.delete(apiUrl('/auth/token'), () => HttpResponse.error()));
    await expect(signOut(client)).rejects.toThrow();
    server.use(http.post(apiUrl('/tasks'), () => HttpResponse.error()));
    expect((await sendTask(draftOf(me), 'key-b')).kind).toBe('unconfirmed');
    expect(await loadDraft(me)).toMatchObject({ key: 'key-b', attempt: 'unconfirmed' });
  });

  test('that succeeds writes nothing for an answer that lands while it is on its way', async () => {
    const client = signedIn();
    const post = heldPost();
    const work = sendTask(draftOf(me), 'key-a');
    await post.reached;
    server.use(
      http.delete(apiUrl('/auth/token'), async () => {
        post.release();
        await work;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await signOut(client);
    expect(await loadDraft(me)).toBeUndefined();
  });
});
