import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import type { ReverbConfig } from './config';

export type ConnectionState =
  'initialized' | 'connecting' | 'connected' | 'unavailable' | 'failed' | 'disconnected';

export type ChannelHandlers = {
  event: (payload: unknown) => void;
  subscribed: () => void;
  failed: () => void;
};

export type RealtimeConnection = {
  state: () => ConnectionState;
  onState: (listener: (state: ConnectionState) => void) => void;
  join: (channel: string, handlers: ChannelHandlers) => void;
  leave: (channel: string) => void;
  reconnect: () => void;
  disconnect: () => void;
};

export type Authorize = (socketId: string, channelName: string) => Promise<{ auth: string }>;

// Lives in the lazy realtime chunk with Echo and pusher-js, so screens without a chat never load them.
export function createConnection(config: ReverbConfig, authorize: Authorize): RealtimeConnection {
  const client = new Pusher(config.key, {
    cluster: '',
    wsHost: config.host,
    wsPort: config.port,
    wssPort: config.port,
    forceTLS: config.scheme === 'https',
    enabledTransports: ['ws', 'wss'],
    disableStats: true,
    channelAuthorization: {
      endpoint: '',
      transport: 'ajax',
      customHandler: ({ socketId, channelName }, callback) => {
        authorize(socketId, channelName).then(
          (data) => callback(null, data),
          (error: unknown) => callback(error instanceof Error ? error : new Error('auth'), null),
        );
      },
    },
  });
  const echo = new Echo({
    broadcaster: 'reverb',
    key: config.key,
    client,
    withoutInterceptors: true,
  });
  return {
    state: () => client.connection.state as ConnectionState,
    onState: (listener) =>
      client.connection.bind('state_change', ({ current }: { current: ConnectionState }) =>
        listener(current),
      ),
    join: (channel, handlers) => {
      echo
        .private(channel)
        .listen('.message.sent', handlers.event)
        .subscribed(handlers.subscribed)
        .error(handlers.failed);
    },
    leave: (channel) => echo.leave(channel),
    reconnect: () => client.connect(),
    disconnect: () => echo.disconnect(),
  };
}
