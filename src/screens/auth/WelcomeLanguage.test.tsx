import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Language, Me } from '@/api/types';
import { forgetVisit } from '@/auth/visit';
import { i18n } from '@/i18n';
import { errors, newUserExample } from '@/test/msw/fixtures';
import { ana } from '@/test/msw/me';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

// The account as the API holds it: new accounts start in Filipino, and every write waits for the Terms.
function account(isNew: boolean, start: Partial<Me> = {}) {
  let me: Me | null = null;
  const fresh: Me = { ...newUserExample, language: 'fil', ...start };
  const patches: unknown[] = [];
  server.use(
    http.get(apiUrl('/me'), () =>
      me
        ? HttpResponse.json({ data: me })
        : HttpResponse.json(errors.unauthenticated, { status: 401 }),
    ),
    http.post(apiUrl('/auth/otp/verify'), () => {
      me = fresh;
      return HttpResponse.json({ data: { is_new: isNew, csrf_token: 'after', user: me } });
    }),
    http.post(apiUrl('/me/consents'), () => {
      me = {
        ...me!,
        consent: { ...me!.consent, required: false, accepted_at: '2026-12-22T01:00:00Z' },
      };
      return HttpResponse.json({ data: me });
    }),
    http.patch(apiUrl('/me'), async ({ request }) => {
      const body = (await request.json()) as { language: Language };
      patches.push(body);
      if (me!.consent.required) {
        return HttpResponse.json(
          { message: 'Accept first.', code: 'CONSENT_REQUIRED' },
          { status: 403 },
        );
      }
      me = { ...me!, ...body };
      return HttpResponse.json({ data: me });
    }),
  );
  return patches;
}

async function signInWithCode(router: Awaited<ReturnType<typeof renderRoute>>['router']) {
  const user = userEvent.setup();
  await act(() =>
    router.navigate('/sign-in/code', {
      state: { phone: '9175550123', expiresIn: 300, resendIn: 60, sentAt: Date.now() },
    }),
  );
  await user.type(await screen.findByRole('textbox', { name: 'Code' }), '482913');
  await waitFor(() => expect(router.state.location.pathname).toBe('/start'));
}

async function acceptAndLookAround(router: Awaited<ReturnType<typeof renderRoute>>['router']) {
  const user = userEvent.setup();
  const agree = await screen.findByRole('button', { name: 'I agree and continue' });
  await user.click(agree);
  await waitFor(() => expect(router.state.location.pathname).toBe('/first-run'));
  await user.click(await screen.findByRole('link', { name: i18n.t('firstRun.lookAround') }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/'));
}

async function languageInMe(router: Awaited<ReturnType<typeof renderRoute>>['router']) {
  const user = userEvent.setup();
  await act(() => router.navigate('/me'));
  const row = await screen.findByRole('button', {
    name: new RegExp(`^${i18n.t('meHub.language')}`),
  });
  const shown = row.textContent;
  await user.click(row);
  const sheet = await screen.findByRole('dialog', { name: 'Language · Wika' });
  const checked = within(sheet)
    .getAllByRole('radio')
    .find((radio) => radio.getAttribute('aria-checked') === 'true');
  return { shown, checked: checked?.closest('label')?.textContent };
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  forgetVisit();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
});

describe('the language a new account starts in', () => {
  test('English tapped on Welcome stays through the Terms, the first run and the main app, and is saved', async () => {
    const patches = account(true);
    const user = userEvent.setup();
    const { router } = await renderRoute('/welcome');
    await user.click(screen.getAllByRole('radio', { name: 'Filipino' })[0]!);
    await user.click(screen.getAllByRole('radio', { name: 'English' })[0]!);
    await signInWithCode(router);
    expect(document.documentElement.lang).toBe('en');
    await acceptAndLookAround(router);
    await waitFor(() => expect(patches).toEqual([{ language: 'en' }]));
    expect((await screen.findAllByRole('navigation', { name: 'Main' })).length).toBeGreaterThan(0);
    expect(document.documentElement.lang).toBe('en');
    expect(i18n.language).toBe('en');
    const me = await languageInMe(router);
    expect(me.shown).toMatch(/English$/);
    expect(me.checked).toBe('English');
    expect(i18n.language).toBe('en');
  });

  test('untouched, the language Welcome was shown in is the choice: English through the Terms and after, saved once', async () => {
    const patches = account(true);
    const { router } = await renderRoute('/welcome');
    await signInWithCode(router);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Before you start' }),
    ).toBeVisible();
    expect(document.documentElement.lang).toBe('en');
    await acceptAndLookAround(router);
    await waitFor(() => expect(patches).toEqual([{ language: 'en' }]));
    expect((await screen.findAllByRole('navigation', { name: 'Main' })).length).toBeGreaterThan(0);
    expect(i18n.language).toBe('en');
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
  });

  test('an existing account with a saved language follows it, untouched Welcome or not, and nothing is sent', async () => {
    const patches = account(false, {
      consent: { ...newUserExample.consent, required: false, accepted_at: '2026-12-01T00:00:00Z' },
      missing: [],
      profile_complete: true,
      display_name: 'Ana Reyes',
    });
    const { router } = await renderRoute('/welcome');
    const user = userEvent.setup();
    await act(() =>
      router.navigate('/sign-in/code', {
        state: { phone: '9175550123', expiresIn: 300, resendIn: 60, sentAt: Date.now() },
      }),
    );
    await user.type(await screen.findByRole('textbox', { name: 'Code' }), '482913');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() => expect(i18n.language).toBe('fil'));
    expect(patches).toEqual([]);
  });
});

describe('the toggle while signed in', () => {
  test('on the Terms page, a signed-in account is saved at once and nothing waits on the phone', async () => {
    const patches: unknown[] = [];
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json({ data: ana })),
      http.patch(apiUrl('/me'), async ({ request }) => {
        const body = (await request.json()) as { language: Language };
        patches.push(body);
        return HttpResponse.json({ data: { ...ana, ...body } });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/terms');
    await user.click(screen.getAllByRole('radio', { name: 'Filipino' })[0]!);
    await waitFor(() => expect(patches).toEqual([{ language: 'fil' }]));
    await waitFor(() => expect(i18n.language).toBe('fil'));
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBeNull();
  });

  test('a save that fails keeps the choice and leaves it to be sent later', async () => {
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json({ data: ana })),
      http.patch(apiUrl('/me'), () => HttpResponse.error()),
    );
    const user = userEvent.setup();
    await renderRoute('/terms');
    await user.click(screen.getAllByRole('radio', { name: 'Filipino' })[0]!);
    await waitFor(() => expect(localStorage.getItem('bayanihan.language.unsynced')).toBe(ana.ulid));
    expect(i18n.language).toBe('fil');
  });

  test('signed out, Welcome keeps the choice on the phone and sends nothing', async () => {
    const patches = account(true);
    const user = userEvent.setup();
    await renderRoute('/welcome');
    await user.click(screen.getAllByRole('radio', { name: 'Filipino' })[0]!);
    await waitFor(() => expect(i18n.language).toBe('fil'));
    expect(localStorage.getItem('bayanihan.language.unsynced')).toBe('1');
    expect(patches).toEqual([]);
  });
});
