import { expect, test, type Cookie, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { applicationStatus, seedApplication, taskState, walletOf } from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(25, 0);
const ben = phone(25, 1);
const carla = phone(25, 2);

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  fundWallet(ana, 3000);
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

const applicantNames = (page: Page) =>
  page.getByRole('list', { name: 'Applicants' }).getByRole('heading', { level: 3 });

test('the poster sees the real applicants, stars one, and the star survives a reload', async ({
  page,
}) => {
  const task = seedOpenTask(ana, { title: 'Apc clean the gutter', points: 400, at: 'piapi' });
  seedApplication(task, ben, { note: 'May hagdan po ako.', near: 'piapi' });
  seedApplication(task, carla, { note: 'Taga Bantayan po.', near: 'bantayan' });
  await openAs(page, ana, `/tasks/${task}/applicants`);
  await expect(applicantNames(page)).toHaveCount(2);
  await expect(page.getByText('“May hagdan po ako.”')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/standing/i);

  const star = page.getByRole('button', { name: /^Star / }).first();
  await star.click();
  await expect(page.getByRole('button', { name: 'Starred 1/5' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Starred 1/5' })).toBeVisible();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
});

test('a real sort reaches the API and the list comes back from it', async ({ page }) => {
  const task = seedOpenTask(ana, { title: 'Apc wash the car', points: 300, at: 'piapi' });
  seedApplication(task, ben, { near: 'piapi' });
  seedApplication(task, carla, { near: 'bantayan' });
  await openAs(page, ana, `/tasks/${task}/applicants`);
  await expect(applicantNames(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Sort: Best match' }).click();
  await page.getByRole('radio', { name: /Nearest/ }).click();
  const answer = page.waitForResponse((r) => r.url().includes('sort=nearest'));
  await page.getByRole('button', { name: 'Show applicants' }).click();
  expect((await answer).status()).toBe(200);
  await expect(applicantNames(page)).toHaveCount(2);
  await expect(page).toHaveURL(/sort=nearest/);
});

test('Close applications closes them on the API', async ({ page }) => {
  const task = seedOpenTask(ana, { title: 'Apc fix the faucet', points: 200, at: 'daro' });
  seedApplication(task, ben);
  await openAs(page, ana, `/tasks/${task}/applicants`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Close applications' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('Applications closed. You can still pick.')).toBeVisible();
  await expect(page.getByText('Closed by you')).toBeVisible();
  expect(taskState(task).status).toBe('open');
});

test('Cancel task refunds the held points and tells the applicant', async ({ page }) => {
  const before = walletOf(ana);
  const task = seedOpenTask(ana, { title: 'Apc sweep the yard', points: 250, at: 'daro' });
  const application = seedApplication(task, carla);
  await openAs(page, ana, `/tasks/${task}/applicants`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Cancel task' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel task' }).click();
  await expect(page).toHaveURL(/\/my-tasks\?show=cancelled$/);
  expect(taskState(task).status).toBe('cancelled');
  expect(walletOf(ana)).toEqual(before);
  expect(applicationStatus(application)).not.toBe('pending');
});

test('done when: a real pick assigns the task and the other applicant reads “Not picked”', async ({
  page,
}) => {
  const task = seedOpenTask(ana, { title: 'Apc paint the gate', points: 400, at: 'piapi' });
  const benApplication = seedApplication(task, ben, { note: 'May pintura po ako.' });
  const carlaApplication = seedApplication(task, carla);
  await openAs(page, ana, `/tasks/${task}/applicants`);
  await page
    .getByRole('link', { name: /^View / })
    .and(page.locator(`[href*="${benApplication}"]`))
    .click();
  // The note also shows on the list's card, so wait for the applicant page itself first.
  await expect(page).toHaveURL(new RegExp(`/applications/${benApplication}(\\?|$)`));
  await expect(page.getByRole('heading', { level: 1, name: 'Applicant' })).toBeVisible();
  await expect(page.getByText('“May pintura po ako.”')).toBeVisible();
  const name = (await page.getByRole('heading', { level: 2 }).first().textContent()) ?? '';
  const first = name.split(' ')[0];
  await page.getByRole('button', { name: `Pick ${first} for this task` }).click();
  const sheet = page.getByRole('alertdialog');
  await expect(sheet).toContainText('The 1 other is told they weren’t picked.');
  await expect(sheet).toContainText(
    /Your 400 pts stay held .* receives 380 pts after the 20 pts fee\./,
  );
  await sheet.getByRole('button', { name: `Pick ${first}` }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  expect(taskState(task).status).toBe('assigned');
  expect(taskState(task).worker).toBe(`+63${ben.slice(1)}`);
  expect(applicationStatus(benApplication)).toBe('accepted');
  expect(applicationStatus(carlaApplication)).toBe('not_selected');

  await openAs(page, carla, `/applications/${carlaApplication}`);
  await expect(page.getByText('Not picked', { exact: true })).toBeVisible();
});
