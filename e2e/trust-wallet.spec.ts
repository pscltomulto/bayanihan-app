import type { BrowserContext, Route } from '@playwright/test';
import { detailOf, feed } from './fixtures/tasks';
import { expect, test } from './support/test';

// Done when (stubbed half, Chromium and WebKit in CI): confirm → rate, and a cash-out whose answer
// is lost sends the same key again only on Check again. The real-API half is
// e2e/api/trust-wallet-done.spec.ts.
const api = 'http://localhost:8000';
const base = detailOf(feed[0]!);
const ben = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6W',
  display_name: 'Ben S.',
  photo_url: null,
  verified: true,
  rating_avg: '4.8',
  rating_count: 12,
};

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    json: body,
    headers: {
      'Access-Control-Allow-Origin': route.request().headers()['origin'] ?? '*',
      'Access-Control-Allow-Credentials': 'true',
    },
  });

function posterTask(status: string, rating: unknown = null) {
  return {
    ...base,
    status,
    my_role: 'poster',
    poster: { ...base.poster, display_name: 'Ana R.' },
    worker: ben,
    chat_channel: null,
    location: { lat: 9.33681, lng: 123.30542, landmark: 'Asul na gate', address_text: null },
    work: { note: null, before_photos: [], after_photos: [] },
    cancel_request: null,
    dispute: null,
    my_application: null,
    moderation: 'clean',
    applications_closed_reason: 'accepted',
    reopen_count: 0,
    checkin: { start_distance_m: 30, proof_distance_m: null, flagged: false },
    no_start_cancel_at: null,
    cancel_reason: null,
    cancelled_at: null,
    points: 400,
    fee: 20,
    worker_receives: 380,
    started_at: '2027-01-15T00:00:00Z',
    proof_submitted_at: '2027-01-15T02:00:00Z',
    auto_release_at: status === 'proof_submitted' ? '2099-01-16T02:00:00Z' : null,
    completed_at: status === 'completed' ? '2027-01-15T03:05:00Z' : null,
    completed_by: status === 'completed' ? 'poster' : null,
    rating,
  };
}

test('confirm, then the stars on the success screen send one rating that shows as Hidden', async ({
  page,
  context,
}) => {
  let status = 'proof_submitted';
  let mine: unknown = null;
  const ratings: unknown[] = [];
  const block = () => ({ mine, theirs: null, can_rate: !mine, rate_until: '2099-01-29T03:05:00Z' });
  await context.route(new RegExp(`${api}/api/v1/tasks/${base.ulid}(\\?.*)?$`), (route) =>
    json(route, { data: posterTask(status, status === 'completed' ? block() : null) }),
  );
  await context.route(`${api}/api/v1/tasks/${base.ulid}/confirm`, (route) => {
    status = 'completed';
    return json(route, { data: posterTask(status, block()) });
  });
  await context.route(`${api}/api/v1/tasks/${base.ulid}/rating`, (route) => {
    const body = route.request().postDataJSON() as { stars: number; comment?: string };
    ratings.push(body);
    mine = {
      ulid: '01JC4RAT1NG0ANA000000000R1',
      stars: body.stars,
      comment: body.comment ?? null,
      role_of_rated: 'worker',
      visible: false,
      created_at: '2027-01-15T03:10:00Z',
    };
    return json(route, { data: mine }, 201);
  });

  await page.goto(`/tasks/${base.ulid}`);
  await page.getByRole('button', { name: 'Confirm and pay Ben' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm and pay' }).click();
  const paid = page.getByRole('dialog', { name: 'Ben is paid' });
  await expect(paid).toContainText('380 pts went to Ben. The 20 pts fee went to Bayanihan.');
  await paid.getByRole('radio', { name: '4 of 5: Good' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rate Ben' });
  await sheet.getByRole('textbox', { name: 'Comment' }).fill('Maayos at mabilis. Salamat!');
  await sheet.getByRole('button', { name: 'Send rating' }).click();
  const card = page.getByRole('region', { name: 'How was working with Ben?' });
  await expect(card).toContainText('Your rating for BenHidden');
  await expect(card).toContainText('“Maayos at mabilis. Salamat!”');
  expect(ratings).toEqual([{ stars: 4, comment: 'Maayos at mabilis. Salamat!' }]);
});

async function walletRoutes(context: BrowserContext) {
  await context.route(`${api}/api/v1/wallet`, (route) =>
    json(route, {
      data: {
        available: 380,
        locked: 0,
        pending_cash_out: 0,
        payments_live: true,
        cash_in: { allowed: true, blocked_reason: null, min: 50, max: 10000, left_today: 10000 },
        cash_out: {
          allowed: true,
          blocked_reason: null,
          min: 100,
          max: 5000,
          fee: 15,
          left_today: 1,
        },
      },
    }),
  );
  await context.route(`${api}/api/v1/wallet/payout-accounts`, (route) =>
    json(route, {
      data: [
        {
          ulid: '01JC4PAY0GCASH00000000P001',
          channel: 'gcash',
          account_number_masked: '•••• 4567',
          is_default: true,
          usable_from: '2026-11-13T02:00:00Z',
          created_at: '2026-11-12T02:00:00Z',
        },
      ],
    }),
  );
}

test('a lost cash-out answer: nothing is sent again until Check again, which sends the same key and body', async ({
  page,
  context,
}) => {
  await walletRoutes(context);
  const sent: { key: string; body: unknown }[] = [];
  const cashOut = {
    ulid: '01JC4CASH0VT000000000000C1',
    points: 380,
    fee: 15,
    net_amount: 365,
    channel: 'gcash',
    account_number_masked: '•••• 4567',
    status: 'paid',
    failure_reason: null,
    paid_at: '2027-01-15T06:40:00Z',
    created_at: '2027-01-15T06:31:00Z',
  };
  await context.route(`${api}/api/v1/wallet/cash-outs`, (route) => {
    sent.push({
      key: route.request().headers()['idempotency-key'] ?? '',
      body: route.request().postDataJSON(),
    });
    return sent.length === 1 ? route.abort('connectionreset') : json(route, { data: cashOut }, 201);
  });
  await context.route(`${api}/api/v1/wallet/cash-outs/${cashOut.ulid}`, (route) =>
    json(route, { data: cashOut }),
  );

  await page.goto('/wallet/cash-out');
  await page.getByRole('button', { name: 'All 380' }).click();
  await expect(page.getByText('₱365').first()).toBeVisible();
  await page.getByRole('button', { name: 'Review cash-out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cash out 380 pts' }).click();
  await expect(page.getByRole('alert')).toContainText('We couldn’t hear back.');
  await page.waitForTimeout(2000);
  expect(sent).toHaveLength(1);

  await page.reload();
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page).toHaveURL(new RegExp(`/wallet/cash-outs/${cashOut.ulid}$`));
  await expect(page.getByRole('region', { name: 'Cash-out' })).toContainText('₱365');
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(sent[0]!.body).toEqual({ points: 380, payout_account: '01JC4PAY0GCASH00000000P001' });
});
