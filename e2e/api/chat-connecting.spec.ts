import { expect, test, type WebSocket } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { pick, seedApplication, startTask } from '../support/api/work';

// A message stored after the page read the thread but before its channel subscription took hold
// reaches neither the socket nor that read; the page must still show it.
const ana = phone(31, 0);
const ben = phone(31, 1);

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben]) createCompleteUser(local);
  fundWallet(ana, 2000);
});

test('a message sent while the chat is still connecting reaches the page once it is live', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const task = seedOpenTask(ana, { title: 'Cnx paint the fence', points: 300, at: 'piapi' });
  pick(seedApplication(task, ben));
  startTask(task, ben);

  const session = await signInByRequest(ben);
  const context = await browser.newContext();
  await context.addCookies((await session.api.storageState()).cookies);
  const page = await context.newPage();
  const frames: string[] = [];
  page.on('websocket', (socket: WebSocket) => {
    socket.on('framereceived', (frame) => frames.push(String(frame.payload)));
  });
  let threadRead = false;
  page.on('response', (response) => {
    const request = response.request();
    if (request.method() === 'GET' && request.url().includes(`/tasks/${task}/messages`)) {
      threadRead = true;
    }
  });

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`${apiUrl}/api/broadcasting/auth`, async (route) => {
    await held;
    await route.continue();
  });

  await page.goto(`/tasks/${task}/chat`);
  await expect.poll(() => threadRead, { timeout: 30_000 }).toBe(true);
  await expect(page.getByLabel(/^Message \S+$/)).toBeVisible();

  const poster = await signInByRequest(ana);
  const sent = await poster.api.post(`tasks/${task}/messages`, {
    headers: { 'X-CSRF-TOKEN': poster.csrf },
    data: { body: 'Cnx habang kumokonekta' },
  });
  expect(sent.status()).toBe(201);
  release();

  await expect
    .poll(() => frames.some((frame) => frame.includes('pusher_internal:subscription_succeeded')), {
      timeout: 30_000,
    })
    .toBe(true);
  // Well inside the 15 s poll, which is off once the channel is live.
  await expect(page.getByText('Cnx habang kumokonekta')).toBeVisible({ timeout: 5_000 });

  await poster.api.dispose();
  await session.api.dispose();
  await context.close();
});
