import type { Route } from '@playwright/test';
import { expect, test } from './support/test';

// The I7 cash-in window, rerun under Cross-Origin-Opener-Policy: same-origin through nginx in
// npm run e2e:prod: the checkout still opens, cannot reach the app, and the app moves to Wallet.
const api = 'http://localhost:8000';
const ulid = '01JC4CASH1N000000000000CI1';
const checkout = `${api}/fake-gateway/checkout/fake_chk_${ulid}?signature=abc`;
const cashIn = {
  ulid,
  points: 500,
  channel: 'gcash',
  provider: 'fake',
  amount_charged_centavos: 51250,
  status: 'pending',
  failure_reason: null,
  checkout_url: checkout,
  expires_at: '2099-01-15T02:13:00Z',
  paid_at: null,
  created_at: '2027-01-15T01:13:00Z',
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

test('Add points opens the checkout in its own window, cut off from the app', async ({
  page,
  context,
}) => {
  await context.route(`${api}/api/v1/wallet`, (route) =>
    json(route, {
      data: {
        available: 0,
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
  await context.route(`${api}/api/v1/wallet/cash-ins`, (route) =>
    route.request().method() === 'POST'
      ? json(route, { data: cashIn }, 201)
      : json(route, { data: [cashIn], meta: { next_cursor: null } }),
  );
  await context.route(new RegExp(`${api}/api/v1/wallet/cash-ins/${ulid}$`), (route) =>
    json(route, { data: cashIn }),
  );
  await context.route(`${api}/fake-gateway/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Checkout</title><h1>Fake checkout</h1>',
    }),
  );

  await page.goto('/wallet/add');
  await page.getByRole('button', { name: '500', exact: true }).click();
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Continue to GCash · ₱500' }).click();
  const opened = await popup;
  await expect(opened).toHaveURL(checkout);
  await expect(opened.getByRole('heading', { name: 'Fake checkout' })).toBeVisible();
  expect(await opened.evaluate(() => window.opener === null)).toBe(true);
  await expect(page).toHaveURL(/\/wallet$/);
});
