import { expect, test } from '@playwright/test';
import { createCompleteUser } from '../support/api/artisan';
import { apiEnv, apiUrl, appUrl, reverb } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import {
  afterPhotoCount,
  backdatePick,
  confirmTask,
  messagesFor,
  pick,
  seedApplication,
  setHiddenAt,
  startTask,
  submitProof,
  taskState,
  walletOf,
  withdrawApplication,
} from '../support/api/work';

const elsewhere = { ...apiEnv, DB_DATABASE: 'bayanihan' };
const someTask = '01JBF6Q2M8R4T6V8X0Z2B4D6F8';

test('the I6 fixture helpers refuse a database that is not an _e2e one', () => {
  const local = phone(20, 0);
  expect(() => seedApplication(someTask, local, {}, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => pick(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => startTask(someTask, local, null, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => submitProof(someTask, local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => setHiddenAt(someTask, 'past', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => backdatePick(someTask, 12, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => messagesFor(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => afterPhotoCount(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => taskState(someTask, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => walletOf(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => withdrawApplication(someTask, local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => confirmTask(someTask, local, elsewhere)).toThrow(/must end in _e2e/);
});

test('apply, pick, start and proof through the helpers move a real task, with chat system lines', () => {
  const ana = phone(20, 1);
  const ben = phone(20, 2);
  createCompleteUser(ana);
  createCompleteUser(ben);
  fundWallet(ana, 1000);
  const task = seedOpenTask(ana, { points: 400, at: 'calindagan' });
  const application = seedApplication(task, ben, { near: 'calindagan' });
  pick(application);
  expect(taskState(task).status).toBe('assigned');
  startTask(task, ben, 'calindagan');
  submitProof(task, ben);
  const state = taskState(task);
  expect(state.status).toBe('proof_submitted');
  expect(Date.parse(state.auto_release_at!) - Date.parse(state.proof_submitted_at!)).toBe(
    24 * 3_600_000,
  );
  expect(afterPhotoCount(task)).toBe(1);
  expect(walletOf(ana)).toEqual({ available: 600, locked: 400 });
  expect(messagesFor(task).map((m) => m.from)).toEqual(['system', 'system']);
});

test('a raw socket to the e2e Reverb subscribes with a real auth signature and hears a message', async ({
  page,
}) => {
  const ana = phone(20, 3);
  const ben = phone(20, 4);
  createCompleteUser(ana);
  createCompleteUser(ben);
  fundWallet(ana, 1000);
  const task = seedOpenTask(ana, { points: 400, at: 'calindagan' });
  pick(seedApplication(task, ben));

  const { api, csrf: token } = await signInByRequest(ana);
  const shown = await api.get(`tasks/${task}`);
  const channel = ((await shown.json()) as { data: { chat_channel: string } }).data.chat_channel;
  expect(channel).toMatch(new RegExp(`^task\\.${task}\\.[0-9A-Z]{26}$`, 'i'));

  // Reverb accepts sockets only from the app's origin, so the socket is opened from an app page.
  await page.goto(`${appUrl}/welcome`);
  const socketId = await page.evaluate(
    (url) =>
      new Promise<string>((resolve) => {
        const socket = new WebSocket(url);
        (window as unknown as { __socket: WebSocket }).__socket = socket;
        (window as unknown as { __frames: string[] }).__frames = [];
        socket.addEventListener('message', (message) => {
          const frame = JSON.parse(String(message.data)) as { event: string; data: string };
          (window as unknown as { __frames: string[] }).__frames.push(String(message.data));
          if (frame.event === 'pusher:connection_established')
            resolve((JSON.parse(frame.data) as { socket_id: string }).socket_id);
        });
      }),
    `ws://${reverb.host}:${reverb.port}/app/${reverb.key}?protocol=7&client=js&version=8.6.0`,
  );

  const auth = await api.post(`${apiUrl}/api/broadcasting/auth`, {
    headers: { 'X-CSRF-TOKEN': token },
    data: { socket_id: socketId, channel_name: `private-${channel}` },
  });
  expect(auth.status(), await auth.text()).toBe(200);
  const signature = ((await auth.json()) as { auth: string }).auth;
  expect(signature).toMatch(new RegExp(`^${reverb.key}:[0-9a-f]{64}$`));

  const frames = () =>
    page.evaluate(() =>
      (window as unknown as { __frames: string[] }).__frames.map(
        (raw) => JSON.parse(raw) as { event: string; channel?: string; data: string },
      ),
    );
  await page.evaluate(
    ([name, value]) =>
      (window as unknown as { __socket: WebSocket }).__socket.send(
        JSON.stringify({ event: 'pusher:subscribe', data: { channel: name, auth: value } }),
      ),
    [`private-${channel}`, signature],
  );
  await expect
    .poll(async () => (await frames()).map((frame) => frame.event))
    .toContain('pusher_internal:subscription_succeeded');

  const sent = await api.post(`tasks/${task}/messages`, {
    headers: { 'X-CSRF-TOKEN': token },
    data: { body: 'Nasa gate na po ba kayo?' },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  await expect
    .poll(async () =>
      (await frames())
        .filter((frame) => frame.event === 'message.sent')
        .map((frame) => (JSON.parse(frame.data) as { body: string; from: string }).body),
    )
    .toEqual(['Nasa gate na po ba kayo?']);
});
