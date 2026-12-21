import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderRoute } from './renderRoute';

const tabNames = ['Browse', 'My tasks', 'Post a task', 'Wallet', 'Me'];

function tabBar() {
  return screen.getByTestId('tab-bar');
}

describe('app shell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('the tab bar lists the five sections in order as links', async () => {
    await renderRoute('/');
    const links = within(tabBar()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label') ?? link.textContent)).toEqual(
      tabNames,
    );
    expect(within(tabBar()).queryByRole('tablist')).toBeNull();
  });

  test('the rail lists Post a task first, then the four sections', async () => {
    await renderRoute('/');
    const links = within(screen.getByTestId('nav-rail')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label') ?? link.textContent)).toEqual([
      'Post a task',
      'Browse',
      'My tasks',
      'Wallet',
      'Me',
    ]);
  });

  test('both navs are named Main', async () => {
    await renderRoute('/');
    expect(tabBar()).toHaveAttribute('aria-label', 'Main');
    expect(screen.getByTestId('nav-rail')).toHaveAttribute('aria-label', 'Main');
  });

  test('Post a task has that accessible name and no visible text', async () => {
    await renderRoute('/');
    const post = within(tabBar()).getByRole('link', { name: 'Post a task' });
    expect(post).toHaveAttribute('href', '/post');
    expect(post.textContent).toBe('');
  });

  test('only the current section is marked as the current page', async () => {
    await renderRoute('/wallet');
    for (const link of within(tabBar()).getAllByRole('link')) {
      const isWallet = link.textContent === 'Wallet';
      if (isWallet) expect(link).toHaveAttribute('aria-current', 'page');
      else expect(link).not.toHaveAttribute('aria-current');
    }
  });

  test.each(['/me', '/my-tasks', '/notifications', '/nope'])(
    'Browse, linked to /, is not current on %s',
    async (path) => {
      await renderRoute(path);
      // Notifications is a sub screen since I8: it has the rail but no tab bar.
      const bars = screen.queryByTestId('tab-bar') ? [tabBar()] : [];
      if (path !== '/notifications') expect(bars).toHaveLength(1);
      for (const nav of [...bars, screen.getByTestId('nav-rail')]) {
        expect(within(nav).getByRole('link', { name: 'Browse' })).not.toHaveAttribute(
          'aria-current',
        );
      }
    },
  );

  test('choosing a tab shows its screen, focuses its heading and sets the page title', async () => {
    const user = userEvent.setup();
    await renderRoute('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Tasks near you' })).toBeInTheDocument();

    await user.click(within(tabBar()).getByRole('link', { name: 'My tasks' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'My tasks' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(document.title).toBe('My tasks · Bayanihan');
  });

  test('moving focus to the heading does not scroll, so scroll restoration stands', async () => {
    const user = userEvent.setup();
    await renderRoute('/');
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');

    await user.click(within(tabBar()).getByRole('link', { name: 'Wallet' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Wallet' });
    await waitFor(() => expect(heading).toHaveFocus());
    const headingCalls = focus.mock.contexts.flatMap((context, i) =>
      context === heading ? [focus.mock.calls[i]] : [],
    );
    expect(headingCalls).toEqual([[{ preventScroll: true }]]);
  });

  test('the first screen sets the page title without stealing focus', async () => {
    await renderRoute('/');
    await waitFor(() => expect(document.title).toBe('Tasks near you · Bayanihan'));
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });

  test('the bell is a link named Notifications to the notifications screen', async () => {
    const user = userEvent.setup();
    await renderRoute('/');
    const bell = screen.getByRole('link', { name: 'Notifications' });
    expect(bell).toHaveAttribute('href', '/notifications');
    await user.click(bell);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Notifications' }),
    ).toBeInTheDocument();
  });

  test('an unknown address shows Not found with a link back to Browse', async () => {
    await renderRoute('/nope');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Browse' })).toHaveAttribute('href', '/');
  });

  test('a skip link targets the main landmark', async () => {
    await renderRoute('/');
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveAttribute('href', '#main');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main');
    expect(main).toHaveAttribute('tabindex', '-1');
  });

  test('the skip link moves focus to main without changing the address', async () => {
    const user = userEvent.setup();
    await renderRoute('/');
    const before = window.location.href;
    await user.click(screen.getByRole('link', { name: 'Skip to main content' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.href).toBe(before);
  });

  test('the skip link comes first in the page', async () => {
    await renderRoute('/');
    const first = document.body.querySelector('a, button');
    expect(first).toHaveTextContent('Skip to main content');
  });

  test('/notifications is the real screen now, with the notices', async () => {
    await renderRoute('/notifications');
    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Nothing yet' })).toBeInTheDocument();
    expect(screen.queryByText('This screen is being built.')).not.toBeInTheDocument();
  });

  test('/wallet is the real screen now, with the balance', async () => {
    await renderRoute('/wallet');
    expect(screen.getByRole('heading', { level: 1, name: 'Wallet' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Available' })).toBeInTheDocument();
    expect(screen.queryByText('This screen is being built.')).not.toBeInTheDocument();
  });

  test('/my-tasks is the real screen now, with its Posted and Applied tabs', async () => {
    await renderRoute('/my-tasks');
    expect(screen.getByRole('heading', { level: 1, name: 'My tasks' })).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: 'Posted' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Applied' })).toBeInTheDocument();
    expect(screen.queryByText('This screen is being built.')).not.toBeInTheDocument();
  });
});
