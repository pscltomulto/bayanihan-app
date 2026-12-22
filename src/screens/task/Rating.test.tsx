import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test } from 'vitest';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { rating, ratingBlock } from '@/test/msw/trust';
import { posterWorkTask, workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { TaskDetail } from '@/tasks/types';
import { useRef, useState } from 'react';
import { RatingSheet } from './Rating';

const path = `/tasks/${workUlid}`;

afterEach(() => {
  act(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
  });
});

function given(task: TaskDetail) {
  const current = { task };
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: current.task })),
  );
  return current;
}

function rates(answer: (body: unknown) => Response) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl(`/tasks/${workUlid}/rating`), async ({ request }) => {
      const body = await request.json();
      bodies.push(body);
      return answer(body);
    }),
  );
  return bodies;
}

const card = () => screen.findByRole('region', { name: 'How was working with Ben?' });

async function openSheet() {
  await userEvent.click(within(await card()).getByRole('button', { name: 'Rate Ben' }));
  return screen.findByRole('dialog', { name: 'Rate Ben' });
}

describe('Rating each other', () => {
  test('the card says until when, and when Ben sees the stars', async () => {
    given(posterWorkTask('completed'));
    await renderRoute(path);
    expect(await card()).toHaveTextContent(
      'How was working with Ben?Rate by 29 Jan, 11:05 AM. Ben sees your stars only after rating you too, or after 22 Jan, 11:05 AM.',
    );
  });

  test('the sheet: send waits for a star, then sends the stars and comment once', async () => {
    const current = given(posterWorkTask('completed'));
    const bodies = rates(() => {
      current.task = posterWorkTask('completed', {
        rating: ratingBlock({
          mine: rating({ stars: 5, comment: 'Salamat Ben!' }),
          can_rate: false,
        }),
      });
      return HttpResponse.json({ data: rating({ stars: 5 }) }, { status: 201 });
    });
    await renderRoute(path);
    const sheet = await openSheet();
    expect(sheet).toHaveTextContent('For Linis ng bakuran sa Calindagan · as worker');
    expect(within(sheet).getByText('Choose 1 to 5 stars first.')).toBeVisible();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(bodies).toHaveLength(0);
    await userEvent.click(within(sheet).getByRole('radio', { name: '5 of 5: Great' }));
    expect(within(sheet).getByText('Great')).toBeVisible();
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Comment' }), 'Salamat Ben!');
    expect(within(sheet).getByText('12/300')).toBeVisible();
    expect(within(sheet).getByText('You can’t change it after sending.')).toBeVisible();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(bodies).toEqual([{ stars: 5, comment: 'Salamat Ben!' }]);
    const sent = await screen.findByRole('region', { name: 'How was working with Ben?' });
    await waitFor(() => expect(sent).toHaveTextContent('Your rating for BenHidden'));
    expect(sent).toHaveTextContent(
      'Ben sees it after rating you, or on 22 Jan, 11:05 AM, whichever comes first.',
    );
    expect(within(sent).getByRole('img', { name: '5 of 5: Great' })).toBeVisible();
    expect(within(sent).queryByRole('button', { name: 'Rate Ben' })).toBeNull();
  });

  test('after sending, focus lands on the rating card, which now says what was sent', async () => {
    const current = given(posterWorkTask('completed'));
    rates(() => {
      current.task = posterWorkTask('completed', {
        rating: ratingBlock({ mine: rating({ stars: 4 }), can_rate: false }),
      });
      return HttpResponse.json({ data: rating({ stars: 4 }) }, { status: 201 });
    });
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '4 of 5: Good' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const sent = await card();
    await waitFor(() => expect(sent).toHaveFocus());
    await waitFor(() => expect(sent).toHaveTextContent('Your rating for BenHidden'));
  });

  test('a send is remembered for that close only: a later close returns focus to what opened the sheet', async () => {
    rates(() => HttpResponse.json({ data: rating({ stars: 4 }) }, { status: 201 }));
    const task = posterWorkTask('completed');
    function Harness() {
      const [open, setOpen] = useState(false);
      const section = useRef<HTMLElement | null>(null);
      return (
        <section ref={section} tabIndex={-1} aria-label="Card">
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <RatingSheet
            task={task}
            other="Ben"
            open={open}
            onOpenChange={setOpen}
            returnTo={section}
          />
        </section>
      );
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Harness />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    let sheet = await screen.findByRole('dialog');
    await userEvent.click(within(sheet).getByRole('radio', { name: '4 of 5: Good' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('region', { name: 'Card' })).toHaveFocus());
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    sheet = await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus());
  });

  test('both rated: both visible', async () => {
    given(
      posterWorkTask('completed', {
        rating: ratingBlock({
          mine: rating({ visible: true }),
          theirs: rating({
            visible: true,
            stars: 5,
            comment: 'Clear instructions.',
            role_of_rated: 'poster',
          }),
          can_rate: false,
        }),
      }),
    );
    await renderRoute(path);
    const region = await card();
    expect(region).toHaveTextContent('You rated BenVisible');
    expect(region).toHaveTextContent('Ben rated youVisible');
    expect(region).toHaveTextContent('“Clear instructions.”');
  });

  test('theirs shows after 7 days while I can still rate', async () => {
    given(
      workerTask('completed', {
        rating: ratingBlock({ theirs: rating({ visible: true, role_of_rated: 'worker' }) }),
      }),
    );
    await renderRoute(path);
    const region = await screen.findByRole('region', { name: 'How was working with Ana?' });
    expect(region).toHaveTextContent('Ana rated youVisible');
    expect(region).toHaveTextContent(
      'It’s been 7 days, so it shows on your profile. You can still rate Ana until 29 Jan, 11:05 AM.',
    );
    expect(within(region).getByRole('button', { name: 'Rate Ana' })).toBeVisible();
  });

  test('closed without a rating says so, with no button', async () => {
    given(posterWorkTask('completed', { rating: ratingBlock({ can_rate: false }) }));
    await renderRoute(path);
    const region = await card();
    expect(region).toHaveTextContent('Rating closedRating was open until 29 Jan, 11:05 AM.');
    expect(within(region).queryByRole('button')).toBeNull();
  });

  test('no rating block (a refund decided the task): no card', async () => {
    given(posterWorkTask('completed', { rating: null }));
    await renderRoute(path);
    await screen.findByRole('heading', { name: 'Linis ng bakuran sa Calindagan' });
    expect(screen.queryByRole('region', { name: 'How was working with Ben?' })).toBeNull();
  });

  test.each([
    [
      { message: 'x', code: 'RATING_CLOSED', errors: { rate_until: '2027-01-29T03:05:00Z' } },
      409,
      'Rating for this task has closed. It was open until 29 Jan, 11:05 AM.',
    ],
    [
      { message: 'x', code: 'ALREADY_RATED', errors: { rated_at: '2027-01-15T03:20:00Z' } },
      409,
      'You already rated this task on 15 Jan, 11:20 AM. Ratings can’t be changed.',
    ],
  ])('a final refusal says why and offers Close: %#', async (error, status, text) => {
    given(posterWorkTask('completed'));
    rates(() => HttpResponse.json(error, { status }));
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '4 of 5: Good' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(text);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test.each(['RATING_CLOSED', 'ALREADY_RATED'])(
    'a %s refusal reads the task again; the message stays readable and Close returns focus to the card',
    async (code) => {
      let refused = false;
      let reads = 0;
      server.use(
        http.get(apiUrl(`/tasks/${workUlid}`), () => {
          reads += 1;
          return HttpResponse.json({
            data: posterWorkTask('completed', {
              rating: ratingBlock({ can_rate: !refused }),
            }),
          });
        }),
      );
      rates(() => {
        refused = true;
        return HttpResponse.json({ message: 'x', code, errors: {} }, { status: 409 });
      });
      await renderRoute(path);
      const sheet = await openSheet();
      const before = reads;
      await userEvent.click(within(sheet).getByRole('radio', { name: '4 of 5: Good' }));
      await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
      await waitFor(() => expect(reads).toBeGreaterThan(before));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Rate Ben' })).toBeNull());
      const alert = await within(sheet).findByRole('alert');
      expect(alert).toBeVisible();
      expect(alert).toHaveTextContent(code === 'RATING_CLOSED' ? /has closed/ : /already rated/);
      await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole('region', { name: 'How was working with Ben?' }),
        ),
      );
    },
  );

  test('blocked words keep the comment and mark it', async () => {
    given(posterWorkTask('completed'));
    rates(() =>
      HttpResponse.json(
        { message: 'x', code: 'CONTENT_BLOCKED', errors: { fields: ['comment'] } },
        { status: 422 },
      ),
    );
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '2 of 5: Fair' }));
    const comment = within(sheet).getByRole('textbox', { name: 'Comment' });
    await userEvent.type(comment, 'bad words');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'Some words in your comment aren’t allowed. Change them and send again.',
    );
    expect(comment).toHaveValue('bad words');
    expect(comment).toHaveAttribute('aria-invalid', 'true');
  });

  test('while sending, the button says so and waits', async () => {
    given(posterWorkTask('completed'));
    let answer: (response: Response) => void = () => undefined;
    const bodies = rates(() => new Promise<Response>((resolve) => (answer = resolve)) as never);
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '4 of 5: Good' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    const sending = await within(sheet).findByRole('button', { name: 'Sending…' });
    expect(sending).toBeDisabled();
    await userEvent.click(sending);
    expect(bodies).toHaveLength(1);
    answer(HttpResponse.json({ data: rating({ stars: 4 }) }, { status: 201 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test.each([
    [
      'INVALID_TRANSITION',
      { status: 'cancelled' },
      'This task can’t be rated now. Only a finished task can be rated.',
    ],
    [
      'ACCOUNT_SUSPENDED',
      {},
      'Your account is suspended, so you can’t send ratings. You can still read your tasks.',
    ],
  ])('a %s refusal says why, with only Close', async (code, errors, words) => {
    given(posterWorkTask('completed'));
    rates(() =>
      HttpResponse.json(
        { message: 'x', code, errors },
        { status: code === 'ACCOUNT_SUSPENDED' ? 403 : 409 },
      ),
    );
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '3 of 5: Okay' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(words);
    expect(within(sheet).queryByRole('button', { name: 'Send rating' })).toBeNull();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('a 422 on the stars shows the API’s words and keeps the sheet open', async () => {
    given(posterWorkTask('completed'));
    rates(() =>
      HttpResponse.json(
        {
          message: 'x',
          code: 'VALIDATION_FAILED',
          errors: { stars: ['The stars must be between 1 and 5.'] },
        },
        { status: 422 },
      ),
    );
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '5 of 5: Great' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'The stars must be between 1 and 5.',
    );
    expect(within(sheet).getByRole('button', { name: 'Send rating' })).toBeVisible();
  });

  test.each([
    ['a 403', 403, { message: 'x', code: 'FORBIDDEN', errors: {} }],
    [
      'a 422 on the comment',
      422,
      { message: 'x', code: 'VALIDATION_FAILED', errors: { comment: ['Too long.'] } },
    ],
  ])(
    '%s it doesn’t know says the rating wasn’t sent and keeps the sheet',
    async (_, status, error) => {
      given(posterWorkTask('completed'));
      rates(() => HttpResponse.json(error, { status }));
      await renderRoute(path);
      const sheet = await openSheet();
      await userEvent.click(within(sheet).getByRole('radio', { name: '4 of 5: Good' }));
      await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
      expect(await within(sheet).findByRole('alert')).toHaveTextContent(
        'We couldn’t send this rating. Your stars and comment are kept.',
      );
      expect(within(sheet).getByRole('button', { name: 'Send rating' })).toBeVisible();
    },
  );

  test('a 429 counts down and keeps the stars and comment', async () => {
    given(posterWorkTask('completed'));
    rates(() =>
      HttpResponse.json(
        { message: 'x', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 720 } },
        { status: 429, headers: { 'Retry-After': '720' } },
      ),
    );
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '5 of 5: Great' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      /^Too many tries\. Try again in 1[12]:\d\d\. Your stars and comment are kept\.$/,
    );
    expect(within(sheet).getByRole('radio', { name: '5 of 5: Great' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('offline: the rating waits in the sheet', async () => {
    given(posterWorkTask('completed'));
    const bodies = rates(() => HttpResponse.json({ data: rating() }, { status: 201 }));
    await renderRoute(path);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: '3 of 5: Okay' }));
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await within(sheet).findByText(
        'You’re offline. Your rating is kept here; send it when you’re back.',
      ),
    ).toBeVisible();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send rating' }));
    expect(bodies).toHaveLength(0);
  });
});

describe('The success screen after Confirm', () => {
  test('a tap on a star opens the rating sheet with that star chosen', async () => {
    const current = given(posterWorkTask('proof_submitted'));
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/confirm`), () => {
        current.task = posterWorkTask('completed');
        return HttpResponse.json({ data: current.task });
      }),
    );
    await renderRoute(path);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm and pay Ben' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm and pay' }),
    );
    const paid = await screen.findByRole('dialog', { name: 'Ben is paid' });
    expect(paid).toHaveTextContent('How was working with Ben?');
    expect(paid).toHaveTextContent('Opens the rating sheet. You have until 29 Jan, 11:05 AM.');
    await userEvent.click(within(paid).getByRole('radio', { name: '4 of 5: Good' }));
    const sheet = await screen.findByRole('dialog', { name: 'Rate Ben' });
    expect(within(sheet).getByRole('radio', { name: '4 of 5: Good' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('Back to your task closes it', async () => {
    const current = given(posterWorkTask('proof_submitted'));
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/confirm`), () => {
        current.task = posterWorkTask('completed');
        return HttpResponse.json({ data: current.task });
      }),
    );
    await renderRoute(path);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm and pay Ben' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm and pay' }),
    );
    const paid = await screen.findByRole('dialog', { name: 'Ben is paid' });
    await userEvent.click(within(paid).getByRole('button', { name: 'Back to your task' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await card()).toBeVisible();
  });
});
