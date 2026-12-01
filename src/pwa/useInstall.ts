import { useSyncExternalStore } from 'react';

export type InstallState = 'prompt' | 'ios-steps' | 'installed' | 'unavailable';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

const notNowKey = 'bayanihan.install.notNowAt';
const notNowFor = 14 * 24 * 60 * 60 * 1000;

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let sheetOpen = false;
let offeredThisVisit = false;
let snapshot = { state: 'unavailable' as InstallState, sheetOpen: false };
const listeners = new Set<() => void>();

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function currentState(): InstallState {
  if (installed || isStandalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isIos()) return 'ios-steps';
  return 'unavailable';
}

function emit() {
  snapshot = { state: currentState(), sheetOpen };
  for (const listener of listeners) listener();
}

function notNowRecently() {
  try {
    const at = Number(localStorage.getItem(notNowKey));
    return at > 0 && Date.now() - at < notNowFor;
  } catch {
    return false;
  }
}

function rememberNotNow() {
  try {
    localStorage.setItem(notNowKey, String(Date.now()));
  } catch {
    // Without storage the offer can come back next visit; nothing else depends on it.
  }
}

function onBeforeInstallPrompt(event: Event) {
  event.preventDefault();
  deferred = event as BeforeInstallPromptEvent;
  emit();
}

function onInstalled() {
  installed = true;
  deferred = null;
  sheetOpen = false;
  emit();
}

export function startInstall() {
  const standalone = window.matchMedia?.('(display-mode: standalone)');
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onInstalled);
  standalone?.addEventListener?.('change', emit);
  emit();
  return () => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.removeEventListener('appinstalled', onInstalled);
    standalone?.removeEventListener?.('change', emit);
    deferred = null;
    installed = false;
    sheetOpen = false;
    offeredThisVisit = false;
    emit();
  };
}

function open() {
  sheetOpen = true;
  emit();
}

function close() {
  if (sheetOpen) rememberNotNow();
  sheetOpen = false;
  emit();
}

async function install() {
  const event = deferred;
  if (!event) return;
  deferred = null;
  sheetOpen = false;
  emit();
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') installed = true;
  } catch {
    // The browser refused to show its prompt; the row stays hidden until it offers again.
  } finally {
    emit();
  }
}

export function offerInstall() {
  const { state } = snapshot;
  if (offeredThisVisit || notNowRecently() || (state !== 'prompt' && state !== 'ios-steps')) {
    return false;
  }
  offeredThisVisit = true;
  open();
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstall() {
  const current = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
  return { ...current, open, close, install };
}
