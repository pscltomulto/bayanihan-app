import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import {
  applicant,
  benApplicationUlid,
  openPosterTask,
  people,
  posterWorkTask,
  questions,
  workUlid,
} from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { Applicant } from '@/tasks/types';

const path = `/applications/${benApplicationUlid}?task=${workUlid}`;

function given(extra: Partial<Applicant> = {}, task = openPosterTask({ applicant_count: 5 })) {
  let reads = 0;
  server.use(
    http.get(apiUrl(`/applications/${benApplicationUlid}`), () => {
      reads += 1;
      return HttpResponse.json({
        data: applicant('ben', benApplicationUlid, {
          poster_questions: 1,
          worker_questions: 1,
          ...extra,
        }),
      });
    }),
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: task })),
  );
  return () => reads;
}

function accept(answer: () => Response | Promise<Response>) {
  server.use(http.post(apiUrl(`/applications/${benApplicationUlid}/accept`), answer));
}

const refused = (status: number, code: string) =>
  HttpResponse.json({ message: code, code, errors: {} }, { status });

const pickButton = () => screen.findByRole('button', { name: 'Pick Ben for this task' });

function questioning(
  answer: () => Response,
  thread = questions,
  meta = { poster_questions: 1, worker_questions: 1, max_questions: 3 },
) {
  server.use(
    http.get(apiUrl(`/applications/${benApplicationUlid}/messages`), () =>
      HttpResponse.json({ data: thread, meta }),
    ),
    http.post(apiUrl(`/applications/${benApplicationUlid}/messages`), answer),
  );
}

async function ask(text: string) {
  const user = userEvent.setup();
  await renderRoute(path);
  await user.type(await screen.findByLabelText('Your question'), text);
  await user.click(screen.getByRole('button', { name: 'Send question' }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the poster’s questions', () => {
  test('masked text shows as the API sent it', async () => {
    given();
    questioning(
      () => HttpResponse.json({}, { status: 500 }),
      [
        {
          from: 'worker',
          body: 'Text me at [number hidden] po',
          created_at: '2027-01-13T06:05:00Z',
        },
      ],
    );
    await renderRoute(path);
    expect(await screen.findByText('Text me at [number hidden] po')).toBeVisible();
  });

  test('a 422 CONTENT_BLOCKED marks the question without naming the word', async () => {
    given();
    questioning(() =>
      HttpResponse.json(
        { message: 'x', code: 'CONTENT_BLOCKED', errors: { fields: ['body'] } },
        { status: 422 },
      ),
    );
    await ask('x');
    expect(
      await screen.findByText('Please reword this; it has words we don’t allow.'),
    ).toBeVisible();
  });

  test('a 429 counts down from Retry-After', async () => {
    given();
    questioning(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 250 } },
        { status: 429, headers: { 'Retry-After': '250' } },
      ),
    );
    await ask('Isa pa');
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many messages\. Try again in 4:1\d\./,
      ),
    );
  });

  test('the third question used closes the box', async () => {
    given({ poster_questions: 3 });
    questioning(() => HttpResponse.json({}, { status: 500 }), questions, {
      poster_questions: 3,
      worker_questions: 1,
      max_questions: 3,
    });
    await renderRoute(path);
    expect(await screen.findByText('You’ve asked 3 questions')).toBeVisible();
    expect(screen.queryByLabelText('Your question')).not.toBeInTheDocument();
  });
});

describe('the applicant', () => {
  test('shows trust, experience, distance band, start, the full note, the questions and a profile link', async () => {
    given();
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'Ben S.', level: 2 })).toBeVisible();
    expect(screen.getByText('21 tasks done')).toBeVisible();
    expect(await screen.findByText(`3 in ${openPosterTask().category.label}`)).toBeVisible();
    expect(screen.getByText('Under 1 km')).toBeVisible();
    expect(screen.getByText(/^Can start /)).toBeVisible();
    expect(
      screen.getByText('“Kaya ko po bukas ng umaga. May dala akong walis tingting at sako.”'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'See profile and reviews' })).toHaveAttribute(
      'href',
      `/users/${people.ben.ulid}`,
    );
    expect(await screen.findByText(questions[1]!.body)).toBeVisible();
    expect(screen.getByText('You have 2 of 3 questions left. Ben has 2.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}/applicants`,
    );
  });

  test('past-work photos open, and an expired link reloads the application at most once a minute', async () => {
    const reads = given({
      photos: [
        { url: 'https://files.example.test/a1.jpg', sort: 1 },
        { url: 'https://files.example.test/a2.jpg', sort: 2 },
        { url: 'https://files.example.test/a3.jpg', sort: 3 },
      ],
    });
    await renderRoute(path);
    const first = await screen.findByRole('button', { name: 'Past work 1 of 3' });
    expect(reads()).toBe(1);
    fireEvent.error(first.querySelector('img')!);
    await waitFor(() => expect(reads()).toBe(2));
    const again = await screen.findByRole('button', { name: 'Past work 2 of 3' });
    fireEvent.error(again.querySelector('img')!);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reads()).toBe(2);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    fireEvent.error(
      (await screen.findByRole('button', { name: 'Past work 3 of 3' })).querySelector('img')!,
    );
    await waitFor(() => expect(reads()).toBe(3));
  });

  test('a star is saved and its count limit comes from the API', async () => {
    given();
    server.use(
      http.post(apiUrl(`/applications/${benApplicationUlid}/shortlist`), () =>
        HttpResponse.json(
          { message: 'x', code: 'LIMIT_REACHED', errors: { limit: 'max_shortlist', max: 5 } },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Star Ben S.' }));
    expect(await screen.findByText('You can star up to 5. Remove one first.')).toBeVisible();

    server.use(
      http.post(apiUrl(`/applications/${benApplicationUlid}/shortlist`), () =>
        HttpResponse.json({
          data: {
            ulid: benApplicationUlid,
            shortlisted: true,
            shortlist_count: 1,
            max_shortlist: 5,
          },
        }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Star Ben S.' }));
    expect(await screen.findByText('Starred. Ben S. doesn’t see this.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Star Ben S.' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('without the task in the address there is nothing to pick from', async () => {
    given();
    await renderRoute(`/applications/${benApplicationUlid}`);
    await screen.findByRole('heading', { name: 'Ben S.', level: 2 });
    expect(screen.queryByRole('button', { name: /^Pick / })).not.toBeInTheDocument();
  });

  test('a worker already picked closes the questions and the pick', async () => {
    given({ status: 'accepted' }, posterWorkTask('assigned'));
    await renderRoute(path);
    await screen.findByRole('heading', { name: 'Ben S.', level: 2 });
    expect(await screen.findByText('Questions are closed now. Use the task chat.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Pick / })).not.toBeInTheDocument();
  });
});

describe('picking', () => {
  test('the sheet says what happens to the pin, the others and the API’s amounts, then opens the task', async () => {
    given();
    let accepted = 0;
    accept(() => {
      accepted += 1;
      return HttpResponse.json({ data: posterWorkTask('assigned') });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await user.click(await pickButton());
    const sheet = screen.getByRole('alertdialog', { name: 'Pick Ben S.?' });
    expect(sheet).toHaveTextContent('Ben gets the exact spot and a chat with you opens.');
    expect(sheet).toHaveTextContent(
      'The 4 others are told they weren’t picked. Applications close.',
    );
    expect(sheet).toHaveTextContent(
      'Your 400 pts stay held until you confirm the job is done; Ben then receives 380 pts after the 20 pts fee.',
    );
    expect(sheet).toHaveTextContent(
      'If Ben drops out before starting, you can pick again from the others.',
    );
    await user.click(within(sheet).getByRole('button', { name: 'Pick Ben' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(accepted).toBe(1);
    expect(
      await screen.findByText('Ben is your worker. Chat is open and Ben can see the exact spot.'),
    ).toBeVisible();
  });

  test.each([
    ['APPLICATION_NOT_PENDING', 'Ben withdrew', 'Back to applicants'],
    ['WORKER_UNAVAILABLE', 'Ben can’t take tasks right now', 'Back to applicants'],
    ['INVALID_TRANSITION', 'You already picked someone', 'Open the task'],
    ['DEADLINE_PASSED', 'The deadline has passed', 'Back to applicants'],
    ['TASK_UNDER_REVIEW', 'This task is being checked', 'Back to applicants'],
  ])('a 409 %s reads “%s”', async (code, title, action) => {
    given();
    accept(() => refused(409, code));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await pickButton());
    await user.click(screen.getByRole('button', { name: 'Pick Ben' }));
    const dialog = await screen.findByRole('alertdialog', { name: title });
    expect(within(dialog).getByRole('button', { name: action })).toBeVisible();
  });

  test('a lost answer keeps the sheet open with Try again, which picks once', async () => {
    given();
    let accepted = 0;
    accept(() => {
      accepted += 1;
      return accepted === 1
        ? HttpResponse.error()
        : HttpResponse.json({ data: posterWorkTask('assigned') });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await user.click(await pickButton());
    const sheet = screen.getByRole('alertdialog', { name: 'Pick Ben S.?' });
    await user.click(within(sheet).getByRole('button', { name: 'Pick Ben' }));
    await waitFor(() =>
      expect(within(sheet).getByRole('alert')).toHaveTextContent(
        'We couldn’t confirm that went through. Trying again is safe: it won’t happen twice.',
      ),
    );
    await user.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(accepted).toBe(2);
  });

  test('a 429 keeps the sheet open with the countdown and Pick off', async () => {
    given();
    accept(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 45 } },
        { status: 429, headers: { 'Retry-After': '45' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await pickButton());
    await user.click(screen.getByRole('button', { name: 'Pick Ben' }));
    const sheet = screen.getByRole('alertdialog', { name: 'Pick Ben S.?' });
    await waitFor(() =>
      expect(sheet.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many changes\. Try again in 0:4\d\./,
      ),
    );
    expect(within(sheet).getByRole('button', { name: 'Pick Ben' })).toBeDisabled();
  });

  test('while picking, the sheet stays open and its buttons wait', async () => {
    given();
    let release = () => {};
    accept(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(HttpResponse.json({ data: posterWorkTask('assigned') }));
        }),
    );
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await user.click(await pickButton());
    const sheet = screen.getByRole('alertdialog', { name: 'Pick Ben S.?' });
    await user.click(within(sheet).getByRole('button', { name: 'Pick Ben' }));
    await waitFor(() =>
      expect(within(sheet).getByRole('button', { name: 'Pick Ben' })).toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
    expect(within(sheet).getByRole('button', { name: 'Not yet' })).toBeDisabled();
    release();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
  });

  test('offline, Pick waits for a connection', async () => {
    given();
    await renderRoute(path);
    await pickButton();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('You’re offline. Picking needs a connection.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Pick Ben for this task' })).toBeDisabled();
  });
});
