import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { clock, dayMonth } from '@/lib/format';
import { ana } from '@/test/msw/me';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { chooseOnThisPhone, i18n } from './index';

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('en');
});

test('the account’s language is applied when /me loads', async () => {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...ana, language: 'fil' } })),
  );
  await renderRoute('/me');
  await waitFor(() => expect(i18n.language).toBe('fil'));
  expect(localStorage.getItem('bayanihan.language')).toBe('fil');
  expect(document.documentElement.lang).toBe('fil');
});

test('a Welcome choice not yet sent is not undone by /me', async () => {
  await chooseOnThisPhone('fil');
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...ana, language: 'en' } })),
  );
  await renderRoute('/me');
  await screen.findByText('Ana Reyes');
  expect(i18n.language).toBe('fil');
});

test('another tab’s change is followed here', async () => {
  await renderRoute('/welcome');
  act(() => {
    localStorage.setItem('bayanihan.language', 'fil');
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'bayanihan.language', newValue: 'fil' }),
    );
  });
  await waitFor(() => expect(i18n.language).toBe('fil'));
  act(() => {
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'bayanihan.language', newValue: 'en' }),
    );
  });
  await waitFor(() => expect(i18n.language).toBe('en'));
});

test('dates and times use the Philippine Filipino locale in Filipino, and stay as they were in English', async () => {
  const at = '2026-11-27T01:41:00Z';
  expect(dayMonth(at)).toBe('27 Nov');
  expect(clock(at)).toBe('9:41 AM');
  await i18n.changeLanguage('fil');
  expect(dayMonth(at)).toBe(
    new Intl.DateTimeFormat('fil-PH', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Manila',
    }).format(new Date(at)),
  );
  expect(clock(at)).toBe(
    new Intl.DateTimeFormat('fil-PH', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Manila',
    }).format(new Date(at)),
  );
});
