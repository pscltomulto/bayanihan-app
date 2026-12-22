import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { useTranslation } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LanguageToggle } from '@/screens/auth/LanguageToggle';
import { consentedNewUser, errors, meExample, newUserExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import {
  chooseOnThisPhone,
  fallbackLang,
  i18n,
  loadLanguage,
  setDeviceLanguage,
  syncLanguageAfterSignIn,
} from './index';

function signedOut() {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
  );
}

function WelcomeCopy() {
  const { t } = useTranslation();
  return (
    <>
      <LanguageToggle />
      <h1>{t('welcome.title')}</h1>
      <p>{t('welcome.subtitle')}</p>
      <button type="button">{t('welcome.continue')}</button>
      <p>{t('phone.title')}</p>
    </>
  );
}

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('language', () => {
  test('the toggle switches the Welcome copy to Filipino and sets lang="fil"', async () => {
    const user = userEvent.setup();
    render(<WelcomeCopy />);
    expect(document.documentElement.lang).toBe('en');
    const english = screen.getByRole('radio', { name: 'English' });
    const filipino = screen.getByRole('radio', { name: 'Filipino' });
    expect(english).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Language' })).toContainElement(filipino);

    await user.click(filipino);

    expect(filipino).toHaveAttribute('aria-checked', 'true');
    expect(english).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.lang).toBe('fil');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Tulong-tulong sa Dumaguete',
    );
    expect(
      screen.getByText('Mag-post ng maliit na gawain o kumita sa pagtulong sa kapitbahay.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Magpatuloy gamit ang numero' })).toBeInTheDocument();
  });

  test('a string the Filipino dictionary lacks falls back to English, marked English', async () => {
    i18n.addResource('en', 'translation', 'test.englishOnly', 'English only');
    await i18n.changeLanguage('fil');
    expect(i18n.t('test.englishOnly')).toBe('English only');
    expect(fallbackLang('test.englishOnly')).toBe('en');
    expect(fallbackLang('phone.title')).toBeUndefined();
    i18n.removeResourceBundle('en', 'translation');
    await loadLanguage('en');
  });

  test('choosing the active language again keeps it chosen', async () => {
    const user = userEvent.setup();
    render(<WelcomeCopy />);
    await user.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true');
    expect(i18n.language).toBe('en');
  });

  test('the choice is kept on the device', async () => {
    const user = userEvent.setup();
    render(<WelcomeCopy />);
    await user.click(screen.getByRole('radio', { name: 'Filipino' }));
    expect(localStorage.getItem('bayanihan.language')).toBe('fil');
  });
});

describe('after sign-in', () => {
  function countPatches() {
    const bodies: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ data: { ...meExample, language: 'en' } });
      }),
    );
    return bodies;
  }

  test('a language chosen on this device that differs from the account is saved with one PATCH', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('en');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' });
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('the same language sends nothing', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('fil');
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    expect(bodies).toEqual([]);
  });

  test('a language this phone only followed from an earlier account is replaced by the account’s, and nothing is sent', async () => {
    const bodies = countPatches();
    await setDeviceLanguage('en');
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('fil');
    expect(localStorage.getItem('bayanihan.language')).toBe('fil');
  });

  test('a Welcome choice is sent once: the next sign-in follows the account', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('en');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' });
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' });
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('fil');
  });

  test('a Welcome choice waits for the Terms: nothing is sent before they are accepted, one PATCH after', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('en');
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('en');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' });
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('tapping the language already shown on Welcome counts as choosing it', async () => {
    const user = userEvent.setup();
    const bodies = countPatches();
    render(<WelcomeCopy />);
    await user.click(screen.getByRole('radio', { name: 'English' }));
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' });
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('with no choice made on this device, the account language is used and nothing is sent', async () => {
    const bodies = countPatches();
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('fil');
    expect(document.documentElement.lang).toBe('fil');
  });
});

describe('Filipino chosen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function langOf(element: Element) {
    return element.closest('[lang]')?.getAttribute('lang');
  }

  test('sign-in is in Filipino, under the page’s lang="fil"', async () => {
    await setDeviceLanguage('fil');
    signedOut();
    await renderRoute('/sign-in');
    const heading = screen.getByRole('heading', { level: 1, name: 'Ano ang mobile number mo?' });
    expect(langOf(heading)).toBe('fil');
    expect(document.documentElement.lang).toBe('fil');
  });

  test('on Welcome offline, the notice is Filipino too', async () => {
    await setDeviceLanguage('fil');
    signedOut();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderRoute('/welcome');
    expect(langOf(screen.getByRole('heading', { level: 1 }))).toBe('fil');
    expect(langOf(screen.getByText('Kailangan ng koneksyon para mag-sign in.'))).toBe('fil');
    expect(langOf(screen.getByText('Offline ka.'))).toBe('fil');
  });

  test('the signed-in app is in Filipino, with no English marking left on the shell', async () => {
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...meExample, language: 'fil' } })),
    );
    await setDeviceLanguage('fil');
    await renderRoute('/');
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Mga gawain malapit sa iyo',
    });
    expect(langOf(heading)).toBe('fil');
    expect(screen.getAllByRole('navigation', { name: 'Pangunahin' }).length).toBeGreaterThan(0);
    expect(
      screen.getByRole('link', { name: 'Lumaktaw sa pangunahing nilalaman' }),
    ).toBeInTheDocument();
  });

  test('in English nothing is marked', async () => {
    signedOut();
    await renderRoute('/sign-in');
    expect(langOf(screen.getByRole('heading', { level: 1 }))).toBe('en');
    expect(screen.getByRole('heading', { level: 1 }).closest('main')?.closest('[lang]')).toBe(
      document.documentElement,
    );
  });
});
