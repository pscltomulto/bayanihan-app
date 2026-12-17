// I7 stand-ins for the wallet, shaped from the API's own resources (WalletResource, WalletHistoryResource,
// CashInResource, CashOutResource, PayoutAccountResource). Fake data only: GCash •••• 4567, Maya •••• 8812.
import { http, HttpResponse } from 'msw/http';
import type { Wallet } from '@/tasks/types';
import type { CashIn, CashOut, HistoryKind, HistoryRow, PayoutAccount } from '@/wallet/types';
import { apiUrl } from './handlers';
import { walletExample } from './tasks';
import { workUlid } from './work';

export const benWallet: Wallet = {
  ...walletExample,
  available: 380,
  locked: 0,
  pending_cash_out: 0,
};

export const gcashAccount: PayoutAccount = {
  ulid: '01JC4PAY0GCASH00000000P001',
  channel: 'gcash',
  account_number_masked: '•••• 4567',
  is_default: true,
  usable_from: '2026-11-13T02:00:00Z',
  created_at: '2026-11-12T02:00:00Z',
};

export const mayaAccount: PayoutAccount = {
  ulid: '01JC4PAY0MAYA000000000P002',
  channel: 'maya',
  account_number_masked: '•••• 8812',
  is_default: false,
  usable_from: '2099-01-16T06:20:00Z',
  created_at: '2099-01-15T06:20:00Z',
};

export const cashInUlid = '01JC4CASH1N000000000000CI1';
export const cashOutUlid = '01JC4CASH0VT000000000000C1';
export const checkoutUrl = `http://localhost:8000/fake-gateway/checkout/fake_chk_${cashInUlid}?signature=abc`;

export function cashIn(extra: Partial<CashIn> = {}): CashIn {
  return {
    ulid: cashInUlid,
    points: 500,
    channel: 'gcash',
    provider: 'fake',
    amount_charged_centavos: 51250,
    status: 'pending',
    failure_reason: null,
    checkout_url: checkoutUrl,
    expires_at: '2099-01-15T02:13:00Z',
    paid_at: null,
    created_at: '2027-01-15T01:13:00Z',
    ...extra,
  };
}

export function cashOut(extra: Partial<CashOut> = {}): CashOut {
  return {
    ulid: cashOutUlid,
    points: 380,
    fee: 15,
    net_amount: 365,
    channel: 'gcash',
    account_number_masked: '•••• 4567',
    status: 'requested',
    failure_reason: null,
    paid_at: null,
    created_at: '2027-01-15T06:31:00Z',
    ...extra,
  };
}

const none = { cash_in: null, cash_out: null, task: null };
const paidTask = { ulid: workUlid, title: 'Linis ng bakuran sa Calindagan' };

export function historyRow(kind: HistoryKind, extra: Partial<HistoryRow> = {}): HistoryRow {
  const shapes: Record<HistoryKind, Partial<HistoryRow>> = {
    cash_in: {
      amount: 500,
      buckets: { available: 500, locked: 0, pending_cash_out: 0 },
      cash_in: { ulid: cashInUlid },
    },
    task_posted: {
      amount: -400,
      buckets: { available: -400, locked: 400, pending_cash_out: 0 },
      task: paidTask,
    },
    task_paid: {
      amount: 380,
      buckets: { available: 380, locked: 0, pending_cash_out: 0 },
      task: paidTask,
    },
    task_settled: {
      amount: 0,
      buckets: { available: 0, locked: -400, pending_cash_out: 0 },
      task: paidTask,
    },
    task_refunded: {
      amount: 250,
      buckets: { available: 250, locked: -250, pending_cash_out: 0 },
      task: { ulid: '01JC4TASK0PLANTS000000T002', title: 'Water the plants while I’m away' },
    },
    fee: {
      amount: -10,
      buckets: { available: -10, locked: 0, pending_cash_out: 0 },
      task: { ulid: '01JC4TASK0GATE0000000000T3', title: 'Fix the gate latch' },
    },
    cash_out_requested: {
      amount: -380,
      buckets: { available: -380, locked: 0, pending_cash_out: 380 },
      cash_out: { ulid: cashOutUlid },
    },
    cash_out_paid: {
      amount: 0,
      buckets: { available: 0, locked: 0, pending_cash_out: -380 },
      cash_out: { ulid: cashOutUlid },
    },
    cash_out_refunded: {
      amount: 380,
      buckets: { available: 380, locked: 0, pending_cash_out: -380 },
      cash_out: { ulid: cashOutUlid },
    },
    adjustment: { amount: 20, buckets: { available: 20, locked: 0, pending_cash_out: 0 } },
  };
  const index = Object.keys(shapes).indexOf(kind);
  return {
    group_ulid: `01JC4GR0VP${String(index).padStart(2, '0')}000000000000G${index}`.slice(0, 26),
    kind,
    created_at: '2027-01-15T03:05:00Z',
    ...none,
    ...shapes[kind],
    ...extra,
  } as HistoryRow;
}

export const benHistory: HistoryRow[] = [historyRow('task_paid')];

export const everyKind: HistoryRow[] = (
  [
    'cash_in',
    'task_posted',
    'task_paid',
    'task_settled',
    'task_refunded',
    'fee',
    'cash_out_requested',
    'cash_out_paid',
    'cash_out_refunded',
    'adjustment',
  ] as const
).map((kind) => historyRow(kind));

export const moneyErrors = {
  notLive: { message: 'Payments are not live yet.', code: 'PAYMENTS_NOT_LIVE', errors: {} },
  providerDown: {
    message: 'The payment provider is unavailable.',
    code: 'PAYMENT_PROVIDER_UNAVAILABLE',
    errors: {},
  },
  dailyMax: {
    message: 'You can add up to 20,000 points a day.',
    code: 'LIMIT_REACHED',
    errors: { limit: 'cash_in_daily_max', max: 20000 },
  },
  openPayments: {
    message: 'You already have 3 payments waiting.',
    code: 'LIMIT_REACHED',
    errors: { limit: 'max_pending_cash_ins', max: 3 },
  },
  cashOutDaily: {
    message: 'You can cash out once a day.',
    code: 'LIMIT_REACHED',
    errors: { limit: 'cash_outs_per_day' },
  },
  tierTooLow: { message: 'Verify your ID first.', code: 'TIER_TOO_LOW', errors: {} },
  reverify: { message: 'Verify your ID again.', code: 'REVERIFY_REQUIRED', errors: {} },
  insufficient: { message: 'Not enough points.', code: 'INSUFFICIENT_POINTS', errors: {} },
  frozen: { message: 'Cash-out is paused.', code: 'CASH_OUT_FROZEN', errors: {} },
  coolingDown: {
    message: 'This payout account can receive cash-outs later.',
    code: 'PAYOUT_ACCOUNT_COOLING_DOWN',
    errors: { available_at: '2099-01-16T06:20:00Z' },
  },
  maxAccounts: {
    message: 'You can have up to 3 payout accounts.',
    code: 'LIMIT_REACHED',
    errors: { limit: 'max_payout_accounts' },
  },
  badNumber: {
    message: 'Enter a mobile number like 09171234567.',
    code: 'VALIDATION_FAILED',
    errors: { account_number: ['Enter a mobile number like 09171234567.'] },
  },
  duplicateNumber: {
    message: 'You already added this number.',
    code: 'VALIDATION_FAILED',
    errors: { account_number: ['You already added this number.'] },
  },
  pointsTooLow: {
    message: 'Cash out at least 100 points.',
    code: 'VALIDATION_FAILED',
    errors: { points: ['Cash out at least 100 points.'] },
  },
  tooMany: {
    message: 'Too many requests.',
    code: 'TOO_MANY_REQUESTS',
    errors: { retry_after: 42 },
  },
};

const page = <T>(data: T[], next: string | null = null) => ({
  data,
  meta: { next_cursor: next, per_page: 20 },
});

export const moneyHandlers = [
  http.get(apiUrl('/wallet/history'), () => HttpResponse.json(page(benHistory))),
  http.get(apiUrl('/wallet/payout-accounts'), () =>
    HttpResponse.json({ data: [gcashAccount, mayaAccount] }),
  ),
  http.post(apiUrl('/wallet/payout-accounts'), () =>
    HttpResponse.json(
      { data: { ...mayaAccount, ulid: '01JC4PAY0NEW00000000000P03' } },
      { status: 201 },
    ),
  ),
  http.patch(apiUrl('/wallet/payout-accounts/:ulid'), ({ params }) =>
    HttpResponse.json({
      data: {
        ...(params.ulid === mayaAccount.ulid ? mayaAccount : gcashAccount),
        is_default: true,
      },
    }),
  ),
  http.delete(
    apiUrl('/wallet/payout-accounts/:ulid'),
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.post(apiUrl('/wallet/cash-ins'), () =>
    HttpResponse.json({ data: cashIn() }, { status: 201 }),
  ),
  http.get(apiUrl('/wallet/cash-ins/:ulid'), ({ params }) =>
    HttpResponse.json({ data: cashIn({ ulid: String(params.ulid) }) }),
  ),
  http.post(apiUrl('/wallet/cash-outs'), () =>
    HttpResponse.json({ data: cashOut() }, { status: 201 }),
  ),
  http.get(apiUrl('/wallet/cash-outs/:ulid'), ({ params }) =>
    HttpResponse.json({ data: cashOut({ ulid: String(params.ulid) }) }),
  ),
];
