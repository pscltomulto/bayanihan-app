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

const consentListeners = new Set<Listener>();

export function onConsentRequired(listener: Listener) {
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
  };
}

export function consentRequired() {
  for (const listener of consentListeners) listener();
}
