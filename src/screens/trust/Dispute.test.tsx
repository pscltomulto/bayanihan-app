import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { dispute, disputeUlid } from '@/test/msw/trust';
import { posterWorkTask, workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { TaskDetail } from '@/tasks/types';
import type { Dispute } from '@/trust/types';

const compressing = vi.hoisted(() => ({ until: Promise.resolve() }));

vi.mock('@/lib/image/compress', () => ({
  prepareImage: async (file: File) => {
    await compressing.until;
    return new File([file], 'photo.jpg', { type: 'image/jpeg' });
  },
}));

vi.mock('@/realtime/useTaskChannel', async (original) => ({
  ...(await original<typeof import('@/realtime/useTaskChannel')>()),
  useTaskChannel: () => 'polling',
}));

afterEach(() => {
  vi.useRealTimers();
  act(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
  });
});

const page = `/disputes/${disputeUlid}`;
const respond = `${page}/respond`;
const workerSide = 'Nalinis ko po ang buong bakuran, may litrato ako.';

function given(task: TaskDetail, current: Dispute = dispute()) {
  const state = { task, dispute: current };
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: state.task })),
    http.get(apiUrl(`/disputes/${disputeUlid}`), () => HttpResponse.json({ data: state.dispute })),
  );
  return state;
}

const evidence = (side: 'P' | 'W', n: number) => ({
  ulid: `01JC4EV1DENCE${side}0000000E00${n}`,
  url: `http://localhost:8000/api/v1/disputes/${disputeUlid}/evidence/${side}${n}?signature=x`,
  created_at: '2027-01-15T02:15:00Z',
});

const resolved = (extra: Partial<Dispute>) =>
  dispute({
    status: 'resolved',
    statements: { poster: dispute().statements.poster, worker: workerSide },
    admin_note: 'Both sides were heard; this is our decision.',
    resolved_at: '2027-01-17T02:20:00Z',
    ...extra,
  });

function posting(path: string, answer: (n: number) => Response) {
  const sent: { fields: Record<string, string>; files: number }[] = [];
  server.use(
    http.post(apiUrl(path), async ({ request }) => {
      const form = await request.formData();
      const one = { fields: {} as Record<string, string>, files: 0 };
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') one.fields[key] = value;
        else one.files += 1;
      }
      sent.push(one);
      const response = answer(sent.length);
      Object.entries(cors(request)).forEach(([k, v]) => response.headers.set(k, v));
      return response;
    }),
  );
  return sent;
}

const refused = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  HttpResponse.json({ message: code, code, errors: extra }, { status });

describe('Task page while disputed', () => {
  test('poster: Ben answered, so the team decides by …', async () => {
    given(
      posterWorkTask('disputed', {
        dispute: { ...posterWorkTask('disputed').dispute!, status: 'open' },
      }),
    );
    await renderRoute(`/tasks/${workUlid}`);
    expect(await screen.findByRole('region', { name: 'You reported a problem' })).toHaveTextContent(
      'Ben gave their side. Our team decides by 18 Jan, 10:15 AM.',
    );
  });

  test('worker: the last 2 hours are marked', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-16T01:00:00Z') });
    given(workerTask('disputed'));
    await renderRoute(`/tasks/${workUlid}`);
    const note = await screen.findByRole('region', { name: 'Ana reported a problem' });
    expect(within(note).getByText('1 h 15 m left').parentElement).toHaveClass('text-bad-ink');
  });

  test('worker: overdue, and still accepted until the decision', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-16T05:00:00Z') });
    given(workerTask('disputed'));
    await renderRoute(`/tasks/${workUlid}`);
    expect(await screen.findByRole('region', { name: 'Ana reported a problem' })).toHaveTextContent(
      'Your side was due 16 Jan, 10:15 AM. You can still send it until our team decides (by 18 Jan, 10:15 AM).',
    );
    expect(screen.getByRole('link', { name: 'Give your side' })).toBeVisible();
  });

  test('after a split: the worker reads it and finds the decision', async () => {
    given(
      workerTask('completed', {
        completed_by: null,
        dispute: { ...posterWorkTask('disputed').dispute!, status: 'resolved' },
      }),
      resolved({ outcome: 'split', worker_share: 250 }),
    );
    await renderRoute(`/tasks/${workUlid}`);
    const note = await screen.findByRole('region', { name: 'Our team split the points' });
    expect(note).toHaveTextContent(
      'Your share is 250 pts before the fee; Wallet shows the exact amount.',
    );
    expect(within(note).getByRole('link', { name: 'See the decision' })).toHaveAttribute(
      'href',
      page,
    );
  });

  test('after a refund: the poster reads it, with no rating card', async () => {
    given(
      posterWorkTask('cancelled', {
        cancelled_at: '2027-01-17T02:20:00Z',
        rating: null,
        dispute: { ...posterWorkTask('disputed').dispute!, status: 'resolved' },
      }),
      resolved({ outcome: 'refund_poster' }),
    );
    await renderRoute(`/tasks/${workUlid}`);
    expect(
      await screen.findByRole('region', { name: 'Our team refunded the points' }),
    ).toHaveTextContent('All 400 pts are back in your wallet. No rating for a cancelled task.');
    expect(screen.queryByRole('region', { name: /^How was working with/ })).toBeNull();
  });
});

describe('The dispute page', () => {
  test('poster, awaiting Ben: steps, due time, both sides, and Add photos · 3 left', async () => {
    given(posterWorkTask('disputed'));
    await renderRoute(page);
    const steps = await screen.findByRole('list', { name: 'Steps' });
    expect(within(steps).getByRole('listitem', { current: 'step' })).toHaveTextContent(
      'Both sides in',
    );
    expect(screen.getByText('Our team decides by 18 Jan, 10:15 AM')).toBeVisible();
    expect(screen.getByText('400 pts held')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Ana (you)' })).toHaveTextContent(
      'Kalahati lang ng bakuran ang nalinis.',
    );
    expect(screen.getByRole('region', { name: 'Ben (worker)' })).toHaveTextContent(
      'Ben can give their side until 16 Jan, 10:15 AM.',
    );
    expect(screen.getByText('Add photos · 3 left')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Ana’s photo 1 of 1' })).toBeVisible();
  });

  test('worker, both sides in: the decision is now, and Add photos counts what is left', async () => {
    given(
      workerTask('disputed'),
      dispute({
        status: 'open',
        statements: { poster: dispute().statements.poster, worker: workerSide },
        evidence: {
          poster: [evidence('P', 1)],
          worker: [evidence('W', 1), evidence('W', 2), evidence('W', 3)],
        },
      }),
    );
    await renderRoute(page);
    expect(
      within(await screen.findByRole('list', { name: 'Steps' })).getByRole('listitem', {
        current: 'step',
      }),
    ).toHaveTextContent('Decision');
    expect(screen.getByRole('region', { name: 'Ben (you)' })).toHaveTextContent(workerSide);
    expect(screen.getByText('Add photos · 1 left')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Give your side' })).toBeNull();
  });

  test('at the limit there is nothing more to add', async () => {
    given(
      posterWorkTask('disputed'),
      dispute({ evidence: { poster: [1, 2, 3, 4].map((n) => evidence('P', n)), worker: [] } }),
    );
    await renderRoute(page);
    expect(await screen.findByText('You’ve added 4 photos, the most for each side.')).toBeVisible();
  });

  test('adding photos: one POST, the answer replaces the page, and a 422 shows the API’s words', async () => {
    const state = given(posterWorkTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/evidence`, (n) => {
      if (n === 2) {
        return refused(422, 'VALIDATION_FAILED', {
          photos: ['Each side can add at most 4 photos; you have 4.'],
        });
      }
      state.dispute = dispute({
        evidence: { poster: [evidence('P', 1), evidence('P', 2)], worker: [] },
      });
      return HttpResponse.json({ data: state.dispute });
    });
    const user = userEvent.setup();
    await renderRoute(page);
    const input = (await screen.findByText('Add photos · 3 left'))
      .closest('label')!
      .querySelector('input')!;
    await user.upload(input, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText('Add photos · 2 left')).toBeVisible();
    expect(sent).toEqual([{ fields: {}, files: 1 }]);
    await user.upload(
      screen.getByText('Add photos · 2 left').closest('label')!.querySelector('input')!,
      new File(['x'], 'b.jpg', { type: 'image/jpeg' }),
    );
    expect(
      await screen.findByText('Each side can add at most 4 photos; you have 4.'),
    ).toBeVisible();
  });

  test('more photos than fit: the extra ones are left out and the page says so; nothing can be picked while preparing', async () => {
    const state = given(posterWorkTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/evidence`, () => {
      state.dispute = dispute({
        evidence: { poster: [1, 2, 3, 4].map((n) => evidence('P', n)), worker: [] },
      });
      return HttpResponse.json({ data: state.dispute });
    });
    let prepared: () => void = () => undefined;
    compressing.until = new Promise<void>((resolve) => (prepared = resolve));
    const user = userEvent.setup();
    try {
      await renderRoute(page);
      const input = (await screen.findByText('Add photos · 3 left'))
        .closest('label')!
        .querySelector('input')!;
      await user.upload(
        input,
        ['a', 'b', 'c', 'd', 'e'].map(
          (name) => new File(['x'], `${name}.jpg`, { type: 'image/jpeg' }),
        ),
      );
      expect(await screen.findByText(/^Adding 3 photos… 0%$/)).toBeVisible();
      expect(screen.queryByText('Add photos · 3 left')).toBeNull();
      prepared();
      expect(
        await screen.findByText('Each side can add 4 photos, so 2 weren’t added.'),
      ).toBeVisible();
      await waitFor(() => expect(sent).toEqual([{ fields: {}, files: 3 }]));
      expect(
        await screen.findByText('You’ve added 4 photos, the most for each side.'),
      ).toBeVisible();
    } finally {
      compressing.until = Promise.resolve();
    }
  });

  test('a photo that fails to prepare with a plain error says so, and nothing is sent', async () => {
    given(posterWorkTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/evidence`, () =>
      HttpResponse.json({ data: dispute() }),
    );
    const failed = Promise.reject(new Error('decode failed'));
    failed.catch(() => undefined);
    compressing.until = failed;
    const user = userEvent.setup();
    try {
      await renderRoute(page);
      const input = (await screen.findByText('Add photos · 3 left'))
        .closest('label')!
        .querySelector('input')!;
      await user.upload(input, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'That photo is over 5 MB or not a photo. Pick a smaller one (jpg, png or webp).',
      );
      expect(screen.getByText('Add photos · 3 left')).toBeVisible();
      expect(sent).toEqual([]);
    } finally {
      compressing.until = Promise.resolve();
    }
  });

  test('an expired photo link re-reads the dispute once and offers Tap to reload', async () => {
    let reads = 0;
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ data: posterWorkTask('disputed') }),
      ),
      http.get(apiUrl(`/disputes/${disputeUlid}`), () => {
        reads += 1;
        return HttpResponse.json({ data: dispute() });
      }),
    );
    await renderRoute(page);
    const photo = await screen.findByRole('img', { name: 'Ana’s photo 1 of 1' });
    const before = reads;
    fireEvent.error(photo);
    await waitFor(() => expect(reads).toBe(before + 1));
    expect(
      screen.getByRole('button', { name: 'Photo links expire after 30 minutes. Tap to reload.' }),
    ).toBeVisible();
  });

  test.each([
    [
      'release_worker',
      'worker',
      'Points released to you',
      ['Held for this task400 pts', 'Fee (5%, min ₱10)20 pts', 'You receive380 pts · ₱380'],
      'Rate Ana',
    ],
    [
      'refund_poster',
      'poster',
      'Points returned to you',
      ['Held for this task400 pts', 'Fee0 pts', 'Back to you400 pts · ₱400'],
      null,
    ],
    [
      'split',
      'worker',
      'Points split',
      ['Held for this task400 pts', 'Back to Ana150 pts', 'Your share250 pts'],
      'Rate Ana',
    ],
    ['split', 'poster', 'Points split', ['Back to you150 pts', 'Ben’s share250 pts'], 'Rate Ben'],
  ] as const)('decided %s, seen by the %s', async (outcome, side, title, rows, rate) => {
    const ended = (outcome as string) === 'refund_poster' ? 'cancelled' : 'completed';
    const task = side === 'poster' ? posterWorkTask(ended) : workerTask(ended);
    given(task, resolved({ outcome, worker_share: outcome === 'split' ? 250 : null }));
    await renderRoute(page);
    const card = await screen.findByRole('region', { name: title });
    for (const row of rows) expect(card).toHaveTextContent(row);
    expect(card).toHaveTextContent(
      'From the Bayanihan team · 17 Jan, 10:20 AMBoth sides were heard; this is our decision.',
    );
    expect(screen.getByText('Decided. Statements and photos below are read-only.')).toBeVisible();
    expect(screen.queryByText(/^Add photos/)).toBeNull();
    if (rate) expect(within(card).getByRole('link', { name: rate })).toBeVisible();
    else expect(card).toHaveTextContent('The task is cancelled, so there are no ratings.');
    if (outcome === 'split' && side === 'worker') {
      expect(
        within(card).getByRole('link', { name: 'See the exact amount in Wallet' }),
      ).toBeVisible();
    }
  });

  test('photos loading: each tile keeps its place and size on a grey square until the image arrives', async () => {
    given(posterWorkTask('disputed'));
    await renderRoute(page);
    const photo = await screen.findByRole('img', { name: 'Ana’s photo 1 of 1' });
    expect(photo).toHaveClass('size-full', 'object-cover');
    expect(photo.closest('li')).toHaveClass('size-20', 'bg-soft');
    expect(photo.closest('a')).toHaveAttribute('href', dispute().evidence.poster[0]!.url);
  });

  test('offline: the last copy with its time, and adding photos waits', async () => {
    given(posterWorkTask('disputed'));
    await renderRoute(page);
    await screen.findByText('Add photos · 3 left');
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await screen.findByText(
        /^Showing the last copy from \d{1,2}:\d\d [AP]M\. Adding photos needs a connection\.$/,
      ),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: 'Ana (you)' })).toHaveTextContent(
      'Kalahati lang ng bakuran ang nalinis.',
    );
    expect(
      screen.getByText('Add photos · 3 left').closest('label')!.querySelector('input'),
    ).toBeDisabled();
  });

  test('suspended: read only', async () => {
    given(posterWorkTask('disputed'));
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ data: { ...meExample, status: 'suspended', suspended_reason: 'x' } }),
      ),
    );
    await renderRoute(page);
    expect(
      await screen.findByText(
        'Your account is suspended. You can read this dispute but can’t add to it.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/^Add photos/)).toBeNull();
  });

  test('404: not one of yours', async () => {
    server.use(
      http.get(apiUrl(`/disputes/${disputeUlid}`), () =>
        HttpResponse.json({ message: 'x', code: 'NOT_FOUND', errors: {} }, { status: 404 }),
      ),
    );
    await renderRoute(page);
    expect(await screen.findByRole('heading', { name: 'We couldn’t find this' })).toBeVisible();
  });

  test('429 and errors use the shared retry screen', async () => {
    server.use(
      http.get(apiUrl(`/disputes/${disputeUlid}`), () =>
        HttpResponse.json(
          { message: 'x', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 60 } },
          { status: 429, headers: { 'Retry-After': '60' } },
        ),
      ),
    );
    await renderRoute(page);
    expect(await screen.findByRole('button', { name: /^Try again/ })).toBeVisible();
  });

  test('loading says so', async () => {
    server.use(http.get(apiUrl(`/disputes/${disputeUlid}`), () => new Promise<Response>(() => {})));
    await renderRoute(page);
    expect(await screen.findByText('Loading the problem review')).toHaveAttribute('role', 'status');
  });
});

describe('Give your side', () => {
  async function write(user: UserEvent, text = workerSide) {
    await user.type(await screen.findByRole('textbox', { name: 'Your side' }), text);
  }

  test('Ana’s side, the counter, photos, and one POST; then the dispute page', async () => {
    const state = given(workerTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/statement`, () => {
      state.dispute = dispute({
        status: 'open',
        statements: { poster: dispute().statements.poster, worker: workerSide },
      });
      return HttpResponse.json({ data: state.dispute });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(respond);
    expect(await screen.findByRole('region', { name: 'Ana’s side' })).toHaveTextContent(
      'Kalahati lang ng bakuran ang nalinis.',
    );
    await write(user);
    expect(screen.getByText(`${workerSide.length}/1,000`)).toBeVisible();
    expect(screen.getByText('Due 16 Jan, 10:15 AM')).toBeVisible();
    const add = await screen.findByLabelText(/Add a photo/);
    await user.upload(
      add.closest('label')!.querySelector('input')!,
      new File(['x'], 'w.jpg', { type: 'image/jpeg' }),
    );
    await screen.findByRole('img', { name: 'Photo 1' });
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(page));
    expect(sent).toEqual([{ fields: { statement: workerSide }, files: 1 }]);
    expect(await screen.findByText('Your side was sent to our team.')).toBeVisible();
  });

  test('sending: the progress shows and nothing can be sent twice', async () => {
    given(workerTask('disputed'));
    let answer: (response: Response) => void = () => undefined;
    const sent: Request[] = [];
    server.use(
      http.post(apiUrl(`/disputes/${disputeUlid}/statement`), ({ request }) => {
        sent.push(request);
        return new Promise<Response>((resolve) => {
          answer = (response) => {
            Object.entries(cors(request)).forEach(([k, v]) => response.headers.set(k, v));
            resolve(response);
          };
        });
      }),
    );
    const user = userEvent.setup();
    await renderRoute(respond);
    await write(user);
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    expect(await screen.findByRole('progressbar', { name: /^Sending… \d+%$/ })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Your side' })).toBeDisabled();
    const busy = screen.getByRole('button', { name: /^Sending… \d+%$/ });
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(sent).toHaveLength(1);
    answer(HttpResponse.json({ data: dispute({ status: 'open' }) }));
    expect(await screen.findByText('Your side was sent to our team.')).toBeVisible();
  });

  test('fewer than 10 characters is stopped before sending', async () => {
    given(workerTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/statement`, () =>
      HttpResponse.json({ data: dispute() }),
    );
    const user = userEvent.setup();
    await renderRoute(respond);
    await write(user, 'Okay');
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    expect(screen.getByText('Write at least 10 characters.')).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  test.each([
    ['STATEMENT_ALREADY_GIVEN', 'You already gave your side'],
    ['DISPUTE_RESOLVED', 'Our team already decided'],
  ])('409 %s ends the form and leads to the dispute', async (code, title) => {
    given(workerTask('disputed'));
    posting(`/disputes/${disputeUlid}/statement`, () => refused(409, code));
    const user = userEvent.setup();
    await renderRoute(respond);
    await write(user);
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByRole('link', { name: 'See the problem' })).toHaveAttribute('href', page);
  });

  test('422 blocked words keep the text', async () => {
    given(workerTask('disputed'));
    posting(`/disputes/${disputeUlid}/statement`, () =>
      refused(422, 'CONTENT_BLOCKED', { fields: ['statement'] }),
    );
    const user = userEvent.setup();
    await renderRoute(respond);
    await write(user);
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    expect(
      await screen.findByText('Some words aren’t allowed. Change them and send again.'),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Your side' })).toHaveValue(workerSide);
  });

  test('a lost answer: Try again reads the dispute first and sends nothing twice', async () => {
    const state = given(workerTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/statement`, () => {
      state.dispute = dispute({
        status: 'open',
        statements: { poster: dispute().statements.poster, worker: workerSide },
      });
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(respond);
    await write(user);
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(page));
    expect(sent).toHaveLength(1);
  });

  test('a 5xx is a lost answer too: Try again reads the dispute first and sends nothing twice', async () => {
    const state = given(workerTask('disputed'));
    const sent = posting(`/disputes/${disputeUlid}/statement`, () => {
      state.dispute = dispute({
        status: 'open',
        statements: { poster: dispute().statements.poster, worker: workerSide },
      });
      return HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 500 });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(respond);
    await write(user);
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(page));
    expect(sent).toHaveLength(1);
  });

  test('offline keeps the text; 429 says the text is kept', async () => {
    given(workerTask('disputed'));
    posting(`/disputes/${disputeUlid}/statement`, () =>
      HttpResponse.json(
        { message: 'x', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 900 } },
        { status: 429, headers: { 'Retry-After': '900' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(respond);
    await write(user);
    await user.click(screen.getByRole('button', { name: 'Send your side' }));
    expect(await screen.findByText('Your text is kept.')).toBeVisible();
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(await screen.findByText('What you wrote is kept here.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Your side' })).toHaveValue(workerSide);
  });

  test('a poster who opens it is sent to the dispute page', async () => {
    given(posterWorkTask('disputed'));
    await renderRoute(respond);
    expect(
      await screen.findByRole('heading', { name: 'Only the worker gives a side here' }),
    ).toBeVisible();
  });
});
