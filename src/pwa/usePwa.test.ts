import { act, renderHook } from '@testing-library/react';
import { useRegisterSW, type RegisterSWOptions } from 'virtual:pwa-register/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { usePwa } from './usePwa';

const minute = 60 * 1000;

describe('usePwa', () => {
  let options: RegisterSWOptions | undefined;
  const updateServiceWorker = vi.fn(() => Promise.resolve());

  beforeEach(() => {
    vi.useFakeTimers();
    options = undefined;
    vi.mocked(useRegisterSW).mockImplementation((given) => {
      options = given;
      return {
        needRefresh: [false, vi.fn()],
        offlineReady: [false, vi.fn()],
        updateServiceWorker,
      };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(useRegisterSW).mockReset();
    updateServiceWorker.mockClear();
  });

  function registered() {
    const registration = { update: vi.fn(() => Promise.resolve()) };
    act(() => {
      options?.onRegisteredSW?.('/sw.js', registration as unknown as ServiceWorkerRegistration);
    });
    return registration;
  }

  test('looks for a new version after 60 minutes, not before', () => {
    renderHook(() => usePwa());
    const registration = registered();

    vi.advanceTimersByTime(59 * minute);
    expect(registration.update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(minute);
    expect(registration.update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * minute);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  test('stops looking once unmounted', () => {
    const { unmount } = renderHook(() => usePwa());
    const registration = registered();

    unmount();
    vi.advanceTimersByTime(180 * minute);
    expect(registration.update).not.toHaveBeenCalled();
  });

  test('a failed check, as when offline, is swallowed', async () => {
    renderHook(() => usePwa());
    const registration = registered();
    registration.update.mockRejectedValueOnce(new Error('offline'));

    await vi.advanceTimersByTimeAsync(60 * minute);
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  test('reload hands over to the waiting version', async () => {
    const { result } = renderHook(() => usePwa());
    await result.current.reload();
    expect(updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true);
  });

  test('passes needRefresh through', () => {
    vi.mocked(useRegisterSW).mockReturnValue({
      needRefresh: [true, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker,
    });
    const { result } = renderHook(() => usePwa());
    expect(result.current.needRefresh).toBe(true);
  });
});
