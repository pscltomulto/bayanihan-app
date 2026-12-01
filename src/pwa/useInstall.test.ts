import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { offerInstall, startInstall, useInstall } from './useInstall';

const day = 24 * 60 * 60 * 1000;
const desktopFirefox =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0';
const iPhoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const iPhoneChrome =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const iPadAsMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

function userAgent(ua: string, touchPoints = 0) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  Object.defineProperty(navigator, 'maxTouchPoints', { value: touchPoints, configurable: true });
}

function standalone(matches: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: matches && query === '(display-mode: standalone)',
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function fireBeforeInstallPrompt(
  outcome: 'accepted' | 'dismissed',
  userChoice: Promise<{ outcome: string; platform: string }> = Promise.resolve({
    outcome,
    platform: 'web',
  }),
) {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice,
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe('useInstall', () => {
  let stop: () => void;

  beforeEach(() => {
    userAgent(desktopFirefox);
    standalone(false);
    localStorage.clear();
    stop = startInstall();
  });

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test('a browser with no install event that is not an iPhone cannot install', () => {
    const { result } = renderHook(() => useInstall());
    expect(result.current.state).toBe('unavailable');
  });

  test('a captured install event offers the install button and holds the browser bar back', () => {
    const { result } = renderHook(() => useInstall());
    const event = fireBeforeInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.state).toBe('prompt');
  });

  test('installing calls the browser prompt once and an accepted prompt means installed', async () => {
    const { result } = renderHook(() => useInstall());
    const event = fireBeforeInstallPrompt('accepted');
    await act(() => result.current.install());
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('installed');
  });

  test('a dismissed prompt cannot be shown again, so the button goes until the browser offers again', async () => {
    const { result } = renderHook(() => useInstall());
    const event = fireBeforeInstallPrompt('dismissed');
    await act(() => result.current.install());
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('unavailable');

    fireBeforeInstallPrompt('accepted');
    expect(result.current.state).toBe('prompt');
  });

  test('the sheet closes as soon as the browser prompt opens, before the choice is known', async () => {
    const { result } = renderHook(() => useInstall());
    fireBeforeInstallPrompt('accepted', new Promise(() => {}));
    act(() => result.current.open());
    expect(result.current.sheetOpen).toBe(true);

    void act(() => {
      void result.current.install();
    });
    await vi.waitFor(() => expect(result.current.sheetOpen).toBe(false));
    expect(result.current.state).toBe('unavailable');
  });

  test('a prompt that fails leaves a closed sheet and a usable state', async () => {
    const { result } = renderHook(() => useInstall());
    const event = fireBeforeInstallPrompt('accepted');
    event.prompt.mockRejectedValueOnce(new Error('prompt() can only be called once'));
    act(() => result.current.open());

    await act(() => result.current.install());
    expect(result.current.sheetOpen).toBe(false);
    expect(result.current.state).toBe('unavailable');
    act(() => result.current.open());
    expect(result.current.sheetOpen).toBe(true);
    act(() => result.current.close());
    expect(result.current.sheetOpen).toBe(false);
  });

  test('appinstalled means installed', () => {
    const { result } = renderHook(() => useInstall());
    fireBeforeInstallPrompt('accepted');
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current.state).toBe('installed');
  });

  test('running as an installed app means installed', () => {
    stop();
    standalone(true);
    stop = startInstall();
    const { result } = renderHook(() => useInstall());
    expect(result.current.state).toBe('installed');
  });

  test('a Home Screen app on iPhone means installed', () => {
    stop();
    userAgent(iPhoneSafari);
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    stop = startInstall();
    const { result } = renderHook(() => useInstall());
    expect(result.current.state).toBe('installed');
    Reflect.deleteProperty(navigator, 'standalone');
  });

  test.each([
    ['iPhone Safari', iPhoneSafari, 0],
    ['iPhone Chrome', iPhoneChrome, 0],
    ['iPad that reports a Mac', iPadAsMac, 5],
  ])('%s gets the Add to Home Screen steps', (_name, ua, touchPoints) => {
    stop();
    userAgent(ua, touchPoints);
    stop = startInstall();
    const { result } = renderHook(() => useInstall());
    expect(result.current.state).toBe('ios-steps');
  });

  test.each([
    ['Safari', iPhoneSafari, 'safari'],
    ['an iPad that reports a Mac', iPadAsMac, 'safari'],
    ['Chrome', iPhoneChrome, 'other'],
    [
      'Firefox',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
      'other',
    ],
    [
      'Edge',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.0.2903.68 Mobile/15E148 Safari/605.1.15',
      'other',
    ],
    [
      'the Facebook app',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.34.105;FBBV/668234104;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/80]',
      'in-app',
    ],
    [
      'Messenger',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 LightSpeed [FBAN/MessengerLiteForiOS;FBAV/490.0.0.21.110;FBBV/668000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/0]',
      'in-app',
    ],
    [
      'Instagram',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 657463157)',
      'in-app',
    ],
    [
      'LINE',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Safari Line/14.19.0',
      'in-app',
    ],
    [
      'Viber, with no Safari token',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Viber/24.6.0',
      'in-app',
    ],
    [
      'Gmail, with no Safari token',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      'in-app',
    ],
  ])('%s on iPhone is told the right way to add the app', (_name, ua, browser) => {
    stop();
    userAgent(ua, ua === iPadAsMac ? 5 : 0);
    stop = startInstall();
    const { result } = renderHook(() => useInstall());
    expect(result.current.state).toBe('ios-steps');
    expect(result.current.iosBrowser).toBe(browser);
  });

  test('a Mac with no touch screen is not treated as an iPad', () => {
    stop();
    userAgent(iPadAsMac, 0);
    stop = startInstall();
    const { result } = renderHook(() => useInstall());
    expect(result.current.state).toBe('unavailable');
  });
});

describe('offerInstall', () => {
  let stop: () => void;

  beforeEach(() => {
    userAgent(desktopFirefox);
    standalone(false);
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    stop = startInstall();
  });

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test('does nothing when the app cannot be installed', () => {
    const { result } = renderHook(() => useInstall());
    act(() => {
      expect(offerInstall()).toBe(false);
    });
    expect(result.current.sheetOpen).toBe(false);
  });

  test('opens the sheet once per visit', () => {
    const { result } = renderHook(() => useInstall());
    fireBeforeInstallPrompt('accepted');
    act(() => {
      expect(offerInstall()).toBe(true);
    });
    expect(result.current.sheetOpen).toBe(true);
    act(() => result.current.close());
    act(() => {
      expect(offerInstall()).toBe(false);
    });
  });

  test('"Not now" holds the offer back for 14 days', () => {
    const { result } = renderHook(() => useInstall());
    fireBeforeInstallPrompt('accepted');
    act(() => {
      offerInstall();
    });
    act(() => result.current.close());

    stop();
    stop = startInstall();
    fireBeforeInstallPrompt('accepted');
    vi.setSystemTime(Date.now() + 14 * day - 1000);
    act(() => {
      expect(offerInstall()).toBe(false);
    });
    vi.setSystemTime(Date.now() + 2000);
    act(() => {
      expect(offerInstall()).toBe(true);
    });
  });

  test('still works when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useInstall());
    fireBeforeInstallPrompt('accepted');
    act(() => {
      expect(offerInstall()).toBe(true);
    });
    expect(() => act(() => result.current.close())).not.toThrow();
    expect(result.current.sheetOpen).toBe(false);
  });

  test('the Me row opens the sheet even inside the 14 days', () => {
    const { result } = renderHook(() => useInstall());
    fireBeforeInstallPrompt('accepted');
    act(() => {
      offerInstall();
    });
    act(() => result.current.close());
    act(() => result.current.open());
    expect(result.current.sheetOpen).toBe(true);
  });
});
