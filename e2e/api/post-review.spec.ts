import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  createCompleteUser,
  resetRateLimits,
  stampDormantReview,
  suspendUser,
} from '../support/api/artisan';
import { dayAfterTomorrow, openReview } from '../support/api/draft';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { addModerationWord, fundWallet, seedOpenTask } from '../support/api/tasks';

test.beforeAll(() => resetRateLimits());

const post = (page: import('@playwright/test').Page, points = 400) =>
  page.getByRole('button', { name: `Post task · hold ${points} pts` });

test('points spent elsewhere before posting give the real balance and shortfall', async ({
  context,
  page,
}) => {
  const local = phone(17, 1);
  createCompleteUser(local);
  fundWallet(local, 400);
  const session = await signInByRequest(local);
  await openReview(context, page, session);
  await expect(page.getByText(/^Leaves/)).toContainText('Leaves 0 pts available of your 400 pts');
  seedOpenTask(local, { points: 300 });
  const sent = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/v1/tasks'),
  );
  await post(page).click();
  expect((await sent).headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByRole('alert')).toContainText(
    'Your balance changed. You now have 100 pts available, 300 short of this offer.',
  );
  await expect(page.getByRole('link', { name: 'Add 300 pts' })).toBeVisible();
  await session.api.dispose();
});

test('five open tasks already is a real LIMIT_REACHED', async ({ context, page }) => {
  const local = phone(17, 2);
  createCompleteUser(local);
  fundWallet(local, 1000);
  for (let n = 0; n < 5; n++)
    seedOpenTask(local, { points: 100, title: `Open task number ${n + 1}` });
  const session = await signInByRequest(local);
  await openReview(context, page, session);
  await post(page).click();
  await expect(page.getByRole('alert')).toContainText('You already have 5 open tasks.');
  await expect(page.getByRole('link', { name: 'See my open tasks' })).toBeVisible();
  await session.api.dispose();
});

test('an account review started while writing shows its screen', async ({ context, page }) => {
  const local = phone(17, 3);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session);
  stampDormantReview(local);
  await post(page).click();
  await expect(page.getByRole('heading', { name: 'Your account is being reviewed' })).toBeVisible();
  await session.api.dispose();
});

test('a suspension while writing shows its screen', async ({ context, page }) => {
  const local = phone(17, 4);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session);
  suspendUser(local, 'Repeated no-shows on accepted tasks.');
  const answered = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/v1/tasks'),
  );
  await post(page).click();
  expect((await answered).status()).toBe(403);
  await expect(page.getByRole('heading', { name: 'Your account is suspended' })).toBeVisible();
  await session.api.dispose();
});

test('request only: the same key with another title is a real IDEMPOTENCY_CONFLICT', async () => {
  const local = phone(17, 5);
  createCompleteUser(local);
  fundWallet(local, 1000);
  const session = await signInByRequest(local);
  const key = randomUUID();
  const body = {
    title: 'Water the plants twice',
    description: 'Front yard and the pots on the porch, morning and afternoon.',
    category: 'gardening',
    points: 100,
    deadline_at: `${dayAfterTomorrow()}T09:00:00Z`,
    lat: 9.3068,
    lng: 123.3054,
    location_source: 'gps',
  };
  const send = (title: string) =>
    session.api.post('tasks', {
      headers: { 'X-CSRF-TOKEN': session.csrf, 'Idempotency-Key': key },
      data: { ...body, title },
    });
  expect((await send(body.title)).status()).toBe(201);
  const conflict = await send('Water the plants three times');
  expect(conflict.status()).toBe(409);
  expect(((await conflict.json()) as { code: string }).code).toBe('IDEMPOTENCY_CONFLICT');
  await session.api.dispose();
});

test('a 4-character title is a real 422 that comes back on step 1', async ({ context, page }) => {
  const local = phone(17, 6);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session, { title: 'Roof' });
  await post(page).click();
  await expect(page.getByRole('heading', { name: 'Step 1 of 3 · What' })).toBeVisible();
  await expect(page.getByText('Use at least 5 characters.')).toBeVisible();
  await session.api.dispose();
});

test('a blocked word is a real CONTENT_BLOCKED that does not name the word', async ({
  context,
  page,
}) => {
  const word = 'zorbleflux';
  addModerationWord(word, 'block');
  const local = phone(17, 7);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session, {
    description: `One-storey house, about 12 m of gutter, ${word} included.`,
  });
  await post(page).click();
  await expect(page.getByRole('heading', { name: 'Step 1 of 3 · What' })).toBeVisible();
  const error = page.locator('#post-description-error');
  await expect(error).toHaveText('Change this text.');
  await session.api.dispose();
});

test('a spot in Cebu is a real OUTSIDE_SERVICE_AREA back on step 2', async ({ context, page }) => {
  const local = phone(17, 8);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session, {
    spot: { lat: 10.3157, lng: 123.8854, accuracy: 30, at: Date.now() },
  });
  await post(page).click();
  await expect(page.getByRole('heading', { name: 'Step 2 of 3 · Where' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('This spot is outside the area we serve.');
  await session.api.dispose();
});

test('an offer of 49 pts is a real 422 that comes back on step 3', async ({ context, page }) => {
  const local = phone(17, 9);
  createCompleteUser(local);
  fundWallet(local, 500);
  const session = await signInByRequest(local);
  await openReview(context, page, session, { points: 49 });
  await post(page, 49).click();
  await expect(page.getByRole('heading', { name: 'Step 3 of 3 · When and points' })).toBeVisible();
  await expect(page.getByText('The lowest offer is 50 pts.')).toBeVisible();
  await session.api.dispose();
});
