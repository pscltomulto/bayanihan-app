import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test } from 'vitest';
import type { Me } from '@/api/types';
import {
  emptyDraft,
  loadDraft,
  memoryStore,
  saveDraft,
  setDraftStore,
  type Draft,
} from '@/post/draft';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { posterTask, taskErrors } from '@/test/msw/tasks';
import { renderRoute } from '@/test/renderRoute';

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

function posting(answer: () => Response) {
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

beforeEach(() => {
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
});
