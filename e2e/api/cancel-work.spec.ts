import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { backdatePick, pick, seedApplication, taskState, walletOf } from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(28, 0);
const ben = phone(28, 1);
type Session = Awaited<ReturnType<typeof signInByRequest>>;
const sessions = new Map<string, Session>();

test.beforeAll(async () => {
  resetRateLimits();
  for (const local of [ana, ben]) createCompleteUser(local);
  fundWallet(ana, 3000);
  for (const local of [ana, ben]) sessions.set(local, await signInByRequest(local));
});

test.afterAll(async () => {
  for (const session of sessions.values()) await session.api.dispose();
});

async function openAs(page: Page, local: string, path: string) {
  await page.context().addCookies((await sessions.get(local)!.api.storageState()).cookies);
  await page.goto(path);
}

function as(local: string, method: 'post' | 'delete', path: string) {
  const session = sessions.get(local)!;
  return session.api[method](path, { headers: { 'X-CSRF-TOKEN': session.csrf } });
}

function assigned(title: string) {
  const task = seedOpenTask(ana, { title, points: 400, at: 'piapi' });
  pick(seedApplication(task, ben));
  return task;
}

test('done when: a real ask by the poster and the worker’s agree cancel and refund', async ({
  page,
}) => {
  const before = walletOf(ana);
  const task = assigned('Cnw clean the gutter');
  expect(walletOf(ana).available).toBe(before.available - 400);
  await openAs(page, ana, `/tasks/${task}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: /^Ask \S+ to cancel$/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ask to cancel' }).click();
  await expect(page.getByRole('region', { name: /^Waiting for / })).toBeVisible();

  await openAs(page, ben, `/tasks/${task}`);
  const banner = page.getByRole('region', { name: /asked to cancel$/ });
  await expect(banner).toContainText('Nothing changes for your standing.');
  await banner.getByRole('button', { name: 'Agree to cancel' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Agree to cancel' }).click();
  await expect(page.getByText(/The task was cancelled\./)).toBeVisible();
  expect(taskState(task).status).toBe('cancelled');
  expect(walletOf(ana)).toEqual(before);
});

test('done when: a real decline sets the 12 h cooldown shown on the asker’s page', async ({
  page,
}) => {
  const task = assigned('Cnw wash the car');
  expect((await as(ben, 'post', `tasks/${task}/cancel-request`)).status()).toBe(200);
  await openAs(page, ana, `/tasks/${task}`);
  const banner = page.getByRole('region', { name: /asked to cancel$/ });
  await banner.getByRole('button', { name: 'Keep the task' }).click();
  await expect(page.getByText(/^You kept the task\./)).toBeVisible();

  await openAs(page, ben, `/tasks/${task}`);
  await expect(page.getByText(/^You asked recently\. You can ask again after /)).toBeVisible();
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('menuitem', { name: /^Ask \S+ to cancel$/ })).toHaveAttribute(
    'data-disabled',
  );
  const again = await as(ben, 'post', `tasks/${task}/cancel-request`);
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { code: string }).code).toBe('CANCEL_REQUEST_COOLDOWN');
});

test('done when: the no-start cancel is refused before its time and allowed after', async ({
  page,
}) => {
  const before = walletOf(ana);
  const task = assigned('Cnw sweep the yard');
  const early = await as(ana, 'post', `tasks/${task}/cancel`);
  expect(early.status()).toBe(409);
  expect(((await early.json()) as { code: string }).code).toBe('CANCEL_NEEDS_AGREEMENT');

  await openAs(page, ana, `/tasks/${task}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('menuitem', { name: /^Cancel without \S+ · from / })).toHaveAttribute(
    'data-disabled',
  );
  await page.keyboard.press('Escape');

  backdatePick(task, 48);
  await page.reload();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: /^Cancel without \S+$/ }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('No standing change for anyone');
  await dialog.getByRole('button', { name: 'Cancel task' }).click();
  await expect(page.getByText('Task cancelled. Your points are back.')).toBeVisible();
  expect(taskState(task).status).toBe('cancelled');
  expect(walletOf(ana)).toEqual(before);
});
