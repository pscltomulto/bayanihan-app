import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test } from 'vitest';
import { memoryStore, setDraftStore } from '@/post/draft';
import { apiUrl } from '@/test/msw/handlers';
import { benWallet, gcashAccount, mayaAccount, moneyErrors } from '@/test/msw/money';
import { server } from '@/test/msw/server';
import { taskErrors, walletExample } from '@/test/msw/tasks';
import { benMe } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { Wallet } from '@/tasks/types';
import type { PayoutAccount } from '@/wallet/types';

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

function accounts(list: PayoutAccount[]) {
  server.use(http.get(apiUrl('/wallet/payout-accounts'), () => HttpResponse.json({ data: list })));
}

function wallet(patch: Partial<Wallet>) {
  server.use(
    http.get(apiUrl('/wallet'), () => HttpResponse.json({ data: { ...benWallet, ...patch } })),
  );
}

beforeEach(() => {
  setOnline(true);
  setDraftStore(memoryStore());
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: benMe })));
  wallet({});
});

const list = () => screen.findByRole('list', { name: 'Payout accounts' });

describe('Payout accounts', () => {
  test('lists masked numbers, the default, and when a new one can be used', async () => {
    await renderRoute('/wallet/accounts');
    const items = within(await list()).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('GCash •••• 4567Default');
    expect(items[1]).toHaveTextContent(/^Maya •••• 8812Usable from \w{3} \d{1,2} \w{3}, /);
    expect(
      screen.getByText(
        'Payouts go only to numbers in your ID-verified name. Up to 3 accounts. To change a number, remove it and add the new one.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add a GCash or Maya number' })).toHaveAttribute(
      'href',
      '/wallet/accounts/new',
    );
  });

  test('make default sends is_default and says so', async () => {
    let body: unknown = null;
    server.use(
      http.patch(apiUrl('/wallet/payout-accounts/:ulid'), async ({ request, params }) => {
        body = { ulid: params.ulid, ...((await request.json()) as object) };
        return HttpResponse.json({ data: { ...mayaAccount, is_default: true } });
      }),
    );
    await renderRoute('/wallet/accounts');
    await list();
    await userEvent.click(screen.getByRole('button', { name: 'More for Maya •••• 8812' }));
    const sheet = await screen.findByRole('dialog', { name: 'Maya •••• 8812' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Make default' }));
    expect(await screen.findByText('Maya •••• 8812 is now your default')).toBeVisible();
    expect(body).toEqual({ ulid: mayaAccount.ulid, is_default: true });
  });

  test('the default has no Make default; remove asks first and can be kept', async () => {
    let removed = 0;
    server.use(
      http.delete(apiUrl('/wallet/payout-accounts/:ulid'), () => {
        removed += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await renderRoute('/wallet/accounts');
    await list();
    await userEvent.click(screen.getByRole('button', { name: 'More for GCash •••• 4567' }));
    const sheet = await screen.findByRole('dialog', { name: 'GCash •••• 4567' });
    expect(within(sheet).queryByRole('button', { name: 'Make default' })).toBeNull();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove GCash •••• 4567?' });
    expect(dialog).toHaveTextContent(
      'Cash-outs already sent there still go to it. Adding it back starts a new 24-hour wait.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));
    expect(removed).toBe(0);

    await userEvent.click(screen.getByRole('button', { name: 'More for GCash •••• 4567' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'GCash •••• 4567' })).getByRole('button', {
        name: 'Remove',
      }),
    );
    accounts([mayaAccount]);
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    expect(await screen.findByText('GCash •••• 4567 removed')).toBeVisible();
    expect(removed).toBe(1);
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Payout accounts' })).getAllByRole('listitem'),
      ).toHaveLength(1),
    );
  });

  test('an account removed elsewhere: says so and reloads the list', async () => {
    server.use(
      http.patch(apiUrl('/wallet/payout-accounts/:ulid'), () =>
        HttpResponse.json(
          { message: 'Resource not found.', code: 'NOT_FOUND', errors: {} },
          { status: 404 },
        ),
      ),
    );
    await renderRoute('/wallet/accounts');
    await list();
    await userEvent.click(screen.getByRole('button', { name: 'More for Maya •••• 8812' }));
    accounts([gcashAccount]);
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Make default' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('That account was already removed');
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Payout accounts' })).getAllByRole('listitem'),
      ).toHaveLength(1),
    );
  });

  test('empty: one way to add', async () => {
    accounts([]);
    await renderRoute('/wallet/accounts');
    expect(await screen.findByRole('heading', { name: 'No payout accounts yet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add a GCash or Maya number' })).toBeVisible();
  });

  test('three accounts: adding is hidden and the limit is said', async () => {
    accounts([
      gcashAccount,
      mayaAccount,
      {
        ...gcashAccount,
        ulid: '01JC4PAY0THIRD000000000P03',
        account_number_masked: '•••• 0388',
        is_default: false,
      },
    ]);
    await renderRoute('/wallet/accounts');
    await list();
    expect(
      screen.getByText('You have 3 accounts, the most allowed. Remove one to add another.'),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Add a GCash or Maya number' })).toBeNull();
  });

  test('suspended: read-only, no menus', async () => {
    wallet({ cash_in: { ...walletExample.cash_in, allowed: false, blocked_reason: 'suspended' } });
    await renderRoute('/wallet/accounts');
    expect(
      await screen.findByText(
        'Your account is suspended. You can see your accounts but can’t change them.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull();
  });

  test('loading says so', async () => {
    server.use(
      http.get(apiUrl('/wallet/payout-accounts'), async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    await renderRoute('/wallet/accounts');
    expect(
      await screen.findByRole('status', { name: 'Loading your payout accounts' }),
    ).toBeInTheDocument();
  });

  test('a load error can be tried again', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/wallet/payout-accounts'), () =>
        fail
          ? HttpResponse.json(taskErrors.serverError, { status: 500 })
          : HttpResponse.json({ data: [gcashAccount] }),
      ),
    );
    await renderRoute('/wallet/accounts');
    expect(
      await screen.findByRole('heading', { name: 'We couldn’t load your payout accounts' }),
    ).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await list()).toBeVisible();
  });
});

describe('Add payout account', () => {
  const field = () => screen.findByRole('textbox', { name: 'Mobile number' });

  test('sends the channel and the digits once, then lists it with its 24-hour wait', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(apiUrl('/wallet/payout-accounts'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ data: mayaAccount }, { status: 201 });
      }),
    );
    const { router } = await renderRoute('/wallet/accounts/new');
    await userEvent.click(screen.getByRole('radio', { name: 'Maya' }));
    await userEvent.type(await field(), '09000002210');
    expect(await field()).toHaveValue('0900 000 2210');
    expect(
      screen.getByText(
        'For your safety, a new number can receive cash-outs 24 hours after you add it. We’ll send you a notice that it was added.',
      ),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Add Maya number' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/wallet/accounts'));
    expect(bodies).toEqual([{ channel: 'maya', account_number: '09000002210' }]);
    expect(await screen.findByText(/^Maya •••• 8812 added\. Usable from /)).toBeVisible();
  });

  test('a wrong format is stopped on the phone; the API’s 422s show on the field', async () => {
    let sent = 0;
    server.use(
      http.post(apiUrl('/wallet/payout-accounts'), () => {
        sent += 1;
        return HttpResponse.json(moneyErrors.duplicateNumber, { status: 422 });
      }),
    );
    await renderRoute('/wallet/accounts/new');
    await userEvent.type(await field(), '0900000022');
    await userEvent.click(screen.getByRole('button', { name: 'Add GCash number' }));
    expect(screen.getByText('Enter 11 digits starting with 09.')).toBeVisible();
    expect(sent).toBe(0);
    await userEvent.type(await field(), '1');
    await userEvent.click(screen.getByRole('button', { name: 'Add GCash number' }));
    expect(await screen.findByText('You already added this number.')).toBeVisible();
    expect(await field()).toHaveAttribute('aria-invalid', 'true');
  });

  test.each([
    [moneyErrors.tierTooLow, 403, 'Verify your ID first', 'Verify your ID'],
    [moneyErrors.reverify, 403, 'Verify your ID again', 'Verify again'],
  ])('a %# refusal shows the screen that fixes it', async (error, status, title, action) => {
    server.use(
      http.post(apiUrl('/wallet/payout-accounts'), () => HttpResponse.json(error, { status })),
    );
    await renderRoute('/wallet/accounts/new');
    await userEvent.type(await field(), '09171234567');
    await userEvent.click(screen.getByRole('button', { name: 'Add GCash number' }));
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', '/verify');
  });

  test('a tier-too-low wallet shows the verify screen before any typing', async () => {
    wallet({
      cash_out: { ...walletExample.cash_out, allowed: false, blocked_reason: 'tier_too_low' },
    });
    await renderRoute('/wallet/accounts/new');
    expect(await screen.findByRole('heading', { name: 'Verify your ID first' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Mobile number' })).toBeNull();
  });

  test('the 409 limit backstop says so', async () => {
    server.use(
      http.post(apiUrl('/wallet/payout-accounts'), () =>
        HttpResponse.json(moneyErrors.maxAccounts, { status: 409 }),
      ),
    );
    await renderRoute('/wallet/accounts/new');
    await userEvent.type(await field(), '09171234567');
    await userEvent.click(screen.getByRole('button', { name: 'Add GCash number' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have 3 accounts, the most allowed.',
    );
  });

  test('a 429 counts down on the button', async () => {
    server.use(
      http.post(apiUrl('/wallet/payout-accounts'), () =>
        HttpResponse.json(moneyErrors.tooMany, { status: 429, headers: { 'Retry-After': '42' } }),
      ),
    );
    await renderRoute('/wallet/accounts/new');
    await userEvent.type(await field(), '09171234567');
    await userEvent.click(screen.getByRole('button', { name: 'Add GCash number' }));
    expect(
      await screen.findByRole('button', { name: /^Add GCash number · 0:4\d$/ }),
    ).toBeDisabled();
  });

  test('offline: nothing is sent', async () => {
    await renderRoute('/wallet/accounts/new');
    await field();
    setOnline(false);
    expect(
      await screen.findByText('You’re offline. Adding an account needs a connection.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add GCash number' })).toBeDisabled();
  });

  test('after adding, the typed number is in nothing the app keeps: query or mutation cache, storage, page or address', async () => {
    const typed = '09171239876';
    const { client, router } = await renderRoute('/wallet/accounts/new');
    await userEvent.type(await field(), typed);
    await userEvent.click(screen.getByRole('button', { name: 'Add GCash number' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/wallet/accounts'));
    await screen.findByText(/added\. Usable from /);
    const kept = JSON.stringify([
      client
        .getQueryCache()
        .getAll()
        .map((query) => [query.queryKey, query.state]),
      client
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state),
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.documentElement.outerHTML,
      router.state.location,
      window.location.href,
    ]);
    for (const shown of [typed, '0917 123 9876', '9171239876', '1239876']) {
      expect(kept).not.toContain(shown);
    }
  });
});
