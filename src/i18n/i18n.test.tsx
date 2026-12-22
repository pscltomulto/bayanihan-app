import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { useTranslation } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LanguageToggle } from '@/screens/auth/LanguageToggle';
import { errors, meExample, newUserExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { chooseOnThisPhone, i18n, setDeviceLanguage, syncLanguageAfterSignIn } from './index';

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

  test('a string with no Filipino yet falls back to English', async () => {
    await i18n.changeLanguage('fil');
    render(<WelcomeCopy />);
    expect(screen.getByText('What is your mobile number?')).toBeInTheDocument();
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
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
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
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('fil');
  });

  test('with no choice made on this device, the account language is used and nothing is sent', async () => {
    const bodies = countPatches();
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' });
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('fil');
    expect(document.documentElement.lang).toBe('fil');
  });
});

describe('English shown while Filipino is chosen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function langOf(element: Element) {
    return element.closest('[lang]')?.getAttribute('lang');
  }

  test('a screen with no Filipino yet is marked English', async () => {
    await setDeviceLanguage('fil');
    signedOut();
    await renderRoute('/sign-in');
    expect(langOf(screen.getByRole('heading', { level: 1 }))).toBe('en');
    expect(document.documentElement.lang).toBe('fil');
  });

  test('on Welcome the Filipino stays Filipino and the English fallback is marked English', async () => {
    await setDeviceLanguage('fil');
    signedOut();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderRoute('/welcome');
    expect(langOf(screen.getByRole('heading', { level: 1 }))).toBe('fil');
    expect(langOf(screen.getByText('Signing in needs a connection.'))).toBe('en');
    expect(langOf(screen.getByText('You are offline.'))).toBe('en');
  });

  test('the signed-in app, not translated yet, is marked English', async () => {
    await setDeviceLanguage('fil');
    await renderRoute('/');
    expect(langOf(screen.getByRole('heading', { level: 1, name: 'Tasks near you' }))).toBe('en');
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
