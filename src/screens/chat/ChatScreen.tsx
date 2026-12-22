import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { Camera, ImageOff, Lock, MessageCircle, SearchX, Send } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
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
import { meQuery, useMe } from '@/auth/session';
import { useNowUntil } from '@/lib/useNowUntil';
import { mergeMessage, messagesKey, pollEveryMs, useTaskChannel } from '@/realtime/useTaskChannel';
import { Avatar } from '@/components/Avatar';
import { Refused } from '@/screens/task/TaskScreen';
import { MoreMenu, ReportSheet, reportToast, type ReportTarget } from '@/screens/trust/Report';
import { taskQuery } from '@/tasks/detail';
import { firstName, points } from '@/tasks/format';
import type { ChatMessage, ChatPage, TaskDetail } from '@/tasks/types';

const bodyMax = 1000;

type Pending = {
  id: number;
  owner: string | null;
  body: string | null;
  photo: Blob | null;
  // queued: in line behind earlier sends; sending: on the wire (or its answer was lost).
  state: 'queued' | 'sending' | 'waiting' | 'failed' | 'blocked' | 'photo';
  progress: number | null;
  after: string | null;
  // Its answer was lost and the check that followed could not tell whether it landed.
  doubt: boolean;
};

type Outcome = 'sent' | 'refused' | 'lost';

// No Idempotency-Key exists for chat (API gap N3), so a row is matched to its message by server
// order, never by text (the server may mask it): each sending row, in the order written, takes the
// first message of mine of its kind newer than the thread's newest when the row was written, that
// no earlier row and no answered send has taken. Rows on the wire claim first: a row in doubt may
// never have landed, and must not take the message of a later send.
function claims(messages: ChatMessage[], rows: Pending[], me: string, taken: ReadonlySet<string>) {
  const used = new Set(taken);
  const found = new Map<number, string>();
  const inOrder = [
    ...rows.filter((row) => row.state === 'sending'),
    ...rows.filter((row) => row.state !== 'sending' && row.doubt),
  ];
  for (const row of inOrder) {
    const match = messages.find(
      (message) =>
        message.from === me &&
        (message.type === 'image') === !!row.photo &&
        (row.after === null || message.ulid > row.after) &&
        !used.has(message.ulid),
    );
    if (!match) continue;
    used.add(match.ulid);
    found.set(row.id, match.ulid);
  }
  return found;
}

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
    refetchInterval: live || locked ? false : pollEveryMs,
  });
}

function Bubble({
  message,
  mine,
  other,
  onExpired,
  onMenu,
}: {
  message: ChatMessage;
  mine: boolean;
  other: string;
  onExpired: () => void;
  onMenu?: (bubble: HTMLElement) => void;
}) {
  const { t, i18n } = useTranslation();
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };
  if (message.from === 'system') {
    return (
      <li className="my-1 text-center text-[0.8125rem] text-muted">
        <span lang={i18n.language === 'fil' ? 'en' : undefined}>{message.body}</span> ·{' '}
        <time dateTime={message.created_at}>{sentAt(message.created_at)}</time>
      </li>
    );
  }
  return (
    <li className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        {...(onMenu && {
          tabIndex: 0,
          'aria-haspopup': 'dialog' as const,
          'aria-description': t('chat.holdToReport'),
          onContextMenu: (event: React.MouseEvent<HTMLElement>) => {
            event.preventDefault();
            onMenu(event.currentTarget);
          },
          onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
            if (event.pointerType === 'mouse') return;
            const bubble = event.currentTarget;
            press.current = setTimeout(() => onMenu(bubble), 500);
          },
          onPointerUp: release,
          onPointerLeave: release,
          onPointerCancel: release,
          onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
            if (
              event.key === 'Enter' ||
              event.key === 'ContextMenu' ||
              (event.shiftKey && event.key === 'F10')
            ) {
              event.preventDefault();
              onMenu(event.currentTarget);
            }
          },
        })}
        className={cn(
          'max-w-[80%] rounded-card px-3 py-2 text-[0.9375rem] break-words whitespace-pre-line select-none',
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
  const other = firstName(otherUser?.display_name);
  const [lockedNow, setLockedNow] = useState<string | null>(null);
  const thread = useThread(task.ulid, live === 'live', !!lockedNow);
  const pages = thread.data?.pages;
  const lockedAt = lockedNow ?? pages?.[0]?.meta.locked_at ?? null;
  const now = useNowUntil(lockedAt ? Date.parse(lockedAt) : null);
  const closed = !!lockedNow || (!!lockedAt && Date.parse(lockedAt) <= now);
  const owner = useMe()?.ulid ?? null;
  const navigate = useNavigate();
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const [body, setBody] = useState('');
  const [pending, setPendingState] = useState<Pending[]>([]);
  // The rows live in a ref too, so the send line always reads the latest state between awaits.
  const rows = useRef<Pending[]>([]);
  const setPending = (change: (list: Pending[]) => Pending[]) => {
    rows.current = change(rows.current);
    setPendingState(rows.current);
  };
  // Messages whose send was answered; kept as state too, since the rows shown depend on it.
  const answered = useRef(new Set<string>());
  const [answeredShown, setAnsweredShown] = useState<ReadonlySet<string>>(new Set());
  const markAnswered = (ulid: string) => {
    answered.current = new Set(answered.current).add(ulid);
    setAnsweredShown(answered.current);
  };
  const line = useRef<Promise<void>>(Promise.resolve());
  const [held, setHeld] = useState(false);
  const [wait, setWait] = useState<{ error: ApiError; photo: boolean } | null>(null);
  const until = useMemo(() => (wait ? deadlineIn(wait.error.retryAfter ?? 60) : null), [wait]);
  const left = useCountdown(until);
  const counter = useRef(0);
  const photoInput = useRef<HTMLInputElement | null>(null);
  // Signed photo links expire; one reload a minute renews them without looping on a broken one.
  const reloadedAt = useRef(0);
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

  const [shown, setShown] = useState(0);
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) setShown((count) => count + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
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
  }, [newest, pages, me, task.ulid, shown]);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, pending.length]);

  // The channel also brings my own message back, often before the send answers: a sending row
  // whose message is already in the thread is not shown twice.
  const arrived = useMemo(
    () => claims(messages, pending, me, answeredShown),
    [messages, pending, me, answeredShown],
  );
  const shownPending = pending.filter((item) => !arrived.has(item.id));

  const update = (id: number, patch: Partial<Pending>) =>
    setPending((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const drop = (id: number) => setPending((list) => list.filter((item) => item.id !== id));

  // A row written before the account had loaded belongs to the account that loads.
  useEffect(() => {
    if (!owner || !rows.current.some((row) => row.owner === null)) return;
    setPending((list) => list.map((row) => (row.owner === null ? { ...row, owner } : row)));
  }, [owner]);

  // After a lost answer the thread is read again; a message of mine claimed by this row means it went.
  const landed = async (item: Pending) => {
    await client.refetchQueries({ queryKey: messagesKey(task.ulid), exact: true });
    const fresh = client.getQueryData<Thread>(messagesKey(task.ulid));
    const thread = (fresh?.pages ?? []).flatMap((page) => page.data).reverse();
    const ulid = claims(thread, rows.current, me, answered.current).get(item.id);
    if (ulid) markAnswered(ulid);
    return !!ulid;
  };

  const deliver = async (item: Pending): Promise<Outcome> => {
    update(item.id, { state: 'sending', progress: item.photo ? 0 : null, doubt: false });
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
      markAnswered(answer.data.ulid);
      mergeMessage(client, task.ulid, answer.data);
      drop(item.id);
      return 'sent';
    } catch (error) {
      if (!isApiError(error)) {
        update(item.id, { state: 'failed' });
        throw error;
      }
      if (error.code === 'TOO_MANY_REQUESTS') {
        const photo = (error.errors as { limit?: string }).limit === 'chat_photo';
        setWait({ error, photo });
        update(item.id, { state: 'failed' });
        return 'refused';
      }
      if (error.code === 'CONTENT_BLOCKED') {
        update(item.id, { state: 'blocked' });
        return 'refused';
      }
      if (error.code === 'CHAT_LOCKED') {
        setLockedNow(
          (error.errors as { locked_at?: string }).locked_at ?? new Date().toISOString(),
        );
        drop(item.id);
        return 'refused';
      }
      if (error.code === 'ACCOUNT_SUSPENDED') {
        setHeld(true);
        drop(item.id);
        return 'refused';
      }
      if (error.status === 422 && item.photo) {
        update(item.id, { state: 'photo' });
        return 'refused';
      }
      if (error.kind === 'network') {
        if (await landed(item)) {
          drop(item.id);
          return 'sent';
        }
        update(item.id, { state: 'failed', doubt: true });
        return 'lost';
      }
      update(item.id, { state: 'failed' });
      return 'lost';
    }
  };

  // Every send goes through one line, so messages leave in the order they were written. A refusal
  // of one message does not hold the rest; a lost connection stops the line and offers Retry on all.
  const run = async (id: number) => {
    const item = rows.current.find((row) => row.id === id);
    if (!item || item.state !== 'queued') return;
    // Each send checks who is signed in now: a row is only ever sent as the account that wrote it.
    const current = await client
      .fetchQuery({ ...meQuery, staleTime: 0 })
      .then((user) => user?.ulid ?? null)
      .catch(() => undefined);
    let outcome: Outcome;
    if (current === undefined || current === null || item.owner === null) {
      // Unknown who is signed in, or who wrote it: keep the words as not sent rather than lose them.
      update(id, { state: 'failed' });
      outcome = 'lost';
    } else if (item.owner !== current) {
      drop(id);
      return;
    } else if (item.doubt && (await landed(item))) {
      drop(id);
      return;
    } else {
      outcome = await deliver(item);
    }
    if (outcome !== 'lost') return;
    setPending((list) =>
      list.map((row) => (row.state === 'queued' ? { ...row, state: 'failed' } : row)),
    );
  };
  const enqueue = (step: () => Promise<void>) => {
    const next = line.current.then(step);
    line.current = next.catch(() => undefined);
    return next;
  };
  const send = (id: number) => {
    update(id, { state: 'queued' });
    void enqueue(() => run(id));
  };

  // Messages written offline wait in memory. Before they go, the account is read again: a message
  // written by someone who has since signed out here is dropped, never sent as the next person.
  useEffect(() => {
    if (!online || !rows.current.some((item) => item.state === 'waiting')) return;
    void enqueue(async () => {
      const current = await client
        .fetchQuery({ ...meQuery, staleTime: 0 })
        .then((user) => user?.ulid ?? null)
        .catch(() => undefined);
      if (!current) {
        setPending((list) =>
          list.map((row) => (row.state === 'waiting' ? { ...row, state: 'failed' } : row)),
        );
        return;
      }
      setPending((list) =>
        list
          .filter((row) => row.state !== 'waiting' || row.owner === null || row.owner === current)
          .map((row) =>
            row.state !== 'waiting'
              ? row
              : { ...row, state: row.owner === null ? 'failed' : 'queued' },
          ),
      );
      for (const row of rows.current.filter((item) => item.state === 'queued')) {
        await run(row.id);
      }
    });
    // Only a return to online starts this; the line itself reads the latest rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const add = (text: string | null, photo: Blob | null) => {
    counter.current += 1;
    const id = counter.current;
    setPending((list) => [
      ...list,
      {
        id,
        owner,
        body: text,
        photo,
        state: online ? 'queued' : 'waiting',
        progress: null,
        after: newest?.ulid ?? null,
        doubt: false,
      },
    ]);
    if (online) void enqueue(() => run(id));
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
          owner,
          body: null,
          photo: null,
          state: 'photo',
          progress: null,
          after: null,
          doubt: false,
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
              onMenu={
                message.from !== me && message.from !== 'system'
                  ? (bubble) => {
                      opener.current = bubble;
                      setMenuFor(message);
                    }
                  : undefined
              }
              onExpired={() => {
                if (Date.now() - reloadedAt.current < 60_000) return;
                reloadedAt.current = Date.now();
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
                role={item.state === 'sending' || item.state === 'queued' ? undefined : 'status'}
              >
                {(item.state === 'sending' || item.state === 'queued') &&
                  (item.progress !== null
                    ? t('chat.sendingPercent', { percent: Math.round(item.progress * 100) })
                    : t('chat.sending'))}
                {item.state === 'waiting' && t('chat.waiting')}
                {item.state === 'failed' && (
                  <button
                    type="button"
                    className="min-h-8 font-bold underline"
                    disabled={!online}
                    onClick={() => send(item.id)}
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
      <MoreMenu
        open={!!menuFor}
        onOpenChange={(open) => !open && setMenuFor(null)}
        returnFocusTo={opener}
        title={otherUser?.display_name ?? other}
        items={[
          {
            label: t('report.message'),
            onSelect: () => {
              if (menuFor)
                setReport({
                  type: 'chat_message',
                  target: menuFor.ulid,
                  title: t('report.message'),
                  notTold: other,
                });
              setMenuFor(null);
            },
          },
          ...(otherUser
            ? [
                {
                  label: t('report.person', { name: other }),
                  onSelect: () => {
                    setReport({
                      type: 'user',
                      target: otherUser.ulid,
                      title: t('report.person', { name: other }),
                      notTold: other,
                    });
                    setMenuFor(null);
                  },
                },
              ]
            : []),
        ]}
      />
      <ReportSheet
        report={report}
        onOpenChange={(open) => !open && setReport(null)}
        returnFocusTo={opener}
        onSent={(sent) =>
          void navigate('.', { replace: true, state: { toast: reportToast(t, sent) } })
        }
      />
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
  const me = useMe()?.ulid ?? null;
  // A new conversation starts only when one known account gives way to another, not when the first loads.
  const [account, setAccount] = useState<{ ulid: string | null; turn: number }>({
    ulid: me,
    turn: 0,
  });
  if (me && me !== account.ulid) {
    setAccount({ ulid: me, turn: account.ulid ? account.turn + 1 : account.turn });
  }
  return (
    <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:px-2">
      <SubBar title={t('chat.title')} fallback={`/tasks/${ulid}`} />
      {data && data.chat_channel && data.my_role ? (
        <Conversation key={account.turn} task={data} />
      ) : data?.my_role === 'poster' && data.status === 'open' ? (
        <StateBlock
          tone="neutral"
          icon={<MessageCircle size={28} aria-hidden="true" />}
          title={t('chat.notYetTitle')}
        >
          <p className={stateText}>{t('chat.notYet')}</p>
          <Link to={`/tasks/${data.ulid}/applicants`} className={stateButton}>
            {t('chat.seeApplicants')}
          </Link>
        </StateBlock>
      ) : data?.my_role === 'poster' ? (
        <StateBlock
          tone="neutral"
          icon={<MessageCircle size={28} aria-hidden="true" />}
          title={t('chat.noneTitle')}
        >
          <p className={stateText}>{t('chat.none')}</p>
        </StateBlock>
      ) : (data && !data.my_application) || isApiError(task.error, 'NOT_FOUND') ? (
        <StateBlock
          tone="neutral"
          icon={<SearchX size={28} aria-hidden="true" />}
          title={t('chat.notYoursTitle')}
        >
          <p className={stateText}>{t('chat.notYours')}</p>
        </StateBlock>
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
        <Refused error={task.error} onRetry={() => void task.refetch()} />
      ) : (
        <p role="status" className="m-0 px-4 py-6 text-center text-muted">
          {t('chat.loading')}
        </p>
      )}
    </div>
  );
}
