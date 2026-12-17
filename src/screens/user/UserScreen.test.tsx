import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { profileExample, reviewsExample, taskErrors } from '@/test/msw/tasks';
import { renderRoute } from '@/test/renderRoute';

const path = `/users/${profileExample.ulid}`;

function ratings(answer: (url: URL) => Response | Promise<Response>) {
  const seen: URL[] = [];
  server.use(
    http.get(apiUrl('/users/:ulid/ratings'), ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return answer(url);
    }),
  );
  return seen;
}

afterEach(() => vi.restoreAllMocks());

describe('Public profile', () => {
  test('shows only the public profile and its reviews, each with the side it was for', async () => {
    await renderRoute(path);
    expect(await screen.findByRole('heading', { level: 2, name: 'Grace L.' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByText('Taclobo · member since Oct 2026')).toBeVisible();
    expect(screen.getByText('ID verified')).toBeVisible();
    expect(screen.getByText('18 tasks done')).toBeVisible();
    expect(screen.getByText('5 posted')).toBeVisible();
    expect(screen.getByText(profileExample.bio!)).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Reviews · 21' })).toBeVisible();
    const reviews = await screen.findAllByRole('article');
    expect(reviews).toHaveLength(3);
    expect(reviews[0]).toHaveTextContent('Ana R.');
    expect(reviews[0]).toHaveTextContent('As worker');
    expect(reviews[0]).toHaveTextContent('20 Nov');
    expect(within(reviews[0]!).getByRole('img', { name: 'Rated 5 of 5' })).toBeVisible();
    expect(reviews[1]).toHaveTextContent('As poster');
    expect(document.body.textContent).not.toMatch(/tier|standing|\+63/i);
  });

  test('more reviews follow the cursor', async () => {
    const seen = ratings((url) =>
      url.searchParams.get('cursor')
        ? HttpResponse.json({
            data: reviewsExample.slice(2),
            meta: { next_cursor: null, per_page: 2 },
          })
        : HttpResponse.json({
            data: reviewsExample.slice(0, 2),
            meta: { next_cursor: 'r2', per_page: 2 },
          }),
    );
    await renderRoute(path);
    expect(await screen.findAllByRole('article')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Show more reviews' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
    expect(seen[1]!.searchParams.get('cursor')).toBe('r2');
  });

  test('no reviews yet says when they come', async () => {
    ratings(() => HttpResponse.json({ data: [], meta: { next_cursor: null, per_page: 20 } }));
    server.use(
      http.get(apiUrl('/users/:ulid'), () =>
        HttpResponse.json({ data: { ...profileExample, rating_count: 0, rating_avg: '0.0' } }),
      ),
    );
    await renderRoute(path);
    expect(await screen.findByText('No reviews yet')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Reviews' })).toBeVisible();
    expect(screen.getByText('New')).toBeVisible();
  });

  test('loading shows a skeleton', async () => {
    server.use(
      http.get(apiUrl('/users/:ulid'), async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    await renderRoute(path);
    expect(await screen.findByTestId('profile-skeleton')).toBeInTheDocument();
  });

  test('an unknown person is not available', async () => {
    server.use(
      http.get(apiUrl('/users/:ulid'), () =>
        HttpResponse.json(taskErrors.notFound, { status: 404 }),
      ),
    );
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'This profile isn’t available' }),
    ).toBeVisible();
  });

  test('an error offers to try again', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/users/:ulid'), () =>
        fail
          ? HttpResponse.json(taskErrors.serverError, { status: 500 })
          : HttpResponse.json({ data: profileExample }),
      ),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'This profile didn’t load' })).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Grace L.' })).toBeVisible();
  });

  test('offline, the copy from this visit stays with its time', async () => {
    await renderRoute(path);
    await screen.findByRole('heading', { level: 2, name: 'Grace L.' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      /You are offline\. Saved at \d{1,2}:\d{2} (AM|PM)\./,
    );
  });

  test('Report this person from the menu opens the report form; Cancel returns focus', async () => {
    await renderRoute(path);
    await userEvent.click(await screen.findByRole('button', { name: 'More: report this person' }));
    const menu = screen.getByRole('dialog', { name: 'Grace L.' });
    expect(within(menu).getByRole('button', { name: 'Report Grace L.' })).toBeVisible();
    await userEvent.click(within(menu).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'More: report this person' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'More: report this person' }));
    await userEvent.click(screen.getByRole('button', { name: 'Report Grace L.' }));
    expect(await screen.findByRole('dialog', { name: 'Report Grace L.' })).toHaveTextContent(
      'Only our team sees this. Grace L. isn’t told.',
    );
  });
});
