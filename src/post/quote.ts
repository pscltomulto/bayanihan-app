import { api } from '@/api/client';
import type { Quote } from '@/tasks/types';

export function quoteQuery(points: number | null) {
  return {
    queryKey: ['quote', points] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      (await api<{ data: Quote }>(`/tasks/quote?points=${points}`, { signal })).data,
    staleTime: 30_000,
    retry: false,
  };
}
