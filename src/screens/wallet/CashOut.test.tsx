import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { memoryStore, setDraftStore } from '@/post/draft';
import { apiUrl } from '@/test/msw/handlers';
import {
  benWallet,
  cashOut,
  cashOutUlid,
  gcashAccount,
  mayaAccount,
  moneyErrors,
} from '@/test/msw/money';
import { server } from '@/test/msw/server';
import { taskErrors, walletExample } from '@/test/msw/tasks';
import { benMe } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { CashBlocked, Wallet } from '@/tasks/types';
import type { CashOut } from '@/wallet/types';

type Sent = { key: string | null; body: unknown };

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

function wallet(patch: Partial<Wallet> = {}) {
  server.use(
    http.get(apiUrl('/wallet'), () =>
      HttpResponse.json({ data: { ...benWallet, available: 1265, ...patch } }),
    ),
  );
}

function cashOuts(answer: () => Response) {
  const sent: Sent[] = [];
  server.use(
    http.post(apiUrl('/wallet/cash-outs'), async ({ request }) => {
      sent.push({ key: request.headers.get('Idempotency-Key'), body: await request.json() });
      return answer();
    }),
  );
  return sent;
}

function status(answer: CashOut) {
  server.use(
    http.get(apiUrl('/wallet/cash-outs/:ulid'), () => HttpResponse.json({ data: answer })),
  );
}

beforeEach(() => {
  setOnline(true);
  setDraftStore(memoryStore());
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: benMe })));
  wallet();
});

const review = () => screen.findByRole('button', { name: 'Review cash-out' });
const field = () => screen.getByRole('textbox', { name: 'Points to cash out' });

async function confirmIt(n = '1,000') {
  await userEvent.click(await review());
  const sheet = await screen.findByRole('dialog', { name: `Cash out ${n} pts?` });
  await userEvent.click(within(sheet).getByRole('button', { name: `Cash out ${n} pts` }));
  return sheet;
}

describe('Cash out', () => {
  test('1,000 to the default account by default, with the fee and what GCash receives', async () => {
    await renderRoute('/wallet/cash-out');
    await review();
    expect(field()).toHaveValue('1000');
    expect(screen.getByText('₱100 to ₱10,000 · once a day · 1,265 pts available')).toBeVisible();
    expect(screen.getByText('GCash •••• 4567')).toBeVisible();
    expect(screen.getByText('Default · in your verified name')).toBeVisible();
    expect(screen.getByText('15 pts')).toBeVisible();
    expect(screen.getByText('GCash receives').nextSibling).toHaveTextContent('₱985');
    await userEvent.click(screen.getByRole('button', { name: 'All 1,265' }));
    expect(field()).toHaveValue('1265');
    expect(screen.getByText('GCash receives').nextSibling).toHaveTextContent('₱1,250');
  });

  test('the picker cannot choose an account that is still cooling down', async () => {
    await renderRoute('/wallet/cash-out');
    await userEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const sheet = await screen.findByRole('dialog', { name: 'Send to' });
    expect(within(sheet).getByRole('button', { name: /Maya •••• 8812/ })).toBeDisabled();
    expect(within(sheet).getByRole('button', { name: /GCash •••• 4567/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(sheet).getByText(/^Usable from /)).toBeVisible();
  });

  test('review shows the confirm sheet; sending keeps one key and opens the status', async () => {
    const sent = cashOuts(() =>
      HttpResponse.json({ data: cashOut({ points: 1000, net_amount: 985 }) }, { status: 201 }),
    );
    status(cashOut({ points: 1000, net_amount: 985 }));
    const { router } = await renderRoute('/wallet/cash-out');
    await userEvent.click(await review());
    const sheet = await screen.findByRole('dialog', { name: 'Cash out 1,000 pts?' });
    expect(sheet).toHaveTextContent(
      '₱985 goes to GCash •••• 4567, in your verified name. You can’t cancel it once sent.',
    );
    expect(sheet).toHaveTextContent('Leaves 265 pts available. Your next cash-out: tomorrow.');
    expect(sent).toHaveLength(0);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Cash out 1,000 pts' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/wallet/cash-outs/${cashOutUlid}`),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[0]!.body).toEqual({ points: 1000, payout_account: gcashAccount.ulid });
    const card = await screen.findByRole('region', { name: 'Cash-out' });
    expect(within(card).getByText('₱985')).toBeVisible();
  });

  test('less than the minimum, or more than available, is stopped before review', async () => {
    const sent = cashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 201 }));
    await renderRoute('/wallet/cash-out');
    await review();
    await userEvent.clear(field());
    await userEvent.type(field(), '50');
    await userEvent.click(await review());
    expect(screen.getByText('Cash out at least 100 pts.')).toBeVisible();
    await userEvent.clear(field());
    await userEvent.type(field(), '1500');
    expect(
      screen.getByText('You have 1,265 pts available. Points held for tasks can’t be cashed out.'),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  test('a lost answer is unconfirmed: Check again, after a reload, sends the same key and body', async () => {
    let fail = true;
    const sent = cashOuts(() =>
      fail
        ? HttpResponse.json(taskErrors.serverError, { status: 503 })
        : HttpResponse.json({ data: cashOut({ points: 1000 }) }, { status: 200 }),
    );
    status(cashOut({ points: 1000 }));
    const first = await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t hear back. Your cash-out may have gone through. Checking again won’t send it twice.',
    );
    first.unmount();

    const { router } = await renderRoute('/wallet/cash-out');
    expect(await screen.findByRole('button', { name: 'Check again' })).toBeEnabled();
    expect(field()).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    expect(sent).toHaveLength(1);
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/wallet/cash-outs/${cashOutUlid}`),
    );
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  test('when the cash-out can’t be kept on the phone, nothing is sent and the page says so', async () => {
    setDraftStore({ ...memoryStore(), put: () => Promise.reject(new Error('quota')) });
    const sent = cashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 201 }));
    const { router } = await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(
      await screen.findByText(
        'We couldn’t keep this cash-out on your phone, so nothing was sent. Try again.',
      ),
    ).toBeVisible();
    expect(sent).toEqual([]);
    expect(router.state.location.pathname).toBe('/wallet/cash-out');
  });

  test('409 INSUFFICIENT_POINTS shows on the amount', async () => {
    cashOuts(() => HttpResponse.json(moneyErrors.insufficient, { status: 409 }));
    await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(
      await screen.findByText(
        'You have 1,265 pts available. Points held for tasks can’t be cashed out.',
      ),
    ).toBeVisible();
  });

  test('409 cooling down: says when, and another account can be picked', async () => {
    accountsWithUsableMaya();
    cashOuts(() => HttpResponse.json(moneyErrors.coolingDown, { status: 409 }));
    await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^GCash •••• 4567 was added recently\. It can receive cash-outs from \w{3} \d{1,2} \w{3}, .+\. Pick another account or wait\.$/,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Pick another account' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Send to' })).getByRole('button', {
        name: /Maya •••• 8812/,
      }),
    );
    expect(screen.getByText('Maya receives')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test.each([
    [moneyErrors.frozen, 409, 'Cash-out is paused'],
    [moneyErrors.cashOutDaily, 409, 'You cashed out today'],
    [moneyErrors.reverify, 403, 'Verify your ID again'],
    [{ message: 'x', code: 'ACCOUNT_SUSPENDED', errors: {} }, 403, 'Your account is suspended'],
    [moneyErrors.notLive, 503, 'Cashing out isn’t open yet'],
  ])('refusal %# has its own screen', async (error, code, title) => {
    cashOuts(() => HttpResponse.json(error, { status: code }));
    await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  });

  test('a conflict asks to check and send again; a 422 shows on the field', async () => {
    let answer = () =>
      HttpResponse.json(
        { message: 'x', code: 'IDEMPOTENCY_CONFLICT', errors: {} },
        { status: 409 },
      );
    cashOuts(() => answer());
    await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something changed since you tapped. Check the amount and account, then send again.',
    );
    answer = () => HttpResponse.json(moneyErrors.pointsTooLow, { status: 422 });
    await confirmIt();
    expect(await screen.findByText('Cash out at least 100 points.')).toBeVisible();
  });

  test('a 429 counts down on the button', async () => {
    cashOuts(() =>
      HttpResponse.json(moneyErrors.tooMany, { status: 429, headers: { 'Retry-After': '42' } }),
    );
    await renderRoute('/wallet/cash-out');
    await confirmIt();
    expect(await screen.findByRole('button', { name: /^Review cash-out · 0:4\d$/ })).toBeDisabled();
  });

  test('offline: nothing can be sent', async () => {
    await renderRoute('/wallet/cash-out');
    await review();
    setOnline(false);
    expect(
      await screen.findByText('You’re offline. Cashing out needs a connection.'),
    ).toBeVisible();
    expect(await review()).toBeDisabled();
  });

  test.each([
    ['tier_too_low', 'Verify your ID to cash out'],
    ['no_payout_account', 'Add a GCash or Maya number'],
    ['limit_reached', 'You cashed out today'],
    ['under_review', 'Cash-out is paused'],
  ] as [CashBlocked, string][])(
    'the %s gate is the blocked screen here too',
    async (reason, title) => {
      wallet({ cash_out: { ...walletExample.cash_out, allowed: false, blocked_reason: reason } });
      await renderRoute('/wallet/cash-out');
      expect(await screen.findByRole('heading', { name: title })).toBeVisible();
      expect(screen.queryByRole('textbox')).toBeNull();
    },
  );
});

function accountsWithUsableMaya() {
  server.use(
    http.get(apiUrl('/wallet/payout-accounts'), () =>
      HttpResponse.json({
        data: [gcashAccount, { ...mayaAccount, usable_from: '2026-11-13T02:00:00Z' }],
      }),
    ),
  );
}

describe('Cash-out status', () => {
  test.each([
    ['requested', 'Requested', ['Requested', 'Sending to GCash', 'Paid']],
    ['processing', 'Processing', ['Processing', 'Sending to GCash', 'Paid']],
    [
      'failed',
      'Failed',
      [/^Requested /, 'GCash didn’t accept it', 'Our team retries or returns them'],
    ],
  ] as const)('%s: a timeline in plain words', async (state, badge, titles) => {
    status(cashOut({ status: state }));
    await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
    const summary = await screen.findByRole('region', { name: 'Cash-out' });
    expect(summary).toHaveTextContent('₱365');
    expect(summary).toHaveTextContent('380 pts − 15 pts fee → GCash •••• 4567');
    expect(within(summary).getByText(badge)).toBeVisible();
    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
    titles.forEach((title, index) =>
      expect(steps[index]!.querySelector('.font-semibold')!.textContent).toMatch(title),
    );
  });

  test.each([
    ['a 403', 403, { message: 'x', code: 'FORBIDDEN', errors: {} }],
    ['a 404', 404, taskErrors.notFound],
    ['a 429', 429, { message: 'x', code: 'TOO_MANY_REQUESTS', errors: {} }],
  ])('stops asking after %s', async (_, code, error) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let asked = 0;
      server.use(
        http.get(apiUrl('/wallet/cash-outs/:ulid'), () => {
          asked += 1;
          return asked === 1
            ? HttpResponse.json({ data: cashOut({ status: 'processing' }) })
            : HttpResponse.json(error, { status: code });
        }),
      );
      await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
      await screen.findByRole('region', { name: 'Cash-out' });
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      await waitFor(() => expect(asked).toBe(2));
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a 500 makes it wait longer, then it keeps asking', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let asked = 0;
      server.use(
        http.get(apiUrl('/wallet/cash-outs/:ulid'), () => {
          asked += 1;
          return asked === 2
            ? HttpResponse.json(taskErrors.serverError, { status: 500 })
            : HttpResponse.json({ data: cashOut({ status: 'processing' }) });
        }),
      );
      await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
      await screen.findByRole('region', { name: 'Cash-out' });
      await act(() => vi.advanceTimersByTimeAsync(16_000));
      await waitFor(() => expect(asked).toBe(2));
      await act(() => vi.advanceTimersByTimeAsync(25_000));
      expect(asked).toBe(2);
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(asked).toBe(3);
      await act(() => vi.advanceTimersByTimeAsync(16_000));
      expect(asked).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  test('paid says when and where', async () => {
    status(cashOut({ status: 'paid', paid_at: '2027-01-15T06:33:00Z' }));
    await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
    expect(
      await screen.findByText(/^Paid \w{3} \d{1,2} \w{3}, .+ · ₱365 to GCash •••• 4567$/),
    ).toBeVisible();
  });

  test('refunded says the points, fee included, are back', async () => {
    status(cashOut({ status: 'refunded' }));
    await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
    expect(await screen.findByText('Returned from GCash •••• 4567')).toBeVisible();
    expect(
      screen.getByText('All 380 pts, fee included. You can cash out again today.'),
    ).toBeVisible();
  });

  test('loading says so', async () => {
    server.use(
      http.get(apiUrl('/wallet/cash-outs/:ulid'), async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
    expect(await screen.findByRole('status', { name: 'Loading the cash-out' })).toBeInTheDocument();
  });

  test('not found: it may belong to another account', async () => {
    server.use(
      http.get(apiUrl('/wallet/cash-outs/:ulid'), () =>
        HttpResponse.json({ message: 'x', code: 'NOT_FOUND', errors: {} }, { status: 404 }),
      ),
    );
    await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
    expect(
      await screen.findByRole('heading', { name: 'We can’t find this cash-out' }),
    ).toBeVisible();
  });

  test('offline keeps the last status with its time', async () => {
    status(cashOut({ status: 'processing' }));
    await renderRoute(`/wallet/cash-outs/${cashOutUlid}`);
    await screen.findByRole('region', { name: 'Cash-out' });
    setOnline(false);
    expect(await screen.findByText(/^Status as of /)).toBeVisible();
  });
});
