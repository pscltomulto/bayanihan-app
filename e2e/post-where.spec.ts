import { failGeolocation, setGeolocation } from './support/geo';
import { toStep2 } from './support/post';
import { expect, test } from './support/test';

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

test('location off in the phone (code 2) says so, with the privacy line', async ({ page }) => {
  await failGeolocation(page, 2);
  await toStep2(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('heading', { name: 'Your phone’s location is off' })).toBeVisible();
  await expect(page.getByText(/Only you see this exact spot\./)).toBeVisible();
});

test('no fix in time (code 3) says it took too long, with the privacy line', async ({ page }) => {
  await failGeolocation(page, 3);
  await toStep2(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('heading', { name: 'We couldn’t find you in time' })).toBeVisible();
  await expect(page.getByText(/Only you see this exact spot\./)).toBeVisible();
});
