import { expect, test, type Cookie, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { applicationStatus, pick, seedApplication, startTask } from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(24, 0);
const ben = phone(24, 1);
const carla = phone(24, 2);

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  fundWallet(ana, 2000);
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

test('done when: a real pick turns the waiting page to “You’re picked” within 20 s', async ({
  page,
}) => {
  const task = seedOpenTask(ana, { title: 'Apl clean the gutter', points: 400, at: 'piapi' });
  const application = seedApplication(task, ben, { note: 'May hagdan po ako.' });
  await openAs(page, ben, `/applications/${application}`);
  await expect(page.getByText('Waiting', { exact: true })).toBeVisible();
  await expect(page.getByText('“May hagdan po ako.”')).toBeVisible();
  pick(application);
  await expect(page.getByText('You’re picked')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Questions are closed now. Use the task chat.')).toBeVisible();
});

test('a real question goes both ways and counts down what is left', async ({ page }) => {
  const task = seedOpenTask(ana, { title: 'Apl wash the car', points: 300, at: 'daro' });
  const application = seedApplication(task, carla);
  await openAs(page, carla, `/applications/${application}`);
  await page.getByLabel('Your question').fill('Pwede po 7am?');
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.getByText('Pwede po 7am?')).toBeVisible();
  await expect(page.getByText(/You have 2 of 3 questions left\./)).toBeVisible();
});

test('a real withdraw ends the application', async ({ page }) => {
  const task = seedOpenTask(ana, { title: 'Apl fix the faucet', points: 200, at: 'bantayan' });
  const application = seedApplication(task, carla);
  await openAs(page, carla, `/applications/${application}`);
  await page.getByRole('button', { name: 'Withdraw application' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
  await expect(page.getByText('Application withdrawn.')).toBeVisible();
  expect(applicationStatus(application)).toBe('withdrawn');
});

test('done when: a drop-out after the start is refused with the API’s 409', async ({ page }) => {
  const task = seedOpenTask(ana, { title: 'Apl sweep the yard', points: 200, at: 'piapi' });
  const application = seedApplication(task, ben);
  pick(application);
  await openAs(page, ben, `/applications/${application}`);
  await expect(page.getByText('You’re picked')).toBeVisible();
  startTask(task, ben);
  await page.getByRole('button', { name: 'Drop out of this task' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Drop out' }).click();
  await expect(page.getByRole('alertdialog', { name: 'You’ve already started' })).toBeVisible();
  expect(applicationStatus(application)).toBe('accepted');
});

// The poster's name comes from the API's user factory, so only its place in the sentence is checked.
test('a real drop-out before the start gives the task back', async ({ page }) => {
  const task = seedOpenTask(ana, { title: 'Apl water the plants', points: 200, at: 'daro' });
  const application = seedApplication(task, carla);
  pick(application);
  await openAs(page, carla, `/applications/${application}`);
  await page.getByRole('button', { name: 'Drop out of this task' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Drop out' }).click();
  await expect(page.getByText(/^You dropped out\. \S+ can pick someone else\.$/)).toBeVisible();
  expect(applicationStatus(application)).toBe('released');
});
