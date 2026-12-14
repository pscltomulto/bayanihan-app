import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { cancelTask, fundWallet, seedOpenTask } from '../support/api/tasks';
import {
  confirmTask,
  pick,
  seedApplication,
  startTask,
  submitProof,
  withdrawApplication,
} from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(22, 0);
const ben = phone(22, 1);
const carla = phone(22, 2);
const titles = {
  open: 'Mt clean the roof gutter',
  started: 'Mt water the plants',
  paid: 'Mt wash the sedan',
  cancelled: 'Mt fix the gate latch',
  withdrawn: 'Mt buy medicine at Robinsons',
};

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  fundWallet(ana, 3000);
  const open = seedOpenTask(ana, { title: titles.open, points: 400, at: 'calindagan' });
  seedApplication(open, ben);
  seedApplication(open, carla);

  const started = seedOpenTask(ana, { title: titles.started, points: 300, at: 'piapi' });
  const benStarted = seedApplication(started, ben);
  seedApplication(started, carla);
  pick(benStarted);
  startTask(started, ben);

  const paid = seedOpenTask(ana, { title: titles.paid, points: 250, at: 'daro' });
  pick(seedApplication(paid, ben));
  startTask(paid, ben);
  submitProof(paid, ben);
  confirmTask(paid, ana);

  cancelTask(seedOpenTask(ana, { title: titles.cancelled, points: 150, at: 'bantayan' }));

  const withdrawn = seedOpenTask(ana, { title: titles.withdrawn, points: 150, at: 'piapi' });
  withdrawApplication(seedApplication(withdrawn, carla), carla);
});

async function openAs(page: Page, local: string, path: string) {
  const session = await signInByRequest(local);
  await page.context().addCookies((await session.api.storageState()).cookies);
  await session.api.dispose();
  await page.goto(path);
}

const rowOf = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });

test('the poster sees each of her real tasks under its own filter, with the API status', async ({
  page,
}) => {
  await openAs(page, ana, '/my-tasks');
  await expect(rowOf(page, titles.open)).toContainText('2 waiting');
  await expect(rowOf(page, titles.open)).toContainText('Pick by');
  await expect(rowOf(page, titles.withdrawn)).toContainText('No applicants yet');
  await page.getByRole('radio', { name: 'Active' }).click();
  await expect(rowOf(page, titles.started)).toContainText('Started');
  await page.getByRole('radio', { name: 'Done' }).click();
  await expect(rowOf(page, titles.paid)).toContainText('Paid');
  await page.getByRole('radio', { name: 'Cancelled' }).click();
  await expect(rowOf(page, titles.cancelled)).toContainText('Cancelled');
  await rowOf(page, titles.cancelled).getByRole('link').click();
  await expect(page).toHaveURL(/\/tasks\/[0-9A-Z]{26}$/i);
});

test('the picked worker sees his job with its status, then his waiting application', async ({
  page,
}) => {
  await openAs(page, ben, '/my-tasks?tab=applied');
  const list = page.getByRole('list', { name: 'Applied' });
  await expect(list.getByRole('heading')).toHaveText([titles.started, titles.open]);
  await expect(rowOf(page, titles.started)).toContainText('StartedPicked for you');
  await expect(rowOf(page, titles.open)).toContainText('Waiting');
  await page.getByRole('radio', { name: 'Closed' }).click();
  await expect(rowOf(page, titles.paid)).toContainText('Paid');
});

test('someone not picked sees why on rows that do not open', async ({ page }) => {
  await openAs(page, carla, '/my-tasks?tab=applied&show=closed');
  await expect(rowOf(page, titles.started)).toContainText('Not picked');
  await expect(rowOf(page, titles.withdrawn)).toContainText('Withdrawn');
  await expect(rowOf(page, titles.started).getByRole('link')).toHaveCount(0);
});
