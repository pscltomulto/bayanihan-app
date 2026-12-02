import { onlineManager, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/errors';

export function createQueryClient() {
  // TanStack assumes it is online until an offline event; a page opened offline never fires one.
  onlineManager.setOnline(navigator.onLine);
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failures, error) =>
          !(error instanceof ApiError && error.kind === 'http') && failures < 2,
      },
      mutations: { retry: false },
    },
  });
}
