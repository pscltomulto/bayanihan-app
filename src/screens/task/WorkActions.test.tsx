import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { TaskDetail } from '@/tasks/types';

vi.mock('@/lib/image/compress', () => ({
  prepareImage: (file: File) =>
    Promise.resolve(new File([file], 'photo.jpg', { type: 'image/jpeg' })),
}));

afterEach(() => {
  removeGeolocation();
  vi.restoreAllMocks();
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
});

type Sent = { fields: Record<string, string>; files: string[] };

function taskIs(task: TaskDetail) {
  const current = { task };
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: current.task })),
  );
  return current;
}

function posting(kind: 'start' | 'proof', answer: (n: number) => Response) {
  const sent: Sent[] = [];
  server.use(
    http.post(apiUrl(`/tasks/${workUlid}/${kind}`), async ({ request }) => {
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

async function addPhoto(user: UserEvent, n: number) {
  const add = await screen.findByLabelText(/Add a photo/);
  await user.upload(
    add.closest('label')!.querySelector('input')!,
    new File(['x'], `p${n}.jpg`, { type: 'image/jpeg' }),
  );
  await screen.findByRole('img', { name: `Photo ${n}` });
}

describe('Start task', () => {
  async function openSheet(user: UserEvent) {
    await renderRoute(`/tasks/${workUlid}`);
    await user.click(await screen.findByRole('button', { name: 'Start task' }));
    return screen.getByRole('dialog', { name: 'Start the task?' });
  }

  test('sends the before photos and one check-in, then the page reads Started', async () => {
    const current = taskIs(workerTask('assigned'));
    mockGeolocation({ latitude: 9.30187, longitude: 123.29461, accuracy: 20 });
    const sent = posting('start', () => {
      current.task = workerTask('in_progress');
      return HttpResponse.json({ data: current.task });
    });
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    expect(sheet).toHaveTextContent(
      'Ana gets a notice. After you start you can’t drop out; if something goes wrong, use Chat or Report a problem.',
    );
    await addPhoto(user, 1);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(await screen.findByText('Started. Ana has been told.')).toBeVisible();
    expect(sent).toEqual([
      { fields: { lat: '9.301870', lng: '123.294610' }, files: ['before_photos[]'] },
    ]);
    await waitFor(() =>
      expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Started'),
    );
  });

  test('with location blocked it still starts, without a reading, and says the poster will see that', async () => {
    taskIs(workerTask('assigned'));
    mockGeolocation({ code: 1 });
    const sent = posting('start', () => HttpResponse.json({ data: workerTask('in_progress') }));
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(await screen.findByText('Started. Ana has been told.')).toBeVisible();
    expect(sent[0]).toEqual({ fields: {}, files: [] });
  });

  test('a dropped signal keeps the photo and offers Try again, which sends the same request', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    const sent = posting('start', (n) =>
      n === 1 ? HttpResponse.error() : HttpResponse.json({ data: workerTask('in_progress') }),
    );
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await addPhoto(user, 1);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(
      await within(sheet).findByText(
        'Couldn’t start: the signal dropped. Your photos are still here.',
      ),
    ).toBeVisible();
    expect(within(sheet).getByRole('img', { name: 'Photo 1' })).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Started. Ana has been told.')).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  test('a cancel that landed first is said in plain words', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    posting('start', () => refused(409, 'INVALID_TRANSITION', { status: 'cancelled' }));
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Ana cancelled this task' }),
    ).toBeVisible();
  });

  test('any other 409 reloads and says something changed', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    posting('start', () => refused(409, 'INVALID_TRANSITION', { status: 'disputed' }));
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(await screen.findByRole('alertdialog', { name: 'Something changed' })).toBeVisible();
  });

  test('a 429 counts down in the sheet with Start off', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    posting('start', () =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 42 } },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    );
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    await waitFor(() =>
      expect(sheet.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many actions just now\. Try again in 0:4\d\./,
      ),
    );
    expect(within(sheet).getByRole('button', { name: 'Start task' })).toBeDisabled();
  });

  test('up to 4 before photos, then the picker says it is full', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    const sent = posting('start', () => HttpResponse.json({ data: workerTask('in_progress') }));
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    for (let n = 1; n <= 4; n++) await addPhoto(user, n);
    expect(within(sheet).queryByLabelText(/Add a photo/)).not.toBeInTheDocument();
    expect(within(sheet).getByText('4 of 4. Remove one to add another.')).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.files).toHaveLength(4);
  });

  test('a file that is not a photo is refused in the sheet', async () => {
    taskIs(workerTask('assigned'));
    const user = userEvent.setup({ applyAccept: false });
    const sheet = await openSheet(user);
    await user.upload(
      within(sheet)
        .getByLabelText(/Add a photo/)
        .closest('label')!
        .querySelector('input')!,
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
    );
    expect(
      await within(sheet).findByText(
        'That photo is over 5 MB or not a photo. Pick a smaller one (jpg, png or webp).',
      ),
    ).toBeVisible();
  });

  test('a location that times out still starts, without a reading', async () => {
    taskIs(workerTask('assigned'));
    mockGeolocation({ code: 3 });
    const sent = posting('start', () => HttpResponse.json({ data: workerTask('in_progress') }));
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(await screen.findByText('Started. Ana has been told.')).toBeVisible();
    expect(sent[0]).toEqual({ fields: {}, files: [] });
  });

  test('while starting, the button shows the upload and the sheet stays open', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    let release = () => {};
    server.use(
      http.post(
        apiUrl(`/tasks/${workUlid}/start`),
        ({ request }) =>
          new Promise<Response>((resolve) => {
            release = () =>
              resolve(
                HttpResponse.json({ data: workerTask('in_progress') }, { headers: cors(request) }),
              );
          }),
      ),
    );
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    const busy = await within(sheet).findByRole('button', { name: /^Starting · \d+%$/ });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(within(sheet).getByRole('button', { name: 'Not yet' })).toBeDisabled();
    release();
    expect(await screen.findByText('Started. Ana has been told.')).toBeVisible();
  });

  test('a 422 on a photo asks for another', async () => {
    taskIs(workerTask('assigned'));
    removeGeolocation();
    posting('start', () =>
      refused(422, 'VALIDATION_FAILED', { 'before_photos.0': ['The file is too large.'] }),
    );
    const user = userEvent.setup();
    const sheet = await openSheet(user);
    await addPhoto(user, 1);
    await user.click(within(sheet).getByRole('button', { name: 'Start task' }));
    expect(
      await within(sheet).findByText(
        'A photo is over 5 MB or not a JPG, PNG or WebP. Pick another.',
      ),
    ).toBeVisible();
  });

  test('offline, Start waits for a connection', async () => {
    taskIs(workerTask('assigned'));
    await renderRoute(`/tasks/${workUlid}`);
    await screen.findByRole('button', { name: 'Start task' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('button', { name: 'Start task' })).toBeDisabled();
    expect(screen.getByText('Needs a connection')).toBeVisible();
  });
});

describe('Send photos of the work', () => {
  const proofPath = `/tasks/${workUlid}/proof`;

  test('required photos hold Send until one is added; it sends photos, note and a check-in', async () => {
    taskIs(workerTask('in_progress'));
    mockGeolocation({ latitude: 9.30187, longitude: 123.29461, accuracy: 20 });
    const sent = posting('proof', () => HttpResponse.json({ data: workerTask('proof_submitted') }));
    const user = userEvent.setup();
    const { router } = await renderRoute(proofPath);
    expect(
      await screen.findByText('Photos of the finished work (1 to 4, required by Ana)'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add at least 1 photo' })).toBeDisabled();
    await addPhoto(user, 1);
    await addPhoto(user, 2);
    await user.type(screen.getByLabelText('Note to Ana (optional)'), 'Tapos na po.');
    expect(screen.getByText('12 / 300')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(await screen.findByText('Sent. Ana has been told.')).toBeVisible();
    expect(sent).toEqual([
      {
        fields: { note: 'Tapos na po.', lat: '9.301870', lng: '123.294610' },
        files: ['photos[]', 'photos[]'],
      },
    ]);
  });

  test('optional photos let an empty report go', async () => {
    taskIs(workerTask('in_progress', { proof_photos_required: false }));
    removeGeolocation();
    const sent = posting('proof', () => HttpResponse.json({ data: workerTask('proof_submitted') }));
    const user = userEvent.setup();
    await renderRoute(proofPath);
    expect(
      await screen.findByText('Photos of the finished work (optional, up to 4)'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(sent).toEqual([{ fields: {}, files: [] }]));
  });

  test('a dropped signal keeps photos and note; Try again sends them again', async () => {
    taskIs(workerTask('in_progress'));
    removeGeolocation();
    const sent = posting('proof', (n) =>
      n === 1 ? HttpResponse.error() : HttpResponse.json({ data: workerTask('proof_submitted') }),
    );
    const user = userEvent.setup();
    await renderRoute(proofPath);
    await addPhoto(user, 1);
    await user.type(screen.getByLabelText('Note to Ana (optional)'), 'Tapos na.');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(
      await screen.findByText(
        'Sending stopped: the signal dropped. Your photos and note are still here.',
      ),
    ).toBeVisible();
    expect(screen.getByLabelText('Note to Ana (optional)')).toHaveValue('Tapos na.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual(sent[0]);
  });

  test('CONTENT_BLOCKED marks the note', async () => {
    taskIs(workerTask('in_progress'));
    removeGeolocation();
    posting('proof', () => refused(422, 'CONTENT_BLOCKED', { fields: ['note'] }));
    const user = userEvent.setup();
    await renderRoute(proofPath);
    await addPhoto(user, 1);
    await user.type(screen.getByLabelText('Note to Ana (optional)'), 'x');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(
      await screen.findByText('Please change the note; it has words we don’t allow.'),
    ).toBeVisible();
    expect(screen.getByLabelText('Note to Ana (optional)')).toHaveAttribute('aria-invalid', 'true');
  });

  test('a 422 on a photo asks for another', async () => {
    taskIs(workerTask('in_progress'));
    removeGeolocation();
    posting('proof', () =>
      HttpResponse.json(
        { message: 'x', code: 'VALIDATION_FAILED', errors: { 'photos.0': ['too big'] } },
        { status: 422 },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(proofPath);
    await addPhoto(user, 1);
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(
      await screen.findByText('A photo is over 5 MB or not a JPG, PNG or WebP. Pick another.'),
    ).toBeVisible();
  });

  test('a 409 says the task moved on and leads back to it', async () => {
    taskIs(workerTask('in_progress'));
    removeGeolocation();
    posting('proof', () => refused(409, 'INVALID_TRANSITION', { status: 'cancelled' }));
    const user = userEvent.setup();
    const { router } = await renderRoute(proofPath);
    await addPhoto(user, 1);
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'This task changed' });
    await user.click(within(dialog).getByRole('button', { name: 'Back to the task' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
  });

  test('while sending, a progress bar shows and the button says how far', async () => {
    taskIs(workerTask('in_progress', { proof_photos_required: false }));
    removeGeolocation();
    let release = () => {};
    server.use(
      http.post(
        apiUrl(`/tasks/${workUlid}/proof`),
        ({ request }) =>
          new Promise<Response>((resolve) => {
            release = () =>
              resolve(
                HttpResponse.json(
                  { data: workerTask('proof_submitted') },
                  { headers: cors(request) },
                ),
              );
          }),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(proofPath);
    await addPhoto(user, 1);
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('progressbar', { name: /^Sending · \d+%$/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Sending · \d+%$/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.getByText('Keep this screen open.')).toBeVisible();
    release();
    expect(await screen.findByText('Sent. Ana has been told.')).toBeVisible();
  });

  test('offline, the photos are kept and Send waits for signal', async () => {
    taskIs(workerTask('in_progress', { proof_photos_required: false }));
    const user = userEvent.setup();
    await renderRoute(proofPath);
    await addPhoto(user, 1);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await screen.findByText('Offline. Your photos are kept; send when you have signal.'),
    ).toBeVisible();
    expect(screen.getByRole('img', { name: 'Photo 1' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
  });

  test('a 429 counts down with Send off', async () => {
    taskIs(workerTask('in_progress', { proof_photos_required: false }));
    removeGeolocation();
    posting('proof', () =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 42 } },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(proofPath);
    await user.click(await screen.findByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many actions just now\. Try again in 0:4\d\./,
      ),
    );
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
  });

  test('a task not in progress has no form', async () => {
    taskIs(workerTask('proof_submitted'));
    await renderRoute(proofPath);
    expect(
      await screen.findByRole('heading', {
        name: 'This task isn’t waiting for photos of the work.',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Send report' })).not.toBeInTheDocument();
  });
});
