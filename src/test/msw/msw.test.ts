import { describe, expect, test } from 'vitest';
import { meExample } from './fixtures';
import { apiUrl } from './handlers';
import { takeUnhandledRequests } from './server';
import { cashIn, cashInUlid, cashOut, cashOutUlid, everyKind } from './money';
import { feedTasks, posterTask, quoteExample, taskDetail } from './tasks';
import {
  applicants,
  chatChannel,
  openPublicTask,
  posterWorkTask,
  workerTask,
  workUlid,
} from './work';
import { disputeUlid } from './trust';

async function get(path: string) {
  const response = await fetch(apiUrl(path), { credentials: 'include' });
  return { status: response.status, body: (await response.json()) as { data: unknown } };
}

describe('the API stand-in', () => {
  test('answers GET /me with the openapi example', async () => {
    const response = await fetch(apiUrl('/me'), { credentials: 'include' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: meExample });
  });

  test('refuses a request no handler describes and reports it, so the test fails', async () => {
    await expect(fetch(apiUrl('/nowhere'))).rejects.toThrow();
    expect(takeUnhandledRequests()).toEqual([`GET ${apiUrl('/nowhere')}`]);
  });

  test('answers the I5 task endpoints in the openapi shapes', async () => {
    expect(await get('/tasks')).toEqual({
      status: 200,
      body: { data: feedTasks, meta: { next_cursor: null, per_page: 20 } },
    });
    expect(await get('/tasks/quote?points=400')).toEqual({
      status: 200,
      body: { data: quoteExample },
    });
    expect((await get(`/tasks/${taskDetail.ulid}`)).body.data).toEqual(taskDetail);
    expect((await get(`/tasks/${posterTask.ulid}`)).body.data).toEqual(posterTask);
    expect((await get('/users/01JB3X5V8Y2K4M6N8P0Q2R4S6G')).body.data).toMatchObject({
      display_name: 'Grace L.',
      tasks_done: 18,
    });
    expect((await get('/users/01JB3X5V8Y2K4M6N8P0Q2R4S6G/ratings')).body).toMatchObject({
      meta: { next_cursor: null },
    });
    expect((await get('/wallet')).body.data).toMatchObject({ available: 1250 });
  });

  test('no non-party task example carries an exact pin', () => {
    expect(taskDetail).not.toHaveProperty('location');
    for (const task of feedTasks) expect(task).not.toHaveProperty('location');
  });

  test('answers the I6 endpoints in the shapes of the API resources', async () => {
    expect((await get('/me/applications')).body).toMatchObject({ meta: { next_cursor: null } });
    expect((await get('/me/jobs')).body.data).toEqual([
      expect.objectContaining({ status: 'assigned', is_mine: false }),
    ]);
    expect((await get(`/tasks/${workUlid}/applications`)).body).toMatchObject({
      data: applicants,
      meta: { sort: 'best_match', count: 2, shortlist_count: 0, max_shortlist: 5 },
    });
    expect((await get(`/tasks/${workUlid}/messages`)).body).toMatchObject({
      meta: { next_cursor: null, unread_count: 0, locked_at: null },
    });
  });

  test('only the two parties carry the exact pin and the chat channel, and no applicant has standing', () => {
    expect(workerTask('assigned')).toMatchObject({ chat_channel: chatChannel });
    expect(workerTask('assigned').location).toBeDefined();
    expect(workerTask('cancelled')).not.toHaveProperty('location');
    expect(posterWorkTask('assigned').location).toBeDefined();
    expect(openPublicTask()).not.toHaveProperty('location');
    expect(openPublicTask()).toMatchObject({ chat_channel: null, worker: null, work: null });
    for (const row of applicants) expect(row).not.toHaveProperty('standing');
  });
});

describe('the I7 stand-ins', () => {
  test('answer the wallet endpoints in the API resources’ shapes, with masked numbers only', async () => {
    const wallet = (await get('/wallet')).body.data as Record<string, unknown>;
    expect(Object.keys(wallet).sort()).toEqual(
      ['available', 'cash_in', 'cash_out', 'locked', 'payments_live', 'pending_cash_out'].sort(),
    );
    expect(Object.keys(wallet.cash_out as object).sort()).toEqual(
      ['allowed', 'blocked_reason', 'fee', 'left_today', 'max', 'min'].sort(),
    );
    const accounts = (await get('/wallet/payout-accounts')).body.data as Record<string, unknown>[];
    for (const account of accounts) {
      expect(Object.keys(account).sort()).toEqual(
        [
          'account_number_masked',
          'channel',
          'created_at',
          'is_default',
          'ulid',
          'usable_from',
        ].sort(),
      );
      expect(account.account_number_masked).toMatch(/^•••• \d{4}$/);
    }
    const history = await get('/wallet/history');
    expect((history.body as unknown as { meta: unknown }).meta).toEqual({
      next_cursor: null,
      per_page: 20,
    });
    const row = (history.body.data as Record<string, unknown>[])[0]!;
    expect(Object.keys(row).sort()).toEqual(
      [
        'amount',
        'buckets',
        'cash_in',
        'cash_out',
        'created_at',
        'group_ulid',
        'kind',
        'task',
      ].sort(),
    );
    expect((await get(`/wallet/cash-outs/${cashOutUlid}`)).body.data).toEqual(cashOut());
    expect((await get(`/wallet/cash-ins/${cashInUlid}`)).body.data).toEqual(cashIn());
    expect(everyKind.map((item) => item.kind)).toHaveLength(10);
  });

  test('answer the dispute read with both sides and no amounts the API does not send', async () => {
    const shown = (await get(`/disputes/${disputeUlid}`)).body.data as Record<string, unknown>;
    expect(Object.keys(shown).sort()).toEqual(
      [
        'admin_note',
        'created_at',
        'decision_due_at',
        'evidence',
        'opened_by',
        'outcome',
        'reason',
        'resolved_at',
        'response_due_at',
        'statements',
        'status',
        'task_ulid',
        'ulid',
        'worker_share',
      ].sort(),
    );
  });
});
