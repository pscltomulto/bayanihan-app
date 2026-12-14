import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { MyApplication, MyTaskCard, Page } from './types';

// Private lists stay out of the 'me' key: sign-out keeps 'me' and must drop everything else.
export type MineList =
  | { kind: 'tasks'; key: 'my-tasks'; path: '/me/tasks'; status: string }
  | { kind: 'jobs'; key: 'my-jobs'; path: '/me/jobs'; status: string }
  | { kind: 'applications'; key: 'my-applications'; path: '/me/applications'; status: string };

const tasks = (status: string): MineList => ({
  kind: 'tasks',
  key: 'my-tasks',
  path: '/me/tasks',
  status,
});
const jobs = (status: string): MineList => ({
  kind: 'jobs',
  key: 'my-jobs',
  path: '/me/jobs',
  status,
});
const applications = (status: string): MineList => ({
  kind: 'applications',
  key: 'my-applications',
  path: '/me/applications',
  status,
});

export const postedFilters = ['open', 'active', 'completed', 'cancelled'] as const;
export const appliedFilters = ['active', 'closed'] as const;
export type PostedFilter = (typeof postedFilters)[number];
export type AppliedFilter = (typeof appliedFilters)[number];

// The API takes one group per request, so Applied shows jobs and applications as lists in a row.
export function listsFor(tab: 'posted', filter: PostedFilter): MineList[];
export function listsFor(tab: 'applied', filter: AppliedFilter): MineList[];
export function listsFor(tab: 'posted' | 'applied', filter: string): MineList[] {
  if (tab === 'posted') return [tasks(filter)];
  return filter === 'active'
    ? [jobs('active'), applications('active')]
    : [jobs('completed'), jobs('cancelled'), applications('closed')];
}

export type MineRow =
  | { kind: 'task'; task: MyTaskCard; role: 'poster' | 'worker' }
  | { kind: 'application'; application: MyApplication };

export function useMineList(list: MineList) {
  return useInfiniteQuery({
    queryKey: [list.key, list.status],
    queryFn: async ({ pageParam, signal }): Promise<Page<MineRow>> => {
      const params = new URLSearchParams({ status: list.status });
      if (pageParam) params.set('cursor', pageParam);
      if (list.kind === 'applications') {
        const page = await api<Page<MyApplication>>(`${list.path}?${params.toString()}`, {
          signal,
        });
        return {
          ...page,
          // A picked application is the job above it; showing both would list the task twice.
          data: page.data
            .filter((application) => application.status !== 'accepted')
            .map((application) => ({ kind: 'application', application })),
        };
      }
      const page = await api<Page<MyTaskCard>>(`${list.path}?${params.toString()}`, { signal });
      const role = list.kind === 'tasks' ? 'poster' : 'worker';
      return { ...page, data: page.data.map((task) => ({ kind: 'task', task, role })) };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.next_cursor,
  });
}
