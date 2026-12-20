import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test } from 'vitest';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { posterTask, profileExample, reviewsExample, taskDetail } from '@/test/msw/tasks';
import { report } from '@/test/msw/trust';
import { people, workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';

afterEach(() => {
  act(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
  });
});

function reports(answer: (body: Record<string, unknown>) => Response) {
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.post(apiUrl('/reports'), async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      return answer(body);
    }),
  );
  return bodies;
}

const sent = (body: Record<string, unknown>, status = 201, createdAt = '2027-01-15T02:00:00Z') =>
  HttpResponse.json({ data: report({ ...body, created_at: createdAt }) }, { status });

async function openTaskReport() {
  await renderRoute(`/tasks/${taskDetail.ulid}`);
  await userEvent.click(await screen.findByRole('button', { name: 'More: report this task' }));
  const menu = screen.getByRole('dialog', { name: taskDetail.title });
  await userEvent.click(within(menu).getByRole('button', { name: 'Report this task' }));
  return screen.findByRole('dialog', { name: 'Report this task' });
}

describe('Report this task', () => {
  test('a reason and details send once; then a toast and the chip for this visit', async () => {
    const bodies = reports((body) => sent(body));
    const sheet = await openTaskReport();
    expect(sheet).toHaveTextContent('Only our team sees this. The poster isn’t told.');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(within(sheet).getByText('Choose what’s wrong first.')).toBeVisible();
    expect(bodies).toHaveLength(0);
    await userEvent.click(
      within(sheet).getByRole('radio', { name: 'Scam or pay outside the app' }),
    );
    await userEvent.type(
      within(sheet).getByRole('textbox', { name: 'Anything else? (optional)' }),
      'Pay first via GCash',
    );
    expect(within(sheet).getByText('19/500')).toBeVisible();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Thanks. Our team will take a look.')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(bodies).toEqual([
      { type: 'task', target: taskDetail.ulid, reason: 'scam', details: 'Pay first via GCash' },
    ]);
    expect(screen.getByText('You reported this on 15 Jan')).toBeVisible();
  });

  test('More reasons shows Unsafe and Something else', async () => {
    const bodies = reports((body) => sent(body));
    const sheet = await openTaskReport();
    expect(within(sheet).queryByRole('radio', { name: 'Unsafe or dangerous' })).toBeNull();
    expect(within(sheet).getAllByRole('radio')).toHaveLength(5);
    await userEvent.click(within(sheet).getByRole('button', { name: 'More reasons' }));
    expect(within(sheet).getAllByRole('radio')).toHaveLength(7);
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Something else' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({ type: 'task', target: taskDetail.ulid, reason: 'other' });
  });

  test('while sending, the button says so and nothing is sent twice', async () => {
    let answer: (response: Response) => void = () => undefined;
    const bodies = reports(() => new Promise<Response>((resolve) => (answer = resolve)) as never);
    const sheet = await openTaskReport();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    const sending = await within(sheet).findByRole('button', { name: 'Sending…' });
    expect(sending).toBeDisabled();
    await userEvent.click(sending);
    expect(bodies).toHaveLength(1);
    answer(sent(bodies[0]!));
    expect(await screen.findByText('Thanks. Our team will take a look.')).toBeVisible();
  });

  test('a repeat (200) says when it was first reported', async () => {
    reports((body) => sent(body, 200, '2027-01-12T02:00:00Z'));
    const sheet = await openTaskReport();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(
      await screen.findByText('You already reported this on 12 Jan. Our team has it.'),
    ).toBeVisible();
    expect(screen.getByText('You reported this on 12 Jan')).toBeVisible();
  });

  test.each([
    [
      422,
      { message: 'x', code: 'VALIDATION_FAILED', errors: { target: ['That can’t be reported.'] } },
      'This can’t be reported any more. It may have been removed.',
    ],
    [
      403,
      { message: 'x', code: 'ACCOUNT_SUSPENDED', errors: {} },
      'Your account is suspended, so you can’t send reports. You can still read your tasks.',
    ],
  ])('a %i says why and offers Close', async (status, error, text) => {
    reports(() => HttpResponse.json(error, { status }));
    const sheet = await openTaskReport();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(text);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText(/^You reported this on/)).toBeNull();
  });

  test('a 429 counts down and keeps the reason and details', async () => {
    const bodies = reports(() =>
      HttpResponse.json(
        { message: 'x', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 2400 } },
        { status: 429, headers: { 'Retry-After': '2400' } },
      ),
    );
    const sheet = await openTaskReport();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Harassment or threats' }));
    await userEvent.type(within(sheet).getByRole('textbox'), 'Rude');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      /^You’ve sent a lot of reports\. Try again in (40:00|39:\d\d)\. Your reason and details are kept\.$/,
    );
    expect(within(sheet).getByRole('radio', { name: 'Harassment or threats' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(sheet).getByRole('textbox')).toHaveValue('Rude');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(bodies).toHaveLength(1);
  });

  test('a lost answer says so and keeps the form', async () => {
    reports(() => HttpResponse.error());
    const sheet = await openTaskReport();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'We couldn’t send your report. Check your connection and try again.',
    );
    expect(within(sheet).getByRole('radio', { name: 'Spam' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test.each([
    ['a 403', 403, { message: 'x', code: 'FORBIDDEN', errors: {} }],
    [
      'a 422 on the reason',
      422,
      { message: 'x', code: 'VALIDATION_FAILED', errors: { reason: ['Pick a reason.'] } },
    ],
    [
      'a 422 on the details',
      422,
      { message: 'x', code: 'VALIDATION_FAILED', errors: { details: ['Too long.'] } },
    ],
  ])(
    '%s it doesn’t know says the report wasn’t sent and keeps the form',
    async (_, status, error) => {
      reports(() => HttpResponse.json(error, { status }));
      const sheet = await openTaskReport();
      await userEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
      await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
      expect(await within(sheet).findByRole('alert')).toHaveTextContent(
        'We couldn’t send this report. Your reason and details are kept.',
      );
      expect(within(sheet).getByRole('button', { name: 'Send report' })).toBeVisible();
    },
  );

  test('offline: the button says why and sends nothing', async () => {
    const bodies = reports((body) => sent(body));
    const sheet = await openTaskReport();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Spam' }));
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await within(sheet).findByText('You’re offline. Reports need a connection.'),
    ).toBeVisible();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(bodies).toHaveLength(0);
  });

  test('no ⋯ on your own task', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${posterTask.ulid}`), () => HttpResponse.json({ data: posterTask })),
    );
    await renderRoute(`/tasks/${posterTask.ulid}`);
    await screen.findByRole('heading', { level: 2, name: posterTask.title });
    expect(screen.queryByRole('button', { name: 'More: report this task' })).toBeNull();
  });
});

describe('Report a person and a review', () => {
  test('profile ⋯ reports the person', async () => {
    const bodies = reports((body) => sent(body));
    await renderRoute(`/users/${profileExample.ulid}`);
    await userEvent.click(await screen.findByRole('button', { name: 'More: report this person' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Grace L.' })).getByRole('button', {
        name: 'Report Grace L.',
      }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Report Grace L.' });
    expect(sheet).toHaveTextContent('Only our team sees this. Grace L. isn’t told.');
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Fake profile or task' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Thanks. Our team will take a look.')).toBeVisible();
    expect(bodies).toEqual([{ type: 'user', target: profileExample.ulid, reason: 'fake' }]);
    expect(screen.getByText('You reported this on 15 Jan')).toBeVisible();
  });

  test('a review’s ⋯ reports the review; none on your own profile or reviews you wrote', async () => {
    const bodies = reports((body) => sent(body));
    const [first] = reviewsExample;
    await renderRoute(`/users/${profileExample.ulid}`);
    const more = await screen.findByRole('button', {
      name: `More: report this review by ${first!.from.display_name}`,
    });
    await userEvent.click(more);
    await userEvent.click(
      within(screen.getByRole('dialog', { name: first!.from.display_name! })).getByRole('button', {
        name: 'Report this review',
      }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Report this review' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Not allowed on Bayanihan' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(bodies).toEqual([{ type: 'rating', target: first!.ulid, reason: 'prohibited' }]),
    );
    await waitFor(() => expect(more).toHaveFocus());
  });

  test('your own profile and reviews you wrote have no ⋯', async () => {
    server.use(
      http.get(apiUrl(`/users/${meExample.ulid}`), () =>
        HttpResponse.json({ data: { ...profileExample, ulid: meExample.ulid } }),
      ),
      http.get(apiUrl(`/users/${meExample.ulid}/ratings`), () =>
        HttpResponse.json({ data: [], meta: { next_cursor: null } }),
      ),
      http.get(apiUrl(`/users/${profileExample.ulid}/ratings`), () =>
        HttpResponse.json({
          data: [
            { ...reviewsExample[0]!, from: { ...reviewsExample[0]!.from, ulid: meExample.ulid } },
          ],
          meta: { next_cursor: null },
        }),
      ),
    );
    const own = await renderRoute(`/users/${meExample.ulid}`);
    await screen.findByRole('heading', { level: 2, name: 'Grace L.' });
    expect(screen.queryByRole('button', { name: 'More: report this person' })).toBeNull();
    own.unmount();
    await renderRoute(`/users/${profileExample.ulid}`);
    await screen.findByRole('button', { name: 'More: report this person' });
    await screen.findByText(reviewsExample[0]!.comment!);
    expect(screen.queryByRole('button', { name: /^More: report this review/ })).toBeNull();
  });
});

describe('Report from the chat', () => {
  const chatPath = `/tasks/${workUlid}/chat`;

  function given() {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ data: workerTask('in_progress') }),
      ),
    );
  }

  test('long-press on Ana’s message: report the message or Ana', async () => {
    given();
    const bodies = reports((body) => sent(body));
    await renderRoute(chatPath);
    const bubble = (await screen.findByText('Hi Ben! Nasa likod ng bahay ang walis.')).closest(
      '[aria-haspopup]',
    )!;
    expect(bubble).toHaveAccessibleDescription(
      'Press and hold, or press Enter, to report this message.',
    );
    fireEvent.contextMenu(bubble);
    const menu = await screen.findByRole('dialog', { name: 'Ana R.' });
    expect(within(menu).getByRole('button', { name: 'Report Ana' })).toBeVisible();
    await userEvent.click(within(menu).getByRole('button', { name: 'Report message' }));
    const sheet = await screen.findByRole('dialog', { name: 'Report message' });
    expect(sheet).toHaveTextContent('Only our team sees this. Ana isn’t told.');
    await userEvent.click(
      within(sheet).getByRole('radio', { name: 'Scam or pay outside the app' }),
    );
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(bodies).toEqual([
        { type: 'chat_message', target: '01JC4MSG00000000000000M001', reason: 'scam' },
      ]),
    );
    expect(await screen.findByText('Thanks. Our team will take a look.')).toBeVisible();
  });

  test('Enter on a focused message opens the same menu, and Report Ana sends a user report', async () => {
    given();
    const bodies = reports((body) => sent(body));
    await renderRoute(chatPath);
    const bubble = (await screen.findByText('Hi Ben! Nasa likod ng bahay ang walis.')).closest(
      '[aria-haspopup]',
    ) as HTMLElement;
    bubble.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('dialog', { name: 'Ana R.' });
    await userEvent.click(within(menu).getByRole('button', { name: 'Report Ana' }));
    const sheet = await screen.findByRole('dialog', { name: 'Report Ana' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Harassment or threats' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(bodies).toEqual([{ type: 'user', target: people.ana.ulid, reason: 'harassment' }]),
    );
  });

  test('your own messages and system lines have no menu', async () => {
    given();
    await renderRoute(chatPath);
    const own = await screen.findByText('Sige po, bukas 7 AM ako darating.');
    expect(own.closest('[aria-haspopup]')).toBeNull();
    expect(screen.getByText(/Ben started the task\./).closest('[aria-haspopup]')).toBeNull();
    fireEvent.contextMenu(own);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
