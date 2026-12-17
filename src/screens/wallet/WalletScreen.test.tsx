import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { benWallet, everyKind, historyRow, moneyErrors } from '@/test/msw/money';
import { server } from '@/test/msw/server';
import { taskErrors, walletExample } from '@/test/msw/tasks';
import { benMe } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { Wallet } from '@/tasks/types';
import type { HistoryRow } from '@/wallet/types';

function wallet(patch: Partial<Wallet>) {
  server.use(
    http.get(apiUrl('/wallet'), () => HttpResponse.json({ data: { ...benWallet, ...patch } })),
  );
}

function history(pages: HistoryRow[][]) {
  server.use(
    http.get(apiUrl('/wallet/history'), ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      const index = cursor ? Number(cursor) : 0;
      return HttpResponse.json({
        data: pages[index] ?? [],
        meta: { next_cursor: index + 1 < pages.length ? String(index + 1) : null, per_page: 20 },
      });
    }),
  );
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

beforeEach(() => {
  setOnline(true);
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: benMe })));
});

const gate = (reason: Wallet['cash_out']['blocked_reason']) =>
  wallet({ cash_out: { ...walletExample.cash_out, allowed: false, blocked_reason: reason } });

describe('Wallet home', () => {
  test('shows the balance, the held and cashing-out buckets, both actions and recent history', async () => {
    wallet({ available: 1265, locked: 400, pending_cash_out: 1000 });
    await renderRoute('/wallet');
    const balance = await screen.findByRole('region', { name: 'Available' });
    expect(balance).toHaveTextContent('1,265 pts');
    expect(balance).toHaveTextContent('₱1,265');
    expect(within(balance).getByText('Held for tasks').nextSibling).toHaveTextContent(
      '400 pts · ₱400',
    );
    expect(within(balance).getByText('Cashing out').nextSibling).toHaveTextContent(
      '1,000 pts · ₱1,000',
    );
    expect(screen.getByRole('link', { name: 'Add points' })).toHaveAttribute('href', '/wallet/add');
    expect(screen.getByRole('link', { name: 'Cash out' })).toHaveAttribute(
      'href',
      '/wallet/cash-out',
    );
    const row = await screen.findByRole('link', { name: /Paid for a task/ });
    expect(row).toHaveTextContent('+380 pts');
    expect(row).toHaveAttribute('href', '/tasks/01JC4TASK0CA1NDAGAN0000T01');
    expect(screen.getByRole('link', { name: /Payout accounts/ })).toHaveTextContent('2');
  });

  test('a new account with no history says how to get points', async () => {
    wallet({ available: 0 });
    history([[]]);
    await renderRoute('/wallet');
    expect(await screen.findByRole('heading', { name: 'No points yet' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'See all' })).toBeNull();
  });

  test('loading shows a skeleton; an error offers Try again', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/wallet'), () =>
        fail
          ? HttpResponse.json(taskErrors.serverError, { status: 500 })
          : HttpResponse.json({ data: benWallet }),
      ),
    );
    await renderRoute('/wallet');
    expect(screen.getByRole('status', { name: 'Loading your wallet' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'We couldn’t load your wallet' }),
    ).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Available' })).toHaveTextContent('380 pts');
  });

  test('a 401 ends the session on the sign-in screen', async () => {
    localStorage.setItem('bayanihan.signed-in', '1');
    server.use(
      http.get(apiUrl('/wallet'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    const { router } = await renderRoute('/wallet');
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toBe('?expired=1');
    localStorage.clear();
  });

  test('offline it keeps the last copy and turns both actions off', async () => {
    await renderRoute('/wallet');
    await screen.findByRole('region', { name: 'Available' });
    setOnline(false);
    expect(
      await screen.findByText(/Adding points and cashing out need a connection\./),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add points' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('link', { name: 'Cash out' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('a 429 on a refresh keeps what it had and counts down', async () => {
    let refuse = false;
    server.use(
      http.get(apiUrl('/wallet'), () =>
        refuse
          ? HttpResponse.json(moneyErrors.tooMany, { status: 429 })
          : HttpResponse.json({ data: benWallet }),
      ),
    );
    const { client } = await renderRoute('/wallet');
    await screen.findByRole('region', { name: 'Available' });
    refuse = true;
    await client.refetchQueries({ queryKey: ['wallet'], exact: true });
    expect(await screen.findByText(/Too many refreshes\./)).toHaveTextContent('0:4');
    expect(screen.getByRole('region', { name: 'Available' })).toHaveTextContent('380 pts');
  });

  test('suspended: read-only with the reason', async () => {
    wallet({
      cash_in: { ...walletExample.cash_in, allowed: false, blocked_reason: 'suspended' },
      cash_out: { ...walletExample.cash_out, allowed: false, blocked_reason: 'suspended' },
    });
    await renderRoute('/wallet');
    expect(await screen.findByRole('heading', { name: 'Your account is suspended' })).toBeVisible();
  });

  test('payments not live: a notice in place of the two actions', async () => {
    wallet({
      payments_live: false,
      cash_in: { ...walletExample.cash_in, allowed: false, blocked_reason: 'payments_not_live' },
      cash_out: { ...walletExample.cash_out, allowed: false, blocked_reason: 'payments_not_live' },
    });
    await renderRoute('/wallet');
    expect(
      await screen.findByRole('heading', { name: 'Adding and cashing out open soon' }),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Add points' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Cash out' })).toBeNull();
  });

  test.each([
    ['tier_too_low', 'Verify your ID to cash out', 'Verify your ID', '/verify'],
    ['reverify_required', 'Verify your ID again', 'Verify again', '/verify'],
    ['no_payout_account', 'Add a GCash or Maya number', 'Add a number', '/wallet/accounts/new'],
  ] as const)(
    'gate %s: one fix card with the button that fixes it',
    async (reason, title, action, to) => {
      gate(reason);
      await renderRoute('/wallet');
      expect(await screen.findByRole('heading', { name: title })).toBeVisible();
      expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', to);
    },
  );

  test('gate limit_reached says when the next cash-out can be made', async () => {
    gate('limit_reached');
    await renderRoute('/wallet');
    expect(await screen.findByRole('heading', { name: 'You cashed out today' })).toBeVisible();
    expect(
      screen.getByText(
        /^You can cash out once a day\. Next: \w{3} \d{1,2} \w{3}, from 12:00 AM\.$/,
      ),
    ).toBeVisible();
  });

  test('gate under_review: cash-out is paused, nothing to press', async () => {
    gate('under_review');
    await renderRoute('/wallet');
    expect(await screen.findByRole('heading', { name: 'Cash-out is paused' })).toBeVisible();
  });
});

describe('History', () => {
  test('every kind has its own words, amount and where it opens', async () => {
    history([everyKind]);
    await renderRoute('/wallet/history');
    const list = await screen.findByRole('list', { name: 'History' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('.font-semibold')?.textContent)).toEqual([
      'Points added',
      'Held for your task',
      'Paid for a task',
      'Task settled',
      'Points back from a task',
      'Fee',
      'Cash-out requested',
      'Cash-out paid',
      'Cash-out refunded',
      'Correction by our team',
    ]);
    expect(items[0]).toHaveTextContent('+500 pts₱500');
    expect(items[1]).toHaveTextContent('−400 pts+400 held');
    expect(items[3]).toHaveTextContent('0 pts−400 held');
    expect(items[6]).toHaveTextContent('−380 pts+380 cashing out');
    expect(within(items[0]!).getByRole('link')).toHaveAttribute(
      'href',
      '/wallet/cash-ins/01JC4CASH1N000000000000CI1',
    );
    expect(within(items[2]!).getByRole('link')).toHaveAttribute(
      'href',
      '/tasks/01JC4TASK0CA1NDAGAN0000T01',
    );
    expect(within(items[6]!).getByRole('link')).toHaveAttribute(
      'href',
      '/wallet/cash-outs/01JC4CASH0VT000000000000C1',
    );
    expect(within(items[5]!).queryByRole('link')).toBeNull();
    expect(within(items[9]!).queryByRole('link')).toBeNull();
    expect(screen.getByText('That’s everything since you joined.')).toBeVisible();
  });

  test('the filters keep only their kinds from the loaded pages and say so', async () => {
    history([everyKind]);
    await renderRoute('/wallet/history');
    await screen.findByRole('list', { name: 'History' });
    await userEvent.click(screen.getByRole('button', { name: 'Tasks' }));
    expect(
      within(screen.getByRole('list', { name: 'History' })).getAllByRole('listitem'),
    ).toHaveLength(5);
    expect(screen.getByText(/From your loaded history \(10 items\)/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Added' }));
    expect(
      within(screen.getByRole('list', { name: 'History' })).getAllByRole('listitem'),
    ).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cash-outs' }));
    expect(
      within(screen.getByRole('list', { name: 'History' })).getAllByRole('listitem'),
    ).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Cash-outs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('a filter empty so far, with older pages, offers to load older', async () => {
    history([[historyRow('task_paid')], [historyRow('cash_in')]]);
    await renderRoute('/wallet/history');
    await screen.findByRole('list', { name: 'History' });
    await userEvent.click(screen.getByRole('button', { name: 'Added' }));
    expect(screen.getByRole('heading', { name: 'No added points in the last 1' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Load older' }));
    expect(await screen.findByText('Points added')).toBeVisible();
  });

  test('a filter empty with no older pages says there are none', async () => {
    history([[historyRow('task_paid')]]);
    await renderRoute('/wallet/history');
    await screen.findByRole('list', { name: 'History' });
    await userEvent.click(screen.getByRole('button', { name: 'Cash-outs' }));
    expect(screen.getByRole('heading', { name: 'No cash-outs yet' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Added' }));
    expect(screen.getByRole('link', { name: 'Add points' })).toHaveAttribute('href', '/wallet/add');
  });

  test('all empty points to Browse', async () => {
    history([[]]);
    await renderRoute('/wallet/history');
    expect(await screen.findByRole('heading', { name: 'No points yet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Browse tasks' })).toHaveAttribute('href', '/');
  });

  test('a next page that fails can be tried again', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/wallet/history'), ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (!cursor) {
          return HttpResponse.json({
            data: [historyRow('task_paid')],
            meta: { next_cursor: 'c2', per_page: 20 },
          });
        }
        return fail
          ? HttpResponse.json(taskErrors.serverError, { status: 500 })
          : HttpResponse.json({
              data: [historyRow('cash_in')],
              meta: { next_cursor: null, per_page: 20 },
            });
      }),
    );
    await renderRoute('/wallet/history');
    await userEvent.click(await screen.findByRole('button', { name: 'Load older' }));
    expect(
      await screen.findByText('We couldn’t load more.', {}, { timeout: 10_000 }),
    ).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Points added')).toBeVisible();
  });

  test('a 422 cursor reloads from the top and says why', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/wallet/history'), ({ request }) => {
        calls += 1;
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor) return HttpResponse.json(taskErrors.badCursor, { status: 422 });
        return HttpResponse.json({
          data: [historyRow('task_paid')],
          meta: { next_cursor: 'old', per_page: 20 },
        });
      }),
    );
    await renderRoute('/wallet/history');
    await userEvent.click(await screen.findByRole('button', { name: 'Load older' }));
    expect(
      await screen.findByText(
        'Your history changed while you were away. We reloaded it from the top.',
      ),
    ).toBeVisible();
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(3));
  });

  test('a 429 while paging counts down', async () => {
    server.use(
      http.get(apiUrl('/wallet/history'), ({ request }) =>
        new URL(request.url).searchParams.get('cursor')
          ? HttpResponse.json(moneyErrors.tooMany, { status: 429 })
          : HttpResponse.json({
              data: [historyRow('task_paid')],
              meta: { next_cursor: 'c2', per_page: 20 },
            }),
      ),
    );
    await renderRoute('/wallet/history');
    await userEvent.click(await screen.findByRole('button', { name: 'Load older' }));
    expect(await screen.findByText(/Too many requests\. More history in/)).toHaveTextContent('0:4');
  });

  test('offline shows the loaded history with its time', async () => {
    history([everyKind]);
    await renderRoute('/wallet/history');
    await screen.findByRole('list', { name: 'History' });
    setOnline(false);
    expect(await screen.findByText(/^Showing history as of/)).toBeVisible();
  });
});
