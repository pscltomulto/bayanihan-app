import { setupServer } from 'msw/node';
import { handlers } from './handlers';
import { moneyHandlers } from './money';
import { trustHandlers } from './trust';
import { workHandlers } from './work';

export const server = setupServer(...handlers, ...workHandlers, ...moneyHandlers, ...trustHandlers);

let unhandled: string[] = [];

export function listen() {
  server.listen({
    onUnhandledFrame({ frame, defaults }) {
      const data = frame.data as { request?: Request };
      unhandled.push(data.request ? `${data.request.method} ${data.request.url}` : frame.protocol);
      defaults.error();
    },
  });
}

export function takeUnhandledRequests() {
  const taken = unhandled;
  unhandled = [];
  return taken;
}
