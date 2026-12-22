import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { ana, ben, meHandlers, meStates } from '@/test/msw/me';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { chooseOnThisPhone, setDeviceLanguage } from '@/i18n';

function as(user: Me) {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })),
    http.get(apiUrl('/me/verification'), () => HttpResponse.json({ data: null })),
  );
}

function sheetsSeen(user: Me) {
  localStorage.setItem(`bayanihan.sheet.${user.ulid}.reverify_required`, '1');
  localStorage.setItem(`bayanihan.sheet.${user.ulid}.dormant_review`, '1');
}

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function group(name: string) {
  return screen.getByRole('region', { name });
}

describe('Me hub', () => {
  test('Ben: header with tier, standing and rating, then You, App and Account, with Sign out last', async () => {
    as(ben);
    await renderRoute('/me');
    expect(screen.getByText('Ben Santos')).toBeVisible();
    expect(screen.getByText('Daro · member since Oct 2026')).toBeVisible();
    expect(screen.getByText('Tier 2 · ID verified')).toBeVisible();
    expect(screen.getByText('Standing 92 · Good')).toBeVisible();
    expect(screen.getByText('Rated 4.8 from 12 reviews')).toBeInTheDocument();

    const you = group('You');
    expect(within(you).getByRole('link', { name: /Profile/ })).toHaveAttribute('href', '/me/edit');
    expect(within(you).getByRole('link', { name: /Skills/ })).toHaveTextContent('3');
    expect(within(you).getByRole('link', { name: /Standing/ })).toHaveTextContent(
      'StandingOnly you see this92 · Good',
    );
    const app = group('App');
    expect(await within(app).findByText('1,250 pts')).toBeVisible();
    expect(within(app).getByRole('link', { name: /Notifications/ })).toHaveTextContent(
      'Coming soon',
    );
    expect(within(app).getByRole('button', { name: /Language/ })).toHaveTextContent('English');
    const account = group('Account');
    const items = within(account).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Signed-in devices',
      'Help and safety',
      'Terms and privacy',
      'Sign out',
    ]);
    expect(screen.getByRole('button', { name: 'Close my account' })).toBeVisible();
    expect(screen.getByText(/^Bayanihan .* · Dumaguete pilot$/)).toBeVisible();
  });

  test('Ana: tier 1 and the next step, and a link to every page', async () => {
    as(ana);
    await renderRoute('/me');
    expect(screen.getByText('Tier 1 · Profile complete')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Next: verify your ID' })).toBeVisible();
    expect(screen.getByRole('link', { name: /Signed-in devices/ })).toHaveAttribute(
      'href',
      '/me/devices',
    );
    expect(screen.getByRole('link', { name: /Help and safety/ })).toHaveAttribute(
      'href',
      '/me/help',
    );
    expect(screen.getByRole('link', { name: /Terms and privacy/ })).toHaveAttribute(
      'href',
      '/terms',
    );
  });

  test('tier 0 has no skills yet', async () => {
    as(meStates.tier0);
    await renderRoute('/me');
    expect(within(group('You')).getByRole('link', { name: /Skills/ })).toHaveTextContent(
      'None yet',
    );
  });

  test('suspended, in Filipino: the reason the team wrote stays marked English', async () => {
    const user = { ...meStates.suspended, language: 'fil' as const };
    as(user);
    sheetsSeen(user);
    await setDeviceLanguage('fil');
    try {
      await renderRoute('/me');
      const card = screen.getByRole('region', { name: 'Suspendido ang account' });
      const reason = within(card).getByText('Repeated no-shows after being picked.');
      expect(reason).toHaveAttribute('lang', 'en');
      expect(reason.parentElement).toHaveTextContent(
        'Dahilan mula sa team namin: “Repeated no-shows after being picked.”',
      );
    } finally {
      await setDeviceLanguage('en');
    }
  });

  test('suspended: the reason from our team, what still works, and Help and safety', async () => {
    as(meStates.suspended);
    sheetsSeen(meStates.suspended);
    await renderRoute('/me');
    const card = screen.getByRole('region', { name: 'Account suspended' });
    expect(within(card).getByText('Suspended')).toBeVisible();
    const reason = within(card).getByText('Repeated no-shows after being picked.');
    expect(reason).toBeVisible();
    expect(reason.parentElement).toHaveTextContent(
      'Reason from our team: “Repeated no-shows after being picked.”',
    );
    expect(within(card).getByText(/Editing your profile is paused/)).toBeVisible();
    expect(within(card).getByRole('link', { name: /Help and safety/ })).toHaveAttribute(
      'href',
      '/me/help',
    );
  });

  test('error with nothing loaded offers to try again', async () => {
    localStorage.setItem('bayanihan.signed-in', '1');
    let recovered = false;
    server.use(
      http.get(apiUrl('/me'), () =>
        recovered
          ? HttpResponse.json({ data: ben })
          : HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 500 }),
      ),
    );
    await renderRoute('/me');
    expect(
      await screen.findByRole('heading', { name: 'Couldn’t load your profile' }),
    ).toBeVisible();
    recovered = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ben Santos')).toBeVisible();
  });

  test('429 with nothing loaded counts down, then asks again', async () => {
    localStorage.setItem('bayanihan.signed-in', '1');
    let recovered = false;
    server.use(
      http.get(apiUrl('/me'), () =>
        recovered
          ? HttpResponse.json({ data: ben })
          : HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 2 } }, { status: 429 }),
      ),
    );
    await renderRoute('/me');
    expect(screen.getByRole('heading', { name: 'Too many tries in a short time.' })).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Too many tries in a short time.' }).parentElement,
    ).toHaveTextContent(/You can try again in 0:0\d\./);
    recovered = true;
    expect(await screen.findByText('Ben Santos', {}, { timeout: 5000 })).toBeVisible();
  });

  test('429 on a refresh keeps the profile and says when it refreshes', async () => {
    as(ben);
    const view = await renderRoute('/me');
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 42 } }, { status: 429 }),
      ),
    );
    await act(() => view.client.refetchQueries({ queryKey: ['me'] }));
    const lead = await screen.findByText('Too many tries in a short time.');
    expect(lead.parentElement).toHaveTextContent(
      /Too many tries in a short time\. Showing your profile from \d{1,2}:\d{2} (AM|PM); it refreshes in 0:4\d\./,
    );
    expect(screen.getByText('Ben Santos')).toBeVisible();
  });

  test('installed: no Install app row', async () => {
    as(ben);
    await renderRoute('/me');
    expect(screen.queryByRole('button', { name: /Install app/ })).toBeNull();
  });

  test('offline: the profile from this visit; language and sign out wait for a connection', async () => {
    as(ben);
    await renderRoute('/me');
    goOffline();
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      /Showing your profile from \d{1,2}:\d{2} (AM|PM)\. Changes need a connection\./,
    );
    const language = screen.getByRole('button', { name: /Language/ });
    expect(language).toBeDisabled();
    expect(language).toHaveTextContent('Needs a connection');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDisabled();
  });
});

describe('Sign out', () => {
  test('the dialog says what stays safe; Sign out ends the session and Welcome says so', async () => {
    as(ben);
    let deletes = 0;
    server.use(
      http.delete(apiUrl('/auth/token'), () => {
        deletes += 1;
        server.use(
          http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    const { router } = await renderRoute('/me');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Sign out of this phone?' });
    expect(dialog).toHaveTextContent('Your points, tasks and chats stay.');
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
    expect(deletes).toBe(1);
    expect(await screen.findByText('You’re signed out')).toBeVisible();
    expect(screen.getByText(/Your points, tasks and chats are safe/)).toBeVisible();
  });

  test('Cancel keeps you signed in and sends nothing', async () => {
    as(ben);
    let deletes = 0;
    server.use(
      http.delete(apiUrl('/auth/token'), () => {
        deletes += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(deletes).toBe(0);
    expect(screen.getByText('Ben Santos')).toBeVisible();
  });

  test('a failed sign-out says so in the dialog', async () => {
    as(ben);
    server.use(
      http.delete(apiUrl('/auth/token'), async () => {
        await delay(50);
        return HttpResponse.json(
          { message: 'x', code: 'SERVER_ERROR', errors: {} },
          { status: 500 },
        );
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    expect(await within(dialog).findByText(/Could not sign you out/)).toBeVisible();
  });
});

describe('Closing and help', () => {
  test('Close my account explains there is no button yet and opens Help and safety', async () => {
    as(ben);
    const user = userEvent.setup();
    const { router } = await renderRoute('/me');
    await user.click(screen.getByRole('button', { name: 'Close my account' }));
    const sheet = screen.getByRole('dialog', { name: 'Closing your account' });
    expect(sheet).toHaveTextContent('You can’t close it from the app yet.');
    await user.click(within(sheet).getByRole('link', { name: 'Open Help and safety' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/me/help'));
  });

  test('Not now closes the sheet', async () => {
    as(ben);
    const user = userEvent.setup();
    await renderRoute('/me');
    await user.click(screen.getByRole('button', { name: 'Close my account' }));
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the help page: topics that open, the support contact, and the legal pages', async () => {
    as(ben);
    vi.stubEnv('VITE_SUPPORT_CONTACT', 'help@bayanihan.example');
    const user = userEvent.setup();
    await renderRoute('/me/help');
    expect(screen.getByRole('heading', { level: 1, name: 'Help and safety' })).toBeVisible();
    await user.click(screen.getByText('Points, fees and cash-out'));
    expect(screen.getByText(/minus a 5% fee/)).toBeVisible();
    expect(screen.getByText('Write to us at help@bayanihan.example.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      '/terms',
    );
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    vi.unstubAllEnvs();
  });

  test('a build without a support contact says one is coming, never a made-up address', async () => {
    as(ben);
    vi.stubEnv('VITE_SUPPORT_CONTACT', '');
    await renderRoute('/me/help');
    expect(
      screen.getByText('Our support contact will be here before the pilot starts.'),
    ).toBeVisible();
    vi.unstubAllEnvs();
  });
});

describe('Photo', () => {
  test('a photo that fails to load falls back to the initials', async () => {
    as({ ...ana, photo_url: 'https://photos.example/ana.jpg' });
    const view = await renderRoute('/me');
    await screen.findByText('Ana Reyes');
    const photo = view.container.querySelector('img[src="https://photos.example/ana.jpg"]');
    expect(photo).not.toBeNull();
    fireEvent.error(photo!);
    await waitFor(() =>
      expect(view.container.querySelector('img[src="https://photos.example/ana.jpg"]')).toBeNull(),
    );
    expect(screen.getByText('AR')).toBeVisible();
  });
});

describe('Language', () => {
  test('saving: the button says so and waits; the account answers and the app is in Filipino', async () => {
    as(ben);
    sheetsSeen(ben);
    let release = () => {};
    const answered = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.patch(apiUrl('/me'), async () => {
        await answered;
        return HttpResponse.json({ data: { ...ben, language: 'fil' } });
      }),
    );
    await renderRoute('/me');
    await userEvent.click(await screen.findByRole('button', { name: /Language/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Language · Wika' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Filipino' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    const saving = within(sheet).getByRole('button', { name: 'Saving…' });
    expect(saving).toBeDisabled();
    expect(saving).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Itinakda sa Filipino')).toBeVisible();
    await act(() => setDeviceLanguage('en'));
  });

  test('the row and the sheet show the language this phone is in, even when the account has not heard of it', async () => {
    as({ ...meStates.suspended, language: 'en' });
    sheetsSeen(meStates.suspended);
    await act(() => chooseOnThisPhone('fil'));
    await renderRoute('/me');
    const row = await screen.findByRole('button', { name: /^Wika/ });
    expect(row).toHaveTextContent(/Filipino$/);
    await userEvent.click(row);
    const sheet = await screen.findByRole('dialog', { name: 'Language · Wika' });
    expect(within(sheet).getByRole('radio', { name: 'Filipino' })).toBeChecked();
    await act(() => setDeviceLanguage('en'));
  });

  test('429: the sheet counts down and Save waits for it', async () => {
    as(ben);
    sheetsSeen(ben);
    server.use(meHandlers.patchRefused(429));
    await renderRoute('/me');
    await userEvent.click(await screen.findByRole('button', { name: /Language/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Language · Wika' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Filipino' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(sheet).findByText(/Too many tries\. Try again in/)).toHaveTextContent(
      /0:(30|29)/,
    );
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});
