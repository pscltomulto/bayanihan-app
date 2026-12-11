import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { meQuery } from '@/auth/session';
import { createQueryClient } from '@/auth/queryClient';
import { signOut } from '@/auth/signOut';
import {
  emptyDraft,
  loadDraft,
  memoryStore,
  saveDraft,
  setDraftStore,
  type Draft,
} from '@/post/draft';
import { timing } from '@/post/posting';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { posterTask, taskErrors } from '@/test/msw/tasks';
import { freshRoutes, renderRoute } from '@/test/renderRoute';

const later = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

const atReview = (patch: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(meExample.ulid),
  step: 'review',
  category: 'repairs',
  title: 'Clean the roof gutter before the rains',
  description: 'One-storey house, about 12 m of gutter along the front.',
  spot: { lat: 9.3068, lng: 123.3054, accuracy: 40, at: Date.now() },
  deadline: `${later}T17:00`,
  points: 400,
  ...patch,
});

function as(user: Partial<Me> = {}) {
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ data: { ...meExample, language: 'en', ...user } }),
    ),
  );
}

function posting(answer: () => Response | Promise<Response>) {
  const keys: (string | null)[] = [];
  server.use(
    http.post(apiUrl('/tasks'), ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return answer();
    }),
  );
  return keys;
}

async function openSaved(draft: Draft) {
  await saveDraft(draft);
  const view = await renderRoute({ pathname: '/post', state: { resume: true } });
  await screen.findByRole('heading', { level: 2, name: 'Check your task' });
  return view;
}

function held() {
  let release: ((response: Response) => void) | undefined;
  const keys = posting(
    () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
  );
  return {
    keys,
    answer: async (response: Response) => {
      await waitFor(() => expect(release).toBeDefined());
      release!(response);
    },
  };
}

// A phone whose storage stops answering writes for a while, as a stuck IndexedDB does.
function stallingStore() {
  const inner = memoryStore();
  let stalled = false;
  const wait = <T,>(write: () => Promise<T>) => (stalled ? new Promise<T>(() => {}) : write());
  return {
    ...inner,
    put: (id: string, draft: Draft) => wait(() => inner.put(id, draft)),
    remove: (id: string) => wait(() => inner.remove(id)),
    stall: () => {
      stalled = true;
    },
    resume: () => {
      stalled = false;
    },
  };
}

afterEach(() => {
  timing.flush = 2_000;
});

beforeEach(() => {
  localStorage.clear();
  setDraftStore(memoryStore());
  as();
});

describe('Posting from Review', () => {
  test('an unconfirmed post reopened after a reload tries again with the same key', async () => {
    const keys = posting(() => HttpResponse.json({ data: posterTask }, { status: 200 }));
    await openSaved(atReview({ key: 'kept-key-1', attempt: 'unconfirmed' }));
    expect(screen.getByText(/^We couldn’t confirm your post\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit what' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Your task is live' })).toBeVisible();
    expect(keys).toEqual(['kept-key-1']);
    await waitFor(async () => expect(await loadDraft(meExample.ulid)).toBeUndefined());
    expect(screen.getByRole('link', { name: 'See my task' })).toHaveAttribute(
      'href',
      `/tasks/${posterTask.ulid}`,
    );
  });

  test('blocked words bring the poster back to step 1 without naming the word', async () => {
    posting(() => HttpResponse.json(taskErrors.contentBlocked, { status: 422 }));
    await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 · What' })).toBeVisible();
    const description = screen.getByRole('textbox', { name: /Description/ });
    expect(description).toHaveAccessibleDescription(/Change this text\./);
    await userEvent.type(description, ' More.');
    expect(description).not.toHaveAccessibleDescription(/Change this text\./);
  });

  test('outside the service area comes back on step 2', async () => {
    posting(() => HttpResponse.json(taskErrors.outsideArea, { status: 422 }));
    await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    expect(await screen.findByRole('heading', { name: 'Step 2 of 3 · Where' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('This spot is outside the area we serve.');
  });

  test('an offer under the minimum comes back on step 3', async () => {
    posting(() =>
      HttpResponse.json(
        {
          message: 'The points must be at least 50.',
          code: 'VALIDATION_FAILED',
          errors: { points: ['The points must be at least 50.'] },
        },
        { status: 422 },
      ),
    );
    await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    expect(
      await screen.findByRole('heading', { name: 'Step 3 of 3 · When and points' }),
    ).toBeVisible();
    expect(screen.getByText('The lowest offer is 50 pts.')).toBeVisible();
  });

  test('an account review started meanwhile shows its screen and keeps the draft', async () => {
    posting(() => HttpResponse.json(taskErrors.reviewPending, { status: 409 }));
    await openSaved(atReview());
    as({ can_post: false, post_blocked_reason: 'dormant_review' });
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    expect(
      await screen.findByRole('heading', { name: 'Your account is being reviewed' }),
    ).toBeVisible();
    expect((await loadDraft(meExample.ulid))?.title).toBe('Clean the roof gutter before the rains');
  });

  test('changing the task after a refusal makes a new key', async () => {
    const keys = posting(() => HttpResponse.json(taskErrors.limitReached, { status: 409 }));
    await openSaved(atReview({ key: 'first-key' }));
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await screen.findByText(/^You already have 5 open tasks\./);
    await userEvent.click(screen.getByRole('button', { name: 'Edit what' }));
    await userEvent.type(screen.getByRole('textbox', { name: /Title/ }), '!');
    await waitFor(async () => expect((await loadDraft(meExample.ulid))?.key).toBeNull());
    expect(keys).toEqual(['first-key']);
  });

  test('leaving while the post is in flight still shows the posted task when the form opens again', async () => {
    const post = held();
    const { router } = await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => router.navigate('/me'));
    await post.answer(HttpResponse.json({ data: posterTask }, { status: 201 }));
    await waitFor(async () => expect(await loadDraft(meExample.ulid)).toBeUndefined());
    await act(() => router.navigate('/post'));
    expect(await screen.findByRole('heading', { name: 'Your task is live' })).toBeVisible();
    expect(post.keys).toHaveLength(1);
  });

  test('a post that went through while the form was closed is not shown again much later', async () => {
    const post = held();
    const { router } = await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => router.navigate('/me'));
    await post.answer(HttpResponse.json({ data: posterTask }, { status: 201 }));
    await waitFor(async () => expect(await loadDraft(meExample.ulid)).toBeUndefined());
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60_000);
    try {
      await act(() => router.navigate('/post'));
      expect(await screen.findByText('Step 1 of 3 · What')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Your task is live' })).toBeNull();
    } finally {
      clock.mockRestore();
    }
  });

  test('a post that went through while the form was closed stays on screen when the form remounts', async () => {
    const post = held();
    const view = await openSaved(atReview());
    const { router } = view;
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => router.navigate('/me'));
    await post.answer(HttpResponse.json({ data: posterTask }, { status: 201 }));
    await waitFor(async () => expect(await loadDraft(meExample.ulid)).toBeUndefined());
    // React throws away a render that fails once and renders the whole form again.
    view.unmount();
    const account: Me = { ...meExample, language: 'en' };
    const client = createQueryClient();
    client.setQueryData(meQuery.queryKey, account);
    client.setQueryData(['post-check'], account);
    const fresh = createMemoryRouter(freshRoutes(), { initialEntries: ['/post'] });
    await waitFor(() => expect(fresh.state.initialized).toBe(true));
    let failed = false;
    const recovered: unknown[] = [];
    function FailsOnce() {
      if (!failed) {
        failed = true;
        throw new Error('a render React throws away');
      }
      return null;
    }
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={fresh} />
        <FailsOnce />
      </QueryClientProvider>,
      { onRecoverableError: (error) => recovered.push(error) },
    );
    expect(await screen.findByRole('heading', { name: 'Your task is live' })).toBeVisible();
    expect(recovered).toHaveLength(1);
  });

  test('leaving while the post is in flight, a lost answer waits as Couldn’t confirm with the same key', async () => {
    const post = held();
    const { router } = await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => router.navigate('/me'));
    await post.answer(HttpResponse.error());
    await waitFor(async () =>
      expect((await loadDraft(meExample.ulid))?.attempt).toBe('unconfirmed'),
    );
    expect((await loadDraft(meExample.ulid))?.key).toBe(post.keys[0]);
    await act(() => router.navigate('/post', { state: { resume: true } }));
    expect(await screen.findByText(/^We couldn’t confirm your post\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit what' })).toBeDisabled();
  });

  test('coming back while the post is still in flight follows it instead of saying Couldn’t confirm', async () => {
    const post = held();
    const { router } = await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => router.navigate('/me'));
    await act(() => router.navigate('/post', { state: { resume: true } }));
    expect(await screen.findByRole('button', { name: 'Posting…' })).toBeVisible();
    expect(screen.queryByText(/^We couldn’t confirm your post\./)).toBeNull();
    await post.answer(HttpResponse.json({ data: posterTask }, { status: 201 }));
    expect(await screen.findByRole('heading', { name: 'Your task is live' })).toBeVisible();
    expect(post.keys).toHaveLength(1);
  });

  test('when the save before sending is cut off, the key survives a reopen and Try again reuses it', async () => {
    const store = stallingStore();
    setDraftStore(store);
    timing.flush = 50;
    const keys = posting(() => HttpResponse.error());
    const view = await openSaved(atReview());
    store.stall();
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    expect(await screen.findByText(/^We couldn’t confirm your post\./)).toBeVisible();
    expect(keys).toHaveLength(1);
    view.unmount();
    store.resume();
    const sent = posting(() => HttpResponse.json({ data: posterTask }, { status: 200 }));
    await renderRoute({ pathname: '/post', state: { resume: true } });
    expect(await screen.findByText(/^We couldn’t confirm your post\./)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Your task is live' })).toBeVisible();
    expect(sent).toEqual([keys[0]]);
  });

  test('coming back to a post whose save was cut off keeps its key when the answer is lost', async () => {
    const store = stallingStore();
    setDraftStore(store);
    timing.flush = 50;
    const post = held();
    const { router } = await openSaved(atReview());
    store.stall();
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await waitFor(() => expect(post.keys).toHaveLength(1));
    await act(() => router.navigate('/me'));
    store.resume();
    await act(() => router.navigate('/post', { state: { resume: true } }));
    expect(await screen.findByRole('button', { name: 'Posting…' })).toBeVisible();
    await post.answer(HttpResponse.error());
    expect(await screen.findByText(/^We couldn’t confirm your post\./)).toBeVisible();
    const again = posting(() => HttpResponse.json({ data: posterTask }, { status: 200 }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Your task is live' })).toBeVisible();
    expect(again).toEqual([post.keys[0]]);
  });

  test('after signing out, a late answer writes no draft back', async () => {
    const post = held();
    server.use(http.delete(apiUrl('/auth/token'), () => new HttpResponse(null, { status: 204 })));
    const { client } = await openSaved(atReview());
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => signOut(client));
    await post.answer(HttpResponse.error());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await loadDraft(meExample.ulid)).toBeUndefined();
  });

  test('leaving while the post is in flight, its photos still go up once it is posted', async () => {
    const post = held();
    const uploads: string[] = [];
    server.use(
      http.post(apiUrl('/tasks/:ulid/photos'), ({ request, params }) => {
        uploads.push(String(params.ulid));
        return HttpResponse.json(
          { data: { url: 'http://localhost:8000/storage/p.jpg', sort: uploads.length - 1 } },
          { status: 201, headers: cors(request) },
        );
      }),
    );
    const photos = ['a', 'b'].map((id) => ({
      id,
      blob: new File([id.repeat(100)], `${id}.jpg`, { type: 'image/jpeg' }),
      name: `${id}.jpg`,
    }));
    const { router } = await openSaved(atReview({ photos }));
    await userEvent.click(screen.getByRole('button', { name: 'Post task · hold 400 pts' }));
    await act(() => router.navigate('/me'));
    await post.answer(HttpResponse.json({ data: posterTask }, { status: 201 }));
    await waitFor(() => expect(uploads).toEqual([posterTask.ulid, posterTask.ulid]));
  });
});
