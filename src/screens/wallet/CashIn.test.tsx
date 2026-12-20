import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from 'vitest';
import { emptyDraft, memoryStore, saveDraft, setDraftStore } from '@/post/draft';
import { apiUrl } from '@/test/msw/handlers';
import { benWallet, cashIn, cashInUlid, checkoutUrl, moneyErrors } from '@/test/msw/money';
import { server } from '@/test/msw/server';
import { taskErrors } from '@/test/msw/tasks';
import { anaMe, benMe } from '@/test/msw/work';
import { announceAccount } from '@/auth/crossTab';
import { meQuery } from '@/auth/session';
import { renderRoute } from '@/test/renderRoute';
import { moneyTimeout, trackCashIn, trackedCashIns } from '@/wallet/attempts';
import type { CashIn } from '@/wallet/types';
import { pollEvery } from './CashInCards';

type Sent = { key: string | null; body: unknown };

let opened: { location: { href: string }; close: ReturnType<typeof vi.fn>; opener: unknown };
let openSpy: MockInstance<typeof window.open>;

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

function cashIns(answer: () => Response | Promise<Response>) {
  const sent: Sent[] = [];
  server.use(
    http.post(apiUrl('/wallet/cash-ins'), async ({ request }) => {
      sent.push({ key: request.headers.get('Idempotency-Key'), body: await request.json() });
      return answer();
    }),
  );
  return sent;
}

function reads(...answers: CashIn[]) {
  let index = 0;
  server.use(
    http.get(apiUrl('/wallet/cash-ins/:ulid'), () => {
      const answer = answers[Math.min(index, answers.length - 1)]!;
      index += 1;
      return HttpResponse.json({ data: answer });
    }),
  );
}

beforeEach(() => {
  setOnline(true);
  setDraftStore(memoryStore());
  opened = { location: { href: '' }, close: vi.fn(), opener: {} };
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => opened as unknown as Window);
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: benMe })));
});

afterEach(() => {
  openSpy.mockRestore();
  moneyTimeout.ms = 30_000;
});

const continueButton = (name = 'Continue to GCash · ₱500') => screen.findByRole('button', { name });

describe('Add points', () => {
  test('from Wallet: 500 by default, Maya can be chosen, and the payment page opens in the window the tap opened', async () => {
    const sent = cashIns(() =>
      HttpResponse.json({ data: cashIn({ channel: 'maya' }) }, { status: 201 }),
    );
    const { router } = await renderRoute('/wallet/add');
    expect(await screen.findByText('₱50 to ₱10,000 at a time · ₱18,750 left today')).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'Maya' }));
    expect(
      screen.getByText(
        'Maya adds its own fee on top; you see the total on the payment page before you pay.',
      ),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Continue to Maya · ₱500' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/wallet'));
    expect(openSpy).toHaveBeenCalledWith('', '_blank');
    expect(opened.opener).toBeNull();
    expect(opened.location.href).toBe(checkoutUrl);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ points: 500, channel: 'maya' });
    expect(sent[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('a chip sets the amount; out-of-range and over-today amounts are stopped before sending', async () => {
    const sent = cashIns(() => HttpResponse.json({ data: cashIn() }, { status: 201 }));
    await renderRoute('/wallet/add');
    const field = await screen.findByRole('textbox', { name: 'Points to add' });
    await userEvent.click(screen.getByRole('button', { name: '1,000' }));
    expect(field).toHaveValue('1000');
    await userEvent.clear(field);
    await userEvent.type(field, '30');
    await userEvent.click(screen.getByRole('button', { name: 'Continue to GCash · ₱30' }));
    expect(screen.getByText('Add at least 50 pts.')).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    await userEvent.clear(field);
    await userEvent.type(field, '12000');
    expect(screen.getByText('Add at most 10,000 pts at a time.')).toBeVisible();
    expect(sent).toHaveLength(0);
    expect(openSpy).not.toHaveBeenCalled();
  });

  test('pop-up blocked: Wallet shows the pending card with a link to the payment page', async () => {
    openSpy.mockImplementation(() => null);
    cashIns(() => HttpResponse.json({ data: cashIn() }, { status: 201 }));
    reads(cashIn());
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(
      await screen.findByText('Your browser blocked the payment page. Open it to finish paying.'),
    ).toBeVisible();
    const link = screen.getByRole('link', { name: 'Open the payment page' });
    expect(link).toHaveAttribute('href', checkoutUrl);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('a payment page address that is not https is never opened', async () => {
    cashIns(() =>
      HttpResponse.json(
        { data: cashIn({ checkout_url: 'http://pay.example.com/checkout/x' }) },
        { status: 201 },
      ),
    );
    reads(cashIn({ checkout_url: 'http://pay.example.com/checkout/x' }));
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByText(/^Adding 500 pts · waiting for GCash$/)).toBeVisible();
    expect(opened.location.href).toBe('');
    expect(opened.close).toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Open the payment page' })).toBeNull();
  });

  test.each([
    [moneyErrors.dailyMax, 409, 'You can add up to 20,000 pts a day. Left today: 18,750 pts.'],
    [
      moneyErrors.openPayments,
      409,
      'You can have 3 open payments at a time. A cancelled or declined one still counts until shortly after it expires.',
    ],
    [
      { message: 'Conflict.', code: 'IDEMPOTENCY_CONFLICT', errors: {} },
      409,
      'Something changed since you tapped. Check the amount and send again.',
    ],
  ])('a refusal is said on the form and the window is closed: %#', async (error, status, text) => {
    cashIns(() => HttpResponse.json(error, { status }));
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(opened.close).toHaveBeenCalled();
    expect(await continueButton()).toBeEnabled();
  });

  test('a 422 on points shows on the field', async () => {
    cashIns(() =>
      HttpResponse.json(
        { message: 'x', code: 'VALIDATION_FAILED', errors: { points: ['Add at least 50 pts.'] } },
        { status: 422 },
      ),
    );
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByText('Add at least 50 pts.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Points to add' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  test.each([
    [moneyErrors.tierTooLow, 'Finish your profile first', 'Finish profile'],
    [
      { message: 'x', code: 'ACCOUNT_SUSPENDED', errors: {} },
      'Your account is suspended',
      'Go to Wallet',
    ],
    [moneyErrors.notLive, 'Adding points isn’t open yet', 'Go to Wallet'],
  ])('a 403 or 503 refusal has its own screen: %#', async (error, title, action) => {
    cashIns(() =>
      HttpResponse.json(error, { status: error.code === 'PAYMENTS_NOT_LIVE' ? 503 : 403 }),
    );
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByRole('link', { name: action })).toBeVisible();
  });

  test('a 429 keeps the same key and counts down on the button', async () => {
    const sent = cashIns(() =>
      HttpResponse.json(moneyErrors.tooMany, { status: 429, headers: { 'Retry-After': '42' } }),
    );
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Too many tries in a short time\. You can try again in 0:4\d\./,
    );
    expect(screen.getByRole('button', { name: /^Try again in 0:4\d$/ })).toBeDisabled();
    expect(sent).toHaveLength(1);
  });

  test('a lost answer is unconfirmed: only Check again, with the same key and body, even after a reload', async () => {
    let fail = true;
    const sent = cashIns(() =>
      fail
        ? HttpResponse.json(taskErrors.serverError, { status: 500 })
        : HttpResponse.json({ data: cashIn() }, { status: 201 }),
    );
    reads(cashIn());
    const first = await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t hear back from Bayanihan.',
    );
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
    first.unmount();

    await renderRoute('/wallet/add');
    expect(await screen.findByRole('button', { name: 'Check again' })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: 'Points to add' })).toHaveAttribute('readonly');
    expect(sent).toHaveLength(1);
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText(/^Adding 500 pts · waiting for GCash$/)).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  test('a timeout is unconfirmed too, and nothing is sent again by itself', async () => {
    moneyTimeout.ms = 50;
    const sent = cashIns(async () => {
      await delay(500);
      return HttpResponse.json({ data: cashIn() }, { status: 201 });
    });
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('button', { name: 'Check again' })).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(sent).toHaveLength(1);
  });

  test('a 502 from the provider is unconfirmed; Check again shows the failed payment it left', async () => {
    let first = true;
    const sent = cashIns(() => {
      if (first) {
        first = false;
        return HttpResponse.json(moneyErrors.providerDown, { status: 502 });
      }
      return HttpResponse.json(
        {
          data: cashIn({
            status: 'failed',
            failure_reason: 'provider_unavailable',
            checkout_url: null,
          }),
        },
        { status: 201 },
      );
    });
    reads(cashIn({ status: 'failed', failure_reason: 'provider_unavailable', checkout_url: null }));
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'GCash or Maya didn’t answer in time.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('GCash couldn’t take the payment')).toBeVisible();
    expect(sent[1]!.key).toBe(sent[0]!.key);
  });

  test('when the payment can’t be kept on the phone, nothing is sent and the page says so', async () => {
    setDraftStore({ ...memoryStore(), put: () => Promise.reject(new Error('quota')) });
    const sent = cashIns(() => HttpResponse.json({ data: cashIn() }, { status: 201 }));
    await renderRoute('/wallet/add');
    await userEvent.click(await continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t keep this payment on your phone, so nothing was sent. Try again.',
    );
    expect(sent).toEqual([]);
    expect(opened.close).toHaveBeenCalled();
    expect(await continueButton()).toBeEnabled();
  });

  test('a ?paid=1 address or a message from another window changes nothing', async () => {
    await trackCashIn(benMe.ulid, {
      ulid: cashInUlid,
      points: 500,
      channel: 'gcash',
      forTask: false,
      created_at: Date.now(),
    });
    reads(cashIn());
    server.use(http.get(apiUrl('/wallet'), () => HttpResponse.json({ data: benWallet })));
    await renderRoute('/wallet?paid=1&status=paid&cash_in=' + cashInUlid);
    await screen.findByText(/^Adding 500 pts · waiting for GCash$/);
    act(() => {
      window.postMessage({ type: 'paid', cash_in: cashInUlid, status: 'paid' }, '*');
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole('region', { name: 'Available' })).toHaveTextContent('380 pts');
    expect(screen.getByText(/^Adding 500 pts · waiting for GCash$/)).toBeVisible();
    expect(screen.queryByText('500 pts added')).toBeNull();
    expect(await trackedCashIns(benMe.ulid)).toEqual([
      expect.objectContaining({ ulid: cashInUlid }),
    ]);
  });

  test('offline: the button is off and says why', async () => {
    await renderRoute('/wallet/add');
    await continueButton();
    setOnline(false);
    expect(
      await screen.findByText('You’re offline. Adding points needs a connection.'),
    ).toBeVisible();
    expect(await continueButton()).toBeDisabled();
  });
});

describe('Waiting for the payment on Wallet', () => {
  beforeEach(() => {
    server.use(http.get(apiUrl('/wallet'), () => HttpResponse.json({ data: benWallet })));
  });

  async function tracked(forTask = false, dismissed = false) {
    await trackCashIn(benMe.ulid, {
      ulid: cashInUlid,
      points: 500,
      channel: 'gcash',
      forTask,
      created_at: Date.now(),
      ...(dismissed ? { dismissed: true } : {}),
    });
  }

  test('pending: the card says it is not in the balance yet, and the sheet gives the details', async () => {
    await tracked();
    reads(cashIn());
    await renderRoute('/wallet');
    const card = await screen.findByRole('button', { name: /Adding 500 pts · waiting for GCash/ });
    expect(card).toHaveTextContent('Not in your balance yet. If you paid, don’t pay again');
    expect(screen.getByRole('region', { name: 'Available' })).toHaveTextContent('380 pts');
    await userEvent.click(card);
    const sheet = await screen.findByRole('dialog', { name: 'Adding 500 pts' });
    expect(within(sheet).getByText('₱512.50')).toBeVisible();
    expect(
      within(sheet).getByRole('link', { name: 'Open the payment page again' }),
    ).toHaveAttribute('href', checkoutUrl);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('offline while waiting: the card stays, and asking pauses until the connection is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await tracked();
      let asked = 0;
      server.use(
        http.get(apiUrl('/wallet/cash-ins/:ulid'), () => {
          asked += 1;
          return HttpResponse.json({ data: cashIn() });
        }),
      );
      await renderRoute('/wallet');
      await screen.findByRole('button', { name: /Adding 500 pts · waiting for GCash/ });
      await waitFor(() => expect(asked).toBeGreaterThan(0));
      act(() => setOnline(false));
      const before = asked;
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(asked).toBe(before);
      expect(
        screen.getByRole('button', { name: /Adding 500 pts · waiting for GCash/ }),
      ).toBeVisible();
      act(() => setOnline(true));
      await act(() => vi.advanceTimersByTimeAsync(6_000));
      expect(asked).toBeGreaterThan(before);
    } finally {
      vi.useRealTimers();
    }
  });

  test('the status page for a payment this account can’t see says so', async () => {
    server.use(
      http.get(apiUrl('/wallet/cash-ins/:ulid'), () =>
        HttpResponse.json({ message: 'x', code: 'NOT_FOUND', errors: {} }, { status: 404 }),
      ),
    );
    await renderRoute(`/wallet/cash-ins/01JC4CASH1N000000000000C91`);
    expect(
      await screen.findByRole('heading', { name: 'We can’t find this payment' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to Wallet' })).toHaveAttribute('href', '/wallet');
  });

  test('the status page asks every 5 s for two minutes, then every 15 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let asked = 0;
      server.use(
        http.get(apiUrl('/wallet/cash-ins/:ulid'), () => {
          asked += 1;
          return HttpResponse.json({ data: cashIn() });
        }),
      );
      await renderRoute(`/wallet/cash-ins/01JC4CASH1N000000000000C91`);
      await screen.findByText('Waiting for GCash');
      await act(() => vi.advanceTimersByTimeAsync(3 * 60_000));
      const before = asked;
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(asked - before).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test.each([
    ['a 403', 403, { message: 'x', code: 'FORBIDDEN', errors: {} }],
    ['a 404', 404, { message: 'x', code: 'NOT_FOUND', errors: {} }],
    ['a 429', 429, moneyErrors.tooMany],
  ])('the status page stops asking after %s', async (_, status, error) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let asked = 0;
      server.use(
        http.get(apiUrl('/wallet/cash-ins/:ulid'), () => {
          asked += 1;
          return asked === 1
            ? HttpResponse.json({ data: cashIn() })
            : HttpResponse.json(error, { status });
        }),
      );
      await renderRoute(`/wallet/cash-ins/01JC4CASH1N000000000000C91`);
      await screen.findByText('Waiting for GCash');
      await act(() => vi.advanceTimersByTimeAsync(6_000));
      await waitFor(() => expect(asked).toBe(2));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(asked).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test.each([
    ['a 500', 1, () => HttpResponse.json(taskErrors.serverError, { status: 500 })],
    ['a 502 without a code', 1, () => new HttpResponse('Bad gateway', { status: 502 })],
  ])('the status page waits longer after %s, then keeps asking', async (_, tries, failure) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let asked = 0;
      server.use(
        http.get(apiUrl('/wallet/cash-ins/:ulid'), () => {
          asked += 1;
          return asked >= 2 && asked < 2 + tries
            ? failure()
            : HttpResponse.json({ data: cashIn() });
        }),
      );
      await renderRoute(`/wallet/cash-ins/01JC4CASH1N000000000000C91`);
      await screen.findByText('Waiting for GCash');
      await act(() => vi.advanceTimersByTimeAsync(6_000));
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      const afterFailure = asked;
      expect(afterFailure).toBe(1 + tries);
      // The failure came at about 5 s: nothing until 30 s after it, then every 5 s again.
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(asked).toBe(afterFailure);
      await act(() => vi.advanceTimersByTimeAsync(7_000));
      expect(asked).toBe(afterFailure + 1);
      await act(() => vi.advanceTimersByTimeAsync(5_000));
      expect(asked).toBe(afterFailure + 2);
    } finally {
      vi.useRealTimers();
    }
  });

  test('paid: a toast, the new balance, and the card is gone', async () => {
    await tracked();
    let paid = false;
    server.use(
      http.get(apiUrl('/wallet/cash-ins/:ulid'), () =>
        HttpResponse.json({
          data: cashIn(paid ? { status: 'paid', paid_at: '2027-01-15T01:15:00Z' } : {}),
        }),
      ),
      http.get(apiUrl('/wallet'), () =>
        HttpResponse.json({ data: { ...benWallet, available: paid ? 880 : 380 } }),
      ),
    );
    const { client } = await renderRoute('/wallet');
    await screen.findByText(/^Adding 500 pts · waiting for GCash$/);
    paid = true;
    await act(() => client.refetchQueries({ queryKey: ['wallet', 'cash-in', cashInUlid] }));
    expect(await screen.findByText('500 pts added')).toBeVisible();
    expect(await screen.findByRole('region', { name: 'Available' })).toHaveTextContent('880 pts');
    expect(screen.queryByText(/waiting for GCash/)).toBeNull();
    await waitFor(async () => expect(await trackedCashIns(benMe.ulid)).toEqual([]));
  });

  test('paid for a task: the toast goes back to the task', async () => {
    await saveDraft({
      ...emptyDraft(benMe.ulid),
      title: 'Clean the roof gutter',
      points: 400,
      step: 3,
    });
    await tracked(true);
    reads(cashIn({ status: 'paid', paid_at: '2027-01-15T01:15:00Z' }));
    // The wallet already holds the credit when the paid status is read; the toast must not add it twice.
    server.use(
      http.get(apiUrl('/wallet'), () =>
        HttpResponse.json({ data: { ...benWallet, available: 880 } }),
      ),
    );
    await renderRoute('/wallet');
    expect(await screen.findByText('500 pts added · 880 pts available')).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Back to your task' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Post a task · step 3 of 3' }),
    ).toBeInTheDocument();
  });

  test('paid for a task while the wallet can’t be re-read: the toast leaves out the balance', async () => {
    await tracked(true);
    reads(cashIn({ status: 'paid', paid_at: '2027-01-15T01:15:00Z' }));
    let walletReads = 0;
    server.use(
      http.get(apiUrl('/wallet'), () => {
        walletReads += 1;
        return walletReads === 1
          ? HttpResponse.json({ data: benWallet })
          : HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 500 });
      }),
    );
    await renderRoute('/wallet');
    expect(await screen.findByText('500 pts added')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to your task' })).toBeVisible();
    expect(screen.queryByText(/pts available/)).toBeNull();
  });

  function slowWalletReread() {
    let walletReads = 0;
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.get(apiUrl('/wallet'), async () => {
        walletReads += 1;
        if (walletReads > 1) await answered;
        return HttpResponse.json({
          data: { ...benWallet, available: walletReads > 1 ? 880 : 380 },
        });
      }),
    );
    return { answer, reread: () => walletReads > 1 };
  }

  test('leaving Wallet while the balance is re-read: the toast never pulls you back', async () => {
    await tracked(true);
    reads(cashIn({ status: 'paid', paid_at: '2027-01-15T01:15:00Z' }));
    const wallet = slowWalletReread();
    const { router } = await renderRoute('/wallet');
    await waitFor(() => expect(wallet.reread()).toBe(true));
    await act(() => router.navigate('/wallet/history'));
    wallet.answer();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(router.state.location.pathname).toBe('/wallet/history');
    expect(screen.queryByText(/^500 pts added/)).toBeNull();
  });

  test('another account signing in while the balance is re-read: no toast for the old account', async () => {
    await tracked(true);
    reads(cashIn({ status: 'paid', paid_at: '2027-01-15T01:15:00Z' }));
    const wallet = slowWalletReread();
    const { client } = await renderRoute('/wallet');
    await waitFor(() => expect(wallet.reread()).toBe(true));
    server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: anaMe })));
    announceAccount(anaMe.ulid);
    await waitFor(() => expect(client.getQueryData(meQuery.queryKey)?.ulid).toBe(anaMe.ulid));
    wallet.answer();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(/^500 pts added/)).toBeNull();
  });

  test.each([
    ['declined', 'failed', 'GCash declined adding 500 pts', 'Try again'],
    ['cancelled', 'failed', 'You cancelled adding 500 pts', 'Try again'],
    ['provider_error', 'failed', 'GCash couldn’t take the payment', 'Try again'],
    [null, 'expired', 'The payment page for 500 pts closed', 'Start again'],
  ] as const)(
    '%s %s stays as a card with a way to start again',
    async (reason, status, title, action) => {
      await tracked();
      reads(cashIn({ status, failure_reason: reason }));
      await renderRoute('/wallet');
      expect(await screen.findByText(title)).toBeVisible();
      expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', '/wallet/add');
      await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      await waitFor(() => expect(screen.queryByText(title)).toBeNull());
    },
  );

  test('still pending long after the page closed: polling has stopped, so the card says it closed', async () => {
    await tracked();
    const closed = new Date(Date.now() - 10 * 60_000).toISOString();
    reads(cashIn({ expires_at: closed }));
    await renderRoute('/wallet');
    expect(await screen.findByText('The payment page for 500 pts closed')).toBeVisible();
    expect(screen.queryByText(/waiting for GCash/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Start again' })).toHaveAttribute(
      'href',
      '/wallet/add',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() =>
      expect(screen.queryByText('The payment page for 500 pts closed')).toBeNull(),
    );
    expect(await trackedCashIns(benMe.ulid)).toEqual([
      expect.objectContaining({ ulid: cashInUlid, dismissed: true }),
    ]);
  });

  test('a dismissed expired page that is paid late still says so', async () => {
    await tracked(false, true);
    reads(cashIn({ status: 'paid', paid_at: '2027-01-15T01:15:00Z' }));
    await renderRoute('/wallet');
    expect(await screen.findByText('500 pts arrived from GCash after all')).toBeVisible();
  });

  test('a payment from another account on this phone is quietly forgotten', async () => {
    await tracked();
    server.use(
      http.get(apiUrl('/wallet/cash-ins/:ulid'), () =>
        HttpResponse.json(
          { message: 'Not found.', code: 'NOT_FOUND', errors: {} },
          { status: 404 },
        ),
      ),
    );
    await renderRoute('/wallet');
    await screen.findByRole('region', { name: 'Available' });
    await waitFor(async () => expect(await trackedCashIns(benMe.ulid)).toEqual([]));
  });

  test('polling: every 5 s for two minutes, then every 15 s, and stops once settled or long expired', () => {
    const start = Date.parse('2027-01-15T01:13:00Z');
    expect(pollEvery(cashIn(), start, start + 60_000)).toBe(5_000);
    expect(pollEvery(cashIn(), start, start + 3 * 60_000)).toBe(15_000);
    expect(pollEvery(cashIn({ status: 'paid' }), start, start)).toBe(false);
    expect(
      pollEvery(cashIn({ expires_at: '2027-01-15T01:23:00Z' }), start, start + 16 * 60_000),
    ).toBe(false);
  });
});
