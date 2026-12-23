import type { QueryClient } from '@tanstack/react-query';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { api } from '@/api/client';
import type { Language, Me } from '@/api/types';
import { languageUnsyncedKey as unsyncedKey } from '@/auth/keep';
import { meQuery } from '@/auth/session';

const storageKey = 'bayanihan.language';
const languages: readonly Language[] = ['en', 'fil'];

function isLanguage(value: unknown): value is Language {
  return languages.includes(value as Language);
}

function storedLanguage(): Language | null {
  try {
    const value = localStorage.getItem(storageKey);
    return isLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

function syncDocument(language: string) {
  document.documentElement.lang = isLanguage(language) ? language : 'en';
}

i18n.on('languageChanged', syncDocument);

// Each dictionary is its own file, loaded before the first screen, so the entry carries neither.
const dictionaries: Record<Language, () => Promise<object>> = {
  en: async () => (await import('./en')).en,
  fil: async () => (await import('./fil')).fil,
};

export async function loadLanguage(language: Language) {
  if (i18n.hasResourceBundle(language, 'translation')) return;
  i18n.addResourceBundle(language, 'translation', await dictionaries[language]());
}

declare global {
  interface Window {
    __i18nMisses?: string[];
  }
}

// Test builds record a key instead of falling back to English, so a sweep fails on any string the
// Filipino dictionary lacks rather than showing it in English.
const reportMisses = import.meta.env.VITE_I18N_REPORT === '1';

void i18n.use(initReactI18next).init({
  resources: {},
  partialBundledLanguages: true,
  lng: storedLanguage() ?? 'en',
  fallbackLng: reportMisses ? false : 'en',
  saveMissing: reportMisses,
  missingKeyHandler: (_languages, _namespace, key) => {
    (window.__i18nMisses ??= []).push(`${i18n.language}:${key}`);
  },
  supportedLngs: languages,
  interpolation: { escapeValue: false },
  initAsync: false,
  returnNull: false,
});

syncDocument(i18n.language);

// Never rejects: a dictionary that cannot load leaves the app in whatever did load, English first.
export async function initI18n() {
  const language = storedLanguage() ?? 'en';
  const [english, chosen] = await Promise.allSettled([loadLanguage('en'), loadLanguage(language)]);
  if (chosen.status === 'fulfilled') await i18n.changeLanguage(language);
  else if (english.status === 'fulfilled') await i18n.changeLanguage('en');
}

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : 'en';
}

// Text that falls back to English while Filipino is chosen is marked lang="en", so it isn't read as Filipino.
export function fallbackLang(key: string): 'en' | undefined {
  if (currentLanguage() !== 'fil') return undefined;
  return i18n.exists(key, { lng: 'fil', fallbackLng: false }) ? undefined : 'en';
}

// The dictionary loads first, so a failed load keeps the phone on the language it can show.
export async function setDeviceLanguage(language: Language) {
  await loadLanguage(language);
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // The choice still applies for this visit.
  }
  await i18n.changeLanguage(language);
}

const anyone = '1';

// The marker names the account a choice was made for, or anyone for one made signed out on Welcome,
// so a choice left by an account whose session simply ended is never sent for the next one.
function unsyncedFor(user?: Pick<Me, 'ulid'>) {
  try {
    const owner = localStorage.getItem(unsyncedKey);
    return owner === anyone || (owner !== null && owner === user?.ulid);
  } catch {
    return false;
  }
}

function markUnsynced(owner: string | null) {
  try {
    if (owner) localStorage.setItem(unsyncedKey, owner);
    else localStorage.removeItem(unsyncedKey);
  } catch {
    // Without storage the account's language wins at the next start.
  }
}

export function languageUnsynced(user: Pick<Me, 'ulid'>) {
  return unsyncedFor(user);
}

// A choice the account has not heard of yet: made on Welcome before signing in, before the Terms
// are accepted, or while suspended. The account wins otherwise.
export async function chooseOnThisPhone(language: Language, user?: Pick<Me, 'ulid'>) {
  markUnsynced(user?.ulid ?? anyone);
  await setDeviceLanguage(language);
}

// A brand-new account takes the language Welcome was shown in, tapped or not (D25 in design/i8-plan.html).
export function adoptShownLanguage() {
  if (unsyncedFor()) return;
  const shown = currentLanguage();
  try {
    localStorage.setItem(storageKey, shown);
  } catch {
    return;
  }
  markUnsynced(anyone);
}

export async function savedToAccount(language: Language) {
  markUnsynced(null);
  await setDeviceLanguage(language);
}

async function sync(user: Me, client: QueryClient) {
  const chosen = storedLanguage();
  if (chosen === null || !unsyncedFor(user)) {
    markUnsynced(null);
    if (user.language !== currentLanguage() || user.language !== chosen) {
      await setDeviceLanguage(user.language);
    }
    return;
  }
  // The first account to sign in takes a choice made on Welcome; it is not offered to the next one.
  markUnsynced(user.ulid);
  // Every write waits for the Terms, and a suspended account refuses them (D5): the choice stays here.
  if (user.consent.required || user.status !== 'active') return;
  if (chosen !== user.language) {
    const saved = (await api<{ data: Me }>('/me', { method: 'PATCH', body: { language: chosen } }))
      .data;
    client.setQueryData(meQuery.queryKey, saved);
  }
  markUnsynced(null);
}

// Signed in, the account hears of a choice at once; only one it cannot take yet (before the Terms,
// while suspended, or on a failed save) waits on this phone to be sent later.
async function choose(language: Language, user: Me, client: QueryClient) {
  await setDeviceLanguage(language);
  if (user.consent.required || user.status !== 'active') {
    markUnsynced(user.ulid);
    return;
  }
  try {
    const saved = (await api<{ data: Me }>('/me', { method: 'PATCH', body: { language } })).data;
    client.setQueryData(meQuery.queryKey, saved);
    markUnsynced(null);
  } catch {
    markUnsynced(user.ulid);
  }
}

// One language write at a time: a choice and a sync never send their PATCHes over each other, and a sync
// asked for while another runs runs once more afterwards, for the newest account the cache holds.
let running: Promise<void> | null = null;
type Queued = { user: Me; client: QueryClient; done: Promise<void> };
let queued: Queued | null = null;

function run(task: () => Promise<void>) {
  running = task().finally(() => {
    running = null;
  });
  return running;
}

async function idle() {
  while (running || queued) await (queued?.done ?? running)!.catch(() => undefined);
}

export async function chooseSignedIn(language: Language, user: Me, client: QueryClient) {
  await idle();
  await run(() => choose(language, user, client));
}

// Decision 0003 #12: a choice made on this phone is saved to the account once it can be; until then
// the account's language is not applied over it. A failed save is tried again at the next call.
export function syncLanguageAfterSignIn(user: Me, client: QueryClient): Promise<void> {
  if (!running) return run(() => sync(user, client));
  if (queued) {
    queued.user = user;
    queued.client = client;
    return queued.done;
  }
  const next = { user, client } as Queued;
  next.done = running
    .catch(() => undefined)
    .then(() => {
      queued = null;
      const latest = next.client.getQueryData(meQuery.queryKey);
      const target = latest?.ulid === next.user.ulid ? latest : next.user;
      return syncLanguageAfterSignIn(target, next.client);
    });
  queued = next;
  return next.done;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== storageKey || !isLanguage(event.newValue)) return;
    const language = event.newValue;
    void loadLanguage(language).then(() => i18n.changeLanguage(language));
  });
}

export { i18n };
