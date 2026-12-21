import { expect, test } from '@playwright/test';
import { createCompleteUser } from '../support/api/artisan';
import { apiEnv } from '../support/api/env';
import {
  consentsFor,
  currentLegalVersions,
  idConsentsFor,
  languageOf,
  lowerStanding,
  notificationsFor,
  profileOf,
  seedTier2WithIdConsent,
  standingOf,
  suspend,
  tierOf,
  unsuspend,
  warnUser,
} from '../support/api/me';
import { phone } from '../support/api/phones';
import { signInByRequest } from '../support/api/sign-in';
import { fundWallet, seedOpenTask } from '../support/api/tasks';
import { pick, seedApplication } from '../support/api/work';

const elsewhere = { ...apiEnv, DB_DATABASE: 'bayanihan' };

async function poll<T>(read: () => Promise<T> | T, done: (value: T) => boolean, ms = 60_000) {
  const until = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    value = await read();
  }
  return value;
}

type Page = {
  data: { id: string; kind: string; task_ulid: string | null; read_at: string | null }[];
  meta: { unread_count: number; next_cursor: string | null };
};

test('the I8 fixture helpers refuse a database that is not an _e2e one', () => {
  const local = phone(50, 0);
  expect(() => consentsFor(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => languageOf(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => notificationsFor(local, 'accepted', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => lowerStanding(local, 'worker_dropout', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => standingOf(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => suspend(local, 'x', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => unsuspend(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => warnUser(local, 'x', elsewhere)).toThrow(/must end in _e2e/);
  expect(() => seedTier2WithIdConsent(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => idConsentsFor(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => tierOf(local, elsewhere)).toThrow(/must end in _e2e/);
  expect(() => profileOf(local, elsewhere)).toThrow(/must end in _e2e/);
});

test('a real pick gives Ben an accepted notice; reading it drops his unread count', async () => {
  const ana = phone(50, 1);
  const ben = phone(50, 2);
  createCompleteUser(ana);
  createCompleteUser(ben);
  fundWallet(ana, 1000);
  const task = seedOpenTask(ana, { title: 'Linis ng bakuran sa Calindagan', at: 'calindagan' });
  const application = seedApplication(task, ben);
  const { api, csrf } = await signInByRequest(ben);
  // A sign-in to an existing account queues its own new_sign_in notice; it lands first.
  const before = await poll(
    async () => (await (await api.get('me/notifications')).json()) as Page,
    (page) => page.data.some((n) => n.kind === 'new_sign_in'),
  );

  pick(application);
  const after = await poll(
    async () => (await (await api.get('me/notifications')).json()) as Page,
    (page) => page.data.some((n) => n.kind === 'accepted'),
  );
  const accepted = after.data.find((n) => n.kind === 'accepted')!;
  expect(accepted.task_ulid).toBe(task);
  expect(accepted.read_at).toBeNull();
  expect(after.meta.unread_count).toBe(before.meta.unread_count + 1);

  const read = await api.post('me/notifications/read', {
    headers: { 'X-CSRF-TOKEN': csrf },
    data: { ids: [accepted.id] },
  });
  expect(read.status()).toBe(200);
  expect(((await read.json()) as { data: { unread_count: number } }).data.unread_count).toBe(
    after.meta.unread_count - 1,
  );
  expect(notificationsFor(ben, 'accepted')).toEqual([
    { id: accepted.id, kind: 'accepted', read: true },
  ]);
});

test('the standing, warning, suspension and ID helpers act through the API services', async () => {
  const ben = phone(50, 3);
  createCompleteUser(ben);
  seedTier2WithIdConsent(ben);
  expect(tierOf(ben)).toBe(2);
  expect(idConsentsFor(ben)).toEqual([{ version: currentLegalVersions().id, verification: true }]);
  expect(consentsFor(ben).map((row) => row.kind)).toEqual(
    expect.arrayContaining(['terms', 'privacy', 'id_images']),
  );

  expect(lowerStanding(ben, 'worker_dropout')).toBe(90);
  expect(standingOf(ben)).toBe(90);
  await poll(
    () => notificationsFor(ben, 'standing_lowered'),
    (rows) => rows.length === 1,
  );
  warnUser(ben, 'Please keep chat about the task.');
  expect(
    (
      await poll(
        () => notificationsFor(ben, 'account_warning'),
        (rows) => rows.length === 1,
      )
    ).length,
  ).toBe(1);

  suspend(ben, 'Repeated no-shows after being picked.');
  const { api } = await signInByRequest(ben);
  const suspended = (await (await api.get('me')).json()) as { data: { status: string } };
  expect(suspended.data.status).toBe('suspended');
  unsuspend(ben);
  const reinstated = (await (await api.get('me')).json()) as { data: { status: string } };
  expect(reinstated.data.status).toBe('active');
  expect(languageOf(ben)).toBe('en');
});
