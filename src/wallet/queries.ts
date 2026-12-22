import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { Page, Wallet } from '@/tasks/types';
import type { CashIn, CashOut, HistoryKind, HistoryRow, PayoutAccount } from './types';

export const walletQuery = queryOptions({
  queryKey: ['wallet'],
  queryFn: async ({ signal }) => (await api<{ data: Wallet }>('/wallet', { signal })).data,
});

export const historyQuery = infiniteQueryOptions({
  queryKey: ['wallet', 'history'],
  queryFn: async ({ pageParam, signal }) =>
    api<Page<HistoryRow>>(
      `/wallet/history${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
      { signal },
    ),
  initialPageParam: '',
  getNextPageParam: (last) => last.meta.next_cursor ?? undefined,
});

export const accountsQuery = queryOptions({
  queryKey: ['wallet', 'accounts'],
  queryFn: async ({ signal }) =>
    (await api<{ data: PayoutAccount[] }>('/wallet/payout-accounts', { signal })).data,
});

export function cashInQuery(ulid: string) {
  return queryOptions({
    queryKey: ['wallet', 'cash-in', ulid],
    queryFn: async ({ signal }) =>
      (await api<{ data: CashIn }>(`/wallet/cash-ins/${encodeURIComponent(ulid)}`, { signal }))
        .data,
    retry: false,
  });
}

export function cashOutQuery(ulid: string) {
  return queryOptions({
    queryKey: ['wallet', 'cash-out', ulid],
    queryFn: async ({ signal }) =>
      (await api<{ data: CashOut }>(`/wallet/cash-outs/${encodeURIComponent(ulid)}`, { signal }))
        .data,
    retry: false,
  });
}

export type Filter = 'all' | 'tasks' | 'added' | 'cashOuts';

const groups: Record<Exclude<Filter, 'all'>, HistoryKind[]> = {
  tasks: ['task_posted', 'task_paid', 'task_settled', 'task_refunded', 'fee'],
  added: ['cash_in'],
  cashOuts: ['cash_out_requested', 'cash_out_paid', 'cash_out_refunded'],
};

// The API has no kind filter yet (decision 0009 #3), so the phone filters the pages it has loaded.
export function filtered(rows: HistoryRow[], filter: Filter) {
  return filter === 'all' ? rows : rows.filter((row) => groups[filter].includes(row.kind));
}

export function rowLink(row: HistoryRow) {
  if (row.kind === 'fee' || row.kind === 'adjustment') return null;
  if (row.cash_in) return `/wallet/cash-ins/${row.cash_in.ulid}`;
  if (row.cash_out) return `/wallet/cash-outs/${row.cash_out.ulid}`;
  if (row.task) return `/tasks/${row.task.ulid}`;
  return null;
}

// errorUpdateCount never goes back down, so the wait counts only the errors since the last answer,
// or since the page opened over a cached query that had already counted some.
export function errorStreak(seen = 0) {
  let before = seen;
  return (state: { error: unknown; errorUpdateCount: number }) => {
    if (!state.error) {
      before = state.errorUpdateCount;
      return 0;
    }
    return state.errorUpdateCount - before;
  };
}

// A status page gives up only on answers that won't change; a server or connection failure is asked again, more slowly.
export function pollAfterError(error: unknown, errors: number) {
  if (isApiError(error) && [403, 404, 429].includes(error.status)) return false;
  return Math.min(30_000 * 2 ** Math.max(0, errors - 1), 5 * 60_000);
}
