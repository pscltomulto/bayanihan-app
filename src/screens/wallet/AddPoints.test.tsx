import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test } from 'vitest';
import { emptyDraft, memoryStore, saveDraft, setDraftStore } from '@/post/draft';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { taskErrors, walletExample } from '@/test/msw/tasks';
import { renderRoute } from '@/test/renderRoute';

beforeEach(async () => {
  setDraftStore(memoryStore());
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...meExample, language: 'en' } })),
  );
  await saveDraft({
    ...emptyDraft(meExample.ulid),
    title: 'Clean the roof gutter before the rains',
    category: 'repairs',
    points: 400,
    step: 3,
  });
});

function wallet(patch: Partial<typeof walletExample>) {
  server.use(
    http.get(apiUrl('/wallet'), () => HttpResponse.json({ data: { ...walletExample, ...patch } })),
  );
}

describe('Add points for a task', () => {
  test('with cash-in open, the shortfall is filled in and the task is named', async () => {
    await renderRoute('/wallet/add?amount=150');
    expect(await screen.findByRole('heading', { name: 'Add points' })).toBeVisible();
    expect(await screen.findByText(/^For your task/)).toHaveTextContent(
      'For your task Clean the roof gutter before the rains: you need 150 more pts. We’ll bring you back to it.',
    );
    expect(screen.getByRole('textbox', { name: 'Points to add' })).toHaveValue('150');
    expect(screen.getByText('150 pts · ₱150')).toBeVisible();
    expect(screen.getByRole('button', { name: '150 needed' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Continue to GCash · ₱150' })).toBeEnabled();
  });

  test('with cash-in not open, it says so and offers to lower the offer', async () => {
    wallet({
      available: 250,
      payments_live: false,
      cash_in: { ...walletExample.cash_in, allowed: false, blocked_reason: 'payments_not_live' },
    });
    await renderRoute('/wallet/add?amount=150');
    expect(
      await screen.findByRole('heading', { name: 'Adding points isn’t open yet' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Cash-in with GCash or Maya starts soon. Your task is saved; lower the offer to fit your 250 pts, or come back later.',
      ),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Lower the offer' }));
    expect(await screen.findByRole('textbox', { name: 'Your offer' })).toHaveValue('400');
  });

  test('Keep my draft goes home and says how to come back', async () => {
    wallet({
      payments_live: false,
      cash_in: { ...walletExample.cash_in, allowed: false, blocked_reason: 'payments_not_live' },
    });
    const { router } = await renderRoute('/wallet/add?amount=150');
    await userEvent.click(await screen.findByRole('link', { name: 'Keep my draft' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByText('Saved on this phone. Tap + to continue.')).toBeVisible();
  });

  test('suspended for a task: the suspended screen, with the points safe', async () => {
    wallet({ cash_in: { ...walletExample.cash_in, allowed: false, blocked_reason: 'suspended' } });
    await renderRoute('/wallet/add?amount=150');
    expect(await screen.findByRole('heading', { name: 'Your account is suspended' })).toBeVisible();
    expect(
      screen.getByText(
        'Adding points is off while your account is suspended. Your points are safe.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to Wallet' })).toHaveAttribute('href', '/wallet');
  });

  test('when the wallet does not load, it can be asked again', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/wallet'), () =>
        fail
          ? HttpResponse.json(taskErrors.serverError, { status: 500 })
          : HttpResponse.json({ data: walletExample }),
      ),
    );
    await renderRoute('/wallet?add=150');
    expect(await screen.findByRole('heading', { name: 'Your wallet didn’t load' })).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('150 pts · ₱150')).toBeVisible();
  });

  test('the old ?add= hand-off opens Add points with the amount', async () => {
    const { router } = await renderRoute('/wallet?add=150');
    await waitFor(() => expect(router.state.location.pathname).toBe('/wallet/add'));
    expect(router.state.location.search).toBe('?amount=150');
  });
});
