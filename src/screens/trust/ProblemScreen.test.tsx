import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ImageError } from '@/lib/image/checks';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { dispute } from '@/test/msw/trust';
import { posterWorkTask, workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { TaskDetail } from '@/tasks/types';

vi.mock('@/lib/image/compress', () => ({
  prepareImage: (file: File) =>
    file.name.startsWith('huge')
      ? Promise.reject(new ImageError('size'))
      : Promise.resolve(new File([file], 'photo.jpg', { type: 'image/jpeg' })),
}));

// The task page opens a live channel; these tests read the page by polling only.
vi.mock('@/realtime/useTaskChannel', async (original) => ({
  ...(await original<typeof import('@/realtime/useTaskChannel')>()),
  useTaskChannel: () => 'polling',
}));

afterEach(() => {
  act(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
  });
});

const path = `/tasks/${workUlid}/problem`;
type Sent = { fields: Record<string, string>; files: string[] };

function taskIs(task: TaskDetail) {
  const current = { task };
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: current.task })),
  );
  return current;
}

function opening(answer: (n: number) => Response) {
  const sent: Sent[] = [];
  server.use(
    http.post(apiUrl(`/tasks/${workUlid}/dispute`), async ({ request }) => {
      const form = await request.formData();
      const one: Sent = { fields: {}, files: [] };
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') one.fields[key] = value;
        else one.files.push(key);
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

async function addPhoto(user: UserEvent, name: string) {
  const add = await screen.findByLabelText(/Add a photo/);
  await user.upload(
    add.closest('label')!.querySelector('input')!,
    new File(['x'], name, { type: 'image/jpeg' }),
  );
}

async function fill(user: UserEvent, statement = 'Kalahati lang ng bakuran ang nalinis.') {
  await user.click(await screen.findByRole('radio', { name: /^Not done well/ }));
  await user.type(screen.getByRole('textbox', { name: 'Tell us what happened' }), statement);
}

const send = () => screen.getByRole('button', { name: /^Report and hold 400 pts$|^Try again$/ });

describe('Report a problem form', () => {
  test('default: reasons, counter, what happens next, and nothing sent without a reason and 10 characters', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    const sent = opening(() => HttpResponse.json({ data: dispute() }, { status: 201 }));
    const user = userEvent.setup();
    await renderRoute(path);
    expect(await screen.findByText('Linis ng bakuran sa Calindagan · Ben S.')).toBeVisible();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByRole('radio', { name: 'Not doneThe work wasn’t done' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'More reasons' }));
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    const next = screen.getByRole('region', { name: 'What happens next' });
    expect(next).toHaveTextContent('The 400 pts stay held; automatic payment stops');
    expect(next).toHaveTextContent(
      /Ben has until \d{1,2} \w{3}, \d{1,2}:\d\d (AM|PM) to give their side/,
    );
    expect(screen.getByText('Points stay held · Ben answers within 24 hours')).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: 'Tell us what happened' }), 'short');
    expect(screen.getByText('5/1,000')).toBeVisible();
    await user.click(send());
    expect(screen.getByText('Choose what went wrong.')).toBeVisible();
    expect(screen.getByText('Write at least 10 characters.')).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  test('opened (201): one multipart POST with the reason, statement and photos, then the task page', async () => {
    const current = taskIs(posterWorkTask('proof_submitted'));
    const sent = opening(() => {
      current.task = posterWorkTask('disputed');
      return HttpResponse.json({ data: dispute() }, { status: 201 });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await fill(user);
    await addPhoto(user, 'p1.jpg');
    await addPhoto(user, 'p2.jpg');
    await user.click(send());
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(sent).toEqual([
      {
        fields: { reason: 'poor_quality', statement: 'Kalahati lang ng bakuran ang nalinis.' },
        files: ['photos[]', 'photos[]'],
      },
    ]);
    expect(
      await screen.findByText('Problem reported. The points stay held and Ben has been told.'),
    ).toBeVisible();
  });

  test('photos: up to 4, and a file too big or not a photo is refused', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    const user = userEvent.setup();
    await renderRoute(path);
    await addPhoto(user, 'huge.jpg');
    expect(
      await screen.findByText(
        'That photo is over 5 MB or not a photo. Pick a smaller one (jpg, png or webp).',
      ),
    ).toBeVisible();
    for (const n of [1, 2, 3, 4]) {
      await addPhoto(user, `p${n}.jpg`);
      await screen.findByRole('img', { name: `Photo ${n}` });
    }
    expect(screen.queryByLabelText(/Add a photo/)).toBeNull();
  });

  test('sending shows the progress and says Try again is safe', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    let release = () => {};
    server.use(
      http.post(
        apiUrl(`/tasks/${workUlid}/dispute`),
        ({ request }) =>
          new Promise<Response>((resolve) => {
            release = () =>
              resolve(
                HttpResponse.json({ data: dispute() }, { status: 201, headers: cors(request) }),
              );
          }),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await fill(user);
    await user.click(send());
    expect(await screen.findByRole('progressbar', { name: /^Sending… \d+%$/ })).toBeVisible();
    expect(screen.getByText('If it stops, Try again is safe.')).toBeVisible();
    release();
    expect(
      await screen.findByText('Problem reported. The points stay held and Ben has been told.'),
    ).toBeVisible();
  });

  test('a lost answer: Try again reads the task first and opens nothing twice', async () => {
    const current = taskIs(posterWorkTask('proof_submitted'));
    const sent = opening(() => {
      current.task = posterWorkTask('disputed');
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await fill(user);
    await user.click(send());
    expect(await screen.findByText(/^Sending stopped before we heard back\./)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(sent).toHaveLength(1);
  });

  test('a 5xx is a lost answer too: Try again reads the task first and opens nothing twice', async () => {
    const current = taskIs(posterWorkTask('proof_submitted'));
    const sent = opening(() => {
      current.task = posterWorkTask('disputed');
      return HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 502 });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await fill(user);
    await user.click(send());
    expect(await screen.findByText(/^Sending stopped before we heard back\./)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(sent).toHaveLength(1);
  });

  test('a lost answer with nothing opened: Try again sends the same report, and the repeat (200) is fine', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    const sent = opening((n) =>
      n === 1 ? HttpResponse.error() : HttpResponse.json({ data: dispute() }, { status: 200 }),
    );
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await fill(user);
    await user.click(send());
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  test.each([
    [
      refused(409, 'DISPUTE_WINDOW_CLOSED', { auto_release_at: '2027-01-16T01:40:00Z' }),
      'Too late to report a problem',
      'Ben’s points were due on 16 Jan, 9:40 AM and have been released. You can still rate Ben or report them.',
    ],
    [
      refused(409, 'INVALID_TRANSITION', { status: 'completed' }),
      'This task has ended',
      'A problem can be reported once a worker is picked and until the task is complete.',
    ],
    [
      refused(403, 'ACCOUNT_SUSPENDED'),
      'Your account is suspended',
      'You can read your tasks but can’t report a problem right now.',
    ],
  ])('a final refusal (%#) says why and leads back', async (response, title, body) => {
    taskIs(posterWorkTask('proof_submitted'));
    opening(() => response.clone());
    const user = userEvent.setup();
    await renderRoute(path);
    await fill(user);
    await user.click(send());
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByText(body)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to your task' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}`,
    );
  });

  test('422: blocked words and field errors stay on the form', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    opening((n) =>
      n === 1
        ? refused(422, 'CONTENT_BLOCKED', { fields: ['statement'] })
        : refused(422, 'VALIDATION_FAILED', { 'photos.0': ['The photo must be 5 MB or less.'] }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await fill(user);
    await user.click(send());
    expect(
      await screen.findByText('Some words aren’t allowed. Change them and send again.'),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Tell us what happened' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await user.click(send());
    expect(await screen.findByText('The photo must be 5 MB or less.')).toBeVisible();
  });

  test('offline: the text is kept and the button waits', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    const sent = opening(() => HttpResponse.json({ data: dispute() }, { status: 201 }));
    const user = userEvent.setup();
    await renderRoute(path);
    await fill(user);
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await screen.findByText('Your text and photos are kept; sending needs a connection.'),
    ).toBeVisible();
    expect(send()).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  test('429: a countdown, and nothing was reported yet', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    opening(() =>
      HttpResponse.json(
        { message: 'x', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 900 } },
        { status: 429, headers: { 'Retry-After': '900' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await fill(user);
    await user.click(send());
    expect(await screen.findByText('Nothing was reported yet.')).toBeVisible();
    expect(send()).toBeDisabled();
  });

  test('opened from a task that is no longer reportable says so', async () => {
    taskIs(posterWorkTask('proof_submitted', { auto_release_at: '2026-01-01T00:00:00Z' }));
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'Too late to report a problem' }),
    ).toBeVisible();
  });
});

describe('Where the poster reports, and the worker’s side', () => {
  test('Not quite done? offers Report a problem with the deadline', async () => {
    taskIs(posterWorkTask('proof_submitted'));
    const user = userEvent.setup();
    await renderRoute(`/tasks/${workUlid}`);
    await user.click(await screen.findByRole('button', { name: 'Not quite done?' }));
    const sheet = screen.getByRole('dialog', { name: 'Not quite done?' });
    expect(within(sheet).getByRole('link', { name: 'Report a problem' })).toHaveAttribute(
      'href',
      path,
    );
    expect(sheet).toHaveTextContent(
      'Holds the 400 pts while our team looks. Until 16 Jan, 9:40 AM.',
    );
  });

  test('after the release time, neither Not quite done? nor ⋯ offers it', async () => {
    taskIs(posterWorkTask('proof_submitted', { auto_release_at: '2026-01-01T00:00:00Z' }));
    const user = userEvent.setup();
    await renderRoute(`/tasks/${workUlid}`);
    await user.click(await screen.findByRole('button', { name: 'Not quite done?' }));
    expect(screen.queryByRole('link', { name: 'Report a problem' })).toBeNull();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.queryByRole('menuitem', { name: /^Report a problem/ })).toBeNull();
  });

  test.each([
    ['proof_submitted', 'Report a problem until 16 Jan, 9:40 AM'],
    ['in_progress', 'Report a problem'],
    ['assigned', 'Report a problem'],
  ] as const)('poster ⋯ while %s offers %s', async (status, label) => {
    taskIs(posterWorkTask(status));
    const user = userEvent.setup();
    await renderRoute(`/tasks/${workUlid}`);
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    expect(await screen.findByRole('menuitem', { name: label })).toHaveAttribute('href', path);
  });

  test('worker ⋯: chat and Something wrong?, with the release time once the photos are sent', async () => {
    taskIs(workerTask('proof_submitted'));
    const sent: unknown[] = [];
    server.use(
      http.post(apiUrl('/reports'), async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(
          { data: { ...(sent[0] as object), status: 'open', created_at: '2027-01-15T02:00:00Z' } },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    await renderRoute(`/tasks/${workUlid}`);
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Chat with Ana' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: /^Report a problem/ })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Something wrong?' }));
    const sheet = await screen.findByRole('dialog', { name: 'Something wrong?' });
    expect(sheet).toHaveTextContent(
      'Only Ana can hold the points for a review. You’re paid automatically on 16 Jan, 9:40 AM unless Ana reports a problem.',
    );
    expect(sheet).toHaveTextContent('Reports don’t change your payment.');
    await user.click(within(sheet).getByRole('button', { name: 'Report this task' }));
    const form = await screen.findByRole('dialog', { name: 'Report this task' });
    await user.click(within(form).getByRole('radio', { name: 'Scam or pay outside the app' }));
    await user.click(within(form).getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(sent).toEqual([{ type: 'task', target: workUlid, reason: 'scam' }]));
  });

  test.each(['assigned', 'in_progress'] as const)(
    'worker Something wrong? while %s',
    async (status) => {
      taskIs(workerTask(status));
      const user = userEvent.setup();
      await renderRoute(`/tasks/${workUlid}`);
      await user.click(await screen.findByRole('button', { name: 'More actions' }));
      await user.click(screen.getByRole('menuitem', { name: 'Something wrong?' }));
      const sheet = await screen.findByRole('dialog', { name: 'Something wrong?' });
      expect(sheet).toHaveTextContent(
        'Only Ana can hold the points for a review. You can chat with Ana, or report them or the task to our team.',
      );
      expect(within(sheet).getByRole('link', { name: 'Chat with Ana' })).toHaveAttribute(
        'href',
        `/tasks/${workUlid}/chat`,
      );
      expect(within(sheet).getByRole('button', { name: 'Report Ana' })).toBeVisible();
    },
  );
});
