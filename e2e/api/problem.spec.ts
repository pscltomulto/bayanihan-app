import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { fundWallet } from '../support/api/tasks';
import {
  disputePhotoSizes,
  disputesFor,
  passAutoRelease,
  seedProofSubmitted,
} from '../support/api/trust';
import { cameraJpeg, pageAs } from '../support/api/ui';
import { taskState } from '../support/api/work';

// Report a problem against the real API (block 47).
test.describe.configure({ mode: 'serial' });

const ana = phone(47, 0);
const ben = phone(47, 1);

test.beforeAll(() => {
  for (const local of [ana, ben]) createCompleteUser(local);
  fundWallet(ana, 6000);
});

test.beforeEach(() => resetRateLimits());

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

async function fillForm(page: Page) {
  await page.getByRole('radio', { name: /^Not done well/ }).click();
  await page
    .getByRole('textbox', { name: 'Tell us what happened' })
    .fill('Malinis ang bubong pero barado pa ang downspout sa likod.');
}

test('a real dispute opened through Not quite done?, with 2 photos each under 300 KB', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const task = seedProofSubmitted(ana, ben, { title: 'Pb linis ng gutter sa Piapi' });
  const { page } = await pageAs(browser, ana);
  await recordParts(page);
  await page.goto(`/tasks/${task}`);
  await page.getByRole('button', { name: 'Not quite done?' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Report a problem' }).click();
  await fillForm(page);
  for (let i = 0; i < 2; i++) {
    const buffer = await cameraJpeg(page, i + 21);
    expect(buffer.length).toBeGreaterThan(300 * 1024);
    await page
      .getByLabel(/^Add a photo/)
      .setInputFiles({ name: `camera-${i}.jpg`, mimeType: 'image/jpeg', buffer });
    await expect(page.getByRole('img', { name: `Photo ${i + 1}` })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Report and hold 400 pts' }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  await expect(
    page.getByText(/^Problem reported\. The points stay held and \S+ has been told\.$/),
  ).toBeVisible();
  expect(taskState(task).status).toBe('disputed');
  expect(disputesFor(task)).toEqual([
    expect.objectContaining({ status: 'awaiting_response', evidence: 2 }),
  ]);
  const parts = await page.evaluate(
    () => (window as unknown as { uploadParts: number[] }).uploadParts,
  );
  expect(parts).toHaveLength(2);
  for (const size of parts) expect(size).toBeLessThanOrEqual(300 * 1024);
  for (const size of disputePhotoSizes(task)) expect(size).toBeLessThanOrEqual(300 * 1024);
});

test('a lost answer, then Try again: one dispute for the task', async ({ browser }) => {
  const task = seedProofSubmitted(ana, ben, { title: 'Pb pintura ng bakod', points: 300 });
  const { page } = await pageAs(browser, ana);
  await page.goto(`/tasks/${task}/problem`);
  let first = true;
  await page.route(`**/api/v1/tasks/${task}/dispute`, async (route) => {
    if (!first) return route.continue();
    first = false;
    await route.fetch();
    await route.abort('connectionreset');
  });
  await fillForm(page);
  await page.getByRole('button', { name: 'Report and hold 300 pts' }).click();
  await expect(page.getByText(/^Sending stopped before we heard back\./)).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  expect(disputesFor(task)).toHaveLength(1);
});

test('after the release time: the entries are gone and the API says DISPUTE_WINDOW_CLOSED; the worker is refused', async ({
  browser,
}) => {
  const task = seedProofSubmitted(ana, ben, { title: 'Pb tabas ng damo', points: 250 });
  const { page, session } = await pageAs(browser, ana);
  await page.goto(`/tasks/${task}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('menuitem', { name: /^Report a problem until / })).toBeVisible();
  await page.keyboard.press('Escape');

  passAutoRelease(task);
  await page.reload();
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('menuitem', { name: /^Chat with / })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /^Report a problem/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto(`/tasks/${task}/problem`);
  await expect(page.getByRole('heading', { name: 'Too late to report a problem' })).toBeVisible();
  const late = await session.api.post(`tasks/${task}/dispute`, {
    headers: { 'X-CSRF-TOKEN': session.csrf },
    multipart: { reason: 'not_done', statement: 'Hindi natapos ang trabaho.' },
  });
  expect(late.status()).toBe(409);
  expect(((await late.json()) as { code: string }).code).toBe('DISPUTE_WINDOW_CLOSED');

  const worker = await pageAs(browser, ben);
  const other = seedProofSubmitted(ana, ben, { title: 'Pb hugas ng plato', points: 200 });
  const refused = await worker.session.api.post(`tasks/${other}/dispute`, {
    headers: { 'X-CSRF-TOKEN': worker.session.csrf },
    multipart: { reason: 'not_done', statement: 'Ayaw magbayad ng poster.' },
  });
  expect(refused.status()).toBe(403);
  expect(disputesFor(task)).toHaveLength(0);
  expect(disputesFor(other)).toHaveLength(0);
});
