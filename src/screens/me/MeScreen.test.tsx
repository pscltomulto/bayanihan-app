import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import { delay } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { createQueryClient } from '@/auth/queryClient';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import {
  consentedNewUser,
  meExample,
  verificationPending,
  verificationRejected,
} from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { freshRoutes, renderRoute } from '@/test/renderRoute';

function as(user: Partial<Me>, verification: unknown = null) {
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ data: { ...meExample, language: 'en', ...user } }),
    ),
    http.get(apiUrl('/me/verification'), () => HttpResponse.json({ data: verification })),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

// The welcome-back sheet has its own tests; here it has already been seen.
function sheetsSeen() {
  localStorage.setItem(`bayanihan.sheet.${meExample.ulid}.reverify_required`, '1');
  localStorage.setItem(`bayanihan.sheet.${meExample.ulid}.dormant_review`, '1');
}

const tier1: Partial<Me> = {
  tier: 1,
  verification: null,
  reverify_required: false,
  post_blocked_reason: null,
};

describe('Me', () => {
  test('has no skeleton of its own: the account loads at start-up, so the boot state shows until it arrives', async () => {
    server.use(
      http.get(apiUrl('/me'), async () => {
        await delay(300);
        return HttpResponse.json({ data: { ...meExample, language: 'en' } });
      }),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={createMemoryRouter(freshRoutes(), { initialEntries: ['/me'] })} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Opening Bayanihan…');
    expect(await screen.findByText('Maria Santos')).toBeVisible();
  });

  test('tier 0: finish your profile, with its progress and the tiers link', async () => {
    as({ ...consentedNewUser, language: 'en', phone: '+639175550123' });
    await renderRoute('/me');
    expect(screen.getByText('Your profile')).toBeVisible();
    expect(screen.getByText('0917 555 0123')).toBeVisible();
    expect(screen.getByText('Tier 0 · Phone verified')).toBeVisible();
    expect(screen.queryByText(/Standing \d+ ·/)).toBeNull();
    expect(screen.getByText('Only you see your tier and standing')).toBeVisible();
    const finish = screen.getByRole('region', { name: 'Finish your profile' });
    expect(within(finish).getByText('1 of 5 done')).toBeVisible();
    expect(within(finish).getByRole('link', { name: 'Continue' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(within(finish).getByRole('link', { name: 'What tiers mean' })).toHaveAttribute(
      'href',
      '/tiers',
    );
  });

  test('tier 1: name, barangay, member since, standing and the next step', async () => {
    as(tier1);
    await renderRoute('/me');
    expect(screen.getByText('Maria Santos')).toBeVisible();
    expect(screen.getByText('Poblacion 1 · member since Oct 2026')).toBeVisible();
    expect(screen.getByText('Tier 1 · Profile complete')).toBeVisible();
    expect(screen.getByText('Standing 100 · Good')).toBeVisible();
    const next = screen.getByRole('region', { name: 'Next: verify your ID' });
    expect(within(next).getByRole('link', { name: 'Verify my ID' })).toHaveAttribute(
      'href',
      '/verify',
    );
  });

  test.each([
    [70, 'Standing 70 · Fair'],
    [40, 'Standing 40 · Low'],
  ])('standing %i reads %s', async (standing, text) => {
    as({ ...tier1, stats: { ...meExample.stats, standing } });
    await renderRoute('/me');
    expect(screen.getByText(text)).toBeVisible();
  });

  test('ID check pending: when it was sent', async () => {
    as({ ...tier1, verification: { status: 'pending' } }, verificationPending);
    await renderRoute('/me');
    const check = screen.getByRole('region', { name: 'ID check' });
    expect(within(check).getByText('Waiting for review')).toBeVisible();
    expect(
      await within(check).findByText(
        'Sent 23 Oct, 1:12 PM. Usually reviewed within 24 hours. We will notify you.',
      ),
    ).toBeVisible();
  });

  test('ID check rejected: the reason, a new try and the details', async () => {
    as({ ...tier1, verification: { status: 'rejected' } }, verificationRejected);
    await renderRoute('/me');
    const check = screen.getByRole('region', { name: 'ID check' });
    expect(within(check).getByText('Not approved')).toBeVisible();
    expect(
      await within(check).findByText('The photos were not clear enough to read.'),
    ).toBeVisible();
    expect(within(check).getByRole('link', { name: 'Send new photos' })).toHaveAttribute(
      'href',
      '/verify',
    );
    expect(within(check).getByRole('link', { name: 'Details' })).toHaveAttribute(
      'href',
      '/verify/status',
    );
  });

  test('tier 2: approved', async () => {
    as({
      tier: 2,
      verification: { status: 'approved' },
      reverify_required: false,
      post_blocked_reason: null,
    });
    await renderRoute('/me');
    expect(screen.getByText('Tier 2 · ID verified')).toBeVisible();
    const check = screen.getByRole('region', { name: 'ID check' });
    expect(within(check).getByText('Approved')).toBeVisible();
  });

  test('re-verification needed', async () => {
    sheetsSeen();
    as({
      tier: 2,
      verification: { status: 'approved' },
      reverify_required: true,
      can_post: false,
      post_blocked_reason: 'reverify_required',
    });
    await renderRoute('/me');
    const card = screen.getByRole('region', { name: 'Verify your ID again' });
    expect(within(card).getByText('Needed')).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Verify my ID' })).toHaveAttribute(
      'href',
      '/verify',
    );
  });

  test('account review', async () => {
    sheetsSeen();
    as({
      tier: 2,
      verification: { status: 'approved' },
      can_post: false,
      post_blocked_reason: 'dormant_review',
    });
    await renderRoute('/me');
    const card = screen.getByRole('region', { name: 'Account review' });
    expect(within(card).getByText('In progress')).toBeVisible();
  });

  test('offline: shows the profile from this visit and when it was loaded', async () => {
    as(tier1);
    await renderRoute('/me');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      /You are offline\. Showing your profile from \d{1,2}:\d{2} (AM|PM)\./,
    );
    expect(screen.getByText('Maria Santos')).toBeVisible();
  });
});

describe('What tiers mean', () => {
  test.each([
    [0, 'Phone verified', 'Finish my profile', '/profile'],
    [1, 'Profile complete', 'Verify my ID', '/verify'],
  ])(
    'at tier %i, "You are here" is on %s and the next step is offered',
    async (tier, here, action, href) => {
      as({ ...tier1, tier: tier as Me['tier'] });
      await renderRoute('/tiers');
      expect(screen.getByRole('heading', { level: 1, name: 'What tiers mean' })).toBeVisible();
      const current = screen.getByText('You are here').closest('li')!;
      expect(current).toHaveTextContent(here);
      expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', href);
      expect(screen.getByText(/Others never see your tier/)).toBeVisible();
    },
  );

  test('at tier 2 there is nothing left to do', async () => {
    as({ tier: 2, verification: { status: 'approved' } });
    await renderRoute('/tiers');
    expect(screen.getByText('You have every tier. Thank you for verifying.')).toBeVisible();
    expect(screen.getByText('Post up to 5,000 pts · ₱5,000 a task')).toBeVisible();
  });
});

describe('Tier and standing', () => {
  const label = /Tier \d ·|Standing \d+ ·|You are here/;

  test('appear on Me and the tiers explainer', async () => {
    as(tier1);
    const me = await renderRoute('/me');
    expect(screen.getByText(/Tier 1 · Profile complete/)).toBeVisible();
    expect(screen.getByText(/Standing \d+ ·/)).toBeVisible();
    me.unmount();
    await renderRoute('/tiers');
    expect(screen.getByText('You are here')).toBeVisible();
  });

  test.each([
    ['/', 'heading', 'Tasks near you'],
    ['/my-tasks', 'heading', 'My tasks'],
    ['/post', 'heading', 'Post a task · step 1 of 3'],
    ['/wallet', 'heading', 'Wallet'],
    ['/notifications', 'heading', 'Notifications'],
    ['/profile', 'button', 'Save profile'],
    ['/verify', 'button', 'Take ID photo'],
    ['/verify/status', 'heading', 'No ID check yet'],
    ['/first-run', 'heading', 'You are signed in'],
  ] as const)('do not appear on %s', async (path, role, name) => {
    as(tier1);
    const { router } = await renderRoute(path);
    expect(await screen.findByRole(role, { name })).toBeVisible();
    expect(router.state.location.pathname).toBe(path);
    expect(document.body.textContent).not.toMatch(label);
  });
});
