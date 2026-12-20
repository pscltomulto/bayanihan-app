import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import type { ReactNode } from 'react';
import { beforeEach, expect, test } from 'vitest';
import { createQueryClient } from '@/auth/queryClient';
import { memoryStore, setDraftStore } from '@/post/draft';
import { apiUrl } from '@/test/msw/handlers';
import { cashOut } from '@/test/msw/money';
import { server } from '@/test/msw/server';
import { openAttempt, startAttempt } from './attempts';
import { useMoneySend } from './useMoneySend';

const ana = '01JC4ANA0RSANT0S0000000AN1';
const ben = '01JC4BEN0S0RA0000000000BN1';
const body = { points: 380, payout_account: '01JC4PAY0GCASH00000000P001' };

let keys: (string | null)[];

function answerCashOuts(answer: () => Response | Promise<Response>) {
  server.use(
    http.post(apiUrl('/wallet/cash-outs'), async ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return answer();
    }),
  );
}

function renderSend(account: string) {
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ account }) => useMoneySend(account, 'cash_out'), {
    wrapper,
    initialProps: { account },
  });
}

beforeEach(() => {
  setDraftStore(memoryStore());
  keys = [];
});

test('when another tab switches the account, Check again never sends the old account’s key', async () => {
  answerCashOuts(() => HttpResponse.error());
  await startAttempt(ana, 'cash_out', body);
  const anaKey = keys[0];
  const hook = renderSend(ana);
  await waitFor(() => expect(hook.result.current.attempt?.key).toBe(anaKey));
  expect(hook.result.current.problem?.kind).toBe('unconfirmed');

  hook.rerender({ account: ben });
  expect(hook.result.current.attempt).toBeNull();
  expect(hook.result.current.problem).toBeNull();
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  await act(async () => {
    await hook.result.current.again();
  });
  expect(keys).toEqual([anaKey]);
  expect((await openAttempt(ana, 'cash_out'))?.key).toBe(anaKey);
});

test('an answer for the old account that arrives after the switch is ignored', async () => {
  answerCashOuts(async () => {
    await delay(50);
    return HttpResponse.error();
  });
  const hook = renderSend(ana);
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  let sent!: Promise<unknown>;
  act(() => {
    sent = hook.result.current.start(body);
  });
  hook.rerender({ account: ben });
  await act(async () => {
    await sent;
  });
  expect(hook.result.current.attempt).toBeNull();
  expect(hook.result.current.problem).toBeNull();
  expect(hook.result.current.sending).toBe(false);
});

test('a second press while the first send is on its way sends nothing', async () => {
  answerCashOuts(async () => {
    await delay(50);
    return HttpResponse.json({ data: cashOut() }, { status: 201 });
  });
  const hook = renderSend(ana);
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  await act(async () => {
    const first = hook.result.current.start(body);
    const second = hook.result.current.start(body);
    expect(await second).toBeNull();
    expect(await first).toMatchObject({ ulid: cashOut().ulid });
  });
  expect(keys).toHaveLength(1);
});

test('after a switch, the new account’s first press is sent even while the old account’s send is out', async () => {
  answerCashOuts(async () => {
    await delay(200);
    return HttpResponse.json({ data: cashOut() }, { status: 201 });
  });
  const hook = renderSend(ana);
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  let first!: Promise<unknown>;
  act(() => {
    first = hook.result.current.start(body);
  });
  hook.rerender({ account: ben });
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  let second!: Promise<unknown>;
  act(() => {
    second = hook.result.current.start(body);
  });
  await waitFor(() => expect(keys).toHaveLength(2));
  await act(async () => {
    await first;
    expect(await second).toMatchObject({ ulid: cashOut().ulid });
  });
  expect(await openAttempt(ben, 'cash_out')).toBeUndefined();
});
