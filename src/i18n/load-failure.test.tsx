import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { apiUrl } from '@/test/msw/handlers';
import { ben } from '@/test/msw/me';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { i18n, initI18n, loadLanguage, setDeviceLanguage } from './index';

// The Filipino dictionary is its own file; offline on a cold cache it cannot load.
const offline = vi.hoisted(() => ({ fil: false }));
vi.mock('./fil', async (importOriginal) => {
  const real = await importOriginal<typeof import('./fil')>();
  return {
    get fil() {
      if (offline.fil) throw new Error('Failed to fetch dynamically imported module');
      return real.fil;
    },
  };
});

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
  i18n.removeResourceBundle('fil', 'translation');
  offline.fil = true;
});

afterEach(async () => {
  offline.fil = false;
  await loadLanguage('fil');
  localStorage.clear();
  await i18n.changeLanguage('en');
});

test('starting in Filipino without its dictionary opens in English instead of failing', async () => {
  localStorage.setItem('bayanihan.language', 'fil');
  await expect(initI18n()).resolves.toBeUndefined();
  expect(i18n.language).toBe('en');
  expect(document.documentElement.lang).toBe('en');
});

test('a language whose dictionary cannot load is not kept on the phone', async () => {
  localStorage.setItem('bayanihan.language', 'en');
  await expect(setDeviceLanguage('fil')).rejects.toThrow();
  expect(localStorage.getItem('bayanihan.language')).toBe('en');
  expect(i18n.language).toBe('en');
});

test('in the Language sheet, a dictionary that cannot load says so and sends nothing', async () => {
  const patches: unknown[] = [];
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: ben })),
    http.get(apiUrl('/me/notifications'), () =>
      HttpResponse.json({ data: [], meta: { unread: 0 }, links: { next: null } }),
    ),
    http.patch(apiUrl('/me'), async ({ request }) => {
      patches.push(await request.json());
      return HttpResponse.json({ data: { ...ben, language: 'fil' } });
    }),
  );
  await renderRoute('/me');
  await userEvent.click(await screen.findByRole('button', { name: /^Language/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Language · Wika' });
  await userEvent.click(within(sheet).getByRole('radio', { name: 'Filipino' }));
  await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
  expect(await within(sheet).findByRole('alert')).toHaveTextContent(i18n.t('languageSheet.failed'));
  await act(async () => {});
  expect(patches).toEqual([]);
  await waitFor(() => expect(i18n.language).toBe('en'));
});
