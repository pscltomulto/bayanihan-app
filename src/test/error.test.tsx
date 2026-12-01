import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderRoute } from './renderRoute';

function Broken(): never {
  throw new Error('render failed');
}

describe('a screen that fails to render', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('shows an error screen inside the shell', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderRoute('/broken', [
      { path: 'broken', element: <Broken />, handle: { title: 'Broken' } },
    ]);

    const main = screen.getByRole('main');
    expect(
      within(main).getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: 'Back to Browse' })).toHaveAttribute('href', '/');
    expect(screen.getByTestId('tab-bar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Something went wrong · Bayanihan'));
  });

  test('moves focus to the error heading when navigation lands on a failing screen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { router } = await renderRoute('/', [
      { path: 'broken', element: <Broken />, handle: { title: 'Broken' } },
    ]);

    await act(() => router.navigate('/broken'));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Something went wrong' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  test('recovers when the person moves to another section, with focus on its heading', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    await renderRoute('/broken', [
      { path: 'broken', element: <Broken />, handle: { title: 'Broken' } },
    ]);

    await user.click(within(screen.getByTestId('tab-bar')).getByRole('link', { name: 'Wallet' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Wallet' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });
});
