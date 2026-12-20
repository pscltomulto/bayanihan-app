import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, test } from 'vitest';
import { memoryStore, setDraftStore, type DraftStore } from '@/post/draft';
import { apiUrl } from '@/test/msw/handlers';
import { cashIn, cashOut, moneyErrors } from '@/test/msw/money';
import { server } from '@/test/msw/server';
import { taskErrors } from '@/test/msw/tasks';
import {
  keepMoneyOf,
  moneyTimeout,
  openAttempt,
  retryAttempt,
  startAttempt,
  trackCashIn,
  trackedCashIns,
  type MoneyAttempt,
} from './attempts';

const ben = '01JC4BEN0S0RA0000000000BN1';
const ana = '01JC4ANA0RSANT0S0000000AN1';
const body = { points: 380, payout_account: '01JC4PAY0GCASH00000000P001' };

let store: DraftStore;
type Seen = { key: string | null; body: unknown };
let seen: Seen[];

function answerCashOuts(answer: () => Response | Promise<Response>) {
  server.use(
    http.post(apiUrl('/wallet/cash-outs'), async ({ request }) => {
      seen.push({ key: request.headers.get('Idempotency-Key'), body: await request.json() });
      return answer();
    }),
  );
}

beforeEach(() => {
  store = memoryStore();
  setDraftStore(store);
  seen = [];
  moneyTimeout.ms = 30_000;
});

describe('money attempts', () => {
  test('the key is saved before the request leaves, and a 2xx is done', async () => {
    let stored: MoneyAttempt | undefined;
    server.use(
      http.post(apiUrl('/wallet/cash-outs'), async ({ request }) => {
        stored = await openAttempt(ben, 'cash_out');
        seen.push({ key: request.headers.get('Idempotency-Key'), body: await request.json() });
        return HttpResponse.json({ data: cashOut() }, { status: 201 });
      }),
    );
    const result = await startAttempt(ben, 'cash_out', body);
    expect(result.outcome).toBe('done');
    expect(stored?.key).toBe(seen[0]!.key);
    expect(stored?.body).toEqual(body);
    expect(seen[0]!.key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(seen[0]!.body).toEqual(body);
    expect(await openAttempt(ben, 'cash_out')).toBeUndefined();
  });

  test('when the key cannot be saved, nothing is sent', async () => {
    setDraftStore({ ...store, put: () => Promise.reject(new Error('quota')) });
    answerCashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 201 }));
    expect((await startAttempt(ben, 'cash_out', body)).outcome).toBe('unsaved');
    expect(seen).toEqual([]);
  });

  test.each([
    ['a coded 409', moneyErrors.insufficient, 409],
    ['a coded 403', moneyErrors.tierTooLow, 403],
    ['a 422', moneyErrors.pointsTooLow, 422],
    ['503 PAYMENTS_NOT_LIVE', moneyErrors.notLive, 503],
  ])(
    '%s is a refusal: nothing was made, and the next press makes a new key',
    async (_, error, status) => {
      answerCashOuts(() => HttpResponse.json(error, { status }));
      const result = await startAttempt(ben, 'cash_out', body);
      expect(result.outcome).toBe('refused');
      expect(await openAttempt(ben, 'cash_out')).toBeUndefined();
      answerCashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 201 }));
      await startAttempt(ben, 'cash_out', body);
      expect(seen[1]!.key).not.toBe(seen[0]!.key);
    },
  );

  test.each([
    [
      'a 419 (stale CSRF token)',
      419,
      { message: 'CSRF token mismatch.', code: 'CSRF_MISMATCH', errors: {} },
    ],
    [
      'a 401 (session ended)',
      401,
      { message: 'Unauthenticated.', code: 'UNAUTHENTICATED', errors: {} },
    ],
  ])(
    '%s on a money send is unconfirmed: the key is kept and Check again sends it again',
    async (_, status, error) => {
      answerCashOuts(() => HttpResponse.json(error, { status }));
      const first = await startAttempt(ben, 'cash_out', body);
      expect(first.outcome).toBe('unconfirmed');
      if (first.outcome !== 'unconfirmed') return;
      expect(seen).toHaveLength(1);
      expect((await openAttempt(ben, 'cash_out'))?.key).toBe(seen[0]!.key);
      answerCashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 201 }));
      expect((await retryAttempt(first.attempt)).outcome).toBe('done');
      expect(seen[1]).toEqual(seen[0]);
    },
  );

  test('a 429 keeps the attempt, and pressing again sends the same key and body', async () => {
    answerCashOuts(() =>
      HttpResponse.json(moneyErrors.tooMany, { status: 429, headers: { 'Retry-After': '42' } }),
    );
    const first = await startAttempt(ben, 'cash_out', body);
    expect(first.outcome).toBe('throttled');
    if (first.outcome !== 'throttled') return;
    expect(first.error.retryAfter).toBe(42);
    answerCashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 201 }));
    expect((await retryAttempt(first.attempt)).outcome).toBe('done');
    expect(seen[1]).toEqual(seen[0]);
  });

  test.each([
    ['a 500', () => HttpResponse.json(taskErrors.serverError, { status: 500 })],
    ['a 502 without a code', () => new HttpResponse('Bad gateway', { status: 502 })],
    [
      '502 PAYMENT_PROVIDER_UNAVAILABLE',
      () => HttpResponse.json(moneyErrors.providerDown, { status: 502 }),
    ],
    ['a network error', () => HttpResponse.error()],
  ])(
    '%s leaves it unconfirmed; Check again re-sends the identical key and body',
    async (_, answer) => {
      answerCashOuts(answer);
      const first = await startAttempt(ben, 'cash_out', body);
      expect(first.outcome).toBe('unconfirmed');
      expect((await openAttempt(ben, 'cash_out'))?.state).toBe('unconfirmed');
      if (first.outcome !== 'unconfirmed') return;
      answerCashOuts(() => HttpResponse.json({ data: cashOut() }, { status: 200 }));
      expect((await retryAttempt(first.attempt)).outcome).toBe('done');
      expect(seen).toHaveLength(2);
      expect(seen[1]).toEqual(seen[0]);
    },
  );

  test('a timeout leaves it unconfirmed', async () => {
    moneyTimeout.ms = 50;
    answerCashOuts(async () => {
      await delay(500);
      return HttpResponse.json({ data: cashOut() }, { status: 201 });
    });
    expect((await startAttempt(ben, 'cash_out', body)).outcome).toBe('unconfirmed');
  });

  test('nothing is sent again by itself on reconnect or when the screen comes back', async () => {
    answerCashOuts(() => HttpResponse.error());
    await startAttempt(ben, 'cash_out', body);
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await openAttempt(ben, 'cash_out');
    await delay(100);
    expect(seen).toHaveLength(1);
  });

  test('an attempt left sending when the app closed is read as unconfirmed', async () => {
    const left: MoneyAttempt = {
      account: ben,
      kind: 'cash_out',
      key: 'b6c4c0a2-0d4e-4b7f-9c1a-3f1d2e4a5b6c',
      body,
      state: 'sending',
      created_at: Date.now(),
    };
    await store.put(`money:${ben}:cash_out`, left as never);
    expect(await openAttempt(ben, 'cash_out')).toEqual({ ...left, state: 'unconfirmed' });
    expect(seen).toEqual([]);
  });

  test('IDEMPOTENCY_CONFLICT drops the attempt and says so', async () => {
    answerCashOuts(() => HttpResponse.json(taskErrors.idempotencyConflict, { status: 409 }));
    const result = await startAttempt(ben, 'cash_out', body);
    expect(result.outcome).toBe('conflict');
    expect(await openAttempt(ben, 'cash_out')).toBeUndefined();
  });

  test('another account’s attempts and payments are never shown', async () => {
    answerCashOuts(() => HttpResponse.error());
    await startAttempt(ben, 'cash_out', body);
    await trackCashIn(ben, { ulid: cashIn().ulid, points: 500, channel: 'gcash', forTask: false });
    expect(await openAttempt(ana, 'cash_out')).toBeUndefined();
    expect(await trackedCashIns(ana)).toEqual([]);
    expect(await trackedCashIns(ben)).toHaveLength(1);
  });

  test('keeping one account’s money records drops every other account’s, and keeps its own', async () => {
    answerCashOuts(() => HttpResponse.error());
    await startAttempt(ben, 'cash_out', body);
    await startAttempt(ana, 'cash_out', body);
    await trackCashIn(ana, { ulid: cashIn().ulid, points: 500, channel: 'gcash', forTask: false });
    await trackCashIn(ben, { ulid: cashIn().ulid, points: 500, channel: 'gcash', forTask: false });
    await keepMoneyOf(ben);
    expect((await openAttempt(ben, 'cash_out'))?.key).toBe(seen[0]!.key);
    expect(await trackedCashIns(ben)).toHaveLength(1);
    expect(await openAttempt(ana, 'cash_out')).toBeUndefined();
    expect(await trackedCashIns(ana)).toEqual([]);
    await keepMoneyOf(null);
    expect(await openAttempt(ben, 'cash_out')).toBeUndefined();
  });

  test('a cash-in that is answered is tracked until it settles', async () => {
    server.use(
      http.post(apiUrl('/wallet/cash-ins'), () =>
        HttpResponse.json({ data: cashIn() }, { status: 201 }),
      ),
    );
    const result = await startAttempt(
      ben,
      'cash_in',
      { points: 500, channel: 'gcash' },
      { forTask: true },
    );
    expect(result.outcome).toBe('done');
    expect(await trackedCashIns(ben)).toEqual([
      expect.objectContaining({
        ulid: cashIn().ulid,
        points: 500,
        channel: 'gcash',
        forTask: true,
      }),
    ]);
    await keepMoneyOf(null);
    expect(await trackedCashIns(ben)).toEqual([]);
  });
});
