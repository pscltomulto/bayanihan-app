import { act, screen, waitFor, within } from '@testing-library/react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from '@/api/client';
import { resetCsrfToken } from '@/api/csrf';
import { emptyDraft, loadDraft, memoryStore, setDraftStore } from '@/post/draft';
import { postingFor, sendTask } from '@/post/sending';
import { errors, meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { nearRemembered, rememberNear } from '@/tasks/feed';
import { keepPhone, rememberSignedIn, wasSignedIn } from './keep';

function signedOut() {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
  );
}

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
}

beforeEach(() => {
  setDraftStore(memoryStore());
  localStorage.clear();
  resetCsrfToken();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('signed out', () => {
  test('any app address goes to Welcome, with no tab bar or rail', async () => {
    signedOut();
    const { router } = await renderRoute('/wallet');
    expect(router.state.location.pathname).toBe('/welcome');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Neighbors helping neighbors in Dumaguete' }),
    ).not.toHaveFocus();
    expect(screen.queryByTestId('tab-bar')).toBeNull();
    expect(screen.queryByTestId('nav-rail')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  test('Welcome shows the update prompt when a new version is ready', async () => {
    signedOut();
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [true, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: vi.fn(() => Promise.resolve()),
    });
    await renderRoute('/welcome');
    expect(screen.getByText('A new version is ready')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    vi.mocked(useRegisterSW).mockReset();
  });

  test('finding no session at start is an answer: no token renewal and no recheck on focus', async () => {
    signedOut();
    const calls: string[] = [];
    server.events.on('request:start', ({ request }) => {
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
    });
    await renderRoute('/welcome');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      window.dispatchEvent(new Event('focus'));
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    server.events.removeAllListeners();
    expect(calls).toEqual(['GET /api/v1/auth/csrf', 'GET /api/v1/me']);
  });

  test('the sign-in screens are open to a guest', async () => {
    signedOut();
    const { router } = await renderRoute('/sign-in');
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(
      screen.getByRole('heading', { level: 1, name: 'What is your mobile number?' }),
    ).toBeInTheDocument();
  });
});

describe('signed in', () => {
  test('opening Welcome goes to Browse', async () => {
    const { router } = await renderRoute('/welcome');
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeInTheDocument();
    expect(wasSignedIn()).toBe(true);
  });

  test('a 401 from any request ends the session: Phone with the notice and the kept number', async () => {
    keepPhone('9175550123');
    const { router } = await renderRoute('/wallet');
    expect(screen.getByRole('heading', { level: 1, name: 'Wallet' })).toBeInTheDocument();

    server.use(
      http.patch(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    await act(async () => {
      await api('/me', { method: 'PATCH', body: {} }).catch(() => undefined);
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toBe('?expired=1');
    const notice = (await screen.findByText('You were signed out.')).closest('[role="status"]');
    expect(notice).toHaveTextContent('You were signed out. Sign in again to continue.');
    expect(screen.getByRole('textbox', { name: 'Mobile number' })).toHaveValue('917 555 0123');
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'What is your mobile number?' }),
      ).toHaveFocus(),
    );
    expect(screen.queryByTestId('tab-bar')).toBeNull();
  });

  test('opened after Sign out everywhere elsewhere: a 401 on the start-up token request opens Phone with the notice', async () => {
    rememberSignedIn();
    server.use(
      http.get(apiUrl('/auth/csrf'), () =>
        HttpResponse.json(errors.unauthenticated, { status: 401 }),
      ),
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    const { router } = await renderRoute('/me');
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toBe('?expired=1');
    expect(await screen.findByText('You were signed out.')).toBeVisible();
  });

  test('a 401 forgets the Near me choice kept on the phone', async () => {
    rememberNear(true);
    await renderRoute('/wallet');
    server.use(
      http.patch(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    await act(async () => {
      await api('/me', { method: 'PATCH', body: {} }).catch(() => undefined);
    });
    await waitFor(() => expect(nearRemembered()).toBe(false));
  });

  test('a 401 forgets a post still on its way, so its late answer writes nothing', async () => {
    await renderRoute('/wallet');
    let release = () => {};
    let arrived = false;
    server.use(
      http.post(apiUrl('/tasks'), async () => {
        arrived = true;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.error();
      }),
    );
    const deadline = `${new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)}T17:00`;
    const work = sendTask(
      { ...emptyDraft(meExample.ulid), title: 'Clean the gutter', deadline },
      'key-1',
    );
    expect(postingFor(meExample.ulid)).toBe(work);
    await waitFor(() => expect(arrived).toBe(true));
    server.use(
      http.patch(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    await act(async () => {
      await api('/me', { method: 'PATCH', body: {} }).catch(() => undefined);
    });
    await waitFor(() => expect(postingFor(meExample.ulid)).toBeUndefined());
    release();
    await work;
    expect(await loadDraft(meExample.ulid)).toBeUndefined();
  });

  test('a device that was signed in and finds its session gone opens the signed-out notice', async () => {
    rememberSignedIn();
    signedOut();
    const { router } = await renderRoute('/');
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(screen.getByText(/You were signed out\./)).toBeInTheDocument();
  });
});

describe('opened offline', () => {
  test('a device that was signed in opens the shell with the offline banner', async () => {
    rememberSignedIn();
    setOnline(false);
    const { router } = await renderRoute('/wallet');
    expect(router.state.location.pathname).toBe('/wallet');
    expect(screen.getByRole('heading', { level: 1, name: 'Wallet' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(
      'You are offline.',
    );
  });

  test('a device that was never signed in opens Welcome, which says signing in needs a connection', async () => {
    setOnline(false);
    const { router } = await renderRoute('/');
    expect(router.state.location.pathname).toBe('/welcome');
    expect(screen.getByText(/Signing in needs a connection\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with phone number' })).toBeDisabled();
  });
});
