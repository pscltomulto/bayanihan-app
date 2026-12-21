import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import {
  ana,
  anaNotices,
  ben,
  benNotices,
  gutterTask,
  notice,
  noticeHandlers,
} from '@/test/msw/me';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

function as(user: Me) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })));
}

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
}

beforeEach(() => {
  // Fri 27 Nov 2026, 9:41 AM in Dumaguete.
  vi.useFakeTimers({ now: new Date('2026-11-27T01:41:00Z'), toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

function bell() {
  return screen.getByRole('link', { name: /^Notifications(, \d+ unread)?$/ });
}

describe('the bell', () => {
  test('shows the unread count from per_page=1, and nothing when none is unread', async () => {
    as(ben);
    const { handlers } = noticeHandlers(benNotices);
    server.use(...handlers);
    const view = await renderRoute('/');
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 2 unread'));
    expect(within(bell()).getByText('2')).toBeVisible();
    view.unmount();

    server.use(...noticeHandlers([]).handlers);
    await renderRoute('/');
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications'));
    expect(within(bell()).queryByText(/\d/)).toBeNull();
  });

  test('above nine reads 9+', async () => {
    as(ben);
    const many = Array.from({ length: 14 }, (_, i) =>
      notice('new_message', {
        id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        read_at: null,
      }),
    );
    server.use(...noticeHandlers(many).handlers);
    await renderRoute('/me');
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 14 unread'));
    expect(within(bell()).getByText('9+')).toBeVisible();
  });

  test('asks with per_page=1, again on focus, and keeps the last count offline', async () => {
    as(ben);
    const asked: string[] = [];
    const { handlers } = noticeHandlers(benNotices);
    server.use(
      http.get(apiUrl('/me/notifications'), ({ request }) => {
        asked.push(new URL(request.url).search);
      }),
      ...handlers,
    );
    await renderRoute('/wallet');
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 2 unread'));
    expect(asked[0]).toBe('?per_page=1');
    const before = asked.length;
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    goOffline();
    expect(bell()).toHaveAccessibleName('Notifications, 2 unread');
  });
});

describe('the list', () => {
  test('Ben, All: by day, unread first in bold with a dot and “Unread.” for screen readers', async () => {
    as(ben);
    server.use(...noticeHandlers(benNotices).handlers);
    await renderRoute('/notifications');
    const today = await screen.findByRole('region', { name: 'Today · Fri 27 Nov' });
    const rows = within(today).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/^Unread\. Rate Ana R\./);
    expect(rows[0]).toHaveTextContent('8:15 AM');
    expect(rows[1]).toHaveTextContent(/^Unread\. New sign-in/);
    const yesterday = screen.getByRole('region', { name: 'Yesterday · Thu 26 Nov' });
    expect(within(yesterday).getAllByRole('listitem')[0]).toHaveTextContent(
      /^Cash-out sent₱985 is on its way to GCash •••• 4567\./,
    );
    expect(screen.getByRole('region', { name: 'Sun 22 Nov' })).toHaveTextContent(
      'Standing lowered',
    );
    expect(screen.getByRole('radio', { name: 'Unread · 2' })).toBeVisible();
    expect(screen.getByText('That’s everything from the last 90 days.')).toBeVisible();
  });

  test('Unread shows only unread notices', async () => {
    as(ben);
    server.use(...noticeHandlers(benNotices).handlers);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await screen.findByRole('region', { name: 'Today · Fri 27 Nov' });
    await user.click(screen.getByRole('radio', { name: 'Unread · 2' }));
    await waitFor(() => expect(screen.queryByText('Cash-out sent')).toBeNull());
    expect(screen.getAllByText(/^Unread\.$/)).toHaveLength(2);
  });

  test('opening one marks it read and goes where it points; back, the count is one less', async () => {
    as(ben);
    const { handlers, reads } = noticeHandlers(benNotices);
    server.use(...handlers);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { router } = await renderRoute('/notifications');
    await user.click(await screen.findByRole('link', { name: /Rate Ana R\./ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${gutterTask}`));
    await waitFor(() => expect(reads).toEqual([{ ids: [benNotices[0]!.id] }]));
    act(() => void router.navigate(-1));
    expect(await screen.findByRole('radio', { name: 'Unread · 1' })).toBeVisible();
    expect(screen.getByRole('link', { name: /Rate Ana R\./ })).not.toHaveTextContent('Unread.');
  });

  test('Mark all read sends one request without ids; nothing is unread after', async () => {
    as(ben);
    const { handlers, reads } = noticeHandlers(benNotices);
    server.use(...handlers);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Mark all read' }));
    expect(await screen.findByRole('radio', { name: 'Unread · 0' })).toBeVisible();
    expect(reads).toEqual([{}]);
    expect(screen.queryByText(/^Unread\.$/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
  });

  test('Ana sees her poster notices, each pointing at her task', async () => {
    as(ana);
    server.use(...noticeHandlers(anaNotices).handlers);
    await renderRoute('/notifications');
    expect(await screen.findByRole('link', { name: /Work reported done/ })).toHaveAttribute(
      'href',
      `/tasks/${gutterTask}`,
    );
    expect(screen.getByRole('link', { name: /New message from Ben S\./ })).toHaveAttribute(
      'href',
      `/tasks/${gutterTask}/chat`,
    );
    expect(screen.getByRole('link', { name: /Points added/ })).toHaveAttribute('href', '/wallet');
  });

  test('an unknown kind shows its text with no link', async () => {
    as(ben);
    server.use(...noticeHandlers([notice('something_new', { read_at: null })]).handlers);
    await renderRoute('/notifications');
    expect(await screen.findByText('Something new')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Something new/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Something new/ })).toBeNull();
  });

  test('loading shows a placeholder list', async () => {
    as(ben);
    server.use(
      http.get(apiUrl('/me/notifications'), async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    await renderRoute('/notifications');
    expect(screen.getByRole('status', { name: 'Loading your notices…' })).toBeVisible();
  });

  test('empty: nothing yet, and a way to browse tasks', async () => {
    as(ben);
    server.use(...noticeHandlers([]).handlers);
    await renderRoute('/notifications');
    expect(await screen.findByRole('heading', { name: 'Nothing yet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Browse tasks' })).toHaveAttribute('href', '/');
  });

  test('unread empty: all caught up, and Show all', async () => {
    as(ben);
    server.use(
      ...noticeHandlers(benNotices.map((n) => ({ ...n, read_at: n.created_at }))).handlers,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('radio', { name: 'Unread · 0' }));
    expect(await screen.findByRole('heading', { name: 'All caught up' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Show all' }));
    expect(await screen.findByText('Cash-out sent')).toBeVisible();
  });

  test('error: your notices are safe, and Try again', async () => {
    as(ben);
    let fail = true;
    const { handlers } = noticeHandlers(benNotices);
    server.use(
      http.get(apiUrl('/me/notifications'), ({ request }) =>
        fail && new URL(request.url).searchParams.get('per_page') !== '1'
          ? HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 500 })
          : undefined,
      ),
      ...handlers,
    );
    vi.useRealTimers();
    const user = userEvent.setup();
    await renderRoute('/notifications');
    expect(
      await screen.findByRole('heading', { name: 'Couldn’t load your notices' }, { timeout: 8000 }),
    ).toBeVisible();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Cash-out sent')).toBeVisible();
  });

  test('offline: the notices from this visit with their time; marking read waits', async () => {
    as(ben);
    server.use(...noticeHandlers(benNotices).handlers);
    await renderRoute('/notifications');
    await screen.findByText('Cash-out sent');
    goOffline();
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      /Showing notices from \d{1,2}:\d{2} (AM|PM)\. Marking read waits for a connection\./,
    );
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled();
  });

  test('next page failed: the first page stays and Try again loads it', async () => {
    as(ben);
    let fail = true;
    const { handlers } = noticeHandlers(benNotices, { perPage: 2 });
    server.use(
      http.get(apiUrl('/me/notifications'), ({ request }) =>
        fail && new URL(request.url).searchParams.has('cursor')
          ? HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 500 })
          : undefined,
      ),
      ...handlers,
    );
    vi.useRealTimers();
    const user = userEvent.setup();
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(
      await screen.findByText('Couldn’t load older notices.', {}, { timeout: 8000 }),
    ).toBeVisible();
    expect(screen.getByText('Rate Ana R.')).toBeVisible();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Cash-out sent')).toBeVisible();
  });

  test('a 422 cursor reloads the list from the top once and says so', async () => {
    as(ben);
    const { handlers } = noticeHandlers(benNotices, { perPage: 2 });
    let refused = 0;
    server.use(
      http.get(apiUrl('/me/notifications'), ({ request }) => {
        if (!new URL(request.url).searchParams.has('cursor') || refused > 0) return undefined;
        refused += 1;
        return HttpResponse.json(
          {
            message: 'The cursor is not valid for this list.',
            code: 'VALIDATION_FAILED',
            errors: { cursor: ['The cursor is not valid for this list.'] },
          },
          { status: 422 },
        );
      }),
      ...handlers,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(
      await screen.findByText(
        'Your notices changed while you were away. We reloaded them from the top.',
      ),
    ).toBeVisible();
    expect(screen.getByText('Rate Ana R.')).toBeVisible();
    expect(refused).toBe(1);
  });

  test('429 on the next page counts down before Load more works again', async () => {
    as(ben);
    const { handlers } = noticeHandlers(benNotices, { perPage: 2 });
    server.use(
      http.get(apiUrl('/me/notifications'), ({ request }) =>
        new URL(request.url).searchParams.has('cursor')
          ? HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 38 } }, { status: 429 })
          : undefined,
      ),
      ...handlers,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    const note = await screen.findByText(/Too many tries\. More in/);
    expect(note.closest('p')).toHaveTextContent(/More in 0:3\d/);
    expect(screen.getByRole('button', { name: /Load more/ })).toBeDisabled();
  });
});

describe('notice sheets', () => {
  test('new_sign_in opens a sheet; Sign out everywhere asks first, then revokes every session', async () => {
    as(ben);
    const { handlers } = noticeHandlers(benNotices);
    let revoked = 0;
    server.use(
      ...handlers,
      http.post(apiUrl('/auth/tokens/revoke-all'), () => {
        revoked += 1;
        server.use(
          http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { router } = await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: /New sign-in/ }));
    const sheet = screen.getByRole('dialog', { name: 'New sign-in' });
    expect(sheet).toHaveTextContent('Fri 27 Nov, 7:02 AM');
    expect(sheet).toHaveTextContent('Device: "Redmi Note 12"');
    expect(sheet).toHaveTextContent('If this was you, there’s nothing to do.');
    await user.click(within(sheet).getByRole('button', { name: 'Sign out everywhere' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Sign out everywhere?' });
    await user.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
    expect(revoked).toBe(1);
    expect(await screen.findByText('You were signed out on every phone')).toBeVisible();
  });

  test('new_sign_in: It was me closes the sheet and marks it read', async () => {
    as(ben);
    const { handlers, reads } = noticeHandlers(benNotices);
    server.use(...handlers);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: /New sign-in/ }));
    await user.click(screen.getByRole('button', { name: 'It was me' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(reads).toEqual([{ ids: [benNotices[1]!.id] }]));
  });

  test('account_warning opens the full staff note, from the Bayanihan team, with OK', async () => {
    as(ben);
    server.use(...noticeHandlers([notice('account_warning', { read_at: null })]).handlers);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute('/notifications');
    await user.click(await screen.findByRole('button', { name: /A note from our team/ }));
    const sheet = screen.getByRole('dialog', { name: 'A note from our team' });
    expect(sheet).toHaveTextContent('Bayanihan team');
    expect(sheet).toHaveTextContent('Please keep chat about the task.');
    expect(within(sheet).getByRole('link', { name: 'Help and safety' })).toHaveAttribute(
      'href',
      '/me/help',
    );
    await user.click(within(sheet).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
