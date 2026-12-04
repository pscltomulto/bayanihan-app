import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { forgetPosition } from '@/tasks/feed';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { feedPage, feedTasks, nearFeedTasks, taskErrors } from '@/test/msw/tasks';
import { renderRoute } from '@/test/renderRoute';

function feed(answer: (url: URL) => Response | Promise<Response>) {
  const seen: URL[] = [];
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...meExample, language: 'en' } })),
    http.get(apiUrl('/tasks'), ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return answer(url);
    }),
  );
  return seen;
}

const panel = async () => (await screen.findByText('Approximate areas only')).parentElement!;
const areas = () => screen.findByRole('list', { name: 'Task areas on the map' });

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  forgetPosition();
  removeGeolocation();
});

describe('Map', () => {
  test('loading says the map is loading until the areas arrive', async () => {
    const waiting: (() => void)[] = [];
    feed(
      () =>
        new Promise((resolve) => {
          waiting.push(() => resolve(HttpResponse.json(feedPage(feedTasks))));
        }),
    );
    await renderRoute('/?view=map');
    const loading = await within(await panel()).findByText('Loading the map');
    expect(loading.closest('[role="region"]')).toBeNull();
    await waitFor(() => expect(waiting).toHaveLength(2));
    waiting.forEach((answer) => answer());
    expect(await within(await areas()).findAllByRole('button')).toHaveLength(feedTasks.length);
    expect(within(await panel()).queryByText('Loading the map')).toBeNull();
  });

  test('with location off, the whole city is shown and Near me is offered', async () => {
    const seen = feed(() => HttpResponse.json(feedPage(feedTasks)));
    await renderRoute('/?view=map');
    const notice = await within(await panel()).findByText(/^Showing all of Dumaguete\./);
    expect(notice).toHaveTextContent('Showing all of Dumaguete. Turn on Near me to see distances.');
    await waitFor(() =>
      expect(seen.filter((url) => url.searchParams.get('per_page') === '50')).toHaveLength(1),
    );
    expect(seen.filter((url) => url.searchParams.has('lat'))).toEqual([]);
  });

  test('Near me with nothing selected shows the areas and no card until one is chosen', async () => {
    mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 30 });
    feed(() => HttpResponse.json(feedPage(nearFeedTasks)));
    await renderRoute('/?area=near&view=map');
    const buttons = await within(await areas()).findAllByRole('button');
    expect(buttons).toHaveLength(nearFeedTasks.length);
    expect(screen.queryByRole('group', { name: 'Selected area' })).toBeNull();
    expect(within(await panel()).queryByText(/^Showing all of Dumaguete\./)).toBeNull();

    await userEvent.click(buttons[0]!);
    const card = screen.getByRole('group', { name: 'Selected area' });
    expect(within(card).getByRole('article')).toHaveTextContent(nearFeedTasks[0]!.title);
    await userEvent.click(within(card).getByRole('button', { name: 'Close card' }));
    expect(screen.queryByRole('group', { name: 'Selected area' })).toBeNull();
  });

  test('nothing in this radius offers the next distance', async () => {
    mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 30 });
    const seen = feed(() => HttpResponse.json(feedPage([])));
    const { router } = await renderRoute('/?area=near&view=map');
    const map = await panel();
    expect(await within(map).findByText('No open tasks within 3 km')).toBeVisible();
    await userEvent.click(within(map).getByRole('button', { name: 'Show within 5 km' }));
    expect(router.state.location.search).toBe('?area=near&radius=5&view=map');
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('radius_km')).toBe('5'));
  });

  test('an error offers to try again', async () => {
    let fail = true;
    feed(() =>
      fail
        ? HttpResponse.json(taskErrors.serverError, { status: 500 })
        : HttpResponse.json(feedPage(feedTasks)),
    );
    await renderRoute('/?view=map');
    const map = await panel();
    const alert = await within(map).findByRole('alert');
    expect(alert).toHaveTextContent('Tasks didn’t load on the map');
    fail = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await within(await areas()).findAllByRole('button')).toHaveLength(feedTasks.length);
    expect(within(map).queryByRole('alert')).toBeNull();
  });

  test('offline, the areas from this visit stay listed and the map says it needs a connection', async () => {
    feed(() => HttpResponse.json(feedPage(feedTasks)));
    await renderRoute('/?view=map');
    await within(await areas()).findAllByRole('button');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    const region = screen.getByRole('region', { name: 'Map of approximate task areas' });
    expect(
      within(region).getByText('The map needs a connection. The list still works.'),
    ).toBeVisible();
    const buttons = within(await areas()).getAllByRole('button');
    expect(buttons).toHaveLength(feedTasks.length);
    await userEvent.click(buttons[1]!);
    expect(
      within(screen.getByRole('group', { name: 'Selected area' })).getByRole('article'),
    ).toHaveTextContent(feedTasks[1]!.title);
  });
});
