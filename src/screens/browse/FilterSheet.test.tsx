import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { forgetPosition } from '@/tasks/feed';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { feedPage, feedTasks } from '@/test/msw/tasks';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { renderRoute } from '@/test/renderRoute';

function feed() {
  const seen: URLSearchParams[] = [];
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...meExample, language: 'en' } })),
    http.get(apiUrl('/tasks'), ({ request }) => {
      seen.push(new URL(request.url).searchParams);
      return HttpResponse.json(feedPage(feedTasks));
    }),
  );
  return seen;
}

afterEach(() => {
  localStorage.clear();
  forgetPosition();
  removeGeolocation();
  vi.restoreAllMocks();
});

const filterButton = () => screen.getByRole('button', { name: /^Filters/ });
const sheet = () => screen.getByRole('dialog', { name: 'Filters' });
const option = (group: string, name: string) =>
  within(within(sheet()).getByRole('radiogroup', { name: group })).getByRole('radio', { name });

async function openSheet() {
  await screen.findAllByRole('article');
  await userEvent.click(filterButton());
  return sheet();
}

describe('Filter sheet', () => {
  test('nothing is filtered by default, and Nearest waits for Near me', async () => {
    feed();
    await renderRoute('/');
    expect(await screen.findByRole('button', { name: 'Area: All Dumaguete' })).toBeVisible();
    expect(filterButton()).toHaveAccessibleName('Filters');
    await openSheet();
    expect(option('Area', 'All Dumaguete')).toBeChecked();
    expect(option('Sort', 'Newest')).toBeChecked();
    expect(option('Sort', 'Nearest')).toBeDisabled();
    expect(within(sheet()).getByText('Turn on Near me to sort by distance.')).toBeVisible();
    expect(within(sheet()).queryByRole('radiogroup', { name: 'Distance' })).toBeNull();
    expect(option('Category', 'All')).toBeChecked();
    expect(option('Lowest offer', 'Any')).toBeChecked();
  });

  test('a category and a lowest offer apply on Show tasks, count on the button and return focus', async () => {
    const seen = feed();
    await renderRoute('/');
    await openSheet();
    await userEvent.click(await within(sheet()).findByRole('radio', { name: 'Laundry' }));
    await userEvent.click(option('Lowest offer', '500+'));
    expect(seen).toHaveLength(1);
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Show tasks' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(seen.at(-1)?.get('category')).toBe('laundry'));
    expect(seen.at(-1)?.get('min_points')).toBe('500');
    expect(filterButton()).toHaveAccessibleName('Filters, 2 on');
    expect(screen.getByRole('button', { name: 'Remove Laundry' })).toBeVisible();
    expect(filterButton()).toHaveFocus();
  });

  test('Escape keeps the filters as they were and returns focus to the button', async () => {
    const seen = feed();
    await renderRoute('/');
    await openSheet();
    await userEvent.click(option('Lowest offer', '1,000+'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(filterButton()).toHaveFocus();
    expect(filterButton()).toHaveAccessibleName('Filters');
    expect(seen).toHaveLength(1);
  });

  test('Clear all puts every choice back to the default', async () => {
    feed();
    await renderRoute('/?category=laundry&min=200');
    await openSheet();
    expect(option('Lowest offer', '200+')).toBeChecked();
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Clear all' }));
    expect(option('Lowest offer', 'Any')).toBeChecked();
    expect(option('Category', 'All')).toBeChecked();
    expect(option('Area', 'All Dumaguete')).toBeChecked();
  });

  test('Near me asks the browser from the sheet, then offers distances and Nearest', async () => {
    const seen = feed();
    const ask = mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 20 });
    await renderRoute('/');
    await openSheet();
    await userEvent.click(option('Area', 'Near me'));
    expect(ask).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(option('Area', 'Near me')).toBeChecked());
    expect(option('Sort', 'Nearest')).toBeChecked();
    await userEvent.click(option('Distance', '5 km'));
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Show tasks' }));

    await waitFor(() => expect(seen.at(-1)?.get('radius_km')).toBe('5'));
    expect(seen.at(-1)?.get('sort')).toBe('nearest');
    expect(seen.at(-1)?.get('lat')).toBe('9.30680');
    expect(screen.getByRole('button', { name: 'Area: Near me · 5 km' })).toBeVisible();
  });

  test('blocked location says so in the sheet and points to a barangay', async () => {
    feed();
    mockGeolocation({ code: 1 });
    await renderRoute('/');
    await openSheet();
    await userEvent.click(option('Area', 'Near me'));
    expect(
      await within(sheet()).findByText(
        'Location is blocked. Turn it on in your browser settings, or pick a barangay.',
      ),
    ).toBeVisible();
    expect(option('Area', 'All Dumaguete')).toBeChecked();
    expect(option('Sort', 'Nearest')).toBeDisabled();
  });

  test('Pick a barangay opens the barangay list, saves nothing to the profile, and filters by it', async () => {
    const seen = feed();
    await renderRoute('/');
    await openSheet();
    const pick = option('Area', 'Pick a barangay');
    await userEvent.click(pick);
    const list = await screen.findByRole('dialog', { name: 'Pick a barangay' });
    await userEvent.click(await within(list).findByRole('button', { name: 'Piapi' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Pick a barangay' })).toBeNull(),
    );
    expect(option('Area', 'Piapi')).toBeChecked();
    expect(option('Area', 'Piapi')).toHaveFocus();
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Show tasks' }));
    await waitFor(() => expect(seen.at(-1)?.get('barangay')).toBe('piapi'));
    expect(screen.getByRole('button', { name: 'Area: Piapi' })).toBeVisible();
  });

  test('the area button opens the same sheet', async () => {
    feed();
    await renderRoute('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Area: All Dumaguete' }));
    expect(sheet()).toBeVisible();
  });
});
