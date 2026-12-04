import { failGeolocation, setGeolocation } from './support/geo';
import { expect, test, type Page } from './support/test';

async function toStep2(page: Page) {
  await page.goto('/post');
  await page.getByRole('radio', { name: 'Repairs' }).click();
  await page.getByRole('textbox', { name: /Title/ }).fill('Clean the roof gutter');
  await page
    .getByRole('textbox', { name: /Description/ })
    .fill('One-storey house, about 12 m of gutter along the front.');
  await page.getByRole('button', { name: 'Next: where' }).click();
  await expect(page.getByRole('heading', { name: 'Step 2 of 3 · Where' })).toBeVisible();
}

test('found within 40 m, and the exact spot never enters a URL', async ({ page, context }) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  await setGeolocation(context, { latitude: 9.3068, longitude: 123.3054, accuracy: 40 });
  await toStep2(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('heading', { name: 'Found you' })).toBeFocused();
  await expect(page.getByText('Within about 40 m · just now')).toBeVisible();
  await page.getByRole('textbox', { name: /Landmark/ }).fill('Green gate across the chapel');
  await page.getByRole('button', { name: 'Next: when and points' }).click();
  await expect(page.getByRole('heading', { name: 'Step 3 of 3 · When and points' })).toBeVisible();
  expect(urls.filter((url) => /9\.306|123\.305/.test(url))).toEqual([]);
  expect(page.url()).not.toMatch(/9\.306|123\.305/);
});

test('poor accuracy offers Use it anyway', async ({ page, context }) => {
  await setGeolocation(context, { latitude: 9.3068, longitude: 123.3054, accuracy: 250 });
  await toStep2(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('heading', { name: 'Only roughly found' })).toBeVisible();
  await expect(page.getByText(/to about 250 m/)).toBeVisible();
  await page.getByRole('button', { name: 'Use it anyway' }).click();
  await expect(page.getByRole('heading', { name: 'Step 3 of 3 · When and points' })).toBeVisible();
});

test('a real browser refusal shows how to allow it', async ({ page, context, browserName }) => {
  // Only Chromium answers an ungranted geolocation request with a refusal; WebKit would wait for a prompt.
  test.skip(browserName !== 'chromium', 'needs a browser that refuses ungranted geolocation');
  await context.clearPermissions();
  await toStep2(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(
    page.getByRole('heading', { name: 'Location is blocked for Bayanihan' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Save and finish later' }).click();
  await expect(page.getByText('Saved on this phone. Tap + to continue.')).toBeVisible();
});

for (const [code, title] of [
  [2, 'Your phone’s location is off'],
  [3, 'We couldn’t find you in time'],
] as const) {
  test(`code ${code}: ${title}`, async ({ page }) => {
    await failGeolocation(page, code);
    await toStep2(page);
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText(/Only you see this exact spot\./)).toBeVisible();
  });
}
