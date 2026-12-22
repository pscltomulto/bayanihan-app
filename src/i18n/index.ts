import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { api } from '@/api/client';
import type { Language, Me } from '@/api/types';

const storageKey = 'bayanihan.language';
const unsyncedKey = 'bayanihan.language.unsynced';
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

export async function initI18n() {
  const language = storedLanguage() ?? 'en';
  await Promise.all([loadLanguage('en'), loadLanguage(language)]);
  await i18n.changeLanguage(language);
}

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : 'en';
}

// Text that falls back to English while Filipino is chosen is marked lang="en", so it isn't read as Filipino.
export function fallbackLang(key: string): 'en' | undefined {
  if (currentLanguage() !== 'fil') return undefined;
  return i18n.exists(key, { lng: 'fil', fallbackLng: false }) ? undefined : 'en';
}

export async function setDeviceLanguage(language: Language) {
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // The choice still applies for this visit.
  }
  await loadLanguage(language);
  await i18n.changeLanguage(language);
}

function unsynced() {
  try {
    return localStorage.getItem(unsyncedKey) === '1';
  } catch {
    return false;
  }
}

function markUnsynced(on: boolean) {
  try {
    if (on) localStorage.setItem(unsyncedKey, '1');
    else localStorage.removeItem(unsyncedKey);
  } catch {
    // Without storage the account's language wins at the next start.
  }
}

// A choice the account has not heard of yet: on Welcome, or while suspended. The account wins otherwise.
export async function chooseOnThisPhone(language: Language) {
  markUnsynced(true);
  await setDeviceLanguage(language);
}

export async function followAccountLanguage(language: Language) {
  if (unsynced()) return;
  if (language !== currentLanguage() || language !== storedLanguage()) {
    await setDeviceLanguage(language);
  }
}

export async function savedToAccount(language: Language) {
  markUnsynced(false);
  await setDeviceLanguage(language);
}

// Decision 0003 #12: a choice made on the welcome screen is saved to the account after sign-in.
// Every write waits for the Terms, so a new account's choice is sent once they are accepted.
export async function syncLanguageAfterSignIn(user: Pick<Me, 'language' | 'consent'>) {
  const chosen = storedLanguage();
  if (chosen === null || !unsynced()) {
    await setDeviceLanguage(user.language);
    return;
  }
  if (user.consent.required) return;
  if (chosen !== user.language) {
    await api('/me', { method: 'PATCH', body: { language: chosen } });
  }
  markUnsynced(false);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== storageKey || !isLanguage(event.newValue)) return;
    const language = event.newValue;
    void loadLanguage(language).then(() => i18n.changeLanguage(language));
  });
}

export { i18n };
