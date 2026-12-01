import { renewCsrfToken } from './csrf';

type Listener = () => void;

const listeners = new Set<Listener>();

export function onUnauthenticated(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function sessionEnded() {
  await renewCsrfToken().catch(() => undefined);
  for (const listener of listeners) listener();
}
