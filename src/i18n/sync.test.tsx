import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { clock, dayMonth } from '@/lib/format';
import { deadlineShort, pointsSpoken, weekdayDate } from '@/tasks/format';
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

test('a deadline reads Ngayon or Bukas with a Filipino weekday, and the points are spoken in Filipino', async () => {
  const now = Date.parse('2026-11-27T01:00:00Z');
  expect(deadlineShort('2026-11-27T09:00:00Z', now)).toBe('Today, 5:00 PM');
  expect(deadlineShort('2026-11-28T01:00:00Z', now)).toBe('Tomorrow, 9:00 AM');
  expect(weekdayDate('2026-11-30T01:00:00Z')).toBe('Mon 30 Nov');
  expect(pointsSpoken(1)).toBe('1 point, 1 peso');
  await i18n.changeLanguage('fil');
  expect(deadlineShort('2026-11-27T09:00:00Z', now)).toBe(
    `Ngayon, ${clock('2026-11-27T09:00:00Z')}`,
  );
  expect(deadlineShort('2026-11-28T01:00:00Z', now)).toBe(
    `Bukas, ${clock('2026-11-28T01:00:00Z')}`,
  );
  expect(weekdayDate('2026-11-30T01:00:00Z')).toBe('Lun 30 Nob');
  expect(pointsSpoken(250)).toBe('250 points, 250 piso');
});
