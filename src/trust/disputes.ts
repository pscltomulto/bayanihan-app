import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Dispute } from './types';

export const maxPhotosPerSide = 4;
export const statementMin = 10;
export const statementMax = 1000;
export const disputePollMs = 15_000;

export function disputeQuery(ulid: string) {
  return queryOptions({
    queryKey: ['dispute', ulid],
    queryFn: async ({ signal }) =>
      (await api<{ data: Dispute }>(`/disputes/${encodeURIComponent(ulid)}`, { signal })).data,
    // Dispute changes aren't broadcast, apart from the decision's system line in the chat.
    refetchInterval: (query) =>
      query.state.data && query.state.data.status !== 'resolved' ? disputePollMs : false,
  });
}
