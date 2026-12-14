import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { Camera, ImageOff, Lock, SearchX, Send } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { api } from '@/api/client';
import { isApiError, type ApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { SubBar } from '@/components/shell/SubBar';
import { StateBlock, stateButton, stateText } from '@/components/StateBlock';
import { prepareImage } from '@/lib/image/compress';
import { clock, sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { mergeMessage, messagesKey, pollEveryMs, useTaskChannel } from '@/realtime/useTaskChannel';
import { Avatar } from '@/screens/applicants/ApplicantsScreen';
import { Refused } from '@/screens/task/TaskScreen';
import { firstName } from '@/screens/task/WorkView';
import { taskQuery } from '@/tasks/detail';
import { points } from '@/tasks/format';
import type { ChatMessage, ChatPage, TaskDetail } from '@/tasks/types';

const bodyMax = 1000;

type Pending = {
  id: number;
  body: string | null;
  photo: Blob | null;
  state: 'sending' | 'waiting' | 'failed' | 'blocked' | 'photo';
  progress: number | null;
  startedAt: number;
  after: string | null;
};

type Thread = InfiniteData<ChatPage, string | null>;

function useThread(task: string, live: boolean, locked: boolean) {
  return useInfiniteQuery({
    queryKey: messagesKey(task),
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ per_page: '30' });
      if (pageParam) params.set('cursor', pageParam);
      return api<ChatPage>(`/tasks/${encodeURIComponent(task)}/messages?${params.toString()}`, {
        signal,
      });
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.meta.next_cursor,
    // Without the socket the thread is read again every 15 s, like the task page.
    refetchInterval: live || locked ? false : pollEveryMs,
  });
}

function Bubble({
  message,
  mine,
  other,
  onExpired,
}: {
  message: ChatMessage;
  mine: boolean;
  other: string;
  onExpired: () => void;
}) {
  const { t } = useTranslation();
  if (message.from === 'system') {
    return (
      <li className="my-1 text-center text-[0.8125rem] text-muted">
        {message.body} · <time dateTime={message.created_at}>{sentAt(message.created_at)}</time>
      </li>
    );
  }
  return (
    <li className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[80%] rounded-card px-3 py-2 text-[0.9375rem] break-words whitespace-pre-line',
          mine ? 'bg-pri text-pri-fg' : 'bg-card text-fg ring-1 ring-line',
        )}
      >
        <span className="sr-only">{mine ? t('chat.you') : other}: </span>
        {message.type === 'image' &&
          (message.image_url ? (
            <img
              src={message.image_url}
              alt={mine ? t('chat.photoMine') : t('chat.photoAlt', { name: other })}
              onError={onExpired}
              className="mb-1 max-h-64 rounded-control object-cover"
            />
          ) : (
            <span className="mb-1 flex items-center gap-1.5 italic opacity-80">
              <ImageOff size={16} aria-hidden="true" />
              {t('chat.removed')}
            </span>
          ))}
        {message.body}
        <time
          dateTime={message.created_at}
          className={cn('ml-2 text-[0.6875rem]', mine ? 'text-pri-fg' : 'text-muted')}
        >
          {clock(message.created_at)}
        </time>
      </div>
    </li>
  );
}

function Conversation({ task }: { task: TaskDetail }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const live = useTaskChannel(task);
  const poster = task.my_role === 'poster';
  const me = poster ? 'poster' : 'worker';
  const otherUser = poster ? task.worker : task.poster;
  const other = firstName(otherUser);
  const [lockedNow, setLockedNow] = useState<string | null>(null);
  const thread = useThread(task.ulid, live === 'live', !!lockedNow);
  const pages = thread.data?.pages;
  const lockedAt = lockedNow ?? pages?.[0]?.meta.locked_at ?? null;
  const [now] = useState(() => Date.now());
  const closed = !!lockedNow || (!!lockedAt && Date.parse(lockedAt) <= now);

  const [body, setBody] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [held, setHeld] = useState(false);
  const [wait, setWait] = useState<{ error: ApiError; photo: boolean } | null>(null);
  const until = useMemo(() => (wait ? deadlineIn(wait.error.retryAfter ?? 60) : null), [wait]);
  const left = useCountdown(until);
  const counter = useRef(0);
  const photoInput = useRef<HTMLInputElement | null>(null);
  const reloaded = useRef(false);
  const end = useRef<HTMLDivElement | null>(null);

  // The "New" divider is fixed by the unread count of the first answer; reading moves the marker.
  const [unreadAtOpen, setUnreadAtOpen] = useState<number | null>(null);
  if (unreadAtOpen === null && pages?.[0]) setUnreadAtOpen(pages[0].meta.unread_count);

  const messages = useMemo(
    () =>
      (pages ?? [])
        .flatMap((page) => page.data)
        .slice()
        .reverse(),
    [pages],
  );
  const newest = messages.at(-1);
  const dividerAt = useMemo(() => {
    if (!unreadAtOpen) return null;
    let count = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]!.from !== me && messages[i]!.from !== 'system') count += 1;
      if (count === unreadAtOpen) return messages[i]!.ulid;
    }
    return null;
  }, [messages, unreadAtOpen, me]);

  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (!newest || newest.ulid === marked.current || document.hidden) return;
    const unread = pages?.[0]?.meta.unread_count ?? 0;
    const incoming = newest.from !== me;
    if (!unread && !incoming) return;
    marked.current = newest.ulid;
    void api(`/tasks/${encodeURIComponent(task.ulid)}/messages/read`, {
      method: 'POST',
      body: { up_to: newest.ulid },
    }).catch(() => {
      marked.current = null;
    });
  }, [newest, pages, me, task.ulid]);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, pending.length]);

  // The channel also brings my own message back, often before the send answers: a sending row
  // whose message is already in the thread (newer than when it was written) is not shown twice.
  const shownPending = useMemo(() => {
    const claimed = new Set<string>();
    return pending.filter((item) => {
      if (item.state !== 'sending') return true;
      const arrived = messages.find(
        (message) =>
          message.from === me &&
          message.body === item.body &&
          !!message.image_url === !!item.photo &&
          (item.after === null || message.ulid > item.after) &&
          !claimed.has(message.ulid),
      );
      if (!arrived) return true;
      claimed.add(arrived.ulid);
      return false;
    });
  }, [pending, messages, me]);

  const update = (id: number, patch: Partial<Pending>) =>
    setPending((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const drop = (id: number) => setPending((list) => list.filter((item) => item.id !== id));

  // No Idempotency-Key exists for chat (API gap N3): after a lost answer the thread is read again
  // and a message of mine with the same text since the send started counts as sent.
  const landed = async (item: Pending) => {
    if (!item.body) return false;
    await client.refetchQueries({ queryKey: messagesKey(task.ulid), exact: true });
    const fresh = client.getQueryData<Thread>(messagesKey(task.ulid));
    return !!fresh?.pages[0]?.data.some(
      (message) =>
        message.from === me &&
        message.body === item.body &&
        Date.parse(message.created_at) >= item.startedAt - 60_000,
    );
  };

  const deliver = async (item: Pending) => {
    update(item.id, { state: 'sending', progress: item.photo ? 0 : null });
    const path = `/tasks/${encodeURIComponent(task.ulid)}/messages`;
    try {
      let answer: { data: ChatMessage };
      if (item.photo) {
        const form = new FormData();
        form.append('image', item.photo, 'photo.jpg');
        if (item.body) form.set('body', item.body);
        answer = await upload<{ data: ChatMessage }>(path, form, {
          onProgress: (progress) => update(item.id, { progress }),
        });
      } else {
        answer = await api<{ data: ChatMessage }>(path, {
          method: 'POST',
          body: { body: item.body },
        });
      }
      mergeMessage(client, task.ulid, answer.data);
      drop(item.id);
      return true;
    } catch (error) {
      if (!isApiError(error)) throw error;
      if (error.code === 'TOO_MANY_REQUESTS') {
        const photo = (error.errors as { limit?: string }).limit === 'chat_photo';
        setWait({ error, photo });
        update(item.id, { state: 'failed' });
        return false;
      }
      if (error.code === 'CONTENT_BLOCKED') {
        update(item.id, { state: 'blocked' });
        return false;
      }
      if (error.code === 'CHAT_LOCKED') {
        setLockedNow(
          (error.errors as { locked_at?: string }).locked_at ?? new Date().toISOString(),
        );
        drop(item.id);
        return false;
      }
      if (error.code === 'ACCOUNT_SUSPENDED') {
        setHeld(true);
        drop(item.id);
        return false;
      }
      if (error.status === 422 && item.photo) {
        update(item.id, { state: 'photo' });
        return false;
      }
      if (error.kind === 'network' && (await landed(item))) {
        drop(item.id);
        return true;
      }
      update(item.id, { state: 'failed' });
      return false;
    }
  };

  // Messages written offline wait in memory and go out in the order they were written.
  const queue = useRef<Pending[]>([]);
  useEffect(() => {
    queue.current = pending;
  }, [pending]);
  useEffect(() => {
    if (!online) return;
    const waiting = queue.current.filter((item) => item.state === 'waiting');
    if (waiting.length === 0) return;
    void (async () => {
      for (const item of waiting) if (!(await deliver(item))) break;
    })();
    // deliver reads the latest state through setters; only a return to online should run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const add = (text: string | null, photo: Blob | null) => {
    counter.current += 1;
    const item: Pending = {
      id: counter.current,
      body: text,
      photo,
      state: online ? 'sending' : 'waiting',
      progress: null,
      startedAt: Date.now(),
      after: newest?.ulid ?? null,
    };
    setPending((list) => [...list, item]);
    if (online) void deliver(item);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (!text || (left > 0 && !wait?.photo)) return;
    setBody('');
    add(text, null);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      add(null, await prepareImage(file, 'task'));
    } catch {
      counter.current += 1;
      setPending((list) => [
        ...list,
        {
          id: counter.current,
          body: null,
          photo: null,
          state: 'photo',
          progress: null,
          startedAt: Date.now(),
          after: null,
        },
      ]);
    }
  };

  const textWait = left > 0 && !wait?.photo;
  const photoWait = left > 0 && !!wait?.photo;
  const canSend = !closed && !held;

  if (thread.isError && !pages) {
    const error = thread.error;
    if (isApiError(error, 'FORBIDDEN') || isApiError(error, 'NOT_FOUND')) {
      return (
        <StateBlock
          tone="neutral"
          icon={<Lock size={28} aria-hidden="true" />}
          title={t('chat.goneTitle')}
        >
          <p className={stateText}>{t('chat.gone')}</p>
        </StateBlock>
      );
    }
    return <Refused error={error} onRetry={() => void thread.refetch()} />;
  }

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col px-4 lg:px-6">
      <Link
        to={`/tasks/${task.ulid}`}
        className="mb-2 flex items-center gap-3 rounded-card border border-line bg-card px-3 py-2 text-fg"
      >
        <Avatar
          name={otherUser?.display_name ?? ''}
          photo={otherUser?.photo_url ?? null}
          size={36}
        />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{otherUser?.display_name}</span>
          <span className="block truncate text-[0.8125rem] text-muted">
            {task.title} ·{' '}
            {t(poster ? 'chat.stripHeld' : 'chat.strip', {
              status: t(`chat.status.${task.status}`),
              points: points(poster ? task.points : task.worker_receives),
            })}
          </span>
        </span>
      </Link>

      {live === 'reconnecting' && (
        <p role="status" className="m-0 mb-2 text-center text-[0.8125rem] text-muted">
          {t('chat.reconnecting')}
        </p>
      )}
      {!online && canSend && (
        <p role="status" className="m-0 mb-2 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
          {t('chat.offline')}
        </p>
      )}
      {lockedAt && !closed && (
        <p className="m-0 mb-2 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
          <Trans
            i18nKey="chat.openUntil"
            values={{ when: sentAt(lockedAt) }}
            components={{ time: <time dateTime={lockedAt} /> }}
          />
        </p>
      )}

      {thread.hasNextPage && (
        <button
          type="button"
          disabled={thread.isFetchingNextPage}
          onClick={() => void thread.fetchNextPage()}
          className="mx-auto mb-2 min-h-11 px-3 text-[0.875rem] font-bold text-pri-ink"
        >
          {thread.isFetchingNextPage ? t('chat.loadingOlder') : t('chat.older')}
        </button>
      )}

      {!pages ? (
        <p role="status" className="m-0 py-6 text-center text-muted">
          {t('chat.loading')}
        </p>
      ) : messages.length === 0 && pending.length === 0 ? (
        <div className="my-auto py-6 text-center">
          <p className="m-0 font-semibold">{t('chat.emptyTitle', { name: other })}</p>
          <p className="m-0 mt-1 text-[0.875rem] text-muted">{t('chat.empty')}</p>
        </div>
      ) : null}

      <ol
        aria-label={t('chat.thread', { name: other })}
        aria-live="polite"
        aria-relevant="additions"
        className="m-0 grid list-none content-start gap-1.5 p-0"
      >
        {messages.map((message) => (
          <FragmentWithDivider key={message.ulid} divider={message.ulid === dividerAt}>
            <Bubble
              message={message}
              mine={message.from === me}
              other={other}
              onExpired={() => {
                if (reloaded.current) return;
                reloaded.current = true;
                void thread.refetch();
              }}
            />
          </FragmentWithDivider>
        ))}
        {shownPending.map((item) => (
          <li key={`p${item.id}`} className="flex justify-end">
            <div className="max-w-[80%] rounded-card bg-pri/70 px-3 py-2 text-[0.9375rem] break-words whitespace-pre-line text-pri-fg">
              {item.photo && <span className="mb-1 block italic">{t('chat.photoMine')}</span>}
              {item.body}
              <span
                className="mt-0.5 block text-[0.75rem]"
                role={item.state === 'sending' ? undefined : 'status'}
              >
                {item.state === 'sending' &&
                  (item.progress !== null
                    ? t('chat.sendingPercent', { percent: Math.round(item.progress * 100) })
                    : t('chat.sending'))}
                {item.state === 'waiting' && t('chat.waiting')}
                {item.state === 'failed' && (
                  <button
                    type="button"
                    className="min-h-8 font-bold underline"
                    disabled={!online}
                    onClick={() => void deliver(item)}
                  >
                    {t('chat.failed')}
                  </button>
                )}
                {item.state === 'blocked' && (
                  <button
                    type="button"
                    className="min-h-8 text-left font-bold underline"
                    onClick={() => {
                      setBody(item.body ?? '');
                      drop(item.id);
                    }}
                  >
                    {t('chat.blocked')}
                  </button>
                )}
                {item.state === 'photo' && (
                  <button
                    type="button"
                    className="min-h-8 text-left font-bold underline"
                    onClick={() => {
                      drop(item.id);
                      photoInput.current?.click();
                    }}
                  >
                    {t('chat.photoBad')}
                  </button>
                )}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <div ref={end} />

      {closed ? (
        <p className="m-0 mt-4 flex items-center gap-1.5 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
          <Lock size={16} aria-hidden="true" />
          <span>
            {lockedNow ? (
              <>
                <b>{t('chat.lockedTitle')}. </b>
                <Trans
                  i18nKey="chat.locked"
                  values={{ when: sentAt(lockedAt ?? new Date(now).toISOString()) }}
                  components={{ time: <time dateTime={lockedAt ?? undefined} /> }}
                />
              </>
            ) : (
              <Trans
                i18nKey="chat.closedAt"
                values={{ when: sentAt(lockedAt ?? new Date(now).toISOString()) }}
                components={{ time: <time dateTime={lockedAt ?? undefined} /> }}
              />
            )}
          </span>
        </p>
      ) : held ? (
        <div role="alert" className="mt-4 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
          <b>{t('chat.holdTitle')}</b> {t('chat.hold')}
        </div>
      ) : (
        <form
          onSubmit={submit}
          className="sticky bottom-0 mt-auto border-t border-line bg-bg/95 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          {left > 0 && wait && (
            <RetryNotice seconds={left} deadline={until} className="mb-2">
              {(time) =>
                wait.photo ? (
                  t('chat.photoLimit', { minutes: Math.max(1, Math.ceil(left / 60)) })
                ) : (
                  <Trans i18nKey="chat.fast" components={{ time: <>{time}</> }} />
                )
              }
            </RetryNotice>
          )}
          <div className="flex items-end gap-2">
            <label className="grid size-11 flex-none cursor-pointer place-items-center rounded-full text-fg has-disabled:opacity-50">
              <span className="sr-only">{t('chat.photo')}</span>
              <Camera size={22} aria-hidden="true" />
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={photoWait}
                aria-describedby="chat-photo-note"
                onChange={(event) => {
                  void pickPhoto(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </label>
            <span id="chat-photo-note" className="sr-only">
              {t('chat.photoNote')}
            </span>
            <textarea
              value={body}
              maxLength={bodyMax}
              rows={1}
              aria-label={t('chat.label', { name: other })}
              placeholder={t('chat.label', { name: other })}
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-control border border-line-strong bg-card px-3 py-2.5 text-base"
            />
            <button
              type="submit"
              aria-label={t('chat.send')}
              disabled={!body.trim() || textWait}
              className="grid size-11 flex-none place-items-center rounded-full bg-pri text-pri-fg disabled:opacity-50"
            >
              <Send size={20} aria-hidden="true" />
            </button>
          </div>
          {body.length > bodyMax - 100 && (
            <p className="m-0 mt-1 text-right text-[0.75rem] text-muted tabular-nums">
              {body.length} / {bodyMax}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

function FragmentWithDivider({ divider, children }: { divider: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      {divider && (
        <li className="my-2 flex items-center gap-2 text-[0.75rem] font-bold text-pri-ink">
          <span aria-hidden="true" className="h-px flex-1 bg-pri" />
          {t('chat.newDivider')}
          <span aria-hidden="true" className="h-px flex-1 bg-pri" />
        </li>
      )}
      {children}
    </>
  );
}

export default function ChatScreen() {
  const { t } = useTranslation();
  const { ulid = '' } = useParams();
  const task = useQuery(taskQuery(ulid, null));
  const data = task.data;
  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      <SubBar title={t('chat.title')} fallback={`/tasks/${ulid}`} />
      {data && data.chat_channel && data.my_role ? (
        <Conversation task={data} />
      ) : data ? (
        <StateBlock
          tone="neutral"
          icon={<Lock size={28} aria-hidden="true" />}
          title={t('chat.goneTitle')}
        >
          <p className={stateText}>{t('chat.gone')}</p>
          <Link to="/my-tasks" className={stateButton}>
            {t('detail.myTasks')}
          </Link>
        </StateBlock>
      ) : task.isError ? (
        isApiError(task.error, 'NOT_FOUND') ? (
          <StateBlock
            tone="neutral"
            icon={<SearchX size={28} aria-hidden="true" />}
            title={t('chat.goneTitle')}
          >
            <p className={stateText}>{t('chat.gone')}</p>
          </StateBlock>
        ) : (
          <Refused error={task.error} onRetry={() => void task.refetch()} />
        )
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('chat.loading')}
        </p>
      )}
    </div>
  );
}
