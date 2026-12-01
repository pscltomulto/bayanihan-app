import { setupServer } from 'msw/node';
import { handlers } from './handlers';

export const server = setupServer(...handlers);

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
