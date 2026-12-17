import { useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ChatMessage, ChatPage, TaskDetail } from '@/tasks/types';
import { channelStatus, joinChannel, watchStatus, type LiveStatus } from './connect';

export const pollEveryMs = 15_000;

const settled = new Set(['completed', 'cancelled']);

// TanStack's refetchInterval: parties poll while the socket isn't live, and a waiting applicant
// always polls because a pick sends nothing live (API gap N4). Hidden tabs don't poll.
export function taskPollInterval(task: TaskDetail | undefined) {
  if (!task || settled.has(task.status)) return false;
  if (task.chat_channel) return channelStatus(task.chat_channel) === 'live' ? false : pollEveryMs;
  return task.my_application?.status === 'pending' ? pollEveryMs : false;
}

export function messagesKey(task: string) {
  return ['messages', task] as const;
}

function isMessage(value: unknown): value is ChatMessage {
  const message = value as Partial<ChatMessage> | null;
  return (
    typeof message?.ulid === 'string' &&
    (message.from === 'poster' || message.from === 'worker' || message.from === 'system')
  );
}

// The sender's own POST answer and its echo on the socket are the same message; ulid decides.
export function mergeMessage(client: QueryClient, task: string, message: ChatMessage) {
  let added = false;
  client.setQueryData<InfiniteData<ChatPage, string | null>>(messagesKey(task), (data) => {
    if (!data) return data;
    if (data.pages.some((page) => page.data.some((item) => item.ulid === message.ulid))) {
      return data;
    }
    added = true;
    const [first, ...rest] = data.pages;
    if (!first) return data;
    return { ...data, pages: [{ ...first, data: [message, ...first.data] }, ...rest] };
  });
  return added;
}

// A status change reaches an open page only as a system line in the chat (API gap R15), so one
// refreshes the task and the lists that show its status.
export function refreshTaskViews(client: QueryClient, task: string) {
  void client.invalidateQueries({ queryKey: ['task', task] });
  void client.invalidateQueries({ queryKey: ['my-tasks'] });
  void client.invalidateQueries({ queryKey: ['my-jobs'] });
  void client.invalidateQueries({ queryKey: ['my-applications'] });
  void client.invalidateQueries({ queryKey: ['dispute'] });
}

export function useLiveStatus(channel: string | null): LiveStatus {
  return useSyncExternalStore(
    watchStatus,
    () => channelStatus(channel),
    () => 'polling' as const,
  );
}

// The channel name always comes from the API's chat_channel; the app never builds it.
export function useTaskChannel(
  task: { ulid: string; chat_channel: string | null | undefined } | undefined,
): LiveStatus {
  const client = useQueryClient();
  const ulid = task?.ulid ?? null;
  const channel = task?.chat_channel ?? null;
  const status = useLiveStatus(channel);

  useEffect(() => {
    if (!channel || !ulid) return;
    return joinChannel(channel, (payload) => {
      if (!isMessage(payload)) return;
      // A read of the thread already on its way was asked before this message and would drop it.
      const reading = client.isFetching({ queryKey: messagesKey(ulid) }) > 0;
      mergeMessage(client, ulid, payload);
      if (reading) void client.invalidateQueries({ queryKey: messagesKey(ulid) });
      if (payload.from === 'system') refreshTaskViews(client, ulid);
    });
  }, [channel, ulid, client]);

  // A message stored before the subscription took hold reached neither the socket nor the last read,
  // so every arrival at live, the first one included, reads the task and the thread once more.
  const wasLive = useRef(false);
  useEffect(() => {
    const live = status === 'live';
    if (live && !wasLive.current && ulid) {
      void client.invalidateQueries({ queryKey: ['task', ulid] });
      void client.invalidateQueries({ queryKey: messagesKey(ulid) });
    }
    wasLive.current = live;
  }, [status, ulid, client]);

  return status;
}
