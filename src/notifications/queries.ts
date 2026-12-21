import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Notice, NoticePage } from './types';

export type NoticeFilter = 'all' | 'unread';

const countKey = ['notifications', 'count'] as const;

// R4: the API has no count of its own, so the bell asks for one row and reads meta.unread_count.
export const unreadCountQuery = queryOptions({
  queryKey: countKey,
  queryFn: async ({ signal }) =>
    (await api<NoticePage>('/me/notifications?per_page=1', { signal })).meta.unread_count,
  refetchInterval: () => (document.visibilityState === 'visible' ? 60_000 : false),
  refetchOnWindowFocus: 'always',
});

export function noticesQuery(filter: NoticeFilter) {
  return infiniteQueryOptions({
    queryKey: ['notifications', 'list', filter],
    queryFn: async ({ pageParam, signal, client }) => {
      const params = new URLSearchParams({ per_page: '20' });
      if (filter === 'unread') params.set('unread', '1');
      if (pageParam) params.set('cursor', pageParam);
      const page = await api<NoticePage>(`/me/notifications?${params}`, { signal });
      client.setQueryData(countKey, page.meta.unread_count);
      return page;
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.meta.next_cursor ?? undefined,
  });
}

function markInLists(client: QueryClient, ids: string[] | null, at: string) {
  client.setQueriesData<{ pages: NoticePage[]; pageParams: unknown[] }>(
    { queryKey: ['notifications', 'list'] },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          data: page.data.map((item: Notice) =>
            item.read_at === null && (ids === null || ids.includes(item.id))
              ? { ...item, read_at: at }
              : item,
          ),
        })),
      },
  );
}

// Without ids every unread notice is marked; the answer's count is the bell's new number.
export async function markRead(client: QueryClient, ids: string[] | null) {
  const answer = await api<{ data: { unread_count: number } }>('/me/notifications/read', {
    method: 'POST',
    body: ids ? { ids } : {},
  });
  markInLists(client, ids, new Date().toISOString());
  client.setQueryData(countKey, answer.data.unread_count);
  return answer.data.unread_count;
}
