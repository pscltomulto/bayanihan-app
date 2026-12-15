import {
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  type InfiniteData,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { authorizeChannel } from '@/api/broadcast';
import { onUnauthenticated } from '@/api/session';
import { signOut } from '@/auth/signOut';
import { csrfToken } from '@/test/msw/fixtures';
import { server } from '@/test/msw/server';
import {
  benApplicationUlid,
  chatChannel,
  chatPage,
  message,
  openPublicTask,
  workerTask,
  workUlid,
} from '@/test/msw/work';
import type { ChatMessage, ChatPage } from '@/tasks/types';
import { channelStatus, disconnectRealtime, joinChannel, reconnectGraceMs } from './connect';
import type { Authorize, ChannelHandlers, ConnectionState } from './echo';
import { messagesKey, pollEveryMs, taskPollInterval, useTaskChannel } from './useTaskChannel';

const authUrl = `${import.meta.env.VITE_API_URL}/api/broadcasting/auth`;

// A stand-in for Echo and pusher-js: the test drives the connection state and the channel events.
const fake = vi.hoisted(() => {
  const state = {
    created: 0,
    current: 'connecting' as ConnectionState,
    listeners: [] as ((next: ConnectionState) => void)[],
    joined: new Map<string, ChannelHandlers>(),
    joins: [] as string[],
    left: [] as string[],
    disconnected: 0,
    authorize: null as Authorize | null,
  };
  return state;
});

vi.mock('./echo', () => ({
  createConnection: (_config: unknown, authorize: Authorize) => {
    fake.created += 1;
    fake.authorize = authorize;
    return {
      state: () => fake.current,
      onState: (listener: (next: ConnectionState) => void) => fake.listeners.push(listener),
      join: (name: string, handlers: ChannelHandlers) => {
        fake.joins.push(name);
        fake.joined.set(name, handlers);
      },
      leave: (name: string) => {
        fake.left.push(name);
        fake.joined.delete(name);
      },
      reconnect: () => {},
      disconnect: () => {
        fake.disconnected += 1;
      },
    };
  },
}));

function setState(next: ConnectionState) {
  fake.current = next;
  for (const listener of fake.listeners) listener(next);
}

async function subscribe(name = chatChannel) {
  await waitFor(() => expect(fake.joined.has(name)).toBe(true));
  act(() => {
    setState('connected');
    fake.joined.get(name)!.subscribed();
  });
}

beforeEach(() => {
  fake.created = 0;
  fake.current = 'connecting';
  fake.listeners = [];
  fake.joined.clear();
  fake.joins = [];
  fake.left = [];
  fake.disconnected = 0;
  fake.authorize = null;
});

afterEach(() => {
  disconnectRealtime();
  vi.useRealTimers();
});

describe('channel auth', () => {
  test('the authorizer sends the session cookie and X-CSRF-TOKEN with the socket and channel', async () => {
    let seen: { token: string | null; body: unknown } | null = null;
    const spy = vi.spyOn(globalThis, 'fetch');
    server.use(
      http.post(authUrl, async ({ request }) => {
        seen = {
          token: request.headers.get('X-CSRF-TOKEN'),
          body: await request.json(),
        };
        return HttpResponse.json({ auth: 'test-key:abc' });
      }),
    );
    expect(await authorizeChannel('12.34', `private-${chatChannel}`)).toEqual({
      auth: 'test-key:abc',
    });
    expect(spy.mock.calls.find(([url]) => url === authUrl)![1]).toMatchObject({
      credentials: 'include',
    });
    spy.mockRestore();
    expect(seen).toEqual({
      token: csrfToken,
      body: { socket_id: '12.34', channel_name: `private-${chatChannel}` },
    });
  });

  test('a 419 fetches a new token and tries once more', async () => {
    let tries = 0;
    server.use(
      http.post(authUrl, () => {
        tries += 1;
        return tries === 1
          ? HttpResponse.json({ message: 'CSRF token mismatch.' }, { status: 419 })
          : HttpResponse.json({ auth: 'test-key:abc' });
      }),
    );
    expect(await authorizeChannel('12.34', `private-${chatChannel}`)).toEqual({
      auth: 'test-key:abc',
    });
    expect(tries).toBe(2);
  });

  test('a 401 runs the signed-out flow', async () => {
    const ended = vi.fn();
    const stop = onUnauthenticated(ended);
    server.use(
      http.post(authUrl, () =>
        HttpResponse.json(
          { message: 'Unauthenticated.', code: 'UNAUTHENTICATED', errors: {} },
          { status: 401 },
        ),
      ),
    );
    await expect(authorizeChannel('12.34', `private-${chatChannel}`)).rejects.toMatchObject({
      status: 401,
    });
    expect(ended).toHaveBeenCalledTimes(1);
    stop();
  });

  test('a 403 leaves the channel on polling', async () => {
    server.use(
      http.post(authUrl, () =>
        HttpResponse.json(
          { message: 'This action is unauthorized.', code: 'FORBIDDEN', errors: {} },
          { status: 403 },
        ),
      ),
    );
    const leave = joinChannel(chatChannel, () => {});
    await waitFor(() => expect(fake.authorize).not.toBeNull());
    act(() => setState('connected'));
    await expect(fake.authorize!('12.34', `private-${chatChannel}`)).rejects.toMatchObject({
      status: 403,
    });
    expect(channelStatus(chatChannel)).toBe('polling');
    leave();
  });
});

describe('the connection', () => {
  test('one socket is shared and a channel is left only when no screen needs it', async () => {
    const first = joinChannel(chatChannel, () => {});
    const second = joinChannel(chatChannel, () => {});
    await subscribe();
    expect(fake.created).toBe(1);
    expect(channelStatus(chatChannel)).toBe('live');
    first();
    expect(fake.left).toEqual([]);
    second();
    expect(fake.left).toEqual([chatChannel]);
  });

  test('signing out disconnects the socket', async () => {
    const client = new QueryClient();
    const leave = joinChannel(chatChannel, () => {});
    await subscribe();
    await signOut(client);
    expect(fake.disconnected).toBe(1);
    expect(channelStatus(chatChannel)).not.toBe('live');
    leave();
  });

  test('without a Reverb key no socket is opened and the channel polls', async () => {
    vi.stubEnv('VITE_REVERB_KEY', '');
    const leave = joinChannel(chatChannel, () => {});
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.created).toBe(0);
    expect(channelStatus(chatChannel)).toBe('polling');
    leave();
    vi.unstubAllEnvs();
  });

  test('a channel refused for a reason other than 403 polls, then joins again after Retry-After', async () => {
    server.use(
      http.post(authUrl, () =>
        HttpResponse.json(
          { message: 'Too many requests.', code: 'TOO_MANY_REQUESTS', errors: {} },
          { status: 429, headers: { 'Retry-After': '7' } },
        ),
      ),
    );
    const leave = joinChannel(chatChannel, () => {});
    await waitFor(() => expect(fake.joined.has(chatChannel)).toBe(true));
    act(() => setState('connected'));
    await expect(fake.authorize!('12.34', `private-${chatChannel}`)).rejects.toMatchObject({
      status: 429,
    });
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    act(() => fake.joined.get(chatChannel)!.failed());
    expect(channelStatus(chatChannel)).toBe('polling');
    expect(fake.joins).toEqual([chatChannel]);
    act(() => {
      vi.advanceTimersByTime(6_900);
    });
    expect(fake.joins).toEqual([chatChannel]);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(fake.left).toEqual([chatChannel]);
    expect(fake.joins).toEqual([chatChannel, chatChannel]);
    act(() => fake.joined.get(chatChannel)!.subscribed());
    expect(channelStatus(chatChannel)).toBe('live');
    leave();
  });

  test('a channel that fails without Retry-After tries again with a growing wait', async () => {
    const leave = joinChannel(chatChannel, () => {});
    await waitFor(() => expect(fake.joined.has(chatChannel)).toBe(true));
    act(() => setState('connected'));
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    act(() => fake.joined.get(chatChannel)!.failed());
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(fake.joins).toHaveLength(2);
    act(() => fake.joined.get(chatChannel)!.failed());
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(fake.joins).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(fake.joins).toHaveLength(3);
    leave();
  });

  test('disconnecting forgets every channel, so nothing joined before carries over', async () => {
    const leave = joinChannel(chatChannel, () => {});
    await subscribe();
    disconnectRealtime();
    expect(channelStatus(chatChannel)).toBe('polling');
    leave();
    const again = joinChannel(chatChannel, () => {});
    await waitFor(() => expect(fake.created).toBe(2));
    expect(channelStatus(chatChannel)).toBe('connecting');
    again();
  });

  test('a dropped socket reads reconnecting for 30 s, then polling', async () => {
    const leave = joinChannel(chatChannel, () => {});
    await subscribe();
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    act(() => setState('connecting'));
    expect(channelStatus(chatChannel)).toBe('reconnecting');
    vi.advanceTimersByTime(reconnectGraceMs + 1);
    expect(channelStatus(chatChannel)).toBe('polling');
    leave();
  });
});

describe('useTaskChannel', () => {
  function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData<InfiniteData<ChatPage, string | null>>(messagesKey(workUlid), {
      pages: [chatPage()],
      pageParams: [null],
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const hook = renderHook(() => useTaskChannel({ ulid: workUlid, chat_channel: chatChannel }), {
      wrapper,
    });
    return { client, hook };
  }

  test('a message is merged once by ulid, so the sender’s own answer and its echo are one row', async () => {
    const { client, hook } = setup();
    await subscribe();
    expect(hook.result.current).toBe('live');
    const incoming = message(
      '01JC4MSG00000000000000M099',
      'poster',
      'Nasa gate na po ba kayo?',
      '2027-01-14T23:30:00Z',
    );
    act(() => fake.joined.get(chatChannel)!.event(incoming));
    act(() => fake.joined.get(chatChannel)!.event(incoming));
    const rows = client.getQueryData<InfiniteData<ChatPage>>(messagesKey(workUlid))!.pages[0]!.data;
    expect(rows.filter((row) => row.ulid === incoming.ulid)).toHaveLength(1);
    expect(rows[0]).toEqual(incoming);
  });

  test('a system message refreshes the task and the lists that show its status', async () => {
    const { client } = setup();
    await subscribe();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    act(() =>
      fake.joined
        .get(chatChannel)!
        .event(
          message(
            '01JC4MSG00000000000000M098',
            'system',
            'Ben started the task.',
            '2027-01-14T23:31:00Z',
          ),
        ),
    );
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual(
      expect.arrayContaining([['task', workUlid], ['my-tasks'], ['my-jobs'], ['my-applications']]),
    );
  });

  test('a text message from the other side does not refresh the task', async () => {
    const { client } = setup();
    await subscribe();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    act(() =>
      fake.joined
        .get(chatChannel)!
        .event(
          message('01JC4MSG00000000000000M097', 'worker', 'Papunta na po', '2027-01-14T23:32:00Z'),
        ),
    );
    expect(invalidate).not.toHaveBeenCalled();
  });

  function threadHook(queryFn: () => Promise<ChatPage>) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const hook = renderHook(
      () => {
        const thread = useInfiniteQuery({
          queryKey: messagesKey(workUlid),
          queryFn,
          initialPageParam: null as string | null,
          getNextPageParam: () => null,
        });
        useTaskChannel({ ulid: workUlid, chat_channel: chatChannel });
        return thread.data;
      },
      { wrapper },
    );
    const shows = (ulid: string) =>
      !!hook.result.current?.pages[0]?.data.some((row) => row.ulid === ulid);
    return { client, hook, shows };
  }

  test('a message stored after the first read but before the channel was live still shows', async () => {
    const stored: ChatMessage[] = [];
    const { hook, shows } = threadHook(() => Promise.resolve(chatPage([...stored])));
    await waitFor(() => expect(hook.result.current).toBeDefined());
    stored.unshift(
      message('01JC4MSG00000000000000M095', 'poster', 'Habang kumokonekta', '2027-01-14T23:34:00Z'),
    );
    await subscribe();
    await waitFor(() => expect(shows('01JC4MSG00000000000000M095')).toBe(true));
  });

  test('joining again after a refused subscribe reads the task and the thread once more', async () => {
    const { client } = setup();
    await waitFor(() => expect(fake.joined.has(chatChannel)).toBe(true));
    act(() => setState('connected'));
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    act(() => fake.joined.get(chatChannel)!.failed());
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    act(() => fake.joined.get(chatChannel)!.subscribed());
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ['task', workUlid],
      ['messages', workUlid],
    ]);
  });

  test('a message heard while the thread is being read again is not lost to that read', async () => {
    const incoming = message(
      '01JC4MSG00000000000000M096',
      'poster',
      'Andyan na',
      '2027-01-14T23:33:00Z',
    );
    let hold = false;
    let heard = false;
    let release: (page: ChatPage) => void = () => {};
    const { client, hook, shows } = threadHook(() => {
      if (hold) {
        hold = false;
        return new Promise<ChatPage>((resolve) => (release = resolve));
      }
      return Promise.resolve(chatPage(heard ? [incoming] : []));
    });
    await waitFor(() => expect(hook.result.current).toBeDefined());
    await subscribe();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    hold = true;
    const reading = client.refetchQueries({ queryKey: messagesKey(workUlid) });
    heard = true;
    act(() => fake.joined.get(chatChannel)!.event(incoming));
    act(() => release(chatPage([])));
    await reading;
    await waitFor(() => expect(shows(incoming.ulid)).toBe(true));
  });

  test('coming back to live fetches the task and the thread once', async () => {
    const { client } = setup();
    await subscribe();
    act(() => setState('connecting'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    act(() => {
      setState('connected');
      fake.joined.get(chatChannel)!.subscribed();
    });
    await waitFor(() =>
      expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
        ['task', workUlid],
        ['messages', workUlid],
      ]),
    );
  });
});

describe('taskPollInterval', () => {
  test('a party polls every 15 s only while the channel is not live', async () => {
    const task = workerTask('in_progress');
    expect(taskPollInterval(task)).toBe(pollEveryMs);
    const leave = joinChannel(chatChannel, () => {});
    await subscribe();
    expect(taskPollInterval(task)).toBe(false);
    act(() => setState('unavailable'));
    expect(taskPollInterval(task)).toBe(pollEveryMs);
    leave();
  });

  test('a waiting applicant polls, a finished task and a stranger do not', () => {
    expect(
      taskPollInterval({
        ...openPublicTask(),
        my_application: { ulid: benApplicationUlid, status: 'pending' },
      }),
    ).toBe(pollEveryMs);
    expect(taskPollInterval(openPublicTask())).toBe(false);
    expect(taskPollInterval(workerTask('completed'))).toBe(false);
  });
});
