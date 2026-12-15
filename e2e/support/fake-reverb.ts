import type { BrowserContext, WebSocketRoute } from '@playwright/test';
import { reverb } from './api/env';

// CI has no API and no Reverb, so stubbed specs talk to this stand-in. It speaks the part of the Pusher
// protocol pusher-js uses (connection_established, subscribe with an auth string, ping and pong,
// unsubscribe) and relays events between every context attached to it, as Reverb does between phones.

type Socket = { name: string; ws: WebSocketRoute; channels: Set<string>; id: string };

export const reverbUrl = new RegExp(`^wss?://${reverb.host}:${reverb.port}/app/${reverb.key}`);

export class FakeReverb {
  private sockets = new Set<Socket>();
  private down = false;
  private refused = new Set<string>();
  private count = 0;
  readonly log: string[] = [];
  // Called the moment a subscribe is accepted, before the app hears of it.
  onSubscribe: ((name: string, channel: string) => void) | null = null;

  async attach(context: BrowserContext, name: string) {
    await context.routeWebSocket(reverbUrl, (ws) => this.open(ws, name));
  }

  private open(ws: WebSocketRoute, name: string) {
    if (this.down) {
      this.log.push(`${name} refused while down`);
      void ws.close({ code: 4200, reason: 'down' });
      return;
    }
    const socket: Socket = {
      name,
      ws,
      channels: new Set(),
      id: `${++this.count}.${this.count * 7}`,
    };
    this.sockets.add(socket);
    this.log.push(`${name} connected`);
    ws.onClose(() => this.sockets.delete(socket));
    ws.onMessage((raw) => this.receive(socket, String(raw)));
    ws.send(
      JSON.stringify({
        event: 'pusher:connection_established',
        data: JSON.stringify({ socket_id: socket.id, activity_timeout: 120 }),
      }),
    );
  }

  private receive(socket: Socket, raw: string) {
    const frame = JSON.parse(raw) as { event: string; data?: { channel?: string; auth?: string } };
    if (frame.event === 'pusher:ping') {
      socket.ws.send(JSON.stringify({ event: 'pusher:pong', data: '{}' }));
      return;
    }
    const channel = frame.data?.channel ?? '';
    if (frame.event === 'pusher:subscribe') {
      // Reverb checks the signature; here it is enough that the app sent what the auth endpoint gave it.
      const authorised =
        !this.refused.has(channel) && (frame.data?.auth ?? '').startsWith(`${reverb.key}:`);
      this.log.push(`${socket.name} ${authorised ? 'subscribed' : 'refused'} ${channel}`);
      if (!authorised) {
        socket.ws.send(
          JSON.stringify({
            event: 'pusher:error',
            data: { code: 4009, message: 'Connection is unauthorized' },
          }),
        );
        return;
      }
      socket.channels.add(channel);
      this.onSubscribe?.(socket.name, channel);
      socket.ws.send(
        JSON.stringify({
          event: 'pusher_internal:subscription_succeeded',
          channel,
          data: '{}',
        }),
      );
      return;
    }
    if (frame.event === 'pusher:unsubscribe') socket.channels.delete(channel);
  }

  subscribers(channel: string) {
    return [...this.sockets].filter((socket) => socket.channels.has(channel)).map((s) => s.name);
  }

  // What the API does after a chat message is stored: one event to everyone on the private channel.
  broadcast(channel: string, event: string, payload: unknown) {
    for (const socket of this.sockets) {
      if (!socket.channels.has(channel)) continue;
      socket.ws.send(JSON.stringify({ event, channel, data: JSON.stringify(payload) }));
    }
  }

  // Drops every socket and refuses new ones, as when Reverb restarts or the phone loses its signal.
  async drop() {
    this.down = true;
    const open = [...this.sockets];
    this.sockets.clear();
    await Promise.all(open.map((socket) => socket.ws.close({ code: 4200, reason: 'dropped' })));
  }

  restore() {
    this.down = false;
  }

  refuse(channel: string) {
    this.refused.add(channel);
  }
}
