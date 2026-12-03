import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest, submitIdCheck } from '../support/api/sign-in';
import { jpeg } from '../support/api/ui';

test.beforeAll(() => resetRateLimits());

test('a tier 1 account sends its ID and selfie for real; Me then shows it waiting', async ({
  page,
}) => {
  createCompleteUser(phone(9, 1));
  const { api } = await signInByRequest(phone(9, 1));
  await page.context().addCookies((await api.storageState()).cookies);
  await api.dispose();

  await page.goto('/verify');
  await page.getByRole('combobox', { name: 'Type of ID' }).selectOption('drivers_license');
  await page.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ }).check();
  await page.getByRole('button', { name: 'Take ID photo' }).click();
  const photo = await jpeg(page, 2400, 1600);
  await page
    .getByLabel('ID photo')
    .setInputFiles({ name: 'id.jpg', mimeType: 'image/jpeg', buffer: photo });
  await page
    .getByLabel('Selfie')
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: photo });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText("ID photo · Driver's license")).toBeVisible();

  const sent = page.waitForResponse(
    (response) =>
      response.url().endsWith('/me/verification') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send for review' }).click();
  const response = await sent;
  expect(response.status()).toBe(201);
  // Chromium does not hand Playwright an XHR multipart body; the fields are checked in the unit test.
  expect(response.request().headers()['content-type']).toContain('multipart/form-data');
  expect(await response.json()).toMatchObject({ data: { status: 'pending' } });
  await expect(page.getByRole('heading', { level: 1, name: 'Sent for review' })).toBeVisible();

  await page.getByRole('link', { name: 'Back to Me' }).click();
  await expect(page.getByRole('region', { name: 'ID check' })).toContainText('Waiting for review');
  await page.goto('/verify');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your ID is already waiting for review' }),
  ).toBeVisible();
});

test('the API answers a second check with 409, a GIF and a missing consent with 422, and tier 0 with 403 (request level)', async ({
  page,
}) => {
  await page.goto('/welcome');
  const photo = await jpeg(page);

  createCompleteUser(phone(9, 2));
  const tier1 = await signInByRequest(phone(9, 2));
  expect((await submitIdCheck(tier1.api, tier1.csrf, photo)).status()).toBe(201);
  const again = await submitIdCheck(tier1.api, tier1.csrf, photo);
  expect(again.status()).toBe(409);
  expect(await again.json()).toMatchObject({ code: 'VERIFICATION_PENDING' });
  await tier1.api.dispose();

  createCompleteUser(phone(9, 3));
  const other = await signInByRequest(phone(9, 3));
  const noConsent = await submitIdCheck(other.api, other.csrf, photo, { id_type: 'philsys' });
  expect(noConsent.status()).toBe(422);
  expect(((await noConsent.json()) as { errors: object }).errors).toHaveProperty(
    'id_consent_version',
  );
  const gif = await other.api.post('me/verification', {
    headers: { 'X-CSRF-TOKEN': other.csrf },
    multipart: {
      id_type: 'philsys',
      id_consent_version: '2026-12-01',
      id_image: {
        name: 'a.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;'),
      },
      selfie: { name: 'b.jpg', mimeType: 'image/jpeg', buffer: photo },
    },
  });
  expect(gif.status()).toBe(422);
  expect(((await gif.json()) as { errors: object }).errors).toHaveProperty('id_image');
  await other.api.dispose();

  const tier0 = await signInByRequest(phone(9, 4));
  const low = await submitIdCheck(tier0.api, tier0.csrf, photo);
  expect(low.status()).toBe(403);
  expect(await low.json()).toMatchObject({ code: 'TIER_TOO_LOW' });
  await tier0.api.dispose();
});
