import { expect, test } from '@playwright/test';
import { createCompleteUser } from '../support/api/artisan';
import { apiUrl } from '../support/api/env';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { pick, seedApplication } from '../support/api/work';

const ana = phone(21, 0);
const ben = phone(21, 1);
const carla = phone(21, 2);
let task = '';
let channel = '';
// One sign-in per number: a second code within a minute is refused.
const sessions = new Map<string, Awaited<ReturnType<typeof signInByRequest>>>();

test.beforeAll(async () => {
  for (const local of [ana, ben, carla]) createCompleteUser(local);
  fundWallet(ana, 1000);
  task = seedOpenTask(ana, { points: 400, at: 'calindagan' });
  pick(seedApplication(task, ben));
  for (const local of [ana, ben, carla]) sessions.set(local, await signInByRequest(local));
  const shown = (await (await sessions.get(ana)!.api.get(`tasks/${task}`)).json()) as {
    data: { chat_channel: string };
  };
  channel = `private-${shown.data.chat_channel}`;
});

async function authorize(local: string, csrf: boolean) {
  const session = sessions.get(local)!;
  return session.api.post(`${apiUrl}/api/broadcasting/auth`, {
    headers: csrf ? { 'X-CSRF-TOKEN': session.csrf } : {},
    data: { socket_id: '1234.5678', channel_name: channel },
  });
}

test('request only: the poster and the picked worker may listen on the task channel', async () => {
  for (const local of [ana, ben]) {
    const answer = await authorize(local, true);
    expect(answer.status(), await answer.text()).toBe(200);
    expect(((await answer.json()) as { auth: string }).auth).toMatch(/^[\w-]+:[0-9a-f]{64}$/);
  }
});

test('request only: someone else is refused with 403', async () => {
  expect((await authorize(carla, true)).status()).toBe(403);
});

test('request only: without the CSRF token the API answers 419', async () => {
  expect((await authorize(ana, false)).status()).toBe(419);
});
