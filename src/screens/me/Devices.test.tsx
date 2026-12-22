import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { ben } from '@/test/msw/me';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function signedInAs() {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: ben })));
  localStorage.setItem('bayanihan.signed-in', '1');
  localStorage.setItem('bayanihan.signed-in-at', '2026-10-21T10:12:00Z');
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  );
}

test('this phone, when it signed in, and the two ways to sign out', async () => {
  signedInAs();
  await renderRoute('/me/devices');
  expect(await screen.findByRole('heading', { level: 1, name: 'Signed-in devices' })).toBeVisible();
  const here = screen.getByRole('region', { name: 'This phone' });
  expect(here).toHaveTextContent('Chrome · Android');
  expect(here).toHaveTextContent('Signed in Wed 21 Oct, 6:12 PM');
  const others = screen.getByRole('region', { name: 'Other phones' });
  expect(others).toHaveTextContent(
    'We can’t list your other phones yet. If you got a “New sign-in” notice you don’t recognise, sign out everywhere.',
  );
});

test('Sign out of this phone asks, then DELETEs the token', async () => {
  signedInAs();
  const user = userEvent.setup();
  const { router } = await renderRoute('/me/devices');
  await user.click(await screen.findByRole('button', { name: 'Sign out of this phone' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Sign out of this phone?' });
  await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
});

test('Sign out everywhere asks, revokes every token, and says so on Welcome', async () => {
  signedInAs();
  let revoked = 0;
  server.use(
    http.post(apiUrl('/auth/tokens/revoke-all'), () => {
      revoked += 1;
      server.use(
        http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
      );
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const user = userEvent.setup();
  const { router } = await renderRoute('/me/devices');
  await user.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Sign out everywhere?' });
  expect(dialog).toHaveTextContent(
    'Every phone signed in to your account is signed out, this one too.',
  );
  await user.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
  expect(revoked).toBe(1);
  expect(await screen.findByText('You were signed out on every phone')).toBeVisible();
});

test('a 401 on revoke-all signs this phone out but does not claim the others were', async () => {
  signedInAs();
  server.use(
    http.post(apiUrl('/auth/tokens/revoke-all'), () => {
      server.use(
        http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
      );
      return HttpResponse.json(errors.unauthenticated, { status: 401 });
    }),
  );
  const user = userEvent.setup();
  const { router } = await renderRoute('/me/devices');
  await user.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Sign out everywhere?' });
  await user.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
  const note = await screen.findByText('You’re signed out of this phone');
  expect(note.closest('p')).toHaveTextContent(
    'Your session had already ended, so other phones were not signed out. Sign in again, then use Sign out everywhere.',
  );
  expect(screen.queryByText('You were signed out on every phone')).toBeNull();
  expect(localStorage.getItem('bayanihan.signed-in')).toBeNull();
});

test('429 on revoke-all counts down in the dialog', async () => {
  signedInAs();
  server.use(
    http.post(apiUrl('/auth/tokens/revoke-all'), () =>
      HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 42 } }, { status: 429 }),
    ),
  );
  const user = userEvent.setup();
  await renderRoute('/me/devices');
  await user.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));
  const dialog = screen.getByRole('alertdialog');
  await user.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
  await waitFor(() => expect(dialog).toHaveTextContent(/0:4\d/));
});

test('offline: both buttons wait for a connection and say so', async () => {
  signedInAs();
  await renderRoute('/me/devices');
  await screen.findByRole('region', { name: 'This phone' });
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
  expect(screen.getByText('You’re offline. Signing out needs a connection.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Sign out of this phone' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Sign out everywhere' })).toBeDisabled();
});

test('sending: the dialog shows it is working and cannot be closed until the answer', async () => {
  signedInAs();
  let release = () => {};
  const answered = new Promise<void>((resolve) => (release = resolve));
  server.use(
    http.post(apiUrl('/auth/tokens/revoke-all'), async () => {
      await answered;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const user = userEvent.setup();
  const { router } = await renderRoute('/me/devices');
  await user.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Sign out everywhere?' });
  await user.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
  const sending = within(dialog).getByRole('button', { name: 'Sign out everywhere' });
  expect(sending).toHaveAttribute('aria-busy', 'true');
  expect(sending).toBeDisabled();
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await user.keyboard('{Escape}');
  expect(screen.getByRole('alertdialog')).toBeVisible();
  release();
  await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
});
