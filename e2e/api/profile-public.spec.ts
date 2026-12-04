import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits, tinkerJson } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';

const person = phone(14, 1);
const viewer = phone(14, 2);
let ulid: string;

test.beforeAll(() => {
  resetRateLimits();
  createCompleteUser(person);
  createCompleteUser(viewer);
  ulid = tinkerJson<string>(
    `$result = App\\Models\\User::query()->where('phone', '+63${person.slice(1)}')->firstOrFail()->ulid;`,
  );
});

test('a real profile shows only public fields, and no reviews yet', async ({ context, page }) => {
  const session = await signInByRequest(viewer);
  await context.addCookies((await session.api.storageState()).cookies);
  const answered = page.waitForResponse(`${apiUrl}/api/v1/users/${ulid}`);
  await page.goto(`/users/${ulid}`);
  const body = (await (await answered).json()) as { data: Record<string, unknown> };
  for (const field of ['phone', 'legal_name', 'birth_date', 'tier', 'standing', 'status']) {
    expect(body.data).not.toHaveProperty(field);
  }
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(String(body.data.display_name));
  await expect(page.getByText('No reviews yet')).toBeVisible();
  const text = (await page.locator('main').innerText()).toLowerCase();
  expect(text).not.toContain('tier');
  expect(text).not.toContain('standing');
  expect(text).not.toContain(person.slice(1));
  await session.api.dispose();
});

test('an unknown person gets a real 404 and is not available', async ({ context, page }) => {
  const session = await signInByRequest(phone(14, 3));
  await context.addCookies((await session.api.storageState()).cookies);
  const answered = page.waitForResponse(`${apiUrl}/api/v1/users/01jzzzzzzzzzzzzzzzzzzzzzzz`);
  await page.goto('/users/01jzzzzzzzzzzzzzzzzzzzzzzz');
  expect((await answered).status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'This profile isn’t available' })).toBeVisible();
  await session.api.dispose();
});
