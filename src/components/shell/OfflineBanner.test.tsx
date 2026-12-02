import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { rememberSignedIn } from '@/auth/keep';
import { renderRoute } from '@/test/renderRoute';
import { OfflineBanner } from './OfflineBanner';

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
}

function goOffline() {
  setOnline(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
}

function goOnline() {
  setOnline(true);
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
}

function Broken(): never {
  throw new Error('render failed');
}

const copy = 'You are offline. Anything that needs a connection will say so.';

describe('OfflineBanner', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('shows nothing while online, inside an empty live region', () => {
    setOnline(true);
    render(<OfflineBanner />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('appears when the connection drops and goes when it returns', () => {
    setOnline(true);
    render(<OfflineBanner />);

    goOffline();
    expect(screen.getByRole('status')).toHaveTextContent(copy);

    goOnline();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('is shown from the start when the app opens offline', () => {
    setOnline(false);
    render(<OfflineBanner />);
    expect(screen.getByRole('status')).toHaveTextContent(copy);
  });

  test('leads with "You are offline." in bold', () => {
    setOnline(false);
    render(<OfflineBanner />);
    const bold = within(screen.getByRole('status')).getByText('You are offline.');
    expect(bold.tagName).toBe('STRONG');
  });

  test('sits right under the screen title', async () => {
    rememberSignedIn();
    setOnline(false);
    await renderRoute('/wallet');
    const heading = screen.getByRole('heading', { level: 1, name: 'Wallet' });
    expect(heading.nextElementSibling).toBe(within(screen.getByRole('main')).getByRole('status'));
  });

  test('also shows on the error screen', async () => {
    rememberSignedIn();
    setOnline(false);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderRoute('/broken', [
      { path: 'broken', element: <Broken />, handle: { title: 'Broken' } },
    ]);
    const heading = screen.getByRole('heading', { level: 1, name: 'Something went wrong' });
    const status = within(screen.getByRole('main')).getByRole('status');
    expect(heading.nextElementSibling).toBe(status);
    expect(status).toHaveTextContent(copy);
  });
});
