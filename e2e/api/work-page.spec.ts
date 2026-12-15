import { expect, test, type Cookie, type Page, type Request } from '@playwright/test';
import { apiUrl } from '../support/api/env';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { centers, fundWallet, seedOpenTask } from '../support/api/tasks';
import { pick, seedApplication, setHiddenAt, startTask } from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(26, 0);
const ben = phone(26, 1);
const carla = phone(26, 2);
const landmark = 'Asul na gate tapat ng sari-sari store';
const pin = centers.piapi;

let task = '';

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  fundWallet(ana, 2000);
  task = seedOpenTask(ana, { title: 'Wkp clean the gutter', points: 400, at: 'piapi', landmark });
  pick(seedApplication(task, ben, { note: 'Kaya ko po.' }));
});

// One sign-in per number for the whole file: a second code within a minute is refused.
const cookies = new Map<string, Cookie[]>();
async function openAs(page: Page, local: string, path: string) {
  if (!cookies.has(local)) {
    const session = await signInByRequest(local);
    cookies.set(local, (await session.api.storageState()).cookies);
    await session.api.dispose();
  }
  await page.context().addCookies(cookies.get(local)!);
  await page.goto(path);
}

const coordinates = [String(pin.lat), String(pin.lng)];
function watchUrls(page: Page) {
  const urls: string[] = [];
  page.on('request', (request: Request) => urls.push(request.url()));
  page.on('framenavigated', (frame) => urls.push(frame.url()));
  return urls;
}

test('done when: the picked worker sees the exact spot with directions, and no app URL carries it', async ({
  page,
}) => {
  const urls = watchUrls(page);
  await openAs(page, ben, `/tasks/${task}`);
  await expect(page.getByText('Your job')).toBeVisible();
  await expect(page.getByText(landmark)).toBeVisible();
  await expect(page.getByText(/^Only you and \S+ see this$/)).toBeVisible();
  const directions = page.getByRole('link', { name: 'Open in Google Maps' });
  await expect(directions).toHaveAttribute(
    'href',
    `https://www.google.com/maps/dir/?api=1&destination=${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`,
  );
  await expect(directions).toHaveAttribute('rel', 'noopener noreferrer');
  expect(urls.filter((url) => coordinates.some((part) => url.includes(part)))).toEqual([]);
});

test('done when: the poster sees the same spot, without directions', async ({ page }) => {
  await openAs(page, ana, `/tasks/${task}`);
  await expect(page.getByText('Your task')).toBeVisible();
  await expect(page.getByText(landmark)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Google Maps' })).toHaveCount(0);
});

test('done when: a third person’s page and API answer have no location', async ({ page }) => {
  const answer = page.waitForResponse(
    (response) =>
      response.url().startsWith(`${apiUrl}/api/v1/tasks/${task}`) &&
      response.request().method() === 'GET',
  );
  await openAs(page, carla, `/tasks/${task}`);
  const response = await answer;
  // An assigned task is not public any more, so a stranger gets the API's 404 and nothing of the task.
  expect(response.status()).toBe(404);
  const text = await response.text();
  expect(text).not.toContain(landmark);
  expect(text).not.toContain('location');
  await expect(page.getByRole('heading', { name: 'This task is no longer open' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(landmark);
});

test('the poster sees the real start and its check-in distance', async ({ page }) => {
  startTask(task, ben, 'piapi');
  await openAs(page, ana, `/tasks/${task}`);
  await expect(page.getByText(/^\S+ started on /)).toBeVisible();
  await expect(page.getByText('Checked in 0 m from your pin')).toBeVisible();
});

test('done when: once the API hides the spot, the worker’s page says so', async ({ page }) => {
  setHiddenAt(task, 'past');
  await openAs(page, ben, `/tasks/${task}`);
  await expect(page.getByText('The exact spot is hidden now.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(landmark);
  await expect(page.getByRole('link', { name: 'Open in Google Maps' })).toHaveCount(0);
  setHiddenAt(task, 'future');
});
