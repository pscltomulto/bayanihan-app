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
