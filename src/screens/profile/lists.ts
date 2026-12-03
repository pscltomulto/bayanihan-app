import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Barangay, Category, Language } from '@/api/types';

// The API answers with a weak ETag and no-cache, so the browser revalidates and gets 304s for free.
export const barangaysQuery = queryOptions({
  queryKey: ['barangays'],
  queryFn: async () => (await api<{ data: Barangay[] }>('/barangays')).data,
  staleTime: 60 * 60 * 1000,
});

// Labels come in the account's language, so the list is asked again when it changes.
export function categoriesQuery(language: Language) {
  return queryOptions({
    queryKey: ['categories', language],
    queryFn: async () => (await api<{ data: Category[] }>('/categories')).data,
    staleTime: 60 * 60 * 1000,
  });
}
