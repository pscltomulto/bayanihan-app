import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { uploadTiming } from '@/api/upload';
import { errors } from '@/test/msw/fixtures';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { benApplicationUlid, myApplication, openPublicTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';

vi.mock('@/lib/image/compress', () => ({
  prepareImage: (file: File) =>
    Promise.resolve(new File([file], 'photo.jpg', { type: 'image/jpeg' })),
}));

const path = `/tasks/${workUlid}/apply`;
type Sent = { fields: Record<string, string>; photos: number };

function taskIs(extra: Parameters<typeof openPublicTask>[0] = {}) {
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () =>
      HttpResponse.json({ data: openPublicTask(extra) }),
    ),
  );
}

function applying(answer: (sent: Sent, n: number) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  server.use(
    http.post(apiUrl(`/tasks/${workUlid}/applications`), async ({ request }) => {
      const form = await request.formData();
      const fields: Record<string, string> = {};
      let photos = 0;
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') fields[key] = value;
        else photos += 1;
      }
      const one = { fields, photos };
      sent.push(one);
      const response = await answer(one, sent.length);
      for (const [key, value] of Object.entries(cors(request))) response.headers.set(key, value);
      return response;
    }),
  );
  return sent;
}

const refused = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  HttpResponse.json({ message: code, code, errors: extra }, { status });

const sendButton = () => screen.getByRole('button', { name: /Send application|Try again/ });

beforeEach(() => {
  // 9:41 AM in Dumaguete on Thu 14 Jan 2027, the day before the deadline (Fri 15 Jan, 5:00 PM).
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-14T01:41:00Z') });
  taskIs();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  removeGeolocation();
});

describe('the form', () => {
  test('shows what the worker would receive and opens on the next full hour', async () => {
    await renderRoute(path);
    expect((await screen.findByText(/you’d receive/)).closest('p')).toHaveTextContent(
      '380 pts · ₱380 you’d receive',
    );
    expect(screen.getByLabelText('Start date')).toHaveValue('2027-01-14');
    expect(screen.getByLabelText('Start time')).toHaveValue('10:00');
    expect(screen.getByLabelText('Start date')).toHaveAttribute('max', '2027-01-15');
    expect(
      screen.getByText('From now until before the deadline, Tomorrow, 5:00 PM.'),
    ).toBeInTheDocument();
    expect(screen.getByText('No points move when you apply.')).toBeInTheDocument();
  });

  test('sends the note, the start in +08:00 and up to 3 photos, then the task says it was sent', async () => {
    const sent = applying(() => HttpResponse.json({ data: myApplication() }, { status: 201 }));
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await user.type(
      await screen.findByLabelText('Note to the poster (optional)'),
      'May hagdan po ako.',
    );
    expect(screen.getByText('18 / 300')).toBeInTheDocument();
    const add = screen.getByLabelText(/Add a photo/);
    for (let n = 0; n < 3; n++) {
      await user.upload(
        add.closest('label')!.querySelector('input')!,
        new File(['x'], `p${n}.jpg`, { type: 'image/jpeg' }),
      );
      await screen.findByRole('img', { name: `Photo ${n + 1}` });
    }
    expect(screen.queryByLabelText(/Add a photo/)).not.toBeInTheDocument();
    expect(screen.getByText('3 of 3. Remove one to add another.')).toBeInTheDocument();
    await user.click(sendButton());
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(sent).toEqual([
      {
        fields: { earliest_start_at: '2027-01-14T10:00:00+08:00', note: 'May hagdan po ako.' },
        photos: 3,
      },
    ]);
    expect(await screen.findByText('Application sent.')).toBeInTheDocument();
  });

  test('an empty note sends only the start', async () => {
    const sent = applying(() => HttpResponse.json({ data: myApplication() }, { status: 201 }));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      fields: { earliest_start_at: '2027-01-14T10:00:00+08:00' },
      photos: 0,
    });
  });

  test('the date runs from today; the time starts at now today and stops before the deadline on its last day', async () => {
    const user = userEvent.setup();
    await renderRoute(path);
    const date = await screen.findByLabelText('Start date');
    const time = screen.getByLabelText('Start time');
    expect(date).toHaveAttribute('min', '2027-01-14');
    expect(time).toHaveAttribute('min', '09:41');
    expect(time).not.toHaveAttribute('max');
    await user.clear(date);
    await user.type(date, '2027-01-15');
    expect(time).not.toHaveAttribute('min');
    expect(time).toHaveAttribute('max', '16:55');
  });

  test('a file that is not a photo is refused before anything is sent', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await renderRoute(path);
    await user.upload(
      (await screen.findByLabelText(/Add a photo/)).closest('label')!.querySelector('input')!,
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
    );
    expect(
      await screen.findByText(
        'That photo is over 5 MB or not a photo. Pick a smaller one (jpg, png or webp).',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('img', { name: 'Photo 1' })).not.toBeInTheDocument();
  });

  test('while sending, the button says so and is busy', async () => {
    let release = () => {};
    applying(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(HttpResponse.json({ data: myApplication() }, { status: 201 }));
        }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    const busy = await screen.findByRole('button', { name: 'Sending…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    release();
    expect(await screen.findByText('Application sent.')).toBeInTheDocument();
  });

  test('a start at or after the deadline is caught before sending', async () => {
    const sent = applying(() => HttpResponse.json({ data: myApplication() }, { status: 201 }));
    const user = userEvent.setup();
    await renderRoute(path);
    const date = await screen.findByLabelText('Start date');
    await user.clear(date);
    await user.type(date, '2027-01-15');
    const time = screen.getByLabelText('Start time');
    await user.clear(time);
    await user.type(time, '17:00');
    await user.click(sendButton());
    expect(
      screen.getByText('The start time must be before the task deadline. Pick an earlier time.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  test('Show how far I am sends one reading; a blocked location still applies, without it', async () => {
    const sent = applying(() => HttpResponse.json({ data: myApplication() }, { status: 201 }));
    mockGeolocation({ code: 1 });
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('switch', { name: 'Show how far I am' }));
    await user.click(sendButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.fields).not.toHaveProperty('lat');
  });

  test('with location off on the phone it says so, and still applies without a reading', async () => {
    let answer: (response: Response) => void = () => undefined;
    const sent = applying(() => new Promise<Response>((resolve) => (answer = resolve)));
    mockGeolocation({ code: 2 });
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('switch', { name: 'Show how far I am' }));
    await user.click(sendButton());
    expect(
      await screen.findByText('Location is off in your settings. You can still apply.'),
    ).toBeVisible();
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.fields).not.toHaveProperty('lat');
    expect(sent[0]!.fields).not.toHaveProperty('lng');
    answer(HttpResponse.json({ data: myApplication() }, { status: 201 }));
  });

  test('with location allowed the reading goes with the application', async () => {
    const sent = applying(() => HttpResponse.json({ data: myApplication() }, { status: 201 }));
    mockGeolocation({ latitude: 9.30187, longitude: 123.29461, accuracy: 20 });
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('switch', { name: 'Show how far I am' }));
    await user.click(sendButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.fields).toMatchObject({ lat: '9.301870', lng: '123.294610' });
  });

  test('someone who already applied or is a party is sent back to the task', async () => {
    taskIs({ my_application: { ulid: benApplicationUlid, status: 'pending' } });
    const { router } = await renderRoute(path);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
  });
});

describe('every refusal comes from the API', () => {
  test.each([
    [403, 'TIER_TOO_LOW', {}, 'Add your photo, barangay and a short bio.'],
    [403, 'RELEASED_FROM_TASK', {}, 'You dropped out of this task, so you can’t apply again.'],
    [409, 'APPLICATIONS_CLOSED', { reason: 'full' }, 'This task just filled up.'],
    [409, 'APPLICATIONS_CLOSED', { reason: 'poster_closed' }, 'The poster closed applications.'],
    [409, 'APPLICATIONS_CLOSED', { reason: 'accepted' }, 'The poster already picked someone.'],
    [409, 'DEADLINE_PASSED', {}, 'The deadline for this task has passed.'],
    [409, 'TASK_UNDER_REVIEW', {}, 'This task is being checked by our team.'],
  ])('%i %s %j', async (status, code, extra, words) => {
    applying(() => refused(status, code, extra));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    expect(await screen.findByText(new RegExp(words.replace(/[.?]/g, '\\$&')))).toBeInTheDocument();
  });

  test('ALREADY_APPLIED opens the application it names', async () => {
    applying(() => refused(409, 'ALREADY_APPLIED', { application: benApplicationUlid }));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    expect(await screen.findByRole('link', { name: 'See my application' })).toHaveAttribute(
      'href',
      `/applications/${benApplicationUlid}`,
    );
  });

  test('CONTENT_BLOCKED marks the note without naming the word', async () => {
    applying(() =>
      HttpResponse.json(
        { message: 'Blocked.', code: 'CONTENT_BLOCKED', errors: { fields: ['note'] } },
        { status: 422 },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.type(await screen.findByLabelText('Note to the poster (optional)'), 'x');
    await user.click(sendButton());
    expect(
      await screen.findByText('Please change the note; it has words we don’t allow.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Note to the poster (optional)')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  test('a 422 on the start time shows the API’s rule on the field', async () => {
    applying(() =>
      HttpResponse.json(
        { message: 'x', code: 'VALIDATION_FAILED', errors: { earliest_start_at: ['before'] } },
        { status: 422 },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    expect(
      await screen.findByText(
        'The start time must be before the task deadline. Pick an earlier time.',
      ),
    ).toBeInTheDocument();
  });

  test('a start that passed while the form was open is the API’s 422, read as too early', async () => {
    applying(() =>
      HttpResponse.json(
        { message: 'x', code: 'VALIDATION_FAILED', errors: { earliest_start_at: ['after'] } },
        { status: 422 },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await screen.findByLabelText('Start time');
    vi.setSystemTime(Date.parse('2027-01-14T03:30:00Z'));
    await user.click(screen.getByRole('button', { name: 'Send application' }));
    expect(
      await screen.findByText('The start time cannot be before today. Pick a new date.'),
    ).toBeInTheDocument();
  });

  test('a 429 counts down from Retry-After and keeps Send off', async () => {
    applying(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 760 } },
        { status: 429, headers: { 'Retry-After': '760' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /You’ve applied or withdrawn a lot this hour\. Try again in 12:40\./,
      ),
    );
    expect(sendButton()).toBeDisabled();
  });

  test('a lost answer offers Try again, and an ALREADY_APPLIED then counts as sent', async () => {
    const sent = applying((_, n) =>
      n === 1
        ? HttpResponse.error()
        : refused(409, 'ALREADY_APPLIED', { application: benApplicationUlid }),
    );
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Send application' }));
    expect(
      await screen.findByText(
        'We couldn’t confirm it was sent. Check My tasks › Applied before trying again.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(sent).toHaveLength(2);
    expect(uploadTiming.timeout).toBe(60_000);
  });

  test('offline, the note is kept and Send waits for a connection', async () => {
    const user = userEvent.setup();
    await renderRoute(path);
    await user.type(await screen.findByLabelText('Note to the poster (optional)'), 'Kaya ko');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      screen.getByText('You’re offline. Your note is kept. Send when you’re back online.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Note to the poster (optional)')).toHaveValue('Kaya ko');
    expect(sendButton()).toBeDisabled();
  });
});
