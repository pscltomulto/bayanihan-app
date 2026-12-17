import { expect, test, type APIRequestContext } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { phone } from '../support/api/phones';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { rate, reportsBy, seedProofSubmitted } from '../support/api/trust';
import { pageAs } from '../support/api/ui';
import { confirmTask } from '../support/api/work';

// Reports against the real API (block 46).
test.describe.configure({ mode: 'serial' });

const ana = phone(46, 0);
const ben = phone(46, 1);
const cy = phone(46, 2);
const dee = phone(46, 3);

test.beforeAll(() => {
  for (const local of [ana, ben, cy, dee]) createCompleteUser(local);
  fundWallet(ana, 5000);
});

test.beforeEach(() => resetRateLimits());

async function ulidOf(api: APIRequestContext) {
  return ((await (await api.get('me')).json()) as { data: { ulid: string } }).data.ulid;
}

test('a task: 201 with a toast and the chip, then a repeat is the 200 with the first date', async ({
  browser,
}) => {
  const task = seedOpenTask(ana, { title: 'Rp ayos ng gripo sa Bantayan', points: 250 });
  const { page } = await pageAs(browser, cy);
  await page.goto(`/tasks/${task}`);
  const report = async () => {
    await page.getByRole('button', { name: 'More: report this task' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Report this task' }).click();
    const sheet = page.getByRole('dialog', { name: 'Report this task' });
    await sheet.getByRole('radio', { name: 'Scam or pay outside the app' }).click();
    await sheet.getByLabel('Anything else? (optional)').fill('Pinapabayad muna sa GCash.');
    await sheet.getByRole('button', { name: 'Send report' }).click();
  };
  await report();
  await expect(page.getByText('Thanks. Our team will take a look.')).toBeVisible();
  await expect(page.getByText(/^You reported this on \d{1,2} \w{3}$/)).toBeVisible();
  expect(reportsBy(cy)).toEqual([{ type: 'task', reason: 'scam' }]);

  await page.reload();
  await report();
  await expect(
    page.getByText(/^You already reported this on \d{1,2} \w{3}\. Our team has it\.$/),
  ).toBeVisible();
  expect(reportsBy(cy)).toEqual([{ type: 'task', reason: 'scam' }]);
});

test('a person, a review and a chat message: one real report each', async ({ browser }) => {
  test.setTimeout(90_000);
  const task = seedProofSubmitted(ana, ben, { title: 'Rp linis ng kanal sa Daro', points: 300 });
  confirmTask(task, ana);
  rate(task, ana, 5, 'Salamat Ben!');
  rate(task, ben, 2, 'Rp review to report');
  const poster = await pageAs(browser, ana);
  const anaUlid = await ulidOf(poster.session.api);

  const { page } = await pageAs(browser, cy);
  await page.goto(`/users/${anaUlid}`);
  await page.getByRole('button', { name: 'More: report this person' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Report / })
    .click();
  let sheet = page.getByRole('dialog', { name: /^Report / });
  await sheet.getByRole('radio', { name: 'Fake profile or task' }).click();
  await sheet.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thanks. Our team will take a look.')).toBeVisible();

  const review = page.getByRole('listitem').filter({ hasText: 'Rp review to report' });
  await review.getByRole('button', { name: /^More: report this review by / }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Report this review' }).click();
  sheet = page.getByRole('dialog', { name: 'Report this review' });
  await sheet.getByRole('radio', { name: 'Harassment or threats' }).click();
  await sheet.getByRole('button', { name: 'Send report' }).click();
  await expect(sheet).toBeHidden();

  const chatTask = seedProofSubmitted(ana, ben, { title: 'Rp pintura sa Piapi', points: 200 });
  const posted = await poster.session.api.post(`tasks/${chatTask}/messages`, {
    headers: { 'X-CSRF-TOKEN': poster.session.csrf },
    data: { body: 'Rp bayad muna sa labas ng app' },
  });
  expect(posted.status(), await posted.text()).toBe(201);
  const worker = await pageAs(browser, ben);
  await worker.page.goto(`/tasks/${chatTask}/chat`);
  await worker.page.getByText('Rp bayad muna sa labas ng app').click({ button: 'right' });
  await worker.page.getByRole('dialog').getByRole('button', { name: 'Report message' }).click();
  sheet = worker.page.getByRole('dialog', { name: 'Report message' });
  await sheet.getByRole('radio', { name: 'Scam or pay outside the app' }).click();
  await sheet.getByRole('button', { name: 'Send report' }).click();
  await expect(worker.page.getByText('Thanks. Our team will take a look.')).toBeVisible();

  expect(reportsBy(cy)).toEqual(
    expect.arrayContaining([
      { type: 'user', reason: 'fake' },
      { type: 'rating', reason: 'harassment' },
    ]),
  );
  expect(reportsBy(ben)).toEqual([{ type: 'chat_message', reason: 'scam' }]);
});

test('a target that isn’t reportable is the real 422; the 11th in an hour shows the 429 countdown', async ({
  browser,
}) => {
  const task = seedOpenTask(ana, { title: 'Rp tabas ng damo sa Taclobo', points: 200 });
  const { page, session } = await pageAs(browser, dee);
  const post = (target: string) =>
    session.api.post('reports', {
      headers: { 'X-CSRF-TOKEN': session.csrf },
      data: { type: 'task', target, reason: 'spam' },
    });
  const bad = await post('01JC0000000000000000000000');
  expect(bad.status()).toBe(422);
  expect(Object.keys(((await bad.json()) as { errors: object }).errors)).toEqual(['target']);
  const answers: number[] = [];
  for (let i = 0; i < 9; i += 1) answers.push((await post(task)).status());
  expect(answers).toEqual([201, 200, 200, 200, 200, 200, 200, 200, 200]);

  await page.goto(`/tasks/${task}`);
  await page.getByRole('button', { name: 'More: report this task' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Report this task' }).click();
  const sheet = page.getByRole('dialog', { name: 'Report this task' });
  await sheet.getByRole('radio', { name: 'Spam' }).click();
  await sheet.getByRole('button', { name: 'Send report' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(
    /^You’ve sent a lot of reports\. Try again in \d+:\d\d\. Your reason and details are kept\.$/,
  );
  await expect(sheet.getByRole('radio', { name: 'Spam' })).toHaveAttribute('aria-checked', 'true');
});
