import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { consentedNewUser, meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

function as(user: Partial<Me>, verification?: () => Response | Promise<Response>) {
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ data: { ...meExample, language: 'en', ...user } }),
    ),
    ...(verification ? [http.get(apiUrl('/me/verification'), verification)] : []),
  );
}

const check = (data: object | null) => () => HttpResponse.json({ data });
const rejected = (reason: string) =>
  check({
    status: 'rejected',
    submitted_at: '2026-11-25T01:12:00Z',
    reject_reason: reason,
    reviewed_at: '2026-11-26T02:00:00Z',
  });

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ID check detail', () => {
  test('loading shows a placeholder', async () => {
    as({}, async () => {
      await delay(200);
      return HttpResponse.json({ data: null });
    });
    await renderRoute('/verify/status');
    expect(screen.getByTestId('check-skeleton')).toBeInTheDocument();
  });

  test('pending says when it was sent', async () => {
    as(
      {},
      check({
        status: 'pending',
        submitted_at: '2026-11-25T01:12:00Z',
        reject_reason: null,
        reviewed_at: null,
      }),
    );
    await renderRoute('/verify/status');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Waiting for review' }),
    ).toBeVisible();
    expect(
      screen.getByText(/^Sent 25 Nov, 9:12 AM\. Our team usually checks IDs within 24 hours\./),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to browsing' })).toHaveAttribute('href', '/');
  });

  test('approved says when', async () => {
    as(
      { tier: 2 },
      check({
        status: 'approved',
        submitted_at: '2026-11-25T01:12:00Z',
        reject_reason: null,
        reviewed_at: '2026-11-26T02:00:00Z',
      }),
    );
    await renderRoute('/verify/status');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'You are ID verified' }),
    ).toBeVisible();
    expect(screen.getByText(/^Approved 26 Nov\./)).toBeVisible();
  });

  test.each([
    ['blurry', 'The photos were not clear enough to read.', 'Send new photos', '/verify'],
    [
      'name_mismatch',
      'The name on the ID does not match your profile.',
      'Fix my name',
      '/profile?field=display_name',
    ],
    ['expired', 'The ID has expired.', 'Send a different ID', '/verify'],
    ['other', 'Your ID check could not be approved.', 'Send new photos', '/verify'],
  ])('rejected as %s: the reason and its own fix', async (reason, text, action, href) => {
    as({ verification: { status: 'rejected' } }, rejected(reason));
    await renderRoute('/verify/status');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Your ID was not approved' }),
    ).toBeVisible();
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', href);
  });

  test('underage: no new try is offered', async () => {
    as({ verification: { status: 'rejected' } }, rejected('underage'));
    await renderRoute('/verify/status');
    expect(await screen.findByText('You must be 18 or older to be ID verified.')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Send|Verify/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Me' })).toHaveAttribute('href', '/me');
  });

  test('never sent', async () => {
    as({ verification: null }, check(null));
    await renderRoute('/verify/status');
    expect(await screen.findByRole('heading', { level: 2, name: 'No ID check yet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Verify my ID' })).toHaveAttribute('href', '/verify');
  });

  test('a failed load offers Try again', async () => {
    let calls = 0;
    as({}, () => {
      calls++;
      return calls <= 3
        ? new HttpResponse('x', { status: 500 })
        : HttpResponse.json({ data: null });
    });
    const user = userEvent.setup();
    await renderRoute('/verify/status');
    expect(
      await screen.findByRole(
        'heading',
        { level: 2, name: 'Could not load your ID check' },
        { timeout: 8000 },
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'No ID check yet' })).toBeVisible();
  });
});

describe('welcome-back sheets', () => {
  test('a tier 2 account stamped for re-verification sees the sheet once', async () => {
    const user = userEvent.setup();
    as({
      tier: 2,
      display_name: 'Lea Mendoza',
      reverify_required: true,
      post_blocked_reason: 'reverify_required',
    });
    const first = await renderRoute('/');
    const sheet = await screen.findByRole('dialog', { name: 'Welcome back, Lea' });
    expect(within(sheet).getByRole('link', { name: 'Verify my ID' })).toHaveAttribute(
      'href',
      '/verify',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    first.unmount();
    await renderRoute('/');
    await act(() => delay(100));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('a tier 1 account stamped for re-verification gets no sheet', async () => {
    as({ tier: 1, reverify_required: true, post_blocked_reason: null });
    await renderRoute('/');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('an account under review sees its sheet once, and OK closes it', async () => {
    const user = userEvent.setup();
    as({ tier: 2, post_blocked_reason: 'dormant_review' });
    await renderRoute('/');
    const sheet = await screen.findByRole('dialog', { name: 'Your account is being reviewed' });
    await user.click(within(sheet).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    cleanup();
    await renderRoute('/');
    await act(() => delay(100));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('a reason that ended is forgotten, so the next time it starts the sheet shows again', async () => {
    localStorage.setItem(`bayanihan.sheet.${meExample.ulid}.dormant_review`, '1');
    as({ tier: 2, post_blocked_reason: null });
    const first = await renderRoute('/');
    await waitFor(() =>
      expect(localStorage.getItem(`bayanihan.sheet.${meExample.ulid}.dormant_review`)).toBeNull(),
    );
    first.unmount();
    as({ tier: 2, post_blocked_reason: 'dormant_review' });
    await renderRoute('/');
    expect(
      await screen.findByRole('dialog', { name: 'Your account is being reviewed' }),
    ).toBeVisible();
  });

  test('a reason hidden behind a higher one is kept: review, then consent needed, then review again shows no second sheet', async () => {
    const user = userEvent.setup();
    as({ tier: 2, post_blocked_reason: 'dormant_review' });
    const first = await renderRoute('/');
    const sheet = await screen.findByRole('dialog', { name: 'Your account is being reviewed' });
    await user.click(within(sheet).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    first.unmount();
    as({ tier: 2, post_blocked_reason: 'consent_required' });
    const second = await renderRoute('/me');
    await act(() => delay(100));
    expect(localStorage.getItem(`bayanihan.sheet.${meExample.ulid}.dormant_review`)).toBe('1');
    second.unmount();
    as({ tier: 2, post_blocked_reason: 'dormant_review' });
    await renderRoute('/');
    await act(() => delay(100));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('another account signing in on the same screen gets its own sheet', async () => {
    const user = userEvent.setup();
    as({ tier: 2, post_blocked_reason: 'dormant_review' });
    const { client } = await renderRoute('/');
    const sheet = await screen.findByRole('dialog', { name: 'Your account is being reviewed' });
    await user.click(within(sheet).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    act(() => {
      client.setQueryData(['me'], {
        ...meExample,
        language: 'en',
        ulid: '01JB3X5V8Y2K4M6N8P0Q2R4ZZZ',
        tier: 2,
        post_blocked_reason: 'dormant_review',
      });
    });
    expect(
      await screen.findByRole('dialog', { name: 'Your account is being reviewed' }),
    ).toBeVisible();
  });
});

describe('Post a task when posting is blocked', () => {
  test.each([
    [
      'tier_too_low',
      { ...consentedNewUser, language: 'en' },
      'Finish your profile to post',
      'Complete profile',
      '/profile',
    ],
    [
      'reverify_required',
      {
        tier: 2,
        reverify_required: true,
        can_post: false,
        post_blocked_reason: 'reverify_required',
      },
      'Verify your ID again to post',
      'Verify my ID',
      '/verify',
    ],
    [
      'dormant_review',
      { tier: 2, can_post: false, post_blocked_reason: 'dormant_review' },
      'Your account is being reviewed',
      'Browse tasks',
      '/',
    ],
  ] as const)(
    '%s shows its screen and the way forward',
    async (_reason, user, title, action, href) => {
      localStorage.setItem(`bayanihan.sheet.${meExample.ulid}.reverify_required`, '1');
      localStorage.setItem(`bayanihan.sheet.${meExample.ulid}.dormant_review`, '1');
      as(user);
      await renderRoute('/post');
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeVisible();
      expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', href);
    },
  );

  test('suspended shows the reason; closed says so', async () => {
    as({
      status: 'suspended',
      can_post: false,
      post_blocked_reason: 'suspended',
      suspended_reason: 'Spam.',
    });
    const view = await renderRoute('/post');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Your account is suspended' }),
    ).toBeVisible();
    expect(screen.getByText('Spam.')).toBeVisible();
    view.unmount();
    as({ can_post: false, post_blocked_reason: 'closed' });
    await renderRoute('/post');
    expect(screen.getByRole('heading', { level: 2, name: 'This account is closed' })).toBeVisible();
  });

  test('an account that can post sees the form', async () => {
    as({});
    await renderRoute('/post');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Step 1 of 3 · What' }),
    ).toBeVisible();
  });
});
