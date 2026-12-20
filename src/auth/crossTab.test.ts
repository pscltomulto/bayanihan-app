import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import * as realtime from '@/realtime/connect';
import { meExample } from '@/test/msw/fixtures';
import { rememberReport, reportedAt } from '@/trust/reported';
import { announceAccount, watchAccount } from './crossTab';
import { meQuery } from './session';

const stops: (() => void)[] = [];
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
});

function signedInTab() {
  const client = new QueryClient();
  client.setQueryData(meQuery.queryKey, meExample);
  client.setQueryData(['task', '01JC4TSK00000000000000T001'], { ulid: 'x' });
  client.setQueryData(['messages', '01JC4TSK00000000000000T001'], { pages: [] });
  stops.push(watchAccount(client));
  return client;
}

const heard = () => new Promise((resolve) => setTimeout(resolve, 50));

test('another account signing in elsewhere clears this tab and closes its socket', async () => {
  const client = signedInTab();
  const disconnect = vi.spyOn(realtime, 'disconnectRealtime');
  announceAccount('01JC4USR0000000000000OTHER');
  await heard();
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(client.getQueryData(['task', '01JC4TSK00000000000000T001'])).toBeUndefined();
  expect(client.getQueryData(['messages', '01JC4TSK00000000000000T001'])).toBeUndefined();
  expect(client.getQueryState(meQuery.queryKey)?.isInvalidated).toBe(true);
});

test('a sign-out elsewhere clears this tab too', async () => {
  const client = signedInTab();
  announceAccount(null);
  await heard();
  expect(client.getQueryData(['task', '01JC4TSK00000000000000T001'])).toBeUndefined();
});

test('another account elsewhere also forgets this visit’s “You reported this” chips', async () => {
  signedInTab();
  rememberReport('task', '01JC4TSK00000000000000T001', '2027-01-15T02:00:00Z');
  announceAccount('01JC4USR0000000000000OTHER');
  await heard();
  expect(reportedAt('task', '01JC4TSK00000000000000T001')).toBeUndefined();
});

test('the same account signing in again elsewhere changes nothing here', async () => {
  const client = signedInTab();
  const disconnect = vi.spyOn(realtime, 'disconnectRealtime');
  announceAccount(meExample.ulid);
  await heard();
  expect(disconnect).not.toHaveBeenCalled();
  expect(client.getQueryData(['task', '01JC4TSK00000000000000T001'])).toEqual({ ulid: 'x' });
});
