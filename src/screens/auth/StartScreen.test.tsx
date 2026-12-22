import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from '@/api/client';
import type { Me } from '@/api/types';
import { keepPhone, keptPhone, rememberSignedIn, wasSignedIn } from '@/auth/keep';
import { consentedNewUser, errors, meExample, newUserExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { forgetVisit } from '@/auth/visit';
import { signOut } from '@/auth/signOut';
import { emptyDraft, loadDraft, saveDraft } from '@/post/draft';
import { chooseOnThisPhone } from '@/i18n';

function signedInAs(user: Me) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })));
}

function accepting(answer: () => Response | Promise<Response>) {
  const sent: { body: unknown; csrf: string | null }[] = [];
  server.use(
    http.post(apiUrl('/me/consents'), async ({ request }) => {
      sent.push({ body: await request.json(), csrf: request.headers.get('X-CSRF-TOKEN') });
      return answer();
    }),
  );
  return sent;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetVisit();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Before you start', () => {
  test('is shown whenever the account still needs to accept, whatever address was opened', async () => {
    signedInAs({
      ...meExample,
      consent: { ...meExample.consent, required: true, accepted_at: null },
    });
    const { router } = await renderRoute('/wallet');
    expect(router.state.location.pathname).toBe('/start');
    expect(screen.getByRole('heading', { level: 1, name: 'Before you start' })).toBeVisible();
    expect(screen.getByText(/Your number signs you in/)).toBeVisible();
    expect(screen.getByText(/deleted 90 days after the review/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      '/terms',
    );
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.queryByTestId('tab-bar')).toBeNull();
  });

  test('an account that has accepted is sent on from it', async () => {
    const { router } = await renderRoute('/start');
    expect(router.state.location.pathname).toBe('/');
  });

  test('I agree sends the versions shown with the token, then opens the first run', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    const sent = accepting(() => HttpResponse.json({ data: consentedNewUser }));
    const { router } = await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/first-run'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ terms_version: '2026-12-01', privacy_version: '2026-12-01' });
    expect(sent[0]!.csrf).toBeTruthy();
  });

  test('accepting saves the language chosen on Welcome to the account', async () => {
    const user = userEvent.setup();
    await chooseOnThisPhone('en');
    signedInAs({ ...newUserExample, language: 'fil' });
    accepting(() => HttpResponse.json({ data: { ...consentedNewUser, language: 'fil' } }));
    const patched: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        patched.push(await request.json());
        return HttpResponse.json({ data: { ...consentedNewUser, language: 'en' } });
      }),
    );
    await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    await waitFor(() => expect(patched).toEqual([{ language: 'en' }]));
    expect(document.documentElement.lang).toBe('en');
  });

  test('while saving the button says so and nothing else can be pressed twice', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    accepting(async () => {
      await delay('infinite');
      return new HttpResponse(null);
    });
    await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  test('a failed save says so and keeps the button', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    accepting(() => HttpResponse.error());
    await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save your answer. Check your connection and try again.',
    );
    expect(screen.getByRole('button', { name: 'I agree and continue' })).toBeEnabled();
  });

  test('terms changed since the page opened: asks to reload and read them again', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    accepting(() => HttpResponse.json(errors.termsOutdated, { status: 422 }));
    await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('These terms have been updated. Reload and read them again.');
    expect(within(alert).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  test('Not now signs out on the server, forgets this device and opens Welcome', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    rememberSignedIn();
    keepPhone('9175550123');
    await saveDraft({ ...emptyDraft(newUserExample.ulid), title: 'Clean the gutter' });
    let signOuts = 0;
    server.use(
      http.delete(apiUrl('/auth/token'), () => {
        signOuts++;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'Not now, sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
    expect(signOuts).toBe(1);
    expect(wasSignedIn()).toBe(false);
    expect(keptPhone()).toBeNull();
    expect(await loadDraft(newUserExample.ulid)).toBeUndefined();
  });

  test('Not now after the session already ended still forgets this device and opens Welcome', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    rememberSignedIn();
    keepPhone('9175550123');
    sessionStorage.setItem(`bayanihan.profile-draft.${newUserExample.ulid}`, '{"bio":"x"}');
    server.use(
      http.delete(apiUrl('/auth/token'), () =>
        HttpResponse.json(errors.unauthenticated, { status: 401 }),
      ),
    );
    const { router } = await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'Not now, sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
    expect(screen.queryByText(/Could not sign you out/)).toBeNull();
    expect(wasSignedIn()).toBe(false);
    expect(keptPhone()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  test('Not now that cannot reach the server says so and stays, with the phone already cleared', async () => {
    const user = userEvent.setup();
    signedInAs(newUserExample);
    rememberSignedIn();
    await saveDraft({ ...emptyDraft('someone-else'), title: 'Walk the dog' });
    await saveDraft({
      ...emptyDraft(newUserExample.ulid),
      title: 'Clean the roof gutter',
      key: 'kept-key',
      attempt: 'unconfirmed',
    });
    server.use(http.delete(apiUrl('/auth/token'), () => HttpResponse.error()));
    const { router } = await renderRoute('/start');
    await user.click(screen.getByRole('button', { name: 'Not now, sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not sign you out. Check your connection and try again.',
    );
    expect(router.state.location.pathname).toBe('/start');
    // The phone forgets before the request leaves; only a post of mine that may have gone through waits for the answer.
    expect(wasSignedIn()).toBe(false);
    expect(await loadDraft('someone-else')).toBeUndefined();
    expect((await loadDraft(newUserExample.ulid))?.key).toBe('kept-key');
  });

  test('a GET /me still on its way when I agree lands does not bring the screen back', async () => {
    const user = userEvent.setup();
    let release = () => {};
    let stale = false;
    server.use(
      http.get(apiUrl('/me'), async () => {
        if (stale) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return HttpResponse.json({ data: newUserExample });
      }),
    );
    accepting(() => HttpResponse.json({ data: consentedNewUser }));
    const { router, client } = await renderRoute('/start');
    stale = true;
    void client.invalidateQueries({ queryKey: ['me'] });
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/first-run'));
    act(() => release());
    await act(() => delay(50));
    expect(router.state.location.pathname).toBe('/first-run');
    expect(client.getQueryData<Me>(['me'])?.consent.required).toBe(false);
  });

  test('after agreeing it returns to the page that was opened', async () => {
    const user = userEvent.setup();
    const pending = { ...meExample, consent: { ...meExample.consent, required: true } };
    signedInAs(pending);
    accepting(() => HttpResponse.json({ data: meExample }));
    const { router } = await renderRoute('/wallet?tab=history');
    expect(router.state.location.pathname).toBe('/start');
    signedInAs(meExample);
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/wallet'));
    expect(router.state.location.search).toBe('?tab=history');
  });

  test.each([
    '//evil.example/x',
    '/\\evil.example',
    'https://evil.example/',
    '/\t/evil.example',
    '/\n/evil.example',
    '/\u0000/evil.example',
    '/wallet\u007F',
  ])('a return address of %j that could leave the app is ignored', async (from) => {
    const user = userEvent.setup();
    signedInAs({ ...meExample, consent: { ...meExample.consent, required: true } });
    accepting(() => HttpResponse.json({ data: meExample }));
    const { router } = await renderRoute({ pathname: '/start', state: { from } });
    signedInAs(meExample);
    await user.click(screen.getByRole('button', { name: 'I agree and continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  test('a CONSENT_REQUIRED refusal from any write opens Before you start', async () => {
    const { router } = await renderRoute('/wallet');
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json({ data: newUserExample })),
      http.patch(apiUrl('/me'), () => HttpResponse.json(errors.consentRequired, { status: 403 })),
    );
    await act(async () => {
      await api('/me', { method: 'PATCH', body: {} }).catch(() => undefined);
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/start'));
  });
});

describe('First run', () => {
  test('lists what is done and what is left, with set up and look around', async () => {
    const user = userEvent.setup();
    signedInAs({ ...consentedNewUser, missing: ['photo', 'barangay', 'bio'], display_name: 'Lea' });
    const { router } = await renderRoute('/first-run');
    expect(screen.getByRole('heading', { level: 1, name: 'You are signed in' })).toBeVisible();
    const list = screen.getByRole('list', { name: 'Your profile' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Phone verified, done',
      'Your name, done',
      'Profile photo, to do',
      'Barangay, to do',
      'Short bio, to do',
    ]);
    expect(screen.getByRole('link', { name: 'Set up my profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(screen.queryByTestId('tab-bar')).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Look around first' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('Browse setup card', () => {
  test('a tier 0 account sees how far its profile is, and × hides it for this visit', async () => {
    const user = userEvent.setup();
    signedInAs(consentedNewUser);
    const { router } = await renderRoute('/');
    const card = screen.getByRole('region', { name: 'Finish your profile' });
    expect(card).toHaveTextContent('To post and apply · 1 of 5 done');
    expect(within(card).getByRole('link', { name: 'Continue' })).toHaveAttribute(
      'href',
      '/profile',
    );
    await user.click(within(card).getByRole('button', { name: 'Hide for now' }));
    expect(screen.queryByRole('region', { name: 'Finish your profile' })).toBeNull();
    await act(() => router.navigate('/wallet'));
    await act(() => router.navigate('/'));
    expect(screen.queryByRole('region', { name: 'Finish your profile' })).toBeNull();
  });

  test('the hidden card comes back after signing out and in again', async () => {
    const user = userEvent.setup();
    signedInAs(consentedNewUser);
    server.use(http.delete(apiUrl('/auth/token'), () => new HttpResponse(null, { status: 204 })));
    const first = await renderRoute('/');
    await user.click(screen.getByRole('button', { name: 'Hide for now' }));
    await act(() => signOut(first.client));
    first.unmount();
    await renderRoute('/');
    expect(screen.getByRole('region', { name: 'Finish your profile' })).toBeVisible();
  });

  test('a tier 1 account sees no card', async () => {
    await renderRoute('/');
    expect(screen.queryByRole('region', { name: 'Finish your profile' })).toBeNull();
  });
});
