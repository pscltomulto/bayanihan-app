import { act, renderHook } from '@testing-library/react';
import { useRegisterSW, type RegisterSWOptions } from 'virtual:pwa-register/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { reloadPage } from './reloadPage';
import { usePwa } from './usePwa';

vi.mock('./reloadPage', () => ({ reloadPage: vi.fn() }));

class FakeContainer extends EventTarget {
  controller: object | null = null;
}

const minute = 60 * 1000;

describe('usePwa', () => {
  let options: RegisterSWOptions | undefined;
  let container: FakeContainer;
  const updateServiceWorker = vi.fn(() => Promise.resolve());

  beforeEach(() => {
    vi.useFakeTimers();
    container = new FakeContainer();
    Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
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
    vi.mocked(reloadPage).mockClear();
    updateServiceWorker.mockClear();
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.restoreAllMocks();
  });

  function setVisibility(state: DocumentVisibilityState) {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  function registered(waiting: object | null = null) {
    const registration = { update: vi.fn(() => Promise.resolve()), waiting };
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

  test('also looks when the app comes back to the screen, at most once an hour', () => {
    renderHook(() => usePwa());
    const registration = registered();

    vi.advanceTimersByTime(30 * minute);
    setVisibility('hidden');
    setVisibility('visible');
    expect(registration.update).not.toHaveBeenCalled();

    vi.setSystemTime(Date.now() + 2 * 60 * minute);
    setVisibility('hidden');
    expect(registration.update).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(registration.update).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  test('a check on coming back to the screen does not hold back the hourly check', () => {
    renderHook(() => usePwa());
    const registration = registered();

    vi.advanceTimersByTime(10 * minute);
    vi.setSystemTime(Date.now() + 60 * minute);
    setVisibility('visible');
    expect(registration.update).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(50 * minute);
    expect(registration.update).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60 * minute);
    expect(registration.update).toHaveBeenCalledTimes(3);
  });

  test('stops looking once unmounted', () => {
    const { unmount } = renderHook(() => usePwa());
    const registration = registered();

    unmount();
    vi.advanceTimersByTime(180 * minute);
    setVisibility('visible');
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

  test('never lets workbox reload a tab by itself', () => {
    renderHook(() => usePwa());
    expect(options?.onNeedReload).toBeTypeOf('function');
    options?.onNeedReload?.();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  test('Reload adds a one-time listener that reloads this tab when the new version takes over', async () => {
    const add = vi.spyOn(container, 'addEventListener');
    const { result } = renderHook(() => usePwa());
    await act(() => result.current.reload());

    expect(add).toHaveBeenCalledWith('controllerchange', expect.any(Function), { once: true });
    act(() => {
      container.dispatchEvent(new Event('controllerchange'));
      container.dispatchEvent(new Event('controllerchange'));
    });
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  test('a tab taken over by another tab shows the prompt and reloads only when tapped', async () => {
    container.controller = {};
    const { result } = renderHook(() => usePwa());
    act(() => {
      container.dispatchEvent(new Event('controllerchange'));
    });
    expect(result.current.needRefresh).toBe(true);
    expect(reloadPage).not.toHaveBeenCalled();

    await act(() => result.current.reload());
    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(updateServiceWorker).not.toHaveBeenCalled();
  });

  test('Reload in a taken-over tab still hands over a newer version that is waiting', async () => {
    container.controller = {};
    const { result } = renderHook(() => usePwa());
    registered({});
    act(() => {
      container.dispatchEvent(new Event('controllerchange'));
    });
    expect(result.current.needRefresh).toBe(true);

    await act(() => result.current.reload());
    expect(updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true);
    expect(reloadPage).not.toHaveBeenCalled();
    act(() => {
      container.dispatchEvent(new Event('controllerchange'));
    });
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  test('losing the controller is not a take-over', () => {
    container.controller = {};
    const { result } = renderHook(() => usePwa());
    container.controller = null;
    act(() => {
      container.dispatchEvent(new Event('controllerchange'));
    });
    expect(result.current.needRefresh).toBe(false);
  });

  test('the first take-over on a first visit shows nothing', () => {
    const { result } = renderHook(() => usePwa());
    act(() => {
      container.dispatchEvent(new Event('controllerchange'));
    });
    expect(result.current.needRefresh).toBe(false);
    expect(reloadPage).not.toHaveBeenCalled();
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
