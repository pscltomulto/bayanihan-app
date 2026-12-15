import { authorizeChannel } from '@/api/broadcast';
import { isApiError } from '@/api/errors';
import { onUnauthenticated } from '@/api/session';
import { reverbConfig } from './config';
import type { ConnectionState, RealtimeConnection } from './echo';

// What a screen shows: live (connected and subscribed), connecting (first try), reconnecting (lost it,
// up to 30 s) or polling (failed, refused, offline, no config, or lost for longer).
export type LiveStatus = 'live' | 'connecting' | 'reconnecting' | 'polling';

export const reconnectGraceMs = 30_000;

type Channel = {
  refs: number;
  listeners: Set<(payload: unknown) => void>;
  subscribed: boolean;
  refused: boolean;
  failures: number;
  retryAfter: number | null;
  retry: ReturnType<typeof setTimeout> | null;
};

const retryBaseMs = 2_000;
const retryMaxMs = 60_000;

const channels = new Map<string, Channel>();
const watchers = new Set<() => void>();
let connection: RealtimeConnection | null = null;
let opening: Promise<RealtimeConnection | null> | null = null;
let state: ConnectionState | 'none' = 'none';
let everLive = false;
let lostAt: number | null = null;
let graceTimer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;

function notify() {
  for (const watcher of watchers) watcher();
}

export function watchStatus(watcher: () => void) {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

export function channelStatus(name: string | null): LiveStatus {
  if (!name || !reverbConfig() || !navigator.onLine) return 'polling';
  const channel = channels.get(name);
  if (!channel || channel.refused || channel.retry || state === 'failed') return 'polling';
  if (state === 'connected' && channel.subscribed) return 'live';
  if (lostAt !== null) {
    return Date.now() - lostAt < reconnectGraceMs ? 'reconnecting' : 'polling';
  }
  if (state === 'unavailable') return 'polling';
  return everLive ? 'reconnecting' : 'connecting';
}

function onState(next: ConnectionState) {
  const was = state;
  state = next;
  if (next === 'connected') {
    lostAt = null;
    if (graceTimer) clearTimeout(graceTimer);
    graceTimer = null;
  } else {
    for (const channel of channels.values()) channel.subscribed = false;
    if (was === 'connected' && lostAt === null) {
      lostAt = Date.now();
      graceTimer = setTimeout(notify, reconnectGraceMs);
    }
  }
  notify();
}

function join(conn: RealtimeConnection, name: string, channel: Channel) {
  conn.join(name, {
    event: (payload) => {
      for (const listener of channel.listeners) listener(payload);
    },
    subscribed: () => {
      channel.subscribed = true;
      channel.refused = false;
      channel.failures = 0;
      channel.retryAfter = null;
      everLive = true;
      notify();
    },
    failed: () => {
      channel.subscribed = false;
      if (!channel.refused) scheduleRejoin(conn, name, channel);
      notify();
    },
  });
}

// A refusal other than 403 (a 429, a server error, a lost request) is tried again, after the
// API's Retry-After or a wait that doubles each time; the screen polls meanwhile.
function scheduleRejoin(conn: RealtimeConnection, name: string, channel: Channel) {
  if (channel.retry) clearTimeout(channel.retry);
  const backoff = Math.min(retryBaseMs * 2 ** channel.failures, retryMaxMs);
  const wait = channel.retryAfter !== null ? channel.retryAfter * 1000 : backoff;
  channel.failures += 1;
  channel.retryAfter = null;
  channel.retry = setTimeout(() => {
    channel.retry = null;
    if (connection !== conn || channels.get(name) !== channel) return;
    conn.leave(name);
    join(conn, name, channel);
    notify();
  }, wait);
}

async function open() {
  const config = reverbConfig();
  if (!config) return null;
  const mine = generation;
  const { createConnection } = await import('./echo');
  if (mine !== generation) return null;
  const conn = createConnection(config, async (socketId, channelName) => {
    try {
      return await authorizeChannel(socketId, channelName);
    } catch (error) {
      // 403: not a party to this task (any more). The screens' own 403/404 answers take over.
      const channel = channels.get(channelName.replace(/^private-/, ''));
      if (isApiError(error) && error.status === 403) {
        if (channel) channel.refused = true;
        notify();
      } else if (channel && isApiError(error)) {
        channel.retryAfter = error.retryAfter;
      }
      throw error;
    }
  });
  conn.onState(onState);
  connection = conn;
  state = conn.state();
  for (const [name, channel] of channels) join(conn, name, channel);
  notify();
  return conn;
}

function ensureConnection() {
  opening ??= open().catch(() => {
    // The chunk didn't load (offline at first use): stay on polling, try again on the next join.
    opening = null;
    return null;
  });
  return opening;
}

// Reference-counted: the socket is joined while at least one screen needs the channel.
export function joinChannel(name: string, listener: (payload: unknown) => void) {
  let channel = channels.get(name);
  if (!channel) {
    channel = {
      refs: 0,
      listeners: new Set(),
      subscribed: false,
      refused: false,
      failures: 0,
      retryAfter: null,
      retry: null,
    };
    channels.set(name, channel);
    if (connection) join(connection, name, channel);
  }
  channel.refs += 1;
  channel.listeners.add(listener);
  void ensureConnection();
  notify();
  const joined = channel;
  return () => {
    joined.listeners.delete(listener);
    joined.refs -= 1;
    if (joined.refs > 0 || channels.get(name) !== joined) return;
    if (joined.retry) clearTimeout(joined.retry);
    channels.delete(name);
    connection?.leave(name);
    notify();
  };
}

// Phones drop sockets in the background; coming back is the moment to try again.
export function wakeRealtime() {
  if (connection && state !== 'connected' && state !== 'connecting') connection.reconnect();
}

export function disconnectRealtime() {
  generation += 1;
  connection?.disconnect();
  connection = null;
  opening = null;
  state = 'none';
  everLive = false;
  lostAt = null;
  if (graceTimer) clearTimeout(graceTimer);
  graceTimer = null;
  // The next account starts with no channels at all, not the last one's list.
  for (const channel of channels.values()) if (channel.retry) clearTimeout(channel.retry);
  channels.clear();
  notify();
}

onUnauthenticated(disconnectRealtime);

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wakeRealtime();
  });
  window.addEventListener('online', () => {
    wakeRealtime();
    notify();
  });
  window.addEventListener('offline', notify);
}
