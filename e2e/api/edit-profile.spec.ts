import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { lowerStanding, notificationsFor, profileOf, suspend } from '../support/api/me';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { jpeg, serveStoredPhotos, signInThroughUi } from '../support/api/ui';

test.beforeEach(() => resetRateLimits());

function skills(page: Page) {
  return page.getByRole('group', { name: /What can you help with\?/ });
}

test('done when: real saves of name, about, barangay, photo and skills (3 of 5, then 5 of 5)', async ({
  page,
}) => {
  const ana = phone(53, 1);
  createCompleteUser(ana);
  await signInThroughUi(page, ana);
  await serveStoredPhotos(page, await jpeg(page));
  await page.goto('/me');
  await page.getByRole('link', { name: /Profile/ }).click();
  await expect(page).toHaveURL(/\/me\/edit$/);
  const save = page.getByRole('button', { name: 'Save changes' });
  await expect(save).toBeDisabled();

  await page.getByRole('textbox', { name: 'Name' }).fill('Ana Reyes');
  await page
    .getByRole('textbox', { name: 'About you' })
    .fill('Nurse at Silliman Medical Center. I post small jobs around the house in Piapi.');
  await page.getByRole('button', { name: /^Barangay/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Calindagan' }).click();
  for (const name of ['Laundry', 'Gardening', 'Tutoring']) {
    await skills(page).getByRole('button', { name }).click();
  }
  await expect(skills(page)).toContainText('3 of 5');
  const patch = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/me') && r.request().method() === 'PATCH',
  );
  const put = page.waitForResponse((r) => r.url().endsWith('/api/v1/me/skills'));
  await save.click();
  expect((await patch).status()).toBe(200);
  expect((await put).status()).toBe(200);
  await expect(page.getByText('Profile saved')).toBeVisible();
  expect(profileOf(ana)).toEqual({
    display_name: 'Ana Reyes',
    bio: 'Nurse at Silliman Medical Center. I post small jobs around the house in Piapi.',
    barangay: 'calindagan',
    skills: ['gardening', 'laundry', 'tutoring'],
    photo: true,
  });

  for (const name of ['Repairs', 'Plumbing']) {
    await skills(page).getByRole('button', { name }).click();
  }
  await expect(skills(page)).toContainText('5 of 5');
  await skills(page).getByRole('button', { name: 'Car wash' }).click();
  await expect(page.getByText('You’ve chosen 5. Remove one to pick another.')).toBeVisible();
  await save.click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  await expect
    .poll(() => profileOf(ana).skills)
    .toEqual(['gardening', 'laundry', 'plumbing', 'repairs', 'tutoring']);

  const before = await page.getByRole('img', { name: 'Your photo' }).getAttribute('src');
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/me/photo'));
  await page.getByRole('button', { name: 'Change photo' }).click();
  await page
    .getByRole('dialog', { name: 'Profile photo' })
    .getByLabel('Choose from gallery')
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await jpeg(page) });
  expect((await sent).status()).toBe(200);
  await expect(page.getByRole('img', { name: 'Your photo' })).not.toHaveAttribute('src', before!);
  await expect(page.getByRole('img', { name: 'Your photo' })).toHaveAttribute(
    'src',
    /\/storage\/users\//,
  );

  await page.getByRole('link', { name: 'See how neighbors see you' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your public profile' })).toBeVisible();
  await expect(page.getByText('This is exactly what neighbors see.')).toBeVisible();
  await expect(page.getByText('Nurse at Silliman Medical Center.', { exact: false })).toBeVisible();
});

test('the API’s own 422s: name too short and too long, about over 300, a barangay it does not serve, a photo that is not one', async ({
  page,
}) => {
  const ben = phone(53, 2);
  createCompleteUser(ben);
  const { api, csrf } = await signInByRequest(ben);
  const patch = (data: object) => api.patch('me', { headers: { 'X-CSRF-TOKEN': csrf }, data });

  for (const [data, field] of [
    [{ display_name: 'A' }, 'display_name'],
    [{ display_name: 'B'.repeat(41) }, 'display_name'],
    [{ bio: 'x'.repeat(301) }, 'bio'],
    [{ barangay: 'not-a-barangay' }, 'barangay'],
  ] as const) {
    const answer = await patch(data);
    expect(answer.status(), JSON.stringify(data)).toBe(422);
    expect(((await answer.json()) as { errors: object }).errors).toHaveProperty(field);
  }
  const photo = await api.post('me/photo', {
    headers: { 'X-CSRF-TOKEN': csrf },
    multipart: {
      photo: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') },
    },
  });
  expect(photo.status()).toBe(422);
  await api.dispose();

  // A second code for the same number within 60 s is refused; the limit lives in the cache.
  resetRateLimits();
  await signInThroughUi(page, ben);
  await page.goto('/me/edit');
  const name = page.getByRole('textbox', { name: 'Name' });
  await name.fill('A');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Use 2 to 40 letters.')).toBeVisible();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
});

test('a real suspension: saving is refused with 403 and the page says editing is paused', async ({
  page,
}) => {
  const carla = phone(53, 3);
  createCompleteUser(carla);
  await signInThroughUi(page, carla);
  await page.goto('/me/edit');
  await page.getByRole('textbox', { name: 'About you' }).fill('Errands around Bantayan.');
  suspend(carla, 'Repeated no-shows after being picked.');
  const answer = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/me') && r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await answer).status()).toBe(403);
  await expect(
    page.getByText('Your account is suspended, so your profile can’t be changed right now.'),
  ).toBeVisible();
});

test('standing: good at 100 with no drops, then a real drop to 90 shows as the latest change', async ({
  page,
}) => {
  const ben = phone(53, 4);
  createCompleteUser(ben);
  await signInThroughUi(page, ben);
  await page.goto('/me/standing');
  await expect(page.getByRole('meter', { name: 'Your standing' })).toHaveAttribute(
    'aria-valuetext',
    '100 of 100, Good',
  );
  await expect(page.getByText('No drops. Keep finishing what you start.')).toBeVisible();

  expect(lowerStanding(ben, 'worker_dropout')).toBe(90);
  await expect.poll(() => notificationsFor(ben, 'standing_lowered').length).toBe(1);
  await page.reload();
  await expect(page.getByRole('meter', { name: 'Your standing' })).toHaveAttribute(
    'aria-valuetext',
    '90 of 100, Good',
  );
  const latest = page.getByRole('region', { name: 'Latest change' });
  await expect(latest).toContainText('Dropped out after the pick');
  await expect(latest).toContainText('now 90');
});

test('standing low: below 50 after real drops says our team takes a look', async ({ page }) => {
  const ben = phone(53, 5);
  createCompleteUser(ben);
  for (let i = 0; i < 6; i += 1) lowerStanding(ben, 'poster_cancelled');
  await signInThroughUi(page, ben);
  await page.goto('/me/standing');
  await expect(page.getByRole('meter', { name: 'Your standing' })).toHaveAttribute(
    'aria-valuetext',
    '40 of 100, Low',
  );
  await expect(
    page.getByText(
      'Below 50, our team takes a look. Nothing is blocked; finishing tasks brings it back up.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Latest change' })).toContainText(
    'Cancelled a task people applied to',
  );
});
