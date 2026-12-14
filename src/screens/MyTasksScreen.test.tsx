import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { card, myApplication, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { MyApplication, MyTaskCard } from '@/tasks/types';

type Answer = (url: URL) => Response;

function list(path: string, answer: Answer) {
  const seen: URL[] = [];
  server.use(
    http.get(apiUrl(path), ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return answer(url);
    }),
  );
  return seen;
}

const page = <T,>(data: T[], next: string | null = null) =>
  HttpResponse.json({ data, meta: { next_cursor: next, per_page: 20 } });

function cardAs(ulid: string, title: string, status: MyTaskCard['status'], extra = {}) {
  return card(status, { ulid, title, ...extra });
}

function applicationAs(ulid: string, title: string, extra: Partial<MyApplication> = {}) {
  const base = myApplication();
  return myApplication({ ulid, task: { ...base.task, ulid: workUlid, title }, ...extra });
}

const rows = () =>
  within(screen.getByRole('list', { name: /^(Posted|Applied)$/ })).getAllByRole('listitem');

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('My tasks › Posted', () => {
  test('Open shows the waiting count and the pick-by chip, from status=open', async () => {
    const seen = list('/me/tasks', () =>
      page([
        cardAs('01JC4T000000000000000000A1', 'Clean the roof gutter', 'open', {
          applicant_count: 5,
          deadline_at: '2099-11-26T09:00:00Z',
        }),
        cardAs('01JC4T000000000000000000A2', 'Buy medicine at Robinsons', 'open', {
          applicant_count: 0,
          deadline_at: '2099-11-28T09:00:00Z',
        }),
      ]),
    );
    await renderRoute('/my-tasks');
    expect(await screen.findByRole('link', { name: 'Clean the roof gutter' })).toHaveAttribute(
      'href',
      '/tasks/01JC4T000000000000000000A1',
    );
    expect(seen[0]!.searchParams.get('status')).toBe('open');
    expect(rows()[0]).toHaveTextContent('5 waiting');
    expect(rows()[0]).toHaveTextContent('Pick by Thu 26 Nov');
    expect(rows()[1]).toHaveTextContent('No applicants yet');
    expect(screen.getByRole('radio', { name: 'Open' })).toHaveAttribute('aria-checked', 'true');
  });

  test('inside the last 6 hours before the pick-by time the chip says how long is left', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T00:00:00Z') });
    list('/me/tasks', () =>
      page([
        cardAs('01JC4T000000000000000000A1', 'Clean the roof gutter', 'open', {
          applicant_count: 2,
          deadline_at: '2027-01-15T09:00:00Z',
        }),
      ]),
    );
    await renderRoute('/my-tasks');
    expect(await screen.findByText(/Pick by Today, 11:00 AM · 3 h left/)).toBeInTheDocument();
  });

  test('Active, Done and Cancelled each ask for their own group and show the status word', async () => {
    const seen = list('/me/tasks', (url) => {
      const status = url.searchParams.get('status');
      const map = {
        active: cardAs('01JC4T000000000000000000B1', 'Water the plants', 'proof_submitted'),
        completed: cardAs('01JC4T000000000000000000B2', 'Wash a sedan', 'completed'),
        cancelled: cardAs('01JC4T000000000000000000B3', 'Fix the gate', 'cancelled'),
        open: cardAs('01JC4T000000000000000000B4', 'Open one', 'open'),
      } as Record<string, MyTaskCard>;
      return page([map[status!]!]);
    });
    const user = userEvent.setup();
    await renderRoute('/my-tasks');
    await screen.findByText('Open one');
    await user.click(screen.getByRole('radio', { name: 'Active' }));
    expect(await screen.findByText('Water the plants')).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('Work sent');
    await user.click(screen.getByRole('radio', { name: 'Done' }));
    expect(await screen.findByText('Wash a sedan')).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('Paid');
    await user.click(screen.getByRole('radio', { name: 'Cancelled' }));
    expect(await screen.findByText('Fix the gate')).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('Cancelled');
    expect(seen.map((url) => url.searchParams.get('status'))).toEqual([
      'open',
      'active',
      'completed',
      'cancelled',
    ]);
  });

  test('a held post reads “Being checked”', async () => {
    list('/me/tasks', () =>
      page([cardAs('01JC4T000000000000000000C1', 'Held one', 'open', { moderation: 'held' })]),
    );
    await renderRoute('/my-tasks');
    expect(await screen.findByText('Being checked')).toBeInTheDocument();
    expect(screen.queryByText(/Pick by/)).not.toBeInTheDocument();
  });

  test('loading shows a placeholder until the list arrives', async () => {
    let release = () => {};
    server.use(
      http.get(
        apiUrl('/me/tasks'),
        () =>
          new Promise<Response>((resolve) => {
            release = () =>
              resolve(
                page([cardAs('01JC4T000000000000000000L1', 'Clean the roof gutter', 'open')]),
              );
          }),
      ),
    );
    await renderRoute('/my-tasks');
    expect(await screen.findByRole('status', { name: 'Loading your tasks' })).toBeVisible();
    release();
    expect(await screen.findByText('Clean the roof gutter')).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading your tasks' })).not.toBeInTheDocument();
  });

  test('empty Open offers to post a task', async () => {
    list('/me/tasks', () => page([]));
    await renderRoute('/my-tasks');
    expect(await screen.findByRole('heading', { name: 'No open tasks' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Post a task' }),
    ).toHaveAttribute('href', '/post');
  });

  test('the next page comes from meta.next_cursor', async () => {
    const seen = list('/me/tasks', (url) =>
      url.searchParams.get('cursor')
        ? page([cardAs('01JC4T000000000000000000D2', 'Second page', 'open')])
        : page([cardAs('01JC4T000000000000000000D1', 'First page', 'open')], 'abc'),
    );
    const user = userEvent.setup();
    await renderRoute('/my-tasks');
    await screen.findByText('First page');
    await user.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Second page')).toBeInTheDocument();
    expect(seen[1]!.searchParams.get('cursor')).toBe('abc');
  });

  test('an error offers Try again', async () => {
    let fail = true;
    list('/me/tasks', () =>
      fail
        ? HttpResponse.json({ message: 'Server Error' }, { status: 500 })
        : page([cardAs('01JC4T000000000000000000E1', 'Back again', 'open')]),
    );
    const user = userEvent.setup();
    await renderRoute('/my-tasks');
    expect(
      await screen.findByRole('heading', { name: 'Couldn’t load your tasks' }),
    ).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Back again')).toBeInTheDocument();
  });

  test('a 429 shows the wait from Retry-After', async () => {
    list('/me/tasks', () =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 30 } },
        { status: 429, headers: { 'Retry-After': '30' } },
      ),
    );
    await renderRoute('/my-tasks');
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /^Too many refreshes\. Try again in 0:(30|29)\.$/,
      ),
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
  });
});

describe('My tasks › Applied', () => {
  test('Active lists jobs with their status, then waiting applications; a picked application is not listed twice', async () => {
    const jobs = list('/me/jobs', () =>
      page([
        cardAs('01JC4T000000000000000000F1', 'Clean the roof gutter', 'proof_submitted', {
          is_mine: false,
        }),
      ]),
    );
    const applications = list('/me/applications', () =>
      page([
        applicationAs('01JC4A000000000000000000F2', 'Carry groceries', {
          poster_questions: 1,
          worker_questions: 0,
        }),
        applicationAs('01JC4A000000000000000000F3', 'Clean the roof gutter', {
          status: 'accepted',
        }),
      ]),
    );
    await renderRoute('/my-tasks?tab=applied');
    await screen.findByText('Carry groceries');
    expect(jobs[0]!.searchParams.get('status')).toBe('active');
    expect(applications[0]!.searchParams.get('status')).toBe('active');
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent('Work sent');
    expect(rows()[0]).toHaveTextContent('Picked for you');
    expect(within(rows()[0]!).getByRole('link')).toHaveAttribute(
      'href',
      '/tasks/01JC4T000000000000000000F1',
    );
    expect(rows()[1]).toHaveTextContent('Waiting');
    expect(rows()[1]).toHaveTextContent('1 question from the poster');
    expect(within(rows()[1]!).getByRole('link')).toHaveAttribute(
      'href',
      '/applications/01JC4A000000000000000000F2',
    );
  });

  test('Closed rows say why and do not open', async () => {
    list('/me/jobs', () => page([]));
    list('/me/applications', () =>
      page([
        applicationAs('01JC4A000000000000000000G1', 'Deliver rice sacks', {
          status: 'not_selected',
        }),
        applicationAs('01JC4A000000000000000000G2', 'Fix the gate latch', { status: 'withdrawn' }),
        applicationAs('01JC4A000000000000000000G3', 'Wash two motorbikes', { status: 'expired' }),
        applicationAs('01JC4A000000000000000000G4', 'Paint the fence', { status: 'released' }),
      ]),
    );
    await renderRoute('/my-tasks?tab=applied&show=closed');
    await screen.findByText('Deliver rice sacks');
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Not picked.*Someone else was picked/),
      expect.stringMatching(/Withdrawn.*You withdrew · can’t reapply/),
      expect.stringMatching(/Closed.*The task closed/),
      expect.stringMatching(/Dropped out.*You dropped out · can’t reapply/),
    ]);
    expect(screen.queryAllByRole('link', { name: /Deliver|Fix|Wash|Paint/ })).toEqual([]);
  });

  test('empty Applied points to Browse', async () => {
    list('/me/jobs', () => page([]));
    list('/me/applications', () => page([]));
    await renderRoute('/my-tasks?tab=applied');
    expect(await screen.findByRole('heading', { name: 'No applications yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse tasks' })).toHaveAttribute('href', '/');
  });

  test('a later list waits until the one above has no more pages, so the order is kept', async () => {
    list('/me/jobs', (url) =>
      url.searchParams.get('cursor')
        ? page([cardAs('01JC4T000000000000000000H2', 'Job two', 'assigned', { is_mine: false })])
        : page(
            [cardAs('01JC4T000000000000000000H1', 'Job one', 'assigned', { is_mine: false })],
            'next',
          ),
    );
    list('/me/applications', () =>
      page([applicationAs('01JC4A000000000000000000H3', 'Application one')]),
    );
    const user = userEvent.setup();
    await renderRoute('/my-tasks?tab=applied');
    await screen.findByText('Job one');
    expect(screen.queryByText('Application one')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show more' }));
    await screen.findByText('Application one');
    expect(rows().map((row) => within(row).getByRole('heading').textContent)).toEqual([
      'Job one',
      'Job two',
      'Application one',
    ]);
  });
});

test('offline, the rows from this visit stay with the time they were loaded', async () => {
  list('/me/tasks', () => page([cardAs('01JC4T000000000000000000J1', 'Loaded before', 'open')]));
  await renderRoute('/my-tasks');
  await screen.findByText('Loaded before');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
  expect(screen.getByText(/You are offline\./).closest('p')).toHaveTextContent(
    /You are offline\. Showing your tasks from \d{1,2}:\d{2} (AM|PM)\./,
  );
  expect(screen.getByText('Loaded before')).toBeInTheDocument();
});
