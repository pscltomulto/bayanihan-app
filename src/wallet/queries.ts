import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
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
