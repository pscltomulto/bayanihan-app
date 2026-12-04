import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, test } from 'vitest';
import { createQueryClient } from '@/auth/queryClient';
import { categoriesExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { feedPage, feedTasks, nearFeedTasks, taskErrors } from '@/test/msw/tasks';
import { CircleEllipsis } from 'lucide-react';
import {
  defaultFilters,
  feedParams,
  filtersFromSearch,
  searchFromFilters,
  useFeed,
  type Filters,
} from './feed';
import { deadlineLong, deadlineShort, distance, pointsSpoken } from './format';
import { categoryIcon } from './icons';
import { TaskCard } from './TaskCard';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>;
}

function recordFeed(answer: (url: URL) => Response) {
  const seen: URL[] = [];
  server.use(
    http.get(apiUrl('/tasks'), ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return answer(url);
    }),
  );
  return seen;
}

describe('the feed', () => {
  test('a filter change restarts the cursor', async () => {
    const seen = recordFeed((url) =>
      HttpResponse.json(
        feedPage(feedTasks.slice(0, 2), url.searchParams.get('cursor') ? null : 'c2'),
      ),
    );
    const { result, rerender } = renderHook(
      ({ filters }: { filters: Filters }) => useFeed(filters, null),
      {
        wrapper,
        initialProps: { filters: defaultFilters },
      },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(() => result.current.fetchNextPage());
    expect(seen.at(-1)!.searchParams.get('cursor')).toBe('c2');

    rerender({ filters: { ...defaultFilters, category: 'laundry' } });
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('category')).toBe('laundry'));
    expect(seen.at(-1)!.searchParams.has('cursor')).toBe(false);
  });

  test('a 422 on the cursor refetches page 1 with no message', async () => {
    const seen = recordFeed((url) =>
      url.searchParams.get('cursor')
        ? HttpResponse.json(taskErrors.badCursor, { status: 422 })
        : HttpResponse.json(feedPage(feedTasks, 'stale')),
    );
    const { result } = renderHook(() => useFeed(defaultFilters, null), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(() => result.current.fetchNextPage());

    await waitFor(() => expect(seen).toHaveLength(3));
    expect(seen.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'stale', null]);
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));
    expect(result.current.error).toBeNull();
  });

  test('lat and lng go to the API but never into the address bar', () => {
    const near: Filters = { ...defaultFilters, area: 'near', sort: 'nearest', category: 'laundry' };
    const search = searchFromFilters(near);
    expect(search.toString()).toBe('area=near&category=laundry');
    expect([...search.keys()]).not.toEqual(expect.arrayContaining(['lat']));
    expect(filtersFromSearch(new URLSearchParams('area=near&lat=9.3&lng=123.3'))).toEqual({
      ...defaultFilters,
      area: 'near',
      sort: 'nearest',
    });

    const api = feedParams(near, { lat: 9.30681234, lng: 123.30541234 }, 20);
    expect(api.toString()).toBe(
      'lat=9.30681&lng=123.30541&radius_km=3&sort=nearest&category=laundry&per_page=20',
    );
    expect(
      feedParams(
        { ...defaultFilters, area: 'barangay', barangay: 'daro', min: 500 },
        null,
        50,
      ).toString(),
    ).toBe('barangay=daro&sort=newest&min_points=500&per_page=50');
  });

  test('Near me waits for a position before asking the API', async () => {
    const seen = recordFeed(() => HttpResponse.json(feedPage(nearFeedTasks)));
    const near: Filters = { ...defaultFilters, area: 'near', sort: 'nearest' };
    const { result, rerender } = renderHook(
      ({ at }: { at: { lat: number; lng: number } | null }) => useFeed(near, at),
      { wrapper, initialProps: { at: null as { lat: number; lng: number } | null } },
    );
    expect(result.current.fetchStatus).toBe('idle');
    expect(seen).toHaveLength(0);
    rerender({ at: { lat: 9.3068, lng: 123.3054 } });
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]!.searchParams.get('sort')).toBe('nearest');
  });
});

describe('the task card', () => {
  test('every seeded category key maps to an icon, with a fallback for an unknown key', () => {
    const icons = categoriesExample.map((category) => categoryIcon(category.icon));
    expect(new Set(icons).size).toBe(categoriesExample.length);
    expect(categoryIcon('more_horiz')).toBe(CircleEllipsis);
    expect(categoryIcon('rocket_launch')).toBe(CircleEllipsis);
  });

  test('points are spoken as "250 points, 250 pesos"', () => {
    expect(pointsSpoken(250)).toBe('250 points, 250 pesos');
    expect(pointsSpoken(1500)).toBe('1,500 points, 1,500 pesos');
    renderCard(feedTasks[0]!);
    expect(screen.getByText('250 points, 250 pesos')).toBeInTheDocument();
  });

  test('shows the U0 card: title link, barangay, deadline and the poster with trust chips', () => {
    renderCard(nearFeedTasks[0]!, Date.parse('2027-01-14T01:00:00Z'));
    const link = screen.getByRole('link', { name: 'Carry groceries from Lee Plaza to my house' });
    expect(link).toHaveAttribute('href', '/tasks/01JBF6Q2M8R4T6V8X0Z2B4D6F1');
    expect(screen.getByText('Piapi · 0.4 km')).toBeInTheDocument();
    expect(screen.getByText('Today, 5:00 PM')).toBeInTheDocument();
    expect(screen.getByText('Ana R.')).toBeInTheDocument();
    expect(screen.getByText('ID verified')).toBeInTheDocument();
    expect(screen.getByText('Rated 4.8 from 12 reviews')).toBeInTheDocument();
  });

  test('a poster with no reviews is New; your own task says so instead of a poster', () => {
    renderCard(feedTasks[3]!);
    expect(screen.getByText('New')).toBeInTheDocument();
    renderCard({ ...feedTasks[0]!, is_mine: true, applicant_count: 2 });
    expect(screen.getByText('Your task')).toBeInTheDocument();
    expect(screen.getByText('2 applied')).toBeInTheDocument();
  });

  test('deadlines read in Manila time: today, tomorrow, then the date', () => {
    const now = Date.parse('2027-01-14T01:00:00Z');
    expect(deadlineShort('2027-01-14T09:00:00Z', now)).toBe('Today, 5:00 PM');
    expect(deadlineShort('2027-01-15T01:00:00Z', now)).toBe('Tomorrow, 9:00 AM');
    expect(deadlineShort('2027-01-16T04:00:00Z', now)).toBe('Sat 16 Jan');
    expect(deadlineLong('2027-01-16T04:00:00Z', now)).toBe('Sat 16 Jan, 12:00 PM');
    // 11 PM UTC is already the next day in Manila.
    expect(deadlineShort('2027-01-14T23:00:00Z', now)).toBe('Tomorrow, 7:00 AM');
    expect(distance(0.43)).toBe('0.4 km');
    expect(distance(12.4)).toBe('12 km');
  });
});

function renderCard(task: (typeof feedTasks)[number], now?: number) {
  const router = createMemoryRouter([{ path: '/', element: <TaskCard task={task} now={now} /> }]);
  return render(<RouterProvider router={router} />);
}
