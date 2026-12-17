import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { forgetPosition, locate } from '@/tasks/feed';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { exactPin, posterTask, taskDetail, taskErrors } from '@/test/msw/tasks';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { renderRoute } from '@/test/renderRoute';

const path = `/tasks/${taskDetail.ulid}`;

function detail(answer: (url: URL) => Response | Promise<Response>) {
  const seen: URL[] = [];
  server.use(
    http.get(apiUrl('/tasks/:ulid'), ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return answer(url);
    }),
  );
  return seen;
}

afterEach(() => {
  vi.restoreAllMocks();
  forgetPosition();
  removeGeolocation();
});

describe('Task detail', () => {
  test('text comes first: category, title, offer, what you would receive, area, deadline and poster', async () => {
    await renderRoute(path);
    expect(await screen.findByRole('heading', { level: 2, name: taskDetail.title })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Task' })).toBeInTheDocument();
    expect(screen.getByText('Plumbing')).toBeVisible();
    expect(screen.getByText('600 points, 600 pesos')).toBeInTheDocument();
    expect(screen.getByText(/You’d receive/).closest('p')).toHaveTextContent(
      'You’d receive 570 pts · ₱570 after the 30 pts fee',
    );
    expect(screen.getByText('Daro · approximate area')).toBeVisible();
    expect(screen.getByText(/^Do by /)).toBeVisible();
    expect(screen.getByText('4 applied')).toBeVisible();
    expect(screen.getByText(taskDetail.description)).toBeVisible();
    expect(
      screen.getByText('Exact spot is shared only with the neighbor who gets the job.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: /Ben S\./ })).toHaveAttribute(
      'href',
      `/users/${taskDetail.poster.ulid}`,
    );
    // The tabs step aside for the task's own bar; the desktop rail stays.
    expect(screen.queryByTestId('tab-bar')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back' })).toBeVisible();
  });

  test('a non-party never sees an exact pin, even if one were sent', async () => {
    detail(() =>
      HttpResponse.json({
        data: {
          ...taskDetail,
          location: { ...exactPin, landmark: 'Green gate', address_text: null },
        },
      }),
    );
    await renderRoute(path);
    await screen.findByRole('heading', { level: 2, name: taskDetail.title });
    const page = document.body.innerHTML;
    expect(page).not.toContain(String(exactPin.lat));
    expect(page).not.toContain(String(exactPin.lng));
    expect(page).not.toContain('Green gate');
  });

  test('the poster sees the exact spot and landmark, marked as only for them', async () => {
    await renderRoute(`/tasks/${posterTask.ulid}`);
    expect(await screen.findByText('Green gate across the chapel')).toBeVisible();
    expect(screen.getByText('Only you and the neighbor who gets the job see this.')).toBeVisible();
  });

  test('with Near me on, the distance is asked for and shown', async () => {
    mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 20 });
    await locate();
    const seen = detail((url) =>
      HttpResponse.json({
        data: { ...taskDetail, distance_km: Number(url.searchParams.get('lat')) ? 1.2 : null },
      }),
    );
    await renderRoute(path);
    expect(await screen.findByText('Daro · approximate area · 1.2 km')).toBeVisible();
    expect(seen[0]!.searchParams.get('lat')).toBe('9.307');
  });

  test('photos open in a viewer that names each one and returns focus', async () => {
    await renderRoute(path);
    const first = await screen.findByRole('button', { name: 'Task photo 1 of 2' });
    await userEvent.click(first);
    const viewer = screen.getByRole('dialog', { name: 'Task photo 1 of 2' });
    expect(
      within(viewer).getByText('Photos are from the poster. The exact spot stays hidden.'),
    ).toBeVisible();
    await userEvent.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    expect(screen.getByRole('dialog', { name: 'Task photo 2 of 2' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(first).toHaveFocus();
  });

  test('a photo that cannot load says so', async () => {
    await renderRoute(path);
    const thumb = await screen.findByRole('button', { name: 'Task photo 1 of 2' });
    fireEvent.error(thumb.querySelector('img')!);
    expect(within(thumb).getByText('Photo can’t load')).toBeVisible();
  });

  test('a task without photos shows no photo row', async () => {
    detail(() => HttpResponse.json({ data: { ...taskDetail, photos: [] } }));
    await renderRoute(path);
    await screen.findByRole('heading', { level: 2, name: taskDetail.title });
    expect(screen.queryByRole('button', { name: /Task photo/ })).toBeNull();
  });

  test('the fee sheet shows the API’s own numbers', async () => {
    await renderRoute(path);
    await userEvent.click(await screen.findByRole('button', { name: 'How the fee works' }));
    const sheet = screen.getByRole('dialog', { name: 'How the fee works' });
    expect(within(sheet).getByText('Offer').nextSibling).toHaveTextContent('600 pts');
    expect(within(sheet).getByText('Fee (5%, min 10)').nextSibling).toHaveTextContent('−30 pts');
    expect(within(sheet).getByText('You receive').nextSibling).toHaveTextContent('570 pts · ₱570');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'How the fee works' })).toHaveFocus();
  });

  test('loading shows a skeleton', async () => {
    detail(async () => {
      await delay('infinite');
      return HttpResponse.json({});
    });
    await renderRoute(path);
    expect(await screen.findByTestId('task-skeleton')).toBeInTheDocument();
  });

  test('a 404 says the task is no longer open', async () => {
    detail(() => HttpResponse.json(taskErrors.notFound, { status: 404 }));
    await renderRoute(path);
    const gone = await screen.findByRole('heading', { name: 'This task is no longer open' });
    const block = gone.parentElement!;
    expect(within(block).getByRole('link', { name: 'Back to Browse' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(within(block).getByRole('link', { name: 'My tasks' })).toHaveAttribute(
      'href',
      '/my-tasks',
    );
  });

  test('an error offers to try again', async () => {
    let fail = true;
    detail(() =>
      fail
        ? HttpResponse.json(taskErrors.serverError, { status: 500 })
        : HttpResponse.json({ data: taskDetail }),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'This task didn’t load' })).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: taskDetail.title })).toBeVisible();
  });

  test('a 429 counts down to the next try', async () => {
    detail(() =>
      HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 24 } }, { status: 429 }),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'Too many requests' })).toBeVisible();
    expect(screen.getByText(/You opened a lot of tasks quickly\./)).toHaveTextContent(
      /Try again in 0:(24|23)\./,
    );
    expect(screen.getByRole('button', { name: /Try again/ })).toBeDisabled();
  });

  test('offline, the copy from this visit stays with the time it was saved', async () => {
    await renderRoute(path);
    await screen.findByRole('heading', { level: 2, name: taskDetail.title });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      /You are offline\. Saved at \d{1,2}:\d{2} (AM|PM)\./,
    );
    expect(screen.getByRole('heading', { level: 2, name: taskDetail.title })).toBeVisible();
  });

  test('Report this task from the menu opens the report form; Cancel returns focus', async () => {
    await renderRoute(path);
    await userEvent.click(await screen.findByRole('button', { name: 'More: report this task' }));
    const menu = screen.getByRole('dialog', { name: taskDetail.title });
    expect(within(menu).getByRole('button', { name: 'Report this task' })).toBeVisible();
    await userEvent.click(within(menu).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'More: report this task' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'More: report this task' }));
    await userEvent.click(screen.getByRole('button', { name: 'Report this task' }));
    expect(await screen.findByRole('dialog', { name: 'Report this task' })).toHaveTextContent(
      'Only our team sees this. The poster isn’t told.',
    );
  });
});
