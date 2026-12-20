// Money attempts: the key is saved with its body before anything is sent; a 5xx, timeout or lost answer is
// unconfirmed and only a person's "Check again" sends the same key and body again, never a reconnect or reload.
import { api } from '@/api/client';
import { isApiError, networkError, type ApiError } from '@/api/errors';
import { readRecord, removeRecords, writeRecord } from '@/post/draft';
import type { CashIn, CashOut, Channel } from './types';

export type MoneyKind = 'cash_in' | 'cash_out';
export type CashInBody = { points: number; channel: Channel };
export type CashOutBody = { points: number; payout_account: string };

type Bodies = { cash_in: CashInBody; cash_out: CashOutBody };
type Answers = { cash_in: CashIn; cash_out: CashOut };

export type MoneyAttempt<K extends MoneyKind = MoneyKind> = {
  account: string;
  kind: K;
  key: string;
  body: Bodies[K];
  state: 'sending' | 'unconfirmed' | 'throttled';
  forTask?: boolean;
  created_at: number;
};

export type SendResult<K extends MoneyKind = MoneyKind> =
  | { outcome: 'done'; data: Answers[K] }
  | { outcome: 'refused'; error: ApiError }
  | { outcome: 'throttled'; error: ApiError; attempt: MoneyAttempt<K> }
  | { outcome: 'unconfirmed'; error: unknown; attempt: MoneyAttempt<K> }
  | { outcome: 'conflict'; error: ApiError }
  | { outcome: 'unsaved' };

export type TrackedCashIn = {
  ulid: string;
  points: number;
  channel: Channel;
  forTask: boolean;
  created_at?: number;
  dismissed?: boolean;
};

const paths: Record<MoneyKind, string> = {
  cash_in: '/wallet/cash-ins',
  cash_out: '/wallet/cash-outs',
};

export const moneyTimeout = { ms: 30_000 };

const attemptName = (account: string, kind: MoneyKind) => `money:${account}:${kind}`;
const trackedName = (account: string) => `money:${account}:cash-ins`;

export async function openAttempt<K extends MoneyKind>(account: string, kind: K) {
  const found = await readRecord<MoneyAttempt<K>>(attemptName(account, kind)).catch(
    () => undefined,
  );
  if (!found || found.account !== account) return undefined;
  if (found.state !== 'sending') return found;
  // The app closed while it was on its way, so nobody knows whether it arrived.
  const unconfirmed = { ...found, state: 'unconfirmed' as const };
  await writeRecord(attemptName(account, kind), unconfirmed).catch(() => undefined);
  return unconfirmed;
}

export async function dropAttempt(account: string, kind: MoneyKind) {
  await removeRecords(attemptName(account, kind)).catch(() => undefined);
}

export async function trackedCashIns(account: string) {
  return (
    (await readRecord<TrackedCashIn[]>(trackedName(account)).catch(() => undefined)) ?? []
  ).filter((item) => typeof item.ulid === 'string');
}

export async function trackCashIn(account: string, item: TrackedCashIn) {
  const list = (await trackedCashIns(account)).filter((known) => known.ulid !== item.ulid);
  await writeRecord(trackedName(account), [{ created_at: Date.now(), ...item }, ...list]);
}

export async function untrackCashIn(account: string, ulid: string) {
  const list = await trackedCashIns(account);
  await writeRecord(
    trackedName(account),
    list.filter((item) => item.ulid !== ulid),
  ).catch(() => undefined);
}

export const moneyRecordsOf = (account: string) => `money:${account}:`;

// Only the account on the phone keeps its money records: a key it may already have used must survive a sign-out.
export async function keepMoneyOf(account: string | null) {
  await removeRecords(
    'money:',
    (name) => !account || !name.startsWith(moneyRecordsOf(account)),
  ).catch(() => undefined);
}

function isUnconfirmed(error: unknown) {
  if (!isApiError(error)) return true;
  if (error.kind === 'network') return true;
  // A stale token (419) or an ended session (401) says nothing about whether an earlier send with this key arrived.
  if (error.status === 419 || error.status === 401) return true;
  return error.status >= 500 && error.code !== 'PAYMENTS_NOT_LIVE';
}

async function send<K extends MoneyKind>(attempt: MoneyAttempt<K>): Promise<SendResult<K>> {
  const name = attemptName(attempt.account, attempt.kind);
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), moneyTimeout.ms);
  try {
    const { data } = await api<{ data: Answers[K] }>(paths[attempt.kind], {
      method: 'POST',
      body: attempt.body,
      idempotencyKey: attempt.key,
      signal: timeout.signal,
    });
    if (attempt.kind === 'cash_in') {
      const body = attempt.body as CashInBody;
      await trackCashIn(attempt.account, {
        ulid: data.ulid,
        points: body.points,
        channel: body.channel,
        forTask: !!attempt.forTask,
      }).catch(() => undefined);
    }
    await removeRecords(name).catch(() => undefined);
    return { outcome: 'done', data };
  } catch (caught) {
    const error = timeout.signal.aborted ? networkError() : caught;
    if (isApiError(error, 'TOO_MANY_REQUESTS')) {
      const throttled = { ...attempt, state: 'throttled' as const };
      await writeRecord(name, throttled).catch(() => undefined);
      return { outcome: 'throttled', error, attempt: throttled };
    }
    if (isUnconfirmed(error)) {
      const unconfirmed = { ...attempt, state: 'unconfirmed' as const };
      await writeRecord(name, unconfirmed).catch(() => undefined);
      return { outcome: 'unconfirmed', error, attempt: unconfirmed };
    }
    await removeRecords(name).catch(() => undefined);
    const refusal = error as ApiError;
    return isApiError(refusal, 'IDEMPOTENCY_CONFLICT')
      ? { outcome: 'conflict', error: refusal }
      : { outcome: 'refused', error: refusal };
  } finally {
    clearTimeout(timer);
  }
}

export async function startAttempt<K extends MoneyKind>(
  account: string,
  kind: K,
  body: Bodies[K],
  options: { forTask?: boolean } = {},
): Promise<SendResult<K>> {
  const attempt: MoneyAttempt<K> = {
    account,
    kind,
    key: crypto.randomUUID(),
    body,
    state: 'sending',
    created_at: Date.now(),
    ...(options.forTask ? { forTask: true } : {}),
  };
  try {
    await writeRecord(attemptName(account, kind), attempt);
  } catch {
    return { outcome: 'unsaved' };
  }
  return send(attempt);
}

export async function retryAttempt<K extends MoneyKind>(
  attempt: MoneyAttempt<K>,
): Promise<SendResult<K>> {
  const sending = { ...attempt, state: 'sending' as const };
  await writeRecord(attemptName(attempt.account, attempt.kind), sending).catch(() => undefined);
  return send(sending);
}
