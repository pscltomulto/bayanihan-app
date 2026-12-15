import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import {
  applicant,
  benApplicationUlid,
  carlaApplicationUlid,
  openPosterTask,
  openPublicTask,
  workUlid,
} from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { Applicant } from '@/tasks/types';

const path = `/tasks/${workUlid}/applicants`;
const ben = applicant('ben', benApplicationUlid);
const carla = applicant('carla', carlaApplicationUlid);

function given(
  rows: Applicant[],
  meta: { count?: number; shortlist_count?: number } = {},
  task = openPosterTask({ applicant_count: rows.length }),
) {
  const asked: URL[] = [];
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: task })),
    http.get(apiUrl(`/tasks/${workUlid}/applications`), ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json({
        data: rows,
        meta: {
          sort: 'best_match',
          count: rows.length,
          shortlist_count: 0,
          max_shortlist: 5,
          ...meta,
        },
      });
    }),
  );
  return asked;
}

const names = async () => {
  const list = await screen.findByRole('list', { name: 'Applicants' });
  return within(list)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
};

describe('the list', () => {
  test('keeps the order the API sends and never shows standing, even when a field slips through', async () => {
    given([{ ...carla, standing: 87 } as Applicant, { ...ben, standing: 64 } as Applicant]);
    await renderRoute(path);
    expect(await names()).toEqual(['Carla M.', 'Ben S.']);
    expect(document.body).not.toHaveTextContent(/standing|\b87\b|\b64\b/i);
  });

  test('a card shows trust, experience in the category, distance band, start, note and questions', async () => {
    given([{ ...ben, poster_questions: 1, worker_questions: 1 }]);
    await renderRoute(path);
    const card = (await screen.findByRole('heading', { name: 'Ben S.' })).closest('article')!;
    expect(card).toHaveTextContent('21 tasks done');
    expect(card).toHaveTextContent(`3 in ${openPosterTask().category.label}`);
    expect(card).toHaveTextContent('Under 1 km');
    expect(card).toHaveTextContent(`“${ben.note}”`);
    expect(card).toHaveTextContent('2 questions');
    expect(within(card).getByRole('link', { name: 'View Ben S.' })).toHaveAttribute(
      'href',
      `/applications/${benApplicationUlid}?task=${workUlid}`,
    );
  });

  test('the header shows the held points, the count and the pick-by time', async () => {
    given([ben, carla]);
    await renderRoute(path);
    await names();
    const header = screen
      .getByRole('heading', { name: openPosterTask().title })
      .closest('section')!;
    expect(header).toHaveTextContent('2 applied');
    expect(header).toHaveTextContent(/held/);
    expect(header).toHaveTextContent(/Pick by/);
  });

  test('no applicants yet', async () => {
    given([]);
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'No one has applied yet' })).toBeVisible();
  });

  test('a reopened task tells the poster to pick again', async () => {
    given([ben], {}, openPosterTask({ applicant_count: 1, reopen_count: 1 }));
    await renderRoute(path);
    expect(
      await screen.findByText('Your worker dropped out before starting. Pick someone else.'),
    ).toBeVisible();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
});

describe('the header and the list’s own states', () => {
  const header = () =>
    screen.getByRole('heading', { name: openPosterTask().title }).closest('section')!;

  test('full reads the count against 15', async () => {
    given(
      [ben],
      {},
      openPosterTask({
        applicant_count: 15,
        applications_open: false,
        applications_closed_reason: 'full',
      }),
    );
    await renderRoute(path);
    await names();
    expect(header()).toHaveTextContent('Full · 15 of 15');
  });

  test('the list is read again every 15 s while the task is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const asked = given([ben]);
    await renderRoute(path);
    await names();
    const first = asked.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    expect(asked.length).toBeGreaterThanOrEqual(first + 2);
  });

  test('closed by the poster says so', async () => {
    given(
      [ben],
      {},
      openPosterTask({
        applicant_count: 1,
        applications_open: false,
        applications_closed_reason: 'poster_closed',
      }),
    );
    await renderRoute(path);
    await names();
    expect(header()).toHaveTextContent('Closed by you');
  });

  test('inside the last 6 hours before the pick-by time the chip says how long is left', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T00:00:00Z') });
    given([ben], {}, openPosterTask({ applicant_count: 1, deadline_at: '2027-01-15T09:00:00Z' }));
    await renderRoute(path);
    await names();
    expect(header()).toHaveTextContent(/Pick by Today, 11:00 AM · 3 h left/);
  });

  test('loading says so until the list arrives', async () => {
    let release = () => {};
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ data: openPosterTask({ applicant_count: 1 }) }),
      ),
      http.get(
        apiUrl(`/tasks/${workUlid}/applications`),
        () =>
          new Promise<Response>((resolve) => {
            release = () =>
              resolve(
                HttpResponse.json({
                  data: [ben],
                  meta: { sort: 'best_match', count: 1, shortlist_count: 0, max_shortlist: 5 },
                }),
              );
          }),
      ),
    );
    await renderRoute(path);
    await screen.findByRole('heading', { name: openPosterTask().title });
    expect(screen.getByText('Loading the applicants')).toBeVisible();
    release();
    expect(await names()).toEqual(['Ben S.']);
  });

  test('an error offers Try again, which asks once more', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ data: openPosterTask({ applicant_count: 1 }) }),
      ),
      http.get(apiUrl(`/tasks/${workUlid}/applications`), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { message: 'Bad request.', code: 'BAD_REQUEST', errors: {} },
              { status: 400 },
            )
          : HttpResponse.json({
              data: [ben],
              meta: { sort: 'best_match', count: 1, shortlist_count: 0, max_shortlist: 5 },
            });
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'Couldn’t load the applicants' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await names()).toEqual(['Ben S.']);
  });

  test('offline, the list from this visit stays and the menu waits for a connection', async () => {
    given([ben]);
    await renderRoute(path);
    await names();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await screen.findByText(
        /^Applicants as of \d{1,2}:\d\d [AP]M\. Picking needs a connection\.$/,
      ),
    ).toBeVisible();
    expect(await names()).toEqual(['Ben S.']);
    await userEvent.setup().click(screen.getByRole('button', { name: 'More actions' }));
    for (const name of ['Close applications', 'Cancel task']) {
      expect(await screen.findByRole('menuitem', { name })).toHaveAttribute('data-disabled');
    }
  });
});

describe('sorting and filters', () => {
  test('the sheet sends sort, verified_only and min_rating, and each filter shows as a removable chip', async () => {
    const asked = given([ben, carla]);
    const user = userEvent.setup();
    await renderRoute(path);
    await names();
    await user.click(screen.getByRole('button', { name: 'Sort: Best match' }));
    const sheet = screen.getByRole('dialog', { name: 'Sort and filter' });
    await user.click(within(sheet).getByRole('radio', { name: /Nearest/ }));
    await user.click(within(sheet).getByRole('switch', { name: 'ID verified only' }));
    await user.click(within(sheet).getByRole('switch', { name: '4 stars and up' }));
    await user.click(within(sheet).getByRole('button', { name: 'Show applicants' }));

    await waitFor(() =>
      expect(asked.at(-1)?.search).toBe('?sort=nearest&verified_only=1&min_rating=4'),
    );
    expect(screen.getByRole('button', { name: 'Sort: Nearest' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Remove filter: 4★+' }));
    await waitFor(() => expect(asked.at(-1)?.search).toBe('?sort=nearest&verified_only=1'));
    expect(screen.getByRole('button', { name: 'Remove filter: ID verified' })).toBeVisible();
  });

  test('filters that match no one offer to clear them', async () => {
    const asked = given([], { count: 0 }, openPosterTask({ applicant_count: 5 }));
    const user = userEvent.setup();
    await renderRoute(`${path}?verified=1&rating=4`);
    // count 0 under filters still means five people applied: the empty state reads from the task.
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/applications`), ({ request }) => {
        asked.push(new URL(request.url));
        const filtered = new URL(request.url).searchParams.has('verified_only');
        return HttpResponse.json({
          data: filtered ? [] : [ben],
          meta: {
            sort: 'best_match',
            count: filtered ? 0 : 1,
            shortlist_count: 0,
            max_shortlist: 5,
          },
        });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Remove filter: 4★+' }));
    expect(
      await screen.findByRole('heading', { name: 'No one matches these filters' }),
    ).toBeVisible();
    expect(screen.getByText('5 people applied. Try removing a filter.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await names()).toEqual(['Ben S.']);
    expect(asked.at(-1)?.search).toBe('?sort=best_match');
  });
});

describe('stars', () => {
  test('starring saves on the API, updates the count, and says the worker can’t see it', async () => {
    given([ben, carla], { shortlist_count: 1 });
    let sent: unknown = null;
    server.use(
      http.post(apiUrl(`/applications/${benApplicationUlid}/shortlist`), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          data: {
            ulid: benApplicationUlid,
            shortlisted: true,
            shortlist_count: 2,
            max_shortlist: 5,
          },
        });
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    expect(await screen.findByRole('button', { name: 'Starred 1/5' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Star Ben S.' }));
    expect(sent).toEqual({ shortlisted: true });
    expect(await screen.findByRole('button', { name: 'Starred 2/5' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Star Ben S.' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Starred. Ben S. doesn’t see this.')).toBeVisible();
  });

  test('Starred only shows the starred, on the phone', async () => {
    given([{ ...ben, shortlisted: true }, carla], { shortlist_count: 1 });
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Starred 1/5' }));
    expect(await names()).toEqual(['Ben S.']);
  });

  test('a sixth star meets the API’s LIMIT_REACHED and says why', async () => {
    given([ben], { shortlist_count: 4 });
    server.use(
      http.post(apiUrl(`/applications/${benApplicationUlid}/shortlist`), () =>
        HttpResponse.json(
          {
            message: 'LIMIT_REACHED',
            code: 'LIMIT_REACHED',
            errors: { limit: 'max_shortlist', max: 5 },
          },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Star Ben S.' }));
    expect(await screen.findByText('You can star up to 5. Remove one first.')).toBeVisible();
  });

  test('a 429 counts down and holds further decisions', async () => {
    given([ben, carla]);
    server.use(
      http.post(apiUrl(`/applications/${benApplicationUlid}/shortlist`), () =>
        HttpResponse.json(
          { ...errors.tooMany, errors: { retry_after: 45 } },
          { status: 429, headers: { 'Retry-After': '45' } },
        ),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Star Ben S.' }));
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many changes\. Try again in 0:4\d\./,
      ),
    );
  });
});

describe('the ⋯ menu', () => {
  test('Close applications asks first, then the API closes them', async () => {
    given([ben, carla]);
    let closed = 0;
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/applications/close`), () => {
        closed += 1;
        return HttpResponse.json({
          data: openPosterTask({
            applications_open: false,
            applications_closed_reason: 'poster_closed',
          }),
        });
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await names();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Close applications' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Close applications?' });
    expect(dialog).toHaveTextContent(
      'You can still pick from the 2 who did. This can’t be undone.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Applications closed. You can still pick.')).toBeVisible();
    expect(closed).toBe(1);
  });

  test('Cancel task warns about standing while people wait, then lands on the cancelled list', async () => {
    given([ben, carla]);
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/cancel`), () =>
        HttpResponse.json({ data: openPosterTask({ status: 'cancelled' }) }),
      ),
    );
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await names();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Cancel task' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel this task?' });
    expect(dialog).toHaveTextContent(
      'Cancelling while people are waiting can lower your standing (only you see it).',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancel task' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/my-tasks'));
    expect(router.state.location.search).toBe('?show=cancelled');
  });

  test('a cancel that meets a pick from another device opens the task instead', async () => {
    given([ben]);
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/cancel`), () =>
        HttpResponse.json(
          { message: 'x', code: 'INVALID_TRANSITION', errors: { status: 'assigned' } },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await names();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Cancel task' }));
    await user.click(screen.getByRole('button', { name: 'Cancel task' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'This task can’t be cancelled here' }),
    ).toBeVisible();
  });

  test('Show not picked too asks the API for every status', async () => {
    const asked = given([ben, { ...carla, status: 'withdrawn' }]);
    const user = userEvent.setup();
    await renderRoute(path);
    await names();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Show not picked too' }));
    await waitFor(() => expect(asked.at(-1)?.searchParams.get('status')).toBe('all'));
    expect(screen.getByText('Withdrew')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Star Carla M.' })).not.toBeInTheDocument();
  });
});

describe('who sees it', () => {
  test('someone who is not the poster is sent to the task', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: openPublicTask() })),
    );
    await renderRoute(path);
    expect(await screen.findByRole('link', { name: 'Open the task' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}`,
    );
    expect(screen.queryByRole('list', { name: 'Applicants' })).not.toBeInTheDocument();
  });

  test('a removed task says so', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ message: 'x', code: 'NOT_FOUND' }, { status: 404 }),
      ),
    );
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'This task is no longer available' }),
    ).toBeVisible();
  });
});
