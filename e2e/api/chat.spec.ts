import { expect, test, type Page } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { jpeg } from '../support/api/ui';
import { messagesFor, pick, seedApplication, startTask } from '../support/api/work';

test.describe.configure({ mode: 'serial' });

const ana = phone(29, 0);
const ben = phone(29, 1);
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

function say(local: string, task: string, body: string) {
  const session = sessions.get(local)!;
  return session.api.post(`tasks/${task}/messages`, {
    headers: { 'X-CSRF-TOKEN': session.csrf },
    data: { body },
  });
}

function started(title: string) {
  const task = seedOpenTask(ana, { title, points: 400, at: 'piapi' });
  pick(seedApplication(task, ben));
  startTask(task, ben, null);
  return task;
}

const composer = (page: Page) => page.getByLabel(/^Message \S+$/);

test('done when: opening the chat moves the real read marker to 0', async ({ page }) => {
  const task = started('Cht clean the gutter');
  for (const body of ['Nasa likod ang hagdan.', 'Bukas po ang gate.']) {
    expect((await say(ana, task, body)).status()).toBe(201);
  }
  const unread = async () => {
    const answer = await sessions.get(ben)!.api.get(`tasks/${task}/messages`);
    return ((await answer.json()) as { meta: { unread_count: number } }).meta.unread_count;
  };
  expect(await unread()).toBe(2);
  await openAs(page, ben, `/tasks/${task}/chat`);
  await expect(page.getByText('Bukas po ang gate.')).toBeVisible();
  await expect(page.getByText('New', { exact: true })).toBeVisible();
  await expect.poll(unread).toBe(0);
});

test('done when: a lost send answer does not make a second message', async ({ page }) => {
  const task = started('Cht wash the car');
  let lost = false;
  await page.route(`${apiUrl}/api/v1/tasks/${task}/messages`, async (route) => {
    if (route.request().method() !== 'POST' || lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort('failed');
  });
  await openAs(page, ben, `/tasks/${task}/chat`);
  await composer(page).fill('Papunta na po ako');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Papunta na po ako')).toBeVisible();
  // The lost answer is settled once the row stops reading Sending.
  await expect.poll(() => lost).toBe(true);
  await expect(page.getByText('Sending', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Not sent · Tap to retry' })).toHaveCount(0);
  expect(messagesFor(task).filter((m) => m.body === 'Papunta na po ako')).toHaveLength(1);
});

test('done when: the real 31st text in a minute shows the text limit', async ({ page }) => {
  resetRateLimits();
  const task = started('Cht sweep the yard');
  for (let i = 1; i <= 30; i++) expect((await say(ben, task, `Mensahe ${i}`)).status()).toBe(201);
  const extra = await say(ben, task, 'Mensahe 31');
  expect(extra.status()).toBe(429);
  expect(((await extra.json()) as { errors: { limit: string } }).errors.limit).toBe('chat_text');

  await openAs(page, ben, `/tasks/${task}/chat`);
  await composer(page).fill('Isa pa po');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(
    page.getByText(/^You’re sending fast\. Try again in \d:\d\d\.$/).first(),
  ).toBeVisible();
});

test('done when: the real 21st photo in an hour shows the photo limit, and text still works', async ({
  page,
}) => {
  test.setTimeout(120_000);
  resetRateLimits();
  const task = started('Cht paint the gate');
  await openAs(page, ben, `/tasks/${task}/chat`);
  const buffer = await jpeg(page, 400, 300);
  const session = sessions.get(ben)!;
  for (let i = 1; i <= 20; i++) {
    const sent = await session.api.post(`tasks/${task}/messages`, {
      headers: { 'X-CSRF-TOKEN': session.csrf },
      multipart: { image: { name: `p${i}.jpg`, mimeType: 'image/jpeg', buffer } },
    });
    expect(sent.status()).toBe(201);
  }
  await page.getByLabel('Send a photo').setInputFiles({
    name: 'p21.jpg',
    mimeType: 'image/jpeg',
    buffer,
  });
  await expect(
    page.getByText(/^Photo limit reached\. Text still works; photos again in \d+ min\.$/).first(),
  ).toBeVisible();
  await composer(page).fill('Text pa rin po');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Text pa rin po')).toBeVisible();
  await expect.poll(() => messagesFor(task).some((m) => m.body === 'Text pa rin po')).toBe(true);
});
