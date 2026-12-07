import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { rememberSignedIn } from '@/auth/keep';
import { forgetPosition } from '@/tasks/feed';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { errors } from '@/test/msw/fixtures';
import { feedPage, feedTasks, nearFeedTasks, taskErrors } from '@/test/msw/tasks';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { renderRoute } from '@/test/renderRoute';

function as(user: Partial<Me>) {
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ data: { ...meExample, language: 'en', ...user } }),
    ),
  );
}

function feed(answer: (url: URL) => Response | Promise<Response>) {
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  forgetPosition();
  removeGeolocation();
});

const list = () => screen.getByRole('region', { name: 'Open tasks' });

describe('Browse list', () => {
  test('first open lists the newest tasks across Dumaguete without asking for a location', async () => {
    const geo = mockGeolocation({ latitude: 9.3, longitude: 123.3, accuracy: 30 });
    const seen = feed(() => HttpResponse.json(feedPage(feedTasks)));
    as({});
    await renderRoute('/');
    expect(await within(list()).findAllByRole('article')).toHaveLength(4);
    expect(seen[0]!.searchParams.toString()).toBe('sort=newest&per_page=20');
    expect(geo).not.toHaveBeenCalled();
    expect(screen.queryByText(/standing/i)).toBeNull();
  });

  test('Near me the first time asks the browser once, and nothing is sent until it answers', async () => {
    const geo = mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 30 });
    const seen = feed(() => HttpResponse.json(feedPage(nearFeedTasks)));
    as({});
    const { router } = await renderRoute('/?area=near');
    expect(geo).toHaveBeenCalledTimes(1);
    expect(await within(list()).findByText('Piapi · 0.4 km')).toBeVisible();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.searchParams.get('lat')).toBe('9.30680');
    expect(seen[0]!.searchParams.get('sort')).toBe('nearest');
    expect(seen[0]!.searchParams.get('radius_km')).toBe('3');
    expect(router.state.location.search).toBe('?area=near');
    expect(localStorage.getItem('bayanihan.browse.near')).toBe('1');
  });

  test('a remembered Near me is asked again on the next visit', async () => {
    localStorage.setItem('bayanihan.browse.near', '1');
    const geo = mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 30 });
    feed(() => HttpResponse.json(feedPage(nearFeedTasks)));
    as({});
    const { router } = await renderRoute('/');
    expect(await within(list()).findByText('Piapi · 0.4 km')).toBeVisible();
    expect(geo).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(router.state.location.search).toBe('?area=near'));
  });

  test('Near me refused by the browser falls back to all of Dumaguete and says why', async () => {
    mockGeolocation({ code: 1 });
    const seen = feed(() => HttpResponse.json(feedPage(feedTasks)));
    as({});
    const { router } = await renderRoute('/?area=near');
    expect(
      await screen.findByText(
        'Location is blocked. Turn it on in your browser settings, or pick a barangay.',
      ),
    ).toBeVisible();
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() => expect(seen[0]?.searchParams.get('sort')).toBe('newest'));
    expect(localStorage.getItem('bayanihan.browse.near')).toBeNull();
  });

  test('a barangay chosen lists that barangay only', async () => {
    const seen = feed(() => HttpResponse.json(feedPage(feedTasks.slice(1, 2))));
    as({});
    await renderRoute('/?barangay=daro');
    expect(await within(list()).findAllByRole('article')).toHaveLength(1);
    expect(seen[0]!.searchParams.toString()).toBe('barangay=daro&sort=newest&per_page=20');
  });

  test('filters on show as chips; each chip removes one filter and Clear removes both', async () => {
    const seen = feed(() => HttpResponse.json(feedPage(feedTasks.slice(2, 3))));
    as({});
    const { router } = await renderRoute('/?category=laundry&min=200');
    await within(list()).findAllByRole('article');
    expect(seen[0]!.searchParams.get('category')).toBe('laundry');
    expect(seen[0]!.searchParams.get('min_points')).toBe('200');

    await userEvent.click(await screen.findByRole('button', { name: 'Remove Laundry' }));
    expect(router.state.location.search).toBe('?min=200');
    await userEvent.click(screen.getByRole('button', { name: 'Remove 200+ pts' }));
    expect(router.state.location.search).toBe('');

    await act(() => router.navigate('/?category=laundry&min=500'));
    await userEvent.click(await screen.findByRole('button', { name: 'Clear' }));
    expect(router.state.location.search).toBe('');
  });

  test('a tier 0 account sees the setup card above the list', async () => {
    as({ tier: 0, missing: ['photo', 'barangay', 'bio', 'display_name'], can_post: false });
    await renderRoute('/');
    expect(screen.getByRole('region', { name: 'Finish your profile' })).toHaveTextContent(
      'To post and apply · 1 of 5 done',
    );
    expect(await within(list()).findAllByRole('article')).toHaveLength(4);
  });

  test('your own task is marked and opens your task page', async () => {
    feed(() =>
      HttpResponse.json(feedPage([{ ...feedTasks[0]!, is_mine: true, applicant_count: 2 }])),
    );
    as({});
    await renderRoute('/');
    const card = await within(list()).findByRole('article');
    expect(within(card).getByText('Your task')).toBeVisible();
    expect(within(card).getByText('2 applied')).toBeVisible();
    expect(within(card).queryByText('Ana R.')).toBeNull();
    expect(within(card).getByRole('link')).toHaveAttribute('href', `/tasks/${feedTasks[0]!.ulid}`);
  });

  test('first load shows card skeletons', async () => {
    feed(async () => {
      await delay('infinite');
      return HttpResponse.json(feedPage([]));
    });
    as({});
    await renderRoute('/');
    expect(await screen.findAllByTestId('card-skeleton')).toHaveLength(3);
  });

  test('pull to refresh asks for the first page again, with no cursor', async () => {
    const seen = feed((url) =>
      HttpResponse.json(feedPage(feedTasks, url.searchParams.get('cursor') ? null : 'c2')),
    );
    as({});
    await renderRoute('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Show more tasks' }));
    await waitFor(() => expect(seen).toHaveLength(2));

    const page = list().parentElement!;
    fireEvent.touchStart(page, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(page, { touches: [{ clientY: 220 }] });
    expect(screen.getByText('Pull to check for new tasks')).toBeVisible();
    fireEvent.touchEnd(page);
    await waitFor(() => expect(seen).toHaveLength(3));
    expect(seen[2]!.searchParams.has('cursor')).toBe(false);
    await waitFor(() => expect(within(list()).getAllByRole('article')).toHaveLength(4));
  });

  test('Browse turns off the browser’s own pull to refresh while it has its own, and gives it back on leaving', async () => {
    feed(() => HttpResponse.json(feedPage(feedTasks)));
    as({});
    const { router } = await renderRoute('/');
    await within(list()).findAllByRole('article');
    expect(document.documentElement.style.overscrollBehaviorY).toBe('contain');
    await act(() => router.navigate('/me'));
    expect(document.documentElement.style.overscrollBehaviorY).toBe('');
  });

  test('the next page follows the cursor, and the end of the list says so', async () => {
    const seen = feed((url) =>
      url.searchParams.get('cursor')
        ? HttpResponse.json(feedPage(feedTasks.slice(2)))
        : HttpResponse.json(feedPage(feedTasks.slice(0, 2), 'c2')),
    );
    as({});
    await renderRoute('/');
    expect(await within(list()).findAllByRole('article')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Show more tasks' }));
    expect(await within(list()).findAllByRole('article')).toHaveLength(4);
    expect(seen[1]!.searchParams.get('cursor')).toBe('c2');
    expect(screen.getByText('That’s every open task in Dumaguete.')).toBeVisible();
  });

  test('a short page whose end stays in view still loads every page', async () => {
    // As a browser does: each observer reports once when it starts, then only on a change.
    // With a short list nothing scrolls, so the end of the list never leaves the viewport.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private report: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.report(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    const seen = feed((url) => {
      const cursor = url.searchParams.get('cursor');
      if (!cursor) return HttpResponse.json(feedPage(feedTasks.slice(0, 1), 'c2'));
      if (cursor === 'c2') return HttpResponse.json(feedPage(feedTasks.slice(1, 2), 'c3'));
      return HttpResponse.json(feedPage(feedTasks.slice(2)));
    });
    as({});
    await renderRoute('/');
    expect(await screen.findByText('That’s every open task in Dumaguete.')).toBeVisible();
    expect(within(list()).getAllByRole('article')).toHaveLength(4);
    expect(seen.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'c2', 'c3']);
  });

  test('the end of a Near me list offers the next distance', async () => {
    mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 30 });
    const seen = feed(() => HttpResponse.json(feedPage(nearFeedTasks)));
    as({});
    const { router } = await renderRoute('/?area=near');
    expect(await screen.findByText('That’s every open task within 3 km.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Show within 5 km' }));
    expect(router.state.location.search).toBe('?area=near&radius=5');
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('radius_km')).toBe('5'));
  });

  test('a quiet day offers a wider area or posting a task', async () => {
    mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 30 });
    const seen = feed(() => HttpResponse.json(feedPage([])));
    as({});
    const { router } = await renderRoute('/?area=near');
    expect(await screen.findByRole('heading', { name: 'Quiet day near you' })).toBeVisible();
    expect(within(list()).getByRole('link', { name: 'Post a task' })).toHaveAttribute(
      'href',
      '/post',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show tasks within 10 km' }));
    expect(router.state.location.search).toBe('?area=near&radius=10');
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('radius_km')).toBe('10'));
  });

  test('nothing matching the filters names them and clears them', async () => {
    feed(() => HttpResponse.json(feedPage([])));
    as({});
    const { router } = await renderRoute('/?category=laundry&min=500');
    expect(
      await screen.findByRole('heading', { name: 'No tasks match your filters' }),
    ).toBeVisible();
    expect(
      await screen.findByText('Laundry · 500+ pts. Remove a filter to see more.'),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.state.location.search).toBe('');
  });

  test('an error keeps the filters and retries', async () => {
    let fail = true;
    feed(() =>
      fail
        ? HttpResponse.json(taskErrors.serverError, { status: 500 })
        : HttpResponse.json(feedPage(feedTasks)),
    );
    as({});
    const { router } = await renderRoute('/?category=laundry');
    expect(
      await screen.findByRole('heading', { name: 'Tasks didn’t load' }, { timeout: 8000 }),
    ).toBeVisible();
    expect(
      screen.getByText('Something went wrong on our side. Your filters are kept.'),
    ).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await within(list()).findAllByRole('article')).toHaveLength(4);
    expect(router.state.location.search).toBe('?category=laundry');
  });

  test('offline, the tasks from this visit stay with the time they were loaded', async () => {
    as({});
    await renderRoute('/');
    await within(list()).findAllByRole('article');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
      /You are offline\. Showing tasks from \d{1,2}:\d{2} (AM|PM)\. Some may be taken already\./,
    );
    expect(within(list()).getAllByRole('article')).toHaveLength(4);
  });

  test('opened offline with nothing loaded, Browse says it needs a connection', async () => {
    rememberSignedIn();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    as({});
    await renderRoute('/');
    expect(await screen.findByRole('heading', { name: 'Tasks need a connection' })).toBeVisible();
  });

  test('a 429 keeps the list and counts down to the next try', async () => {
    let refuse = false;
    feed(() =>
      refuse
        ? HttpResponse.json({ ...errors.tooMany, errors: { retry_after: 30 } }, { status: 429 })
        : HttpResponse.json(feedPage(feedTasks)),
    );
    as({});
    await renderRoute('/');
    await within(list()).findAllByRole('article');
    refuse = true;
    const page = list().parentElement!;
    fireEvent.touchStart(page, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(page, { touches: [{ clientY: 220 }] });
    fireEvent.touchEnd(page);
    const notice = await screen.findByText(/Too many refreshes in a short time\./);
    expect(notice).toHaveTextContent(/Try again in 0:(30|29)\./);
    expect(within(list()).getAllByRole('article')).toHaveLength(4);
  });
});
