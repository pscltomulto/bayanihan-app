import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { emptyDraft, loadDraft, memoryStore, saveDraft, setDraftStore } from '@/post/draft';
import { meExample } from '@/test/msw/fixtures';
import { taskErrors } from '@/test/msw/tasks';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

function as(user: Partial<Me> = {}) {
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ data: { ...meExample, language: 'en', ...user } }),
    ),
  );
}

beforeEach(() => setDraftStore(memoryStore()));
afterEach(() => vi.restoreAllMocks());

describe('Post entry', () => {
  test('an account that can post starts on step 1', async () => {
    as();
    await renderRoute('/post');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Post a task · step 1 of 3' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Step 1 of 3 · What' })).toBeVisible();
    expect(screen.queryByTestId('tab-bar')).toBeNull();
  });

  test('a saved draft offers to continue where it stopped', async () => {
    as();
    await saveDraft({
      ...emptyDraft(meExample.ulid),
      title: 'Clean the roof gutter before the rains',
      category: 'repairs',
      points: 400,
      step: 3,
    });
    await renderRoute('/post');
    const sheet = await screen.findByRole('dialog', { name: 'Continue your task?' });
    expect(within(sheet).getByText('Clean the roof gutter before the rains')).toBeVisible();
    expect(
      await within(sheet).findByText(
        /^Repairs · 400 pts · saved today \d{1,2}:\d{2} (AM|PM) · step 3 of 3$/,
      ),
    ).toBeVisible();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Post a task · step 3 of 3' }),
    ).toBeInTheDocument();
  });

  test('starting a new task asks before the draft and its photos are deleted', async () => {
    as();
    await saveDraft({ ...emptyDraft(meExample.ulid), title: 'Clean the roof gutter', step: 2 });
    await renderRoute('/post');
    const sheet = await screen.findByRole('dialog', { name: 'Continue your task?' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Start a new task' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Discard your saved task?' });
    expect(confirm).toHaveTextContent(
      '“Clean the roof gutter” and its photos will be deleted from this phone.',
    );
    await userEvent.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(await screen.findByRole('dialog', { name: 'Continue your task?' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Start a new task' }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Post a task · step 1 of 3' }),
    ).toBeInTheDocument();
    expect(await loadDraft(meExample.ulid)).toBeUndefined();
  });

  test.each(['sending', 'unconfirmed'] as const)(
    'a post that may have gone through (%s) can only be continued, never discarded',
    async (attempt) => {
      as();
      await saveDraft({
        ...emptyDraft(meExample.ulid),
        title: 'Clean the roof gutter before the rains',
        category: 'repairs',
        points: 400,
        description: 'One-storey house, about 12 m of gutter along the front.',
        spot: { lat: 9.3068, lng: 123.3054, accuracy: 40, at: Date.now() },
        deadline: `${new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)}T17:00`,
        step: 'review',
        key: '6f1c2a7e-2b6d-4a53-9a8e-0d2f4b7c9e11',
        attempt,
      });
      await renderRoute('/post');
      const sheet = await screen.findByRole('dialog', { name: 'Continue your task?' });
      expect(sheet).toHaveTextContent(
        'This task may already be posted. Continue to check it: Try again never posts it twice.',
      );
      expect(within(sheet).queryByRole('button', { name: 'Start a new task' })).toBeNull();
      await userEvent.click(within(sheet).getByRole('button', { name: 'Continue' }));
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
      expect(await loadDraft(meExample.ulid)).toMatchObject({
        key: '6f1c2a7e-2b6d-4a53-9a8e-0d2f4b7c9e11',
      });
    },
  );

  test('focus lands on the step heading when Continue closes the resume sheet', async () => {
    as();
    await saveDraft({ ...emptyDraft(meExample.ulid), title: 'Clean the roof gutter', step: 2 });
    await renderRoute('/post');
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Continue your task?' })).getByRole(
        'button',
        { name: 'Continue' },
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Post a task · step 2 of 3' }),
      ).toHaveFocus(),
    );
  });

  test('after Discard focus lands on step 1, and Keep it returns to the sheet', async () => {
    as();
    await saveDraft({ ...emptyDraft(meExample.ulid), title: 'Clean the roof gutter', step: 2 });
    await renderRoute('/post');
    await userEvent.click(await screen.findByRole('button', { name: 'Start a new task' }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Keep it' }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Continue your task?' });
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Start a new task' }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Post a task · step 1 of 3' }),
      ).toHaveFocus(),
    );
  });

  test('another account’s draft on this phone is never offered', async () => {
    as();
    await saveDraft({ ...emptyDraft('01JBOTHERACCOUNT000000000'), title: 'Not yours' });
    await renderRoute('/post');
    await screen.findByRole('heading', { level: 1, name: 'Post a task · step 1 of 3' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('closing keeps the draft and says how to come back', async () => {
    as();
    const { router } = await renderRoute('/post');
    await userEvent.type(await screen.findByRole('textbox', { name: /Title/ }), 'Water the plants');
    await userEvent.click(screen.getByRole('button', { name: 'Close, your task stays saved' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByText('Saved on this phone. Tap + to continue.')).toBeVisible();
    await waitFor(async () =>
      expect((await loadDraft(meExample.ulid))?.title).toBe('Water the plants'),
    );
  });

  test('checking your account shows until the fresh check answers', async () => {
    let calls = 0;
    let answer: (() => void) | undefined;
    server.use(
      http.get(apiUrl('/me'), () => {
        calls++;
        const body = HttpResponse.json({ data: { ...meExample, language: 'en' } });
        // The app's own first look at the session answers at once; the check on opening the form waits.
        return calls === 1 ? body : new Promise((resolve) => (answer = () => resolve(body)));
      }),
    );
    await renderRoute('/post');
    expect(await screen.findByText('Checking your account')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('heading', { name: 'Step 1 of 3 · What' })).toBeNull();
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 · What' })).toBeVisible();
  });

  test('when the account cannot be checked, nothing opens until it can', async () => {
    let calls = 0;
    let fail = true;
    server.use(
      http.get(apiUrl('/me'), () => {
        calls++;
        // The app's own first look at the session succeeds; the check on opening the form fails.
        return calls > 1 && fail
          ? HttpResponse.json(taskErrors.serverError, { status: 500 })
          : HttpResponse.json({ data: { ...meExample, language: 'en' } });
      }),
    );
    await renderRoute('/post');
    expect(await screen.findByRole('heading', { name: 'We couldn’t open the form' })).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Post a task · step 1 of 3' }),
    ).toBeInTheDocument();
  });

  test('offline, the task can be written now and posted later', async () => {
    as();
    await renderRoute('/post');
    await screen.findByRole('heading', { level: 1, name: 'Post a task · step 1 of 3' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      'You are offline. You can write your task now; posting needs a connection.',
    );
  });
});
