import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { PwaRoot } from './PwaRoot';

const updateServiceWorker = vi.fn(() => Promise.resolve());

function needRefresh(value: boolean) {
  vi.mocked(useRegisterSW).mockReturnValue({
    needRefresh: [value, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker,
  });
}

describe('the update prompt', () => {
  afterEach(() => {
    vi.mocked(useRegisterSW).mockReset();
    updateServiceWorker.mockClear();
    vi.useRealTimers();
  });

  test('is not shown while there is no new version', () => {
    needRefresh(false);
    render(<PwaRoot />);
    expect(screen.queryByText('A new version is ready')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
  });

  test('says a new version is ready, in a live region, with a Reload button', () => {
    needRefresh(true);
    render(<PwaRoot />);
    expect(screen.getByRole('status')).toHaveTextContent('A new version is ready');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  test('Reload hands over to the new version once', async () => {
    const user = userEvent.setup();
    needRefresh(true);
    render(<PwaRoot />);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true);
  });

  test('never reloads by itself and does not go away on a timer', () => {
    vi.useFakeTimers();
    needRefresh(true);
    render(<PwaRoot />);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(updateServiceWorker).not.toHaveBeenCalled();
    expect(screen.getByText('A new version is ready')).toBeInTheDocument();
  });

  test('does not take focus', () => {
    needRefresh(true);
    render(<PwaRoot />);
    expect(document.body).toHaveFocus();
  });
});
