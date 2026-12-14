import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { addModerationWord, fundWallet, seedOpenTask } from '../support/api/tasks';
import { cameraJpeg } from '../support/api/ui';
import {
  applicationOf,
  applicationPhotoSizes,
  closeApplications,
  pick,
  releaseWorker,
  seedApplication,
  setDeadline,
  setTier,
} from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ben = phone(23, 0);
let n = 1;
const next = () => {
  const local = phone(23, n++);
  createCompleteUser(local);
  return local;
};
// A poster may have five open tasks, so each test posts from its own account.
const taskBy = (title: string, points = 200) => {
  const poster = next();
  fundWallet(poster, 1000);
  return seedOpenTask(poster, { title, points, at: 'piapi' });
};

test.beforeAll(() => {
  resetRateLimits();
  createCompleteUser(ben);
});

async function openForm(page: Page, local: string, task: string) {
  const session = await signInByRequest(local);
  await page.context().addCookies((await session.api.storageState()).cookies);
  await session.api.dispose();
  await page.goto(`/tasks/${task}/apply`);
  await expect(page.getByRole('button', { name: 'Send application' })).toBeVisible();
}

const send = (page: Page) => page.getByRole('button', { name: 'Send application' }).click();

test('done when: a real apply with 3 camera photos sends and stores each under 300 KB', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const task = taskBy('Ap clean the roof gutter', 400);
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
  await openForm(page, ben, task);
  await expect(page.locator('p').filter({ hasText: /you’d receive/ })).toHaveText(
    '380 pts · ₱380 you’d receive',
  );
  await page.getByLabel('Note to the poster (optional)').fill('May hagdan po ako.');
  for (let i = 0; i < 3; i++) {
    const buffer = await cameraJpeg(page, i + 3);
    expect(buffer.length).toBeGreaterThan(300 * 1024);
    await page
      .getByLabel(/^Add a photo/)
      .setInputFiles({ name: `camera-${i}.jpg`, mimeType: 'image/jpeg', buffer });
    await expect(page.getByRole('img', { name: `Photo ${i + 1}` })).toBeVisible();
  }
  await send(page);
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  await expect(page.getByText('Application sent.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Apply' })).toContainText('You applied.');

  const parts = await page.evaluate(
    () => (window as unknown as { uploadParts: number[] }).uploadParts,
  );
  expect(parts).toHaveLength(3);
  for (const size of parts) expect(size).toBeLessThanOrEqual(300 * 1024);
  const stored = applicationPhotoSizes(applicationOf(task, ben)!);
  expect(stored).toHaveLength(3);
  for (const size of stored) expect(size).toBeLessThanOrEqual(300 * 1024);
});

test('a note with a blocked word is a real CONTENT_BLOCKED on the note', async ({ page }) => {
  addModerationWord('apblockedword', 'block');
  const task = taskBy('Ap wash the motorbike', 200);
  await openForm(page, next(), task);
  await page.getByLabel('Note to the poster (optional)').fill('Kaya ko po apblockedword');
  await send(page);
  await expect(
    page.getByText('Please change the note; it has words we don’t allow.'),
  ).toBeVisible();
});

test('a tier-0 account gets the real TIER_TOO_LOW and is sent to finish its profile', async ({
  page,
}) => {
  const task = taskBy('Ap carry the groceries', 200);
  const local = next();
  await openForm(page, local, task);
  setTier(local, 0);
  await send(page);
  await expect(page.getByRole('link', { name: 'Finish profile' })).toBeVisible();
});

test('applied from another phone meanwhile: the real ALREADY_APPLIED opens that application', async ({
  page,
}) => {
  const task = taskBy('Ap fix the faucet', 200);
  const local = next();
  await openForm(page, local, task);
  const elsewhere = seedApplication(task, local);
  await send(page);
  await expect(page.getByRole('link', { name: 'See my application' })).toHaveAttribute(
    'href',
    `/applications/${elsewhere}`,
  );
});

test('closed by the poster meanwhile: the real APPLICATIONS_CLOSED says so', async ({ page }) => {
  const task = taskBy('Ap paint the fence', 200);
  seedApplication(task, next());
  await openForm(page, next(), task);
  closeApplications(task);
  await send(page);
  await expect(page.getByText('The poster closed applications.')).toBeVisible();
});

test('filled up meanwhile: the 15th applicant closes it and the real answer says full', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const task = taskBy('Ap move the sofa', 200);
  const late = next();
  await openForm(page, late, task);
  for (let i = 0; i < 15; i++) seedApplication(task, next());
  await send(page);
  await expect(page.getByText(/This task just filled up\./)).toBeVisible();
});

test('the deadline passed while the form was open: the real DEADLINE_PASSED', async ({ page }) => {
  const task = taskBy('Ap water the plants', 200);
  await openForm(page, next(), task);
  setDeadline(task, new Date(Date.now() - 60_000).toISOString());
  await send(page);
  await expect(page.getByText('The deadline for this task has passed.')).toBeVisible();
});

test('dropped out of this task: the real RELEASED_FROM_TASK', async ({ page }) => {
  const task = taskBy('Ap sweep the yard', 200);
  const local = next();
  await openForm(page, local, task);
  pick(seedApplication(task, local));
  releaseWorker(task, local);
  await send(page);
  await expect(
    page.getByText('You dropped out of this task, so you can’t apply again.'),
  ).toBeVisible();
});

test('the deadline moved before the chosen start: the real 422 shows on the start field', async ({
  page,
}) => {
  const task = taskBy('Ap buy the medicine');
  await openForm(page, next(), task);
  // Twelve hours ahead is inside the deadline the form loaded (24 h) and past the moved one (3 h), at any hour.
  const start = new Date(Date.now() + 12 * 3_600_000);
  const manila = { timeZone: 'Asia/Manila' } as const;
  await page.getByLabel('Start date').fill(new Intl.DateTimeFormat('en-CA', manila).format(start));
  await page
    .getByLabel('Start time')
    .fill(
      new Intl.DateTimeFormat('en-GB', { ...manila, hour: '2-digit', minute: '2-digit' }).format(
        start,
      ),
    );
  setDeadline(task, new Date(Date.now() + 3 * 3_600_000).toISOString());
  await send(page);
  await expect(
    page.getByText('The start time must be before the task deadline. Pick an earlier time.'),
  ).toBeVisible();
});

// The limiter counts every apply request, refused ones too, so one task is enough to reach it.
test('request only: the 21st apply or withdrawal in an hour is a real 429 with a wait', async () => {
  const task = taskBy('Ap rate limit', 50);
  const session = await signInByRequest(next());
  // On the hour, twelve to thirteen hours ahead: before the 24 h deadline at any time of day.
  const start = new Date(Math.ceil((Date.now() + 12 * 3_600_000) / 3_600_000) * 3_600_000)
    .toISOString()
    .replace('.000Z', 'Z');
  const statuses: number[] = [];
  let retry: string | undefined;
  let first = '';
  for (let i = 0; i < 21; i++) {
    const answer = await session.api.post(`tasks/${task}/applications`, {
      headers: { 'X-CSRF-TOKEN': session.csrf },
      multipart: { earliest_start_at: start },
    });
    statuses.push(answer.status());
    if (i === 0) first = await answer.text();
    retry = answer.headers()['retry-after'];
  }
  expect(statuses[0], first).toBe(201);
  expect(new Set(statuses.slice(1, 20))).toEqual(new Set([409]));
  expect(statuses[20]).toBe(429);
  expect(Number(retry)).toBeGreaterThan(0);
  await session.api.dispose();
});
