import { expect, test, type Cookie, type Page } from '@playwright/test';
import { apiUrl } from '../support/api/env';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { cancelTask, fundWallet, ledgerForTask, seedOpenTask } from '../support/api/tasks';
import { cameraJpeg } from '../support/api/ui';
import {
  afterPhotoCount,
  backdatePick,
  pick,
  seedApplication,
  startTask,
  submitProof,
  taskState,
  walletOf,
} from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(27, 0);
const ben = phone(27, 1);

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben]) createCompleteUser(local);
  fundWallet(ana, 4000);
});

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

function assigned(title: string) {
  const task = seedOpenTask(ana, { title, points: 400, at: 'piapi' });
  pick(seedApplication(task, ben));
  return task;
}

async function recordParts(page: Page) {
  await page.addInitScript(() => {
    const parts: number[] = [];
    (window as unknown as { uploadParts: number[] }).uploadParts = parts;
    const original = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'send')!.value as (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) => void;
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData) {
        for (const value of body.values()) if (value instanceof Blob) parts.push(value.size);
      }
      original.call(this, body);
    };
  });
}

async function addCameraPhotos(page: Page, count: number) {
  for (let i = 0; i < count; i++) {
    const buffer = await cameraJpeg(page, i + 11);
    expect(buffer.length).toBeGreaterThan(300 * 1024);
    await page
      .getByLabel(/^Add a photo/)
      .setInputFiles({ name: `camera-${i}.jpg`, mimeType: 'image/jpeg', buffer });
    await expect(page.getByRole('img', { name: `Photo ${i + 1}` })).toBeVisible();
  }
}

test('done when: a real start and proof go through the UI, every file part under 300 KB', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 9.3368, longitude: 123.3054 });
  await recordParts(page);
  const task = assigned('Stp clean the gutter');
  await openAs(page, ben, `/tasks/${task}`);
  await page.getByRole('button', { name: 'Start task' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start the task?' });
  await addCameraPhotos(page, 1);
  await sheet.getByRole('button', { name: 'Start task' }).click();
  await expect(page.getByText(/^Started\. \S+ has been told\.$/)).toBeVisible();
  await expect(page.locator('[aria-current="step"]')).toContainText('Started');
  expect(taskState(task).status).toBe('in_progress');

  await page.getByRole('link', { name: 'Send photos of the work' }).click();
  await addCameraPhotos(page, 2);
  await page.getByLabel(/^Note to /).fill('Tapos na po. Dalawang sako ng dahon.');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  await expect(page.locator('[aria-current="step"]')).toContainText('Work sent');
  expect(taskState(task).status).toBe('proof_submitted');
  expect(afterPhotoCount(task)).toBe(2);

  const parts = await page.evaluate(
    () => (window as unknown as { uploadParts: number[] }).uploadParts,
  );
  expect(parts).toHaveLength(3);
  for (const size of parts) expect(size).toBeLessThanOrEqual(300 * 1024);
});

test('done when: a lost proof answer then Try again keeps two after-photos, not four', async ({
  page,
}) => {
  const task = assigned('Stp sweep the yard');
  startTask(task, ben, null);
  let lost = false;
  await page.route(`${apiUrl}/api/v1/tasks/${task}/proof`, async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort('failed');
  });
  await openAs(page, ben, `/tasks/${task}/proof`);
  await addCameraPhotos(page, 2);
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(
    page.getByText('Sending stopped: the signal dropped. Your photos and note are still here.'),
  ).toBeVisible();
  expect(afterPhotoCount(task)).toBe(2);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  expect(afterPhotoCount(task)).toBe(2);
  expect(taskState(task).status).toBe('proof_submitted');
});

test('done when: a start after the poster cancelled meets the real 409', async ({ page }) => {
  const task = assigned('Stp wash the car');
  // The cancel lands while the start is on its way, so the live update can't close the sheet first.
  await page.route(`${apiUrl}/api/v1/tasks/${task}/start`, async (route) => {
    backdatePick(task, 48);
    cancelTask(task);
    await route.continue();
  });
  await openAs(page, ben, `/tasks/${task}`);
  await page.getByRole('button', { name: 'Start task' }).click();
  const answer = page.waitForResponse(`${apiUrl}/api/v1/tasks/${task}/start`);
  await page.getByRole('dialog').getByRole('button', { name: 'Start task' }).click();
  expect((await answer).status()).toBe(409);
  await expect(page.getByRole('alertdialog', { name: /^\S+ cancelled this task$/ })).toBeVisible();
  expect(taskState(task).status).toBe('cancelled');
});

test('done when: a real confirm pays once, the ledger group sums to 0, and a second confirm answers the completed task', async ({
  page,
}) => {
  const task = assigned('Stp paint the gate');
  startTask(task, ben, null);
  submitProof(task, ben);
  const before = walletOf(ben);
  const session = await signInByRequest(ana);
  await page.context().addCookies((await session.api.storageState()).cookies);
  await page.goto(`/tasks/${task}`);
  await expect(page.getByRole('region', { name: /is paid automatically$/ })).toContainText(
    /2[34] h \d+ m left/,
  );
  await page.getByRole('button', { name: /^Confirm and pay / }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Held for this task400 pts · ₱400');
  await expect(dialog).toContainText(/receives380 pts · ₱380/);
  await dialog.getByRole('button', { name: 'Confirm and pay' }).click();
  await expect(page.getByRole('dialog', { name: /^\S+ is paid$/ })).toContainText(
    /380 pts went to \S+\. The 20 pts fee went to Bayanihan\./,
  );
  expect(taskState(task).status).toBe('completed');
  expect(walletOf(ben).available).toBe(before.available + 380);

  const groups = ledgerForTask(task);
  for (const group of groups) expect(group.sum).toBe(0);

  const again = await session.api.post(`tasks/${task}/confirm`, {
    headers: { 'X-CSRF-TOKEN': session.csrf },
  });
  expect(again.status()).toBe(200);
  expect(((await again.json()) as { data: { status: string } }).data.status).toBe('completed');
  expect(walletOf(ben).available).toBe(before.available + 380);
  expect(ledgerForTask(task)).toHaveLength(groups.length);
  await session.api.dispose();
});
