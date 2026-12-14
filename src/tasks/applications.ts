import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Applicant, MyApplication, Question, QuestionCounts } from './types';

export type ApplicationView = MyApplication | Applicant;

// One endpoint answers both sides: the worker gets their application with its task, the poster
// gets the applicant card.
export function isMine(view: ApplicationView): view is MyApplication {
  return 'task' in view;
}

export function applicationQuery(ulid: string) {
  return queryOptions({
    queryKey: ['application', ulid],
    queryFn: async ({ signal }) =>
      (
        await api<{ data: ApplicationView }>(`/applications/${encodeURIComponent(ulid)}`, {
          signal,
        })
      ).data,
  });
}

export function questionsQuery(ulid: string) {
  return queryOptions({
    queryKey: ['application-questions', ulid],
    queryFn: ({ signal }) =>
      api<{ data: Question[]; meta: QuestionCounts }>(
        `/applications/${encodeURIComponent(ulid)}/messages`,
        { signal },
      ),
  });
}

export const sorts = ['best_match', 'rating', 'experience', 'nearest', 'earliest'] as const;
export type Sort = (typeof sorts)[number];
export type ApplicantFilters = {
  sort: Sort;
  verified: boolean;
  fourUp: boolean;
  all: boolean;
};
export type ApplicantList = {
  data: Applicant[];
  meta: { sort: Sort; count: number; shortlist_count: number; max_shortlist: number };
};

export function filtersFrom(search: URLSearchParams): ApplicantFilters {
  const sort = search.get('sort') as Sort | null;
  return {
    sort: sort && (sorts as readonly string[]).includes(sort) ? sort : 'best_match',
    verified: search.get('verified') === '1',
    fourUp: search.get('rating') === '4',
    all: search.get('status') === 'all',
  };
}

// The API orders by standing first, then the chosen sort; the app shows that order as it comes.
export function applicantsQuery(task: string, filters: ApplicantFilters) {
  const params = new URLSearchParams({ sort: filters.sort });
  if (filters.verified) params.set('verified_only', '1');
  if (filters.fourUp) params.set('min_rating', '4');
  if (filters.all) params.set('status', 'all');
  return queryOptions({
    queryKey: ['applicants', task, params.toString()],
    queryFn: ({ signal }) =>
      api<ApplicantList>(`/tasks/${encodeURIComponent(task)}/applications?${params.toString()}`, {
        signal,
      }),
  });
}
