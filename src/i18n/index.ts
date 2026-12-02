import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { api } from '@/api/client';
import type { Language, Me } from '@/api/types';
import { en } from './en';
import { fil } from './fil';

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

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fil: { translation: fil } },
  lng: storedLanguage() ?? 'en',
  fallbackLng: 'en',
  supportedLngs: languages,
  interpolation: { escapeValue: false },
  initAsync: false,
  returnNull: false,
});

syncDocument(i18n.language);

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : 'en';
}

// Text that falls back to English while Filipino is chosen is marked lang="en", so it isn't read as Filipino.
export function fallbackLang(key: string): 'en' | undefined {
  if (currentLanguage() !== 'fil') return undefined;
  return i18n.exists(key, { lng: 'fil', fallbackLng: false }) ? undefined : 'en';
}

export function setDeviceLanguage(language: Language) {
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // The choice still applies for this visit.
  }
  void i18n.changeLanguage(language);
}

// Decision 0003 #12: a choice made on the welcome screen is saved to the account after sign-in.
export async function syncLanguageAfterSignIn(user: Pick<Me, 'language'>) {
  const chosen = storedLanguage();
  if (chosen === null) {
    await i18n.changeLanguage(user.language);
    return;
  }
  if (chosen !== user.language) {
    await api('/me', { method: 'PATCH', body: { language: chosen } });
  }
}

export { i18n };
