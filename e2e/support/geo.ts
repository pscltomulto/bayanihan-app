import type { BrowserContext, Page } from '@playwright/test';

export type Position = { latitude: number; longitude: number; accuracy?: number };

// Real browser geolocation at a set position; the permission is granted for the app's origin only.
export async function setGeolocation(context: BrowserContext, position: Position) {
  await context.grantPermissions(['geolocation'], { origin: 'http://localhost:4173' });
  await context.setGeolocation({ accuracy: 40, ...position });
}

// "Location off" (2) and "took too long" (3) cannot be produced by a desktop browser, so they are imitated.
export async function failGeolocation(page: Page, code: 2 | 3) {
  await page.addInitScript((errorCode) => {
    const error = {
      code: errorCode,
      message: errorCode === 2 ? 'Position unavailable' : 'Timeout expired',
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
    };
    const fail = (_success: unknown, onError?: (value: typeof error) => void) => {
      setTimeout(() => onError?.(error), 50);
    };
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: fail, watchPosition: () => 0, clearWatch: () => {} },
    });
  }, code);
}
