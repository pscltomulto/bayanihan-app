import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { useTranslation } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { meQuery } from '@/auth/session';
import { signOut } from '@/auth/signOut';
import { LanguageToggle } from '@/screens/auth/LanguageToggle';
import { consentedNewUser, errors, meExample, newUserExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import {
  chooseSignedIn,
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

// Signed out, as on Welcome: the toggle reads the session, which has no account.
function renderWelcome() {
  signedOut();
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <WelcomeCopy />
    </QueryClientProvider>,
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
    renderWelcome();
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
    renderWelcome();
    await user.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true');
    expect(i18n.language).toBe('en');
  });

  test('the choice is kept on the device', async () => {
    const user = userEvent.setup();
    renderWelcome();
    await user.click(screen.getByRole('radio', { name: 'Filipino' }));
    expect(localStorage.getItem('bayanihan.language')).toBe('fil');
  });
});

describe('after sign-in', () => {
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient();
  });

  // As the app does: the account reaches the cache (sign-in, a refetch) before the sync is asked for.
  function syncAs(user: Me) {
    client.setQueryData(meQuery.queryKey, user);
    return syncLanguageAfterSignIn(user, client);
  }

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
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client);
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('the same language sends nothing', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('fil');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client);
    expect(bodies).toEqual([]);
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
  });

  test('the saved account is what the app holds afterwards, so nothing undoes the choice', async () => {
    countPatches();
    await chooseOnThisPhone('en');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client);
    expect(client.getQueryData(meQuery.queryKey)?.language).toBe('en');
  });

  test('a save that fails is tried again at the next call, and then sent once', async () => {
    const bodies: unknown[] = [];
    let fail = true;
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        bodies.push(await request.json());
        if (fail) return HttpResponse.error();
        return HttpResponse.json({ data: { ...consentedNewUser, language: 'en' } });
      }),
    );
    await chooseOnThisPhone('en');
    await expect(
      syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client),
    ).rejects.toThrow();
    expect(i18n.language).toBe('en');
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBe(consentedNewUser.ulid);
    fail = false;
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client);
    expect(bodies).toEqual([{ language: 'en' }, { language: 'en' }]);
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
    expect(i18n.language).toBe('en');
  });

  test('on a shared phone, a choice left by one account is not sent for the next one', async () => {
    const bodies = countPatches();
    server.use(http.delete(apiUrl('/auth/token'), () => new HttpResponse(null, { status: 204 })));
    client.setQueryData(meQuery.queryKey, meExample);
    await chooseOnThisPhone('fil');
    await signOut(client);
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
    await syncAs({ ...consentedNewUser, language: 'en' });
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('en');
  });

  test('a choice one account could not save is not sent for the next account, even without Sign out', async () => {
    const bodies = countPatches();
    const ana = { ...consentedNewUser, language: 'en' as const };
    server.use(http.patch(apiUrl('/me'), () => HttpResponse.error()));
    await chooseSignedIn('fil', ana, client);
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBe(ana.ulid);
    // Ana's session ends on its own (an expired token), so nothing clears the phone.
    server.resetHandlers();
    const bodiesAfter = countPatches();
    const ben = {
      ...consentedNewUser,
      ulid: '01JB3X5V8Y2K4M6N8P0Q2R4ZZZ',
      language: 'en' as const,
    };
    await syncLanguageAfterSignIn(ben, client);
    expect([...bodies, ...bodiesAfter]).toEqual([]);
    expect(i18n.language).toBe('en');
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
  });

  test('a choice made signed out on Welcome is sent for whoever signs in next', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('fil');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'en' }, client);
    expect(bodies).toEqual([{ language: 'fil' }]);
  });

  // A PATCH the test lets through when it says so, to put a second call in the middle of the first.
  function holdPatches() {
    const bodies: unknown[] = [];
    const waiting: ((ok: boolean) => void)[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        const body = (await request.json()) as { language: 'en' | 'fil' };
        bodies.push(body);
        const ok = await new Promise<boolean>((resolve) => waiting.push(resolve));
        if (!ok) return HttpResponse.error();
        return HttpResponse.json({ data: { ...consentedNewUser, language: body.language } });
      }),
    );
    const release = async (ok = true) => {
      await vi.waitFor(() => expect(waiting.length).toBeGreaterThan(0));
      waiting.shift()!(ok);
    };
    return { bodies, release };
  }

  test('a sign-in for another account while a sync runs is synced for that account afterwards', async () => {
    const { bodies, release } = holdPatches();
    const ana = { ...consentedNewUser, language: 'en' as const };
    const ben = {
      ...consentedNewUser,
      ulid: '01JB3X5V8Y2K4M6N8P0Q2R4BEN',
      language: 'en' as const,
    };
    await chooseOnThisPhone('fil');
    const first = syncLanguageAfterSignIn(ana, client);
    // Signing in puts the account in the cache before it syncs (completeSignIn).
    const benInFilipino: Me = { ...ben, language: 'fil' };
    client.setQueryData(meQuery.queryKey, benInFilipino);
    const second = syncLanguageAfterSignIn(benInFilipino, client);
    client.setQueryData(meQuery.queryKey, ben);
    const third = syncLanguageAfterSignIn(ben, client);
    await release();
    await Promise.all([first, second, third]);
    expect(bodies).toEqual([{ language: 'fil' }]);
    expect(i18n.language).toBe('en');
    expect(client.getQueryData(meQuery.queryKey)).toEqual(ben);
  });

  test('a choice made while a sync is saving waits for it, then is saved last', async () => {
    const { bodies, release } = holdPatches();
    const ana = { ...consentedNewUser, language: 'en' as const };
    client.setQueryData(meQuery.queryKey, ana);
    await chooseOnThisPhone('fil');
    const syncing = syncLanguageAfterSignIn(ana, client);
    const choosing = chooseSignedIn('en', ana, client);
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bodies).toEqual([{ language: 'fil' }]);
    await release();
    await release();
    await Promise.all([syncing, choosing]);
    expect(bodies).toEqual([{ language: 'fil' }, { language: 'en' }]);
    expect(client.getQueryData(meQuery.queryKey)?.language).toBe('en');
    expect(i18n.language).toBe('en');
  });

  test('a sync asked for while a choice is saving runs after it, on the saved account', async () => {
    const { bodies, release } = holdPatches();
    const ana = { ...consentedNewUser, language: 'fil' as const };
    client.setQueryData(meQuery.queryKey, ana);
    await setDeviceLanguage('fil');
    const choosing = chooseSignedIn('en', ana, client);
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    // The shell syncs with the account it last read, which still says Filipino.
    const syncing = syncLanguageAfterSignIn(ana, client);
    await release();
    await Promise.all([choosing, syncing]);
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('two choices made behind a sync that is saving end in the last one, shown at once and saved last', async () => {
    const { bodies, release } = holdPatches();
    const ana = { ...consentedNewUser, language: 'en' as const };
    client.setQueryData(meQuery.queryKey, ana);
    await chooseOnThisPhone('fil');
    const syncing = syncLanguageAfterSignIn(ana, client);
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    const first = chooseSignedIn('fil', ana, client);
    const second = chooseSignedIn('en', ana, client);
    // The toggle answers at once; only the saves wait their turn.
    await vi.waitFor(() => expect(i18n.language).toBe('en'));
    expect(bodies).toHaveLength(1);
    await release();
    await release();
    await release();
    await Promise.all([syncing, first, second]);
    expect(bodies).toEqual([{ language: 'fil' }, { language: 'fil' }, { language: 'en' }]);
    expect(client.getQueryData(meQuery.queryKey)?.language).toBe('en');
    expect(i18n.language).toBe('en');
    expect(localStorage.getItem('bayanihan.language')).toBe('en');
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
  });

  test('a choice still waiting when another account signs in is never sent for that account', async () => {
    const { bodies, release } = holdPatches();
    const ana = { ...consentedNewUser, language: 'en' as const };
    const ben = {
      ...consentedNewUser,
      ulid: '01JB3X5V8Y2K4M6N8P0Q2R4BEN',
      language: 'en' as const,
    };
    client.setQueryData(meQuery.queryKey, ana);
    await chooseOnThisPhone('fil');
    const syncing = syncLanguageAfterSignIn(ana, client);
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    const choosing = chooseSignedIn('en', ana, client);
    client.setQueryData(meQuery.queryKey, ben);
    await release();
    await Promise.all([syncing, choosing]);
    expect(bodies).toEqual([{ language: 'fil' }]);
  });

  test('a failed choice of one account is not sent by a sync that runs after the next account signs in', async () => {
    const { bodies, release } = holdPatches();
    const ana = { ...consentedNewUser, language: 'en' as const };
    const ben = {
      ...consentedNewUser,
      ulid: '01JB3X5V8Y2K4M6N8P0Q2R4BEN',
      language: 'en' as const,
    };
    client.setQueryData(meQuery.queryKey, ana);
    const choosing = chooseSignedIn('fil', ana, client);
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    const syncing = syncLanguageAfterSignIn(ana, client);
    client.setQueryData(meQuery.queryKey, ben);
    await release(false);
    await Promise.all([choosing, syncing]);
    expect(bodies).toEqual([{ language: 'fil' }]);
    expect(i18n.language).toBe('en');
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
  });

  test('once saved, a change made on another phone is followed', async () => {
    countPatches();
    await chooseOnThisPhone('en');
    await syncAs({ ...consentedNewUser, language: 'fil' });
    await syncAs({ ...consentedNewUser, language: 'fil' });
    expect(i18n.language).toBe('fil');
  });

  test('a suspended account keeps the choice on this phone and sends nothing', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('fil');
    await syncLanguageAfterSignIn(
      { ...meExample, status: 'suspended' as const, language: 'en' as const },
      client,
    );
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('fil');
  });

  test('a language this phone only followed from an earlier account is replaced by the account’s, and nothing is sent', async () => {
    const bodies = countPatches();
    await setDeviceLanguage('en');
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' }, client);
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('fil');
    expect(localStorage.getItem('bayanihan.language')).toBe('fil');
  });

  test('a Welcome choice is sent once: the next sign-in follows the account', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('en');
    await syncAs({ ...consentedNewUser, language: 'fil' });
    await syncAs({ ...consentedNewUser, language: 'fil' });
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('fil');
  });

  test('a Welcome choice waits for the Terms: nothing is sent before they are accepted, one PATCH after', async () => {
    const bodies = countPatches();
    await chooseOnThisPhone('en');
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' }, client);
    expect(bodies).toEqual([]);
    expect(i18n.language).toBe('en');
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client);
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('tapping the language already shown on Welcome counts as choosing it', async () => {
    const user = userEvent.setup();
    const bodies = countPatches();
    renderWelcome();
    await user.click(screen.getByRole('radio', { name: 'English' }));
    await syncLanguageAfterSignIn({ ...consentedNewUser, language: 'fil' }, client);
    expect(bodies).toEqual([{ language: 'en' }]);
    expect(i18n.language).toBe('en');
  });

  test('with no choice made on this device, the account language is used and nothing is sent', async () => {
    const bodies = countPatches();
    await syncLanguageAfterSignIn({ ...newUserExample, language: 'fil' }, client);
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
