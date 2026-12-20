import type { QueryClient } from '@tanstack/react-query';
import { disconnectRealtime } from '@/realtime/connect';
import { forgetReports } from '@/trust/reported';
import { meQuery } from './session';

const channelName = 'bayanihan-auth';

type Announcement = { user: string | null };

// Tabs share one cookie session, so a sign-in or sign-out in one tab changes who the others are.
export function announceAccount(user: string | null) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(channelName);
  channel.postMessage({ user } satisfies Announcement);
  channel.close();
}

// A tab that hears of another account drops everything it holds for the old one and asks who it is.
export function watchAccount(client: QueryClient) {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(channelName);
  channel.onmessage = (event: MessageEvent<Announcement>) => {
    const user = event.data?.user ?? null;
    if (user === (client.getQueryData(meQuery.queryKey)?.ulid ?? null)) return;
    disconnectRealtime();
    forgetReports();
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    void client.invalidateQueries({ queryKey: meQuery.queryKey });
  };
  return () => channel.close();
}
