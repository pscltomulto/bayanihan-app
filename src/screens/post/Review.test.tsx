import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ApiError } from '@/api/errors';
import { createQueryClient } from '@/auth/queryClient';
import { emptyDraft, type Draft } from '@/post/draft';
import { timing } from '@/post/posting';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { posterTask, quoteExample, taskErrors } from '@/test/msw/tasks';
import '@/i18n';
import { Review } from './Review';

const filled: Partial<Draft> = {
  step: 'review',
  category: 'repairs',
  title: 'Clean the roof gutter before the rains',
  description: 'One-storey house, about 12 m of gutter along the front.',
  photos: [
    { id: 'a', blob: new Blob(['a'], { type: 'image/jpeg' }), name: 'a.jpg' },
    { id: 'b', blob: new Blob(['b'], { type: 'image/jpeg' }), name: 'b.jpg' },
  ],
  spot: { lat: 9.3068, lng: 123.3054, accuracy: 40, at: Date.now() },
  landmark: 'Green gate across the chapel',
  deadline: '2026-11-26T17:00',
  points: 400,
  proof: true,
};

type Seen = { drafts: Draft[] };

function Harness({
  start,
  seen,
  onPosted,
  onRefused,
  onEdit,
  flush,
}: {
  start?: Partial<Draft>;
  seen: Seen;
  flush?: () => Promise<void>;
  onPosted?: () => void;
  onRefused?: (error: ApiError) => void;
  onEdit?: (step: 1 | 2 | 3) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ ...emptyDraft('me'), ...filled, ...start });
  seen.drafts.push(draft);
  return (
    <Review
      draft={draft}
      language="en"
      update={(patch) => setDraft((current) => ({ ...current, ...patch }))}
      flush={flush ?? (() => Promise.resolve())}
      onEdit={onEdit ?? (() => undefined)}
      onPosted={onPosted ?? (() => undefined)}
      onRefused={onRefused ?? (() => undefined)}
    />
  );
}

function show(props: Omit<Parameters<typeof Harness>[0], 'seen'> = {}) {
  const seen: Seen = { drafts: [] };
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <Harness {...props} seen={seen} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return seen;
}

function posts(
  answer: () => Response | Promise<Response> = () =>
    HttpResponse.json({ data: posterTask }, { status: 201 }),
) {
  const sent: { key: string | null; body: Record<string, unknown> }[] = [];
  server.use(
    http.post(apiUrl('/tasks'), async ({ request }) => {
      sent.push({
        key: request.headers.get('Idempotency-Key'),
        body: (await request.json()) as Record<string, unknown>,
      });
      return answer();
    }),
  );
  return sent;
}

const postButton = () => screen.getByRole('button', { name: 'Post task · hold 400 pts' });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  timing.slow = 10_000;
  timing.giveUp = 30_000;
  timing.flush = 2_000;
});

describe('Review', () => {
  test('every answer with Edit, the fee from the quote and what is left after posting', async () => {
    const onEdit = vi.fn();
    show({ onEdit });
    expect(screen.getByRole('heading', { name: 'Check your task' })).toBeVisible();
    expect(screen.getByText('Clean the roof gutter before the rains')).toBeVisible();
    expect(await screen.findByText('Repairs · 2 photos')).toBeVisible();
    expect(screen.getByText('Your exact spot, within about 40 m')).toBeVisible();
    expect(
      screen.getByText('Green gate across the chapel · only you and your helper'),
    ).toBeVisible();
    expect(screen.getByText('Thu, 26 Nov, 5:00 PM')).toBeVisible();
    expect(screen.getByText('Helper sends 1 to 4 photos')).toBeVisible();
    const box = await screen.findByRole('list', { name: 'What the offer pays' });
    await waitFor(() => expect(box).toHaveTextContent('Fee when done (5%, min ₱10)20 pts'));
    expect(
      screen.getByText('Cancel before you pick someone and all 400 pts come back.'),
    ).toBeVisible();
    expect(screen.getByText(/^Leaves/)).toHaveTextContent(
      'Leaves 850 pts available of your 1,250 pts',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Edit where' }));
    expect(onEdit).toHaveBeenCalledWith(2);
  });

  test('Post sends the task once with an Idempotency-Key and the exact spot only in the body', async () => {
    const sent = posts();
    const onPosted = vi.fn();
    const seen = show({ onPosted });
    await userEvent.click(postButton());
    await waitFor(() => expect(onPosted).toHaveBeenCalledOnce());
    expect(sent).toHaveLength(1);
    expect(sent[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(seen.drafts.at(-1)!.key).toBe(sent[0]!.key);
    expect(sent[0]!.body).toEqual({
      title: 'Clean the roof gutter before the rains',
      description: 'One-storey house, about 12 m of gutter along the front.',
      category: 'repairs',
      points: 400,
      deadline_at: '2026-11-26T09:00:00Z',
      lat: 9.3068,
      lng: 123.3054,
      location_source: 'gps',
      landmark: 'Green gate across the chapel',
      address_text: null,
      proof_photos_required: true,
    });
  });

  test('a second tap while posting sends nothing more', async () => {
    const sent = posts(async () => {
      await delay(100);
      return HttpResponse.json({ data: posterTask }, { status: 201 });
    });
    show();
    const button = postButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Posting…' })).toBeVisible();
    await waitFor(() => expect(sent).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(sent).toHaveLength(1);
  });

  test('while the draft is being saved before sending, it already says Posting and never Couldn’t confirm', async () => {
    const sent = posts();
    let saved: (() => void) | undefined;
    const onPosted = vi.fn();
    show({
      onPosted,
      flush: () =>
        new Promise<void>((resolve) => {
          saved ??= resolve;
          if (saved !== resolve) resolve();
        }),
    });
    fireEvent.click(postButton());
    expect(await screen.findByRole('button', { name: 'Posting…' })).toBeVisible();
    expect(screen.queryByText(/We couldn’t confirm your post\./)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(sent).toHaveLength(0);
    act(() => saved!());
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
  });

  test('a save that never finishes holds the post back for at most the flush limit', async () => {
    timing.flush = 50;
    const sent = posts();
    const onPosted = vi.fn();
    show({ onPosted, flush: () => new Promise<void>(() => {}) });
    fireEvent.click(postButton());
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
  });

  test('a save the phone refuses does not stop the post', async () => {
    const sent = posts();
    const onPosted = vi.fn();
    show({ onPosted, flush: () => Promise.reject(new Error('QuotaExceededError')) });
    fireEvent.click(postButton());
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
  });

  test('the flush limit is about two seconds', () => {
    expect(timing.flush).toBe(2_000);
  });

  test('slow, then unconfirmed: Try again uses the same key and edits stay locked', async () => {
    // Wide enough apart that a loaded test run still sees the Still posting stage.
    timing.slow = 50;
    timing.giveUp = 600;
    let hang = true;
    const sent = posts(async () => {
      if (hang) await delay('infinite');
      return HttpResponse.json({ data: posterTask }, { status: 200 });
    });
    const onPosted = vi.fn();
    const seen = show({ onPosted });
    await userEvent.click(postButton());
    expect(await screen.findByText(/^Still posting\./)).toBeVisible();
    expect(await screen.findByText(/^We couldn’t confirm your post\./)).toBeVisible();
    expect(seen.drafts.at(-1)!.attempt).toBe('unconfirmed');
    expect(screen.getByRole('button', { name: 'Edit what' })).toBeDisabled();
    expect(
      screen.getByText('You can edit again once we know whether it posted.'),
    ).toBeInTheDocument();
    hang = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onPosted).toHaveBeenCalledOnce());
    expect(sent.map((attempt) => attempt.key)).toEqual([sent[0]!.key, sent[0]!.key]);
  });

  test('nothing is retried by itself, even after five minutes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const sent = posts(() => HttpResponse.error());
    show();
    fireEvent.click(postButton());
    await vi.waitFor(() =>
      expect(screen.getByText(/^We couldn’t confirm your post\./)).toBeTruthy(),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    });
    expect(sent).toHaveLength(1);
  });

  test('a server error may have gone through: edits stay locked and Try again keeps the key', async () => {
    const sent = posts(() => HttpResponse.json(taskErrors.serverError, { status: 500 }));
    const seen = show();
    await userEvent.click(postButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t confirm your post. It may have gone through. Tap Try again: if it did, you’ll see it; it won’t be posted twice.',
    );
    expect(screen.queryByText(/weren’t held/)).toBeNull();
    for (const name of ['Edit what', 'Edit where', 'Edit done by', 'Edit photo proof']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    expect(seen.drafts.at(-1)!.attempt).toBe('unconfirmed');
    expect(seen.drafts.at(-1)!.key).toBe(sent[0]!.key);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.key).toBe(sent[0]!.key);
  });

  test('a changed balance shows the real shortfall and both ways out', async () => {
    posts(() => HttpResponse.json(taskErrors.insufficient, { status: 409 }));
    let available = 1250;
    server.use(
      http.get(apiUrl('/tasks/quote'), () =>
        HttpResponse.json({ data: { ...quoteExample, available } }),
      ),
    );
    const onEdit = vi.fn();
    show({ onEdit });
    await screen.findByText(/^Leaves/);
    available = 250;
    await userEvent.click(postButton());
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Your balance changed. You now have 250 pts available, 150 short of this offer.',
      ),
    );
    expect(screen.getByRole('link', { name: 'Add 150 pts' })).toHaveAttribute(
      'href',
      '/wallet?add=150',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Lower the offer' }));
    expect(onEdit).toHaveBeenCalledWith(3);
  });

  test('five open tasks points to My tasks', async () => {
    posts(() => HttpResponse.json(taskErrors.limitReached, { status: 409 }));
    show();
    await userEvent.click(postButton());
    expect(await screen.findByText(/^You already have 5 open tasks\./)).toBeVisible();
    expect(screen.getByRole('link', { name: 'See my open tasks' })).toHaveAttribute(
      'href',
      '/my-tasks',
    );
  });

  test('a key reused with other values gets a new key; nothing was posted', async () => {
    let conflict = true;
    const sent = posts(() =>
      conflict
        ? HttpResponse.json(taskErrors.idempotencyConflict, { status: 409 })
        : HttpResponse.json({ data: posterTask }, { status: 201 }),
    );
    show({ start: { key: 'old-key' } });
    await userEvent.click(postButton());
    expect(await screen.findByText(/^Something changed since you last tried\./)).toBeVisible();
    conflict = false;
    await userEvent.click(postButton());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]!.key).toBe('old-key');
    expect(sent[1]!.key).not.toBe('old-key');
  });

  test('too many posts this hour counts down on the button', async () => {
    posts(() =>
      HttpResponse.json(
        { message: 'Too many requests.', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 760 } },
        { status: 429 },
      ),
    );
    show();
    await userEvent.click(postButton());
    expect(
      await screen.findByText(/^You’ve posted or cancelled a lot this hour\./),
    ).toHaveTextContent(
      'You’ve posted or cancelled a lot this hour. Try again in 12:40. Your task is saved.',
    );
    expect(screen.getByRole('button', { name: 'Post task · 12:40' })).toBeDisabled();
  });

  test('offline, nothing is sent', async () => {
    const sent = posts();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    expect(screen.getByText('Posting needs a connection.')).toBeVisible();
    await userEvent.click(postButton());
    expect(sent).toHaveLength(0);
  });

  test('refusals that belong to a step are handed back', async () => {
    posts(() => HttpResponse.json(taskErrors.contentBlocked, { status: 422 }));
    const onRefused = vi.fn();
    show({ onRefused });
    await userEvent.click(postButton());
    await waitFor(() => expect(onRefused).toHaveBeenCalledOnce());
    expect(onRefused.mock.calls[0]![0]).toMatchObject({ code: 'CONTENT_BLOCKED' });
  });
});
