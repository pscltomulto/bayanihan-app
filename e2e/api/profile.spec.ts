import { expect, test } from '@playwright/test';
import { resetRateLimits, suspendUser } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { jpeg, signInThroughUi } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

test('the API refuses a one-letter name and a GIF photo with 422 (request level: the screens refuse both first)', async () => {
  const { api, csrf } = await signInByRequest(phone(5, 1));
  const name = await api.patch('me', {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { display_name: 'L' },
  });
  expect(name.status()).toBe(422);
  expect(((await name.json()) as { errors: Record<string, unknown> }).errors).toHaveProperty(
    'display_name',
  );
  const gif = await api.post('me/photo', {
    headers: { 'X-CSRF-TOKEN': csrf },
    multipart: {
      photo: {
        name: 'a.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;'),
      },
    },
  });
  expect(gif.status()).toBe(422);
  expect(((await gif.json()) as { errors: Record<string, unknown> }).errors).toHaveProperty(
    'photo',
  );
  await api.dispose();
});

test('name, bio and photo are saved for real and the progress follows', async ({ page }) => {
  await signInThroughUi(page, phone(5, 2));
  await page.goto('/profile');
  await expect(page.getByRole('progressbar', { name: '1 of 5 done' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Your name' }).fill('Lea Mendoza');
  await page
    .getByRole('textbox', { name: 'Short bio' })
    .fill('Laundry and errands, free on weekends.');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('progressbar', { name: '3 of 5 done' })).toBeVisible();

  await page.getByRole('button', { name: 'Add photo' }).click();
  const photo = await jpeg(page, 3000, 2000);
  // The local API has no public storage link, so its photo addresses are 404s; this stands in for the
  // static file server so the saved address is drawn as an image instead of falling back to initials.
  await page.route(/^http:\/\/localhost:8000\/storage\/users\//, (route) =>
    route.fulfill({ contentType: 'image/jpeg', body: photo }),
  );
  await page
    .getByRole('dialog', { name: 'Profile photo' })
    .getByLabel('Choose from gallery')
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(page.getByRole('progressbar', { name: '4 of 5 done' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Your photo' })).toHaveAttribute(
    'src',
    /^http:\/\/localhost:8000\/storage\/users\//,
  );
});

test('a suspended account sees the real reason instead of the form', async ({ page }) => {
  await signInThroughUi(page, phone(5, 3));
  suspendUser(phone(5, 3), 'Repeated no-shows on accepted tasks.');
  await page.goto('/profile');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your account is suspended' }),
  ).toBeVisible();
  await expect(page.getByText('Repeated no-shows on accepted tasks.')).toBeVisible();
});

test('too many saves (simulated: the API allows 30 an hour) shows the wait', async ({ page }) => {
  await signInThroughUi(page, phone(5, 4));
  await page.goto('/profile');
  await page.route('**/api/v1/me', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 429,
          headers: {
            'Access-Control-Allow-Origin': 'http://localhost:4173',
            'Access-Control-Allow-Credentials': 'true',
            'Access-Control-Expose-Headers': 'Retry-After',
            'Retry-After': '45',
          },
          json: {
            message: 'Too many requests.',
            code: 'TOO_MANY_REQUESTS',
            errors: { retry_after: 45 },
          },
        })
      : route.fallback(),
  );
  await page.getByRole('textbox', { name: 'Your name' }).fill('Lea');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.locator('[data-countdown]')).toContainText(
    'Too many changes at once. Try again in 0:4',
  );
  await expect(page.getByRole('button', { name: 'Save profile' })).toBeDisabled();
});
