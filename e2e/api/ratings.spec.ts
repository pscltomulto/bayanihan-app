import { expect, test } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { addModerationWord, fundWallet } from '../support/api/tasks';
import {
  backdateCompletion,
  openDispute,
  ratingsFor,
  resolveDispute,
  respondDispute,
  seedProofSubmitted,
} from '../support/api/trust';
import { pageAs } from '../support/api/ui';
import { confirmTask } from '../support/api/work';

// Rating each other against the real API (block 45).
test.describe.configure({ mode: 'serial' });

const ana = phone(45, 0);
const ben = phone(45, 1);

test.beforeAll(() => {
  for (const local of [ana, ben]) createCompleteUser(local);
  fundWallet(ana, 5000);
});

test.beforeEach(() => resetRateLimits());

test('confirm, rate from the success screen, then Ben rates: both visible, a repeat is ALREADY_RATED', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const task = seedProofSubmitted(ana, ben, { title: 'Linis ng bakuran sa Calindagan' });
  const poster = await pageAs(browser, ana);
  await poster.page.goto(`/tasks/${task}`);
  await poster.page.getByRole('button', { name: /^Confirm and pay / }).click();
  await poster.page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Confirm and pay' })
    .click();
  const paid = poster.page.getByRole('dialog', { name: /is paid$/ });
  await paid.getByRole('radio', { name: '5 of 5: Great' }).click();
  const sheet = poster.page.getByRole('dialog', { name: /^Rate / });
  await sheet.getByRole('textbox', { name: 'Comment' }).fill('Ang limpyo, salamat!');
  await sheet.getByRole('button', { name: 'Send rating' }).click();
  const card = poster.page.getByRole('region', { name: /^How was working with / });
  await expect(card).toContainText(/Your rating for \S+Hidden/);
  expect(ratingsFor(task)).toEqual([{ from: 'poster', stars: 5, visible: false }]);

  const worker = await pageAs(browser, ben);
  await worker.page.goto(`/tasks/${task}`);
  await worker.page.getByRole('button', { name: /^Rate / }).click();
  const workerSheet = worker.page.getByRole('dialog', { name: /^Rate / });
  await workerSheet.getByRole('radio', { name: '4 of 5: Good' }).click();
  await workerSheet.getByRole('button', { name: 'Send rating' }).click();
  const workerCard = worker.page.getByRole('region', { name: /^How was working with / });
  await expect(workerCard).toContainText(/You rated \S+Visible/);
  await expect(workerCard).toContainText(/\S+ rated youVisible/);
  await expect(workerCard).toContainText('“Ang limpyo, salamat!”');
  await poster.page.reload();
  await expect(card).toContainText(/\S+ rated youVisible/);
  expect(ratingsFor(task)).toEqual([
    { from: 'poster', stars: 5, visible: true },
    { from: 'worker', stars: 4, visible: true },
  ]);

  const repeat = await poster.session.api.post(`tasks/${task}/rating`, {
    headers: { 'X-CSRF-TOKEN': poster.session.csrf },
    data: { stars: 2 },
  });
  expect(repeat.status()).toBe(409);
  expect(((await repeat.json()) as { code: string }).code).toBe('ALREADY_RATED');
});

test('after 15 days the card says rating closed, and a late rating is RATING_CLOSED', async ({
  browser,
}) => {
  const task = seedProofSubmitted(ana, ben, { title: 'Hugas ng motor sa Bantayan', points: 300 });
  confirmTask(task, ana);
  backdateCompletion(task, 15);
  const { page, session } = await pageAs(browser, ana);
  await page.goto(`/tasks/${task}`);
  await expect(page.getByRole('region', { name: /^How was working with / })).toContainText(
    /^Rating closedRating was open until /,
  );
  const late = await session.api.post(`tasks/${task}/rating`, {
    headers: { 'X-CSRF-TOKEN': session.csrf },
    data: { stars: 3 },
  });
  expect(late.status()).toBe(409);
  expect(((await late.json()) as { code: string }).code).toBe('RATING_CLOSED');
});

test('a comment with a blocked word is the real CONTENT_BLOCKED on the comment', async ({
  browser,
}) => {
  addModerationWord('rtblockedword', 'block');
  const task = seedProofSubmitted(ana, ben, { title: 'Pintura ng gate sa Daro', points: 250 });
  confirmTask(task, ana);
  const { page } = await pageAs(browser, ben);
  await page.goto(`/tasks/${task}`);
  await page.getByRole('button', { name: /^Rate / }).click();
  const sheet = page.getByRole('dialog', { name: /^Rate / });
  await sheet.getByRole('radio', { name: '2 of 5: Fair' }).click();
  await sheet.getByRole('textbox', { name: 'Comment' }).fill('Ok lang rtblockedword');
  await sheet.getByRole('button', { name: 'Send rating' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(
    'Some words in your comment aren’t allowed. Change them and send again.',
  );
  expect(ratingsFor(task)).toEqual([]);
});

test('a task the team refunded after a dispute has no rating card', async ({ browser }) => {
  const task = seedProofSubmitted(ana, ben, { title: 'Ayos ng bubong sa Piapi', points: 200 });
  openDispute(task, ana);
  respondDispute(task, ben);
  resolveDispute(task, 'refund_poster');
  const { page } = await pageAs(browser, ana);
  await page.goto(`/tasks/${task}`);
  await expect(page.getByRole('heading', { name: 'Ayos ng bubong sa Piapi' })).toBeVisible();
  await expect(page.getByRole('region', { name: /^How was working with / })).toHaveCount(0);
});
