import type { BrowserContext, Page, Route } from '@playwright/test';
import { detailOf, feed } from './fixtures/tasks';
import { dictionary } from './support/dictionary';
import { axe } from './support/screens';
import { stubUser } from './support/stub-api';
import { expect, test } from './support/test';

// Done when (stubbed half, both engines, also through nginx with the production headers in
// npm run e2e:prod): Ben's bell → the pick notice → the task; Ana confirms and rates; Ben cashes out
// and sees it paid. In English and Filipino, axe on every step, no Filipino string missing, and the
// test fixture fails on any Content-Security-Policy violation. Posting, applying and picking are
// proved stubbed in the U2–U5 specs; the whole loop against the real API is e2e/api/core-loop-*.spec.ts.
const api = 'http://localhost:8000/api/v1';
const base = detailOf(feed[0]!);
const ana = { ...base.poster, display_name: 'Ana R.' };
const ben = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6W',
  display_name: 'Ben S.',
  photo_url: null,
  verified: true,
  rating_avg: '4.8',
  rating_count: 12,
};
const title = 'Linis ng bakuran sa Calindagan';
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

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    json: body,
    headers: {
      'Access-Control-Allow-Origin': route.request().headers()['origin'] ?? '*',
      'Access-Control-Allow-Credentials': 'true',
    },
  });

class World {
  status = 'assigned';
  rating: unknown = null;

  task(role: 'poster' | 'worker') {
    const done = this.status === 'completed';
    return {
      ...base,
      title,
      points: 400,
      fee: 20,
      worker_receives: 380,
      status: this.status,
      my_role: role,
      poster: ana,
      worker: ben,
      chat_channel: null,
      location: { lat: 9.33681, lng: 123.30542, landmark: 'Asul na gate', address_text: null },
      work: { note: 'Tapos na po.', before_photos: [], after_photos: [] },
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
      started_at: this.status === 'assigned' ? null : '2027-01-15T00:00:00Z',
      proof_submitted_at: this.status === 'assigned' ? null : '2027-01-15T02:00:00Z',
      auto_release_at: this.status === 'proof_submitted' ? '2099-01-16T02:00:00Z' : null,
      completed_at: done ? '2027-01-15T03:05:00Z' : null,
      completed_by: done ? 'poster' : null,
      rating: done
        ? {
            mine: this.rating,
            theirs: null,
            can_rate: !this.rating,
            rate_until: '2099-01-29T03:05:00Z',
          }
        : null,
    };
  }
}

async function phone(
  context: BrowserContext,
  world: World,
  role: 'poster' | 'worker',
  lng: string,
) {
  await context.addInitScript(
    (language) => localStorage.setItem('bayanihan.language', language),
    lng,
  );
  await context.route(`${api}/me`, (route) =>
    json(route, {
      data: {
        ...stubUser,
        language: lng,
        display_name: role === 'poster' ? 'Ana Reyes' : 'Ben Santos',
      },
    }),
  );
  await context.route(new RegExp(`${api}/tasks/${base.ulid}(\\?.*)?$`), (route) =>
    json(route, { data: world.task(role) }),
  );
  if (role === 'worker') {
    await context.route(new RegExp(`${api}/me/notifications(\\?.*)?$`), (route) =>
      json(route, {
        data: [
          {
            id: 'n-accepted',
            kind: 'accepted',
            title: 'You got the task',
            body: `You were picked for "${title}".`,
            task_ulid: base.ulid,
            reason: null,
            standing: null,
            read_at: null,
            created_at: new Date(Date.now() - 60_000).toISOString(),
          },
        ],
        meta: { next_cursor: null, per_page: 20, unread_count: 1 },
      }),
    );
    await context.route(`${api}/me/notifications/read`, (route) =>
      json(route, { data: { unread_count: 0 } }),
    );
  }
}

async function check(page: Page, language: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe(language);
  expect(
    await page.evaluate(() => (window as { __i18nMisses?: string[] }).__i18nMisses ?? []),
  ).toEqual([]);
  await axe(page);
}

test.describe.configure({ timeout: 120_000 });

for (const [language, name] of [
  ['en', 'English'],
  ['fil', 'Filipino'],
] as const) {
  test(`core loop in ${name}: notice → task → confirm → rate → cash out`, async ({
    page,
    context,
    extraContext,
  }) => {
    const text = dictionary(language);
    const world = new World();

    // Ben was picked: the bell, the notice and the task.
    await phone(context, world, 'worker', language);
    await page.goto('/');
    const bell = page.getByRole('link', { name: text('notices.bell', { count: 1 }) });
    await expect(bell).toBeVisible();
    await check(page, language);
    await bell.click();
    const notice = page.getByText(`You were picked for "${title}".`);
    await expect(notice).toBeVisible();
    if (language === 'fil') {
      await expect(page.locator('[lang="en"]').filter({ hasText: title })).toHaveCount(1);
    }
    await check(page, language);
    await notice.click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${base.ulid}$`));
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await check(page, language);

    // Ben did the work; Ana confirms and rates him.
    world.status = 'proof_submitted';
    const anaContext = await extraContext();
    await phone(anaContext, world, 'poster', language);
    await anaContext.route(`${api}/tasks/${base.ulid}/confirm`, (route) => {
      world.status = 'completed';
      return json(route, { data: world.task('poster') });
    });
    const ratings: unknown[] = [];
    await anaContext.route(`${api}/tasks/${base.ulid}/rating`, (route) => {
      const body = route.request().postDataJSON() as { stars: number; comment?: string };
      ratings.push(body);
      world.rating = {
        ulid: '01JC4RAT1NG0ANA000000000R1',
        stars: body.stars,
        comment: body.comment ?? null,
        role_of_rated: 'worker',
        visible: false,
        created_at: '2027-01-15T03:10:00Z',
      };
      return json(route, { data: world.rating }, 201);
    });
    const anaPage = await anaContext.newPage();
    await anaPage.goto(`/tasks/${base.ulid}`);
    const confirm = anaPage.getByRole('button', { name: text('confirm.open', { name: 'Ben' }) });
    await expect(confirm).toBeVisible();
    await check(anaPage, language);
    await confirm.click();
    const dialog = anaPage.getByRole('alertdialog');
    await check(anaPage, language);
    await dialog.getByRole('button', { name: text('confirm.confirm'), exact: true }).click();
    const paid = anaPage.getByRole('dialog', { name: text('rating.paidTitle', { name: 'Ben' }) });
    await expect(paid).toBeVisible();
    await check(anaPage, language);
    await paid
      .getByRole('radio', { name: text('rating.starLabel', { n: 4, word: text('rating.star.4') }) })
      .click();
    const sheet = anaPage.getByRole('dialog', { name: text('rating.sheetTitle', { name: 'Ben' }) });
    await sheet
      .getByRole('textbox', { name: text('rating.comment') })
      .fill('Maayos at mabilis. Salamat!');
    await check(anaPage, language);
    await sheet.getByRole('button', { name: text('rating.send') }).click();
    await expect(
      anaPage.getByRole('region', { name: text('rating.ask', { name: 'Ben' }) }),
    ).toContainText(text('rating.hidden'));
    expect(ratings).toEqual([{ stars: 4, comment: 'Maayos at mabilis. Salamat!' }]);
    await check(anaPage, language);

    // Ben cashes out his 380 pts.
    await context.route(`${api}/wallet`, (route) =>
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
    await context.route(`${api}/wallet/payout-accounts`, (route) =>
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
    await context.route(`${api}/wallet/cash-outs`, (route) => json(route, { data: cashOut }, 201));
    await context.route(`${api}/wallet/cash-outs/${cashOut.ulid}`, (route) =>
      json(route, { data: cashOut }),
    );
    await page.goto('/wallet/cash-out');
    await page.getByRole('button', { name: text('cashOut.all', { n: 380 }) }).click();
    await check(page, language);
    await page.getByRole('button', { name: text('cashOut.review') }).click();
    const review = page.getByRole('dialog');
    await expect(review).toBeVisible();
    await check(page, language);
    await review.getByRole('button', { name: text('cashOut.confirm', { n: 380 }) }).click();
    await expect(page).toHaveURL(new RegExp(`/wallet/cash-outs/${cashOut.ulid}$`));
    await expect(page.getByRole('region', { name: text('cashOutStatus.title') })).toContainText(
      '₱365',
    );
    await check(page, language);
  });
}
