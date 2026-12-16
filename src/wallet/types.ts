import type { CashBlocked } from '@/tasks/types';

export type Channel = 'gcash' | 'maya';

export type CashOutGate = {
  allowed: boolean;
  blocked_reason: CashBlocked | null;
  min: number;
  max: number;
  fee: number;
  // Cash-outs still allowed today (the API counts requests, not points).
  left_today: number;
};

export type HistoryKind =
  | 'cash_in'
  | 'task_posted'
  | 'task_paid'
  | 'task_settled'
  | 'task_refunded'
  | 'fee'
  | 'cash_out_requested'
  | 'cash_out_paid'
  | 'cash_out_refunded'
  | 'adjustment';

export type Buckets = { available: number; locked: number; pending_cash_out: number };

export type HistoryRow = {
  group_ulid: string;
  kind: HistoryKind;
  amount: number;
  buckets: Buckets;
  task: { ulid: string; title: string } | null;
  cash_in: { ulid: string } | null;
  cash_out: { ulid: string } | null;
  created_at: string;
};

export type CashInStatus = 'pending' | 'paid' | 'failed' | 'expired';

export type CashIn = {
  ulid: string;
  points: number;
  channel: Channel;
  provider: string;
  amount_charged_centavos: number;
  status: CashInStatus;
  failure_reason: string | null;
  checkout_url: string | null;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
};

export type CashOutStatus = 'requested' | 'processing' | 'paid' | 'failed' | 'refunded';

export type CashOut = {
  ulid: string;
  points: number;
  fee: number;
  net_amount: number;
  channel: Channel;
  account_number_masked: string;
  status: CashOutStatus;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
};

export type PayoutAccount = {
  ulid: string;
  channel: Channel;
  account_number_masked: string;
  is_default: boolean;
  usable_from: string;
  created_at: string;
};
