import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { listen, server, takeUnhandledRequests } from './msw/server';
import { loadLanguage } from '@/i18n';
import { resetCsrfToken } from '@/api/csrf';
import { forgetPosting } from '@/post/sending';
import { forgetUploads } from '@/post/uploads';
import { forgetReports } from '@/trust/reported';

// Lazy screens load on first use; under a full parallel run that can pass the default 1 s.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no scrolling; ScrollRestoration calls scrollTo on every navigation.
window.scrollTo = () => {};

// jsdom has no layout; Radix Switch sizes its hidden input with a ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no WebGL; the real map is exercised in the browser specs.
vi.mock('@/map/map', () => ({ default: () => null }));

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: vi.fn(() => ({
    needRefresh: [false, () => {}],
    offlineReady: [false, () => {}],
    updateServiceWorker: () => Promise.resolve(),
  })),
}));

beforeAll(async () => {
  listen();
  await Promise.all([loadLanguage('en'), loadLanguage('fil')]);
});

afterEach(() => {
  cleanup();
  resetCsrfToken();
  forgetPosting();
  forgetUploads();
  forgetReports();
  server.resetHandlers();
  const missed = takeUnhandledRequests();
  if (missed.length > 0) throw new Error(`Requests with no API stand-in: ${missed.join(', ')}`);
});

afterAll(() => server.close());
