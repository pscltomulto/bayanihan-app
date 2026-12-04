import { expect, test, type BrowserContext } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { cancelTask, fundWallet, seedOpenTask } from '../support/api/tasks';

test.describe.configure({ mode: 'serial' });

const poster = phone(12, 1);
const viewer = phone(12, 2);
let ulid: string;
let session: Awaited<ReturnType<typeof signInByRequest>>;

test.beforeAll(async () => {
  resetRateLimits();
  createCompleteUser(poster);
  createCompleteUser(viewer);
  fundWallet(poster, 1000);
  ulid = seedOpenTask(poster, {
    title: 'Dtl fix the gate latch',
    category: 'repairs',
    points: 437,
    at: 'piapi',
    landmark: 'Blue gate beside the sari-sari store',
  });
  session = await signInByRequest(viewer);
});

test.afterAll(async () => {
  await session.api.dispose();
});

async function signedIn(context: BrowserContext) {
  await context.addCookies((await session.api.storageState()).cookies);
}

test('another neighbor sees the task without its exact spot, with the API’s own fee', async ({
  context,
  page,
}) => {
  await signedIn(context);
  const answered = page.waitForResponse(`${apiUrl}/api/v1/tasks/${ulid}`);
  await page.goto(`/tasks/${ulid}`);
  const body = (await (await answered).json()) as {
    data: Record<string, unknown> & { fee: number; worker_receives: number; points: number };
  };
  expect(body.data).not.toHaveProperty('location');
  expect(JSON.stringify(body.data)).not.toContain('Blue gate');

  await expect(
    page.getByRole('heading', { level: 2, name: 'Dtl fix the gate latch' }),
  ).toBeVisible();
  await expect(
    page.getByText('Exact spot is shared only with the neighbor who gets the job.'),
  ).toBeVisible();
  const { fee, worker_receives: receives } = body.data;
  expect(fee).toBe(Math.max(Math.floor((437 * 5) / 100), 10));
  await expect(page.getByText(/You’d receive/)).toHaveText(
    `You’d receive ${receives} pts · ₱${receives} after the ${fee} pts fee`,
  );
  await page.getByRole('button', { name: 'How the fee works' }).click();
  const sheet = page.getByRole('dialog', { name: 'How the fee works' });
  await expect(sheet).toContainText(`−${fee} pts`);
  await expect(sheet).toContainText(`${receives} pts · ₱${receives}`);
  expect(await page.content()).not.toContain('Blue gate');
});

test('once the poster cancels, the task says it is no longer open', async ({ context, page }) => {
  await signedIn(context);
  cancelTask(ulid);
  const answered = page.waitForResponse(`${apiUrl}/api/v1/tasks/${ulid}`);
  await page.goto(`/tasks/${ulid}`);
  expect((await answered).status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'This task is no longer open' })).toBeVisible();
});
