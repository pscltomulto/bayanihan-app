import { expect, test, type Browser, type Page, type WebSocket } from '@playwright/test';
import { createCompleteUser, resetRateLimits } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { cameraJpeg } from '../support/api/ui';
import { messagesFor, taskState } from '../support/api/work';

// Done when (real half): Ana and Ben on two browsers, the real API and the e2e Reverb:
// apply → pick → start → proof, with the chat live in both. The stubbed half is e2e/work-two-browsers.spec.ts.
test.describe.configure({ mode: 'serial' });

const ana = phone(30, 0);
const ben = phone(30, 1);
const carla = phone(30, 2);

test.beforeAll(() => {
  resetRateLimits();
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  fundWallet(ana, 2000);
});

async function phoneOf(browser: Browser, local: string) {
  const session = await signInByRequest(local);
  const context = await browser.newContext({
    permissions: ['geolocation'],
    geolocation: { latitude: 9.3368, longitude: 123.3054 },
  });
  await context.addCookies((await session.api.storageState()).cookies);
  const page = await context.newPage();
  const frames: string[] = [];
  page.on('websocket', (socket: WebSocket) => {
    socket.on('framereceived', (frame) => frames.push(String(frame.payload)));
  });
  return { page, session, context, frames };
}

// Proof the line came over the socket, not from the 15 s poll.
const pushed = (frames: string[], body: string) =>
  frames.some((frame) => frame.includes('message.sent') && frame.includes(body));

const step = (page: Page) => page.locator('[aria-current="step"]');

test('done when: apply → pick → start → proof on two browsers, chat live both ways, a third person kept out', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const task = seedOpenTask(ana, { title: 'Wdn clean the gutter', points: 400, at: 'piapi' });
  const worker = await phoneOf(browser, ben);
  const poster = await phoneOf(browser, ana);
  const stranger = await phoneOf(browser, carla);

  // Ben applies through the form.
  await worker.page.goto(`/tasks/${task}/apply`);
  await worker.page.getByLabel('Note to the poster (optional)').fill('May hagdan po ako.');
  await worker.page.getByRole('button', { name: 'Send application' }).click();
  await expect(worker.page.getByText('Application sent.')).toBeVisible();
  await worker.page.getByRole('link', { name: 'See my application' }).click();
  await expect(worker.page.getByText('Waiting', { exact: true })).toBeVisible();

  // Ana picks him from the list.
  await poster.page.goto(`/tasks/${task}/applicants`);
  await poster.page.getByRole('link', { name: /^View / }).click();
  await poster.page.getByRole('button', { name: /^Pick \S+ for this task$/ }).click();
  await poster.page
    .getByRole('alertdialog')
    .getByRole('button', { name: /^Pick / })
    .click();
  await expect(poster.page).toHaveURL(new RegExp(`/tasks/${task}$`));
  await expect(step(poster.page)).toContainText('Picked');

  // Ben's waiting page turns to picked within 20 s, then he opens the job.
  await expect(worker.page.getByText('You’re picked')).toBeVisible({ timeout: 20_000 });
  await worker.page.getByRole('link', { name: 'Open the task and chat' }).click();
  await expect(step(worker.page)).toContainText('Picked');

  // A third person gets no task and no channel.
  const shown = (await (await poster.session.api.get(`tasks/${task}`)).json()) as {
    data: { chat_channel: string };
  };
  const refused = await stranger.session.api.post(`${apiUrl}/api/broadcasting/auth`, {
    headers: { 'X-CSRF-TOKEN': stranger.session.csrf },
    data: { socket_id: '1234.5678', channel_name: `private-${shown.data.chat_channel}` },
  });
  expect(refused.status()).toBe(403);
  expect((await stranger.session.api.get(`tasks/${task}`)).status()).toBe(404);

  // Start: Ana's page moves on its own.
  await worker.page.getByRole('button', { name: 'Start task' }).click();
  await worker.page.getByRole('dialog').getByRole('button', { name: 'Start task' }).click();
  await expect(step(worker.page)).toContainText('Started');
  await expect(step(poster.page)).toContainText('Started', { timeout: 10_000 });

  // Chat, live both ways.
  await worker.page.goto(`/tasks/${task}/chat`);
  await poster.page.goto(`/tasks/${task}/chat`);
  for (const side of [worker, poster]) {
    await expect
      .poll(() => side.frames.some((frame) => frame.includes('subscription_succeeded')), {
        timeout: 30_000,
      })
      .toBe(true);
  }
  await expect(worker.page.getByText(/started the task/)).toBeVisible();
  await worker.page.getByLabel(/^Message \S+$/).fill('Nasa gate na po ako');
  await worker.page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(poster.page.getByText('Nasa gate na po ako')).toBeVisible({ timeout: 10_000 });
  expect(pushed(poster.frames, 'Nasa gate na po ako')).toBe(true);
  await poster.page.getByLabel(/^Message \S+$/).fill('Sige, bababa ako');
  await poster.page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(worker.page.getByText('Sige, bababa ako')).toBeVisible({ timeout: 10_000 });
  expect(pushed(worker.frames, 'Sige, bababa ako')).toBe(true);

  // Proof: Ana sees the work sent without reloading.
  await poster.page.goto(`/tasks/${task}`);
  await worker.page.goto(`/tasks/${task}/proof`);
  const buffer = await cameraJpeg(worker.page, 21);
  await worker.page
    .getByLabel(/^Add a photo/)
    .setInputFiles({ name: 'after.jpg', mimeType: 'image/jpeg', buffer });
  await expect(worker.page.getByRole('img', { name: 'Photo 1' })).toBeVisible();
  await worker.page.getByRole('button', { name: 'Send report' }).click();
  await expect(step(worker.page)).toContainText('Work sent');
  await expect(step(poster.page)).toContainText('Work sent', { timeout: 10_000 });
  await expect(poster.page.getByRole('button', { name: /^Confirm and pay / })).toBeVisible();

  expect(taskState(task).status).toBe('proof_submitted');
  expect(
    messagesFor(task)
      .filter((m) => m.type === 'text')
      .map((m) => m.body),
  ).toEqual(['Nasa gate na po ako', 'Sige, bababa ako']);

  for (const one of [worker, poster, stranger]) {
    await one.session.api.dispose();
    await one.context.close();
  }
});
