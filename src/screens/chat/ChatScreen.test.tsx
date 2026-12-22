import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors, meExample } from '@/test/msw/fixtures';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import {
  benApplicationUlid,
  chatPage,
  message,
  openPosterTask,
  thread,
  workerTask,
  workUlid,
} from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { LiveStatus } from '@/realtime/connect';
import { mergeMessage } from '@/realtime/useTaskChannel';
import { setDeviceLanguage } from '@/i18n';
import type { ChatMessage, ChatPage } from '@/tasks/types';

vi.mock('@/lib/image/compress', () => ({
  prepareImage: (file: File) =>
    Promise.resolve(new File([file], 'photo.jpg', { type: 'image/jpeg' })),
}));

const channel = vi.hoisted((): { status: LiveStatus } => ({ status: 'polling' }));
vi.mock('@/realtime/useTaskChannel', async (original) => ({
  ...(await original<typeof import('@/realtime/useTaskChannel')>()),
  useTaskChannel: () => channel.status,
}));

const path = `/tasks/${workUlid}/chat`;

afterEach(() => {
  channel.status = 'polling';
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
});

function given(page: ChatPage = chatPage()) {
  const current = { page };
  const reads: string[] = [];
  const gets: URL[] = [];
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () =>
      HttpResponse.json({ data: workerTask('in_progress') }),
    ),
    http.get(apiUrl(`/tasks/${workUlid}/messages`), ({ request }) => {
      gets.push(new URL(request.url));
      return HttpResponse.json(current.page);
    }),
    http.post(apiUrl(`/tasks/${workUlid}/messages/read`), async ({ request }) => {
      reads.push(((await request.json()) as { up_to: string }).up_to);
      return HttpResponse.json({ data: { unread_count: 0 } });
    }),
  );
  return { current, reads, gets };
}

function sending(answer: (body: string | null, n: number) => Response | Promise<Response>) {
  const sent: (string | null)[] = [];
  server.use(
    http.post(apiUrl(`/tasks/${workUlid}/messages`), async ({ request }) => {
      const type = request.headers.get('Content-Type') ?? '';
      const body = type.includes('multipart')
        ? ((await request.formData()).get('body') as string | null)
        : ((await request.json()) as { body: string }).body;
      sent.push(body);
      const response = await answer(body, sent.length);
      if (response.type !== 'error') {
        Object.entries(cors(request)).forEach(([key, value]) => response.headers.set(key, value));
      }
      return response;
    }),
  );
  return sent;
}

const mine = (ulid: string, body: string): ChatMessage =>
  message(ulid, 'worker', body, new Date().toISOString());

const created = (data: ChatMessage) => HttpResponse.json({ data }, { status: 201 });

// Text that wraps a <time> element: match the whole sentence on the innermost element holding it.
const sentence = (pattern: RegExp) => (_: string, element: Element | null) =>
  !!element &&
  pattern.test(element.textContent ?? '') &&
  ![...element.children].some((child) => pattern.test(child.textContent ?? ''));

const bubbles = async () => {
  const list = await screen.findByRole('list', { name: 'Messages with Ana' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');
};

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
}

function goOnline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
}

async function type(text: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Message Ana'), text);
  await user.click(screen.getByRole('button', { name: 'Send' }));
  return user;
}

describe('the thread', () => {
  test('reads oldest to newest with system lines, a New divider and the read marker moved', async () => {
    const { reads } = given(chatPage(thread, { unread_count: 1 }));
    await renderRoute(path);
    await screen.findByText('Nasa gate na po ako');
    const items = await bubbles();
    expect(items[0]).toContain('Hi Ben! Nasa likod ng bahay ang walis.');
    expect(items.at(-1)).toContain('Nasa gate na po ako');
    expect(items.some((item) => item.startsWith('Ben started the task. · '))).toBe(true);
    const newAt = items.indexOf('New');
    expect(items[newAt + 1]).toContain('Text me at [number hidden] if the gate is locked');
    await waitFor(() => expect(reads).toEqual(['01JC4MSG00000000000000M005']));
    expect(screen.getByRole('link', { name: /Ana R\./ })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}`,
    );
  });

  test('in Filipino, a line the API wrote stays marked English inside the Filipino screen', async () => {
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json({ data: { ...meExample, language: 'fil' } })),
    );
    await setDeviceLanguage('fil');
    try {
      given(chatPage(thread));
      await renderRoute(path);
      expect(await screen.findByText('Ben started the task.')).toHaveAttribute('lang', 'en');
      expect(screen.getByText('Nasa gate na po ako').closest('[lang]')).toBe(
        document.documentElement,
      );
      expect(document.documentElement.lang).toBe('fil');
    } finally {
      await setDeviceLanguage('en');
    }
  });

  test('a message that arrives while the tab is hidden is marked read when the tab comes back', async () => {
    const { reads } = given(chatPage(thread, { unread_count: 1 }));
    const { client } = await renderRoute(path);
    await waitFor(() => expect(reads).toEqual(['01JC4MSG00000000000000M005']));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => {
      mergeMessage(
        client,
        workUlid,
        message('01JC4MSG00000000000000M080', 'poster', 'Nandyan ka na?', new Date().toISOString()),
      );
    });
    await screen.findByText('Nandyan ka na?');
    expect(reads).toEqual(['01JC4MSG00000000000000M005']);
    hidden.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() =>
      expect(reads).toEqual(['01JC4MSG00000000000000M005', '01JC4MSG00000000000000M080']),
    );
  });

  test('empty: say hello', async () => {
    given(chatPage([]));
    await renderRoute(path);
    expect(await screen.findByText('Say hello to Ana')).toBeVisible();
  });

  test('a removed image says so', async () => {
    given(
      chatPage([
        message('01JC4MSG00000000000000M020', 'poster', null, '2027-01-14T23:20:00Z', {
          type: 'image',
          image_url: null,
        }),
      ]),
    );
    await renderRoute(path);
    expect(await screen.findByText('Image removed')).toBeVisible();
  });

  test('a released worker is told the chat closed', async () => {
    given();
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/messages`), () =>
        HttpResponse.json({ message: 'x', code: 'FORBIDDEN' }, { status: 403 }),
      ),
    );
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'This chat is closed to you' }),
    ).toBeVisible();
  });
});

describe('sending', () => {
  test('a text goes out and shows as the server’s message', async () => {
    given();
    const sent = sending((body) => created(mine('01JC4MSG00000000000000M030', body ?? '')));
    await renderRoute(path);
    await type('Papunta na po');
    await waitFor(async () => expect((await bubbles()).at(-1)).toContain('Papunta na po'));
    expect(sent).toEqual(['Papunta na po']);
    expect(screen.getByLabelText('Message Ana')).toHaveValue('');
    expect(screen.queryByText('Sending')).not.toBeInTheDocument();
  });

  test('my own message heard live before the send answers shows once, not twice', async () => {
    given();
    const back = mine('01JC4MSG00000000000000M032', 'Andito na po');
    let answer = () => {};
    sending(
      () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(created(back));
        }),
    );
    const { client } = await renderRoute(path);
    await type('Andito na po');
    expect(await screen.findByText('Sending')).toBeInTheDocument();
    act(() => {
      mergeMessage(client, workUlid, back);
    });
    await waitFor(() => expect(screen.queryByText('Sending')).not.toBeInTheDocument());
    expect((await bubbles()).filter((item) => item.includes('Andito na po'))).toHaveLength(1);
    act(() => answer());
    await waitFor(async () =>
      expect((await bubbles()).filter((item) => item.includes('Andito na po'))).toHaveLength(1),
    );
  });

  test('the same words sent earlier do not hide a new message still sending', async () => {
    given(chatPage([mine('01JC4MSG00000000000000M006', 'Okay po'), ...thread]));
    sending(() => new Promise<Response>(() => {}));
    await renderRoute(path);
    await type('Okay po');
    expect(await screen.findByText('Sending')).toBeInTheDocument();
    expect((await bubbles()).filter((item) => item.includes('Okay po'))).toHaveLength(2);
  });

  test('a lost answer whose message did land is not offered again (no key, gap N3)', async () => {
    const { current } = given();
    const sent = sending((body) => {
      current.page = chatPage([mine('01JC4MSG00000000000000M031', body ?? ''), ...thread]);
      return HttpResponse.error();
    });
    await renderRoute(path);
    await type('Nandito na po');
    await waitFor(async () => expect((await bubbles()).at(-1)).toContain('Nandito na po'));
    expect(screen.queryByText('Not sent · Tap to retry')).not.toBeInTheDocument();
    expect((await bubbles()).filter((item) => item.includes('Nandito na po'))).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  test('a lost answer counts as sent when the server masked the text it stored', async () => {
    const { current } = given();
    const sent = sending(() => {
      current.page = chatPage([
        mine('01JC4MSG00000000000000M033', 'Call [number hidden]'),
        ...thread,
      ]);
      return HttpResponse.error();
    });
    await renderRoute(path);
    await type('Call 0917 555 0101');
    await waitFor(async () => expect((await bubbles()).at(-1)).toContain('Call [number hidden]'));
    expect(screen.queryByText('Not sent · Tap to retry')).not.toBeInTheDocument();
    expect(screen.queryByText('Call 0917 555 0101')).not.toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  test('the same words sent a moment earlier do not count as the lost one', async () => {
    given(chatPage([mine('01JC4MSG00000000000000M006', 'Okay po'), ...thread]));
    sending(() => HttpResponse.error());
    await renderRoute(path);
    await type('Okay po');
    expect(await screen.findByRole('button', { name: 'Not sent · Tap to retry' })).toBeVisible();
  });

  test('a lost photo answer whose photo did land is not offered again', async () => {
    const { current } = given();
    const sent = sending(() => {
      current.page = chatPage([
        message('01JC4MSG00000000000000M034', 'worker', null, new Date().toISOString(), {
          image_url: 'https://files.example.test/chat/p.jpg',
        }),
        ...thread,
      ]);
      return HttpResponse.error();
    });
    await renderRoute(path);
    const input = await screen.findByLabelText('Send a photo');
    await userEvent.upload(input, new File(['x'], 'p.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByAltText('Your photo')).toBeVisible();
    expect(screen.queryByText('Not sent · Tap to retry')).not.toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  test('two identical messages back to back each find their own message after a lost answer', async () => {
    const { current } = given();
    const sent = sending((_, n) => {
      if (n === 1) {
        current.page = chatPage([mine('01JC4MSG00000000000000M035', 'Tara'), ...thread]);
        return HttpResponse.error();
      }
      const second = mine('01JC4MSG00000000000000M036', 'Tara');
      current.page = chatPage([second, mine('01JC4MSG00000000000000M035', 'Tara'), ...thread]);
      return created(second);
    });
    await renderRoute(path);
    await type('Tara');
    await type('Tara');
    await waitFor(() => expect(sent).toHaveLength(2));
    await waitFor(async () =>
      expect((await bubbles()).filter((item) => item.includes('Tara'))).toHaveLength(2),
    );
    expect(screen.queryByText('Not sent · Tap to retry')).not.toBeInTheDocument();
    expect(screen.queryByText('Sending')).not.toBeInTheDocument();
  });

  test('a lost answer that never landed offers Tap to retry, which sends it again', async () => {
    given();
    const sent = sending((body, n) =>
      n === 1 ? HttpResponse.error() : created(mine('01JC4MSG00000000000000M032', body ?? '')),
    );
    await renderRoute(path);
    const user = await type('Okay po');
    await user.click(await screen.findByRole('button', { name: 'Not sent · Tap to retry' }));
    await waitFor(() => expect(sent).toEqual(['Okay po', 'Okay po']));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Not sent · Tap to retry' }),
      ).not.toBeInTheDocument(),
    );
  });

  test('a lost answer whose check also failed hides once the next read shows it, and Retry sends nothing', async () => {
    const { current } = given();
    let landedMessage: ChatMessage | null = null;
    const sent = sending((body) => {
      landedMessage = mine('01JC4MSG00000000000000M033', body ?? '');
      return HttpResponse.error();
    });
    let failReads = false;
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/messages`), () =>
        failReads ? HttpResponse.error() : HttpResponse.json(current.page),
      ),
    );
    failReads = false;
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    await waitFor(() => expect(screen.queryByText('Loading the chat')).not.toBeInTheDocument());
    failReads = true;
    const user = await type('Nasa labas na');
    const retry = await screen.findByRole('button', { name: 'Not sent · Tap to retry' });
    current.page = chatPage([landedMessage!, ...thread]);
    failReads = false;
    await user.click(retry);
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Not sent · Tap to retry' }),
      ).not.toBeInTheDocument(),
    );
    expect((await bubbles()).filter((item) => item.includes('Nasa labas na'))).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  test('a message in doubt does not take a later message’s landing, so that one is not sent twice', async () => {
    const { current } = given();
    let failReads = false;
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/messages`), () =>
        failReads ? HttpResponse.error() : HttpResponse.json(current.page),
      ),
    );
    const sent = sending((body, n) => {
      if (n === 2) {
        current.page = chatPage([mine('01JC4MSG00000000000000M035', body ?? ''), ...thread]);
      }
      return HttpResponse.error();
    });
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    await waitFor(() => expect(screen.queryByText('Loading the chat')).not.toBeInTheDocument());
    failReads = true;
    await type('Una po');
    await screen.findByRole('button', { name: 'Not sent · Tap to retry' });
    failReads = false;
    await type('Ikalawa po');
    await waitFor(() => expect(sent).toEqual(['Una po', 'Ikalawa po']));
    await waitFor(async () =>
      expect((await bubbles()).filter((item) => item.includes('Ikalawa po'))).toHaveLength(1),
    );
    const retries = screen.getAllByRole('button', { name: 'Not sent · Tap to retry' });
    expect(retries).toHaveLength(1);
    expect(retries[0]!.closest('li')).toHaveTextContent('Una po');
    expect(sent).toEqual(['Una po', 'Ikalawa po']);
  });

  test('my own echo arriving before the answer does not hide a message still in doubt', async () => {
    const { current } = given();
    let failReads = false;
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/messages`), () =>
        failReads ? HttpResponse.error() : HttpResponse.json(current.page),
      ),
    );
    const back = mine('01JC4MSG00000000000000M036', 'Ikatlo po');
    let answer = () => {};
    sending((_, n) =>
      n === 1
        ? HttpResponse.error()
        : new Promise<Response>((resolve) => {
            answer = () => resolve(created(back));
          }),
    );
    const { client } = await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    await waitFor(() => expect(screen.queryByText('Loading the chat')).not.toBeInTheDocument());
    failReads = true;
    await type('Una po');
    await screen.findByRole('button', { name: 'Not sent · Tap to retry' });
    failReads = false;
    await type('Ikatlo po');
    expect(await screen.findByText('Sending')).toBeInTheDocument();
    act(() => {
      mergeMessage(client, workUlid, back);
    });
    expect(
      screen.getByRole('button', { name: 'Not sent · Tap to retry' }).closest('li'),
    ).toHaveTextContent('Una po');
    act(() => answer());
    await waitFor(() => expect(screen.queryByText('Sending')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Not sent · Tap to retry' })).toBeInTheDocument();
  });

  test('a lost answer whose check failed disappears on its own when the next read shows it', async () => {
    const { current } = given();
    const sent = sending((body) => {
      current.page = chatPage([mine('01JC4MSG00000000000000M034', body ?? ''), ...thread]);
      return HttpResponse.error();
    });
    let failReads = false;
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/messages`), () =>
        failReads ? HttpResponse.error() : HttpResponse.json(current.page),
      ),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    await waitFor(() => expect(screen.queryByText('Loading the chat')).not.toBeInTheDocument());
    failReads = true;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.type(screen.getByLabelText('Message Ana'), 'Andito na');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('button', { name: 'Not sent · Tap to retry' });
    failReads = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_500);
    });
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Not sent · Tap to retry' }),
      ).not.toBeInTheDocument(),
    );
    expect((await bubbles()).filter((item) => item.includes('Andito na'))).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  test('offline, messages wait and go out in order on reconnect', async () => {
    given();
    let n = 40;
    const sent = sending((body) => created(mine(`01JC4MSG00000000000000M0${n++}`, body ?? '')));
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      screen.getByText('Offline. Messages you write wait here and send when you’re back.'),
    ).toBeVisible();
    await type('Una');
    await type('Pangalawa');
    expect(screen.getAllByText('Waiting for signal')).toHaveLength(2);
    expect(sent).toEqual([]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(sent).toEqual(['Una', 'Pangalawa']));
  });

  test('a refused message in the offline line does not hold the rest back', async () => {
    given();
    let n = 50;
    const sent = sending((body) =>
      body === 'Una'
        ? HttpResponse.json(
            { message: 'x', code: 'CONTENT_BLOCKED', errors: { fields: ['body'] } },
            { status: 422 },
          )
        : created(mine(`01JC4MSG00000000000000M0${n++}`, body ?? '')),
    );
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    goOffline();
    await type('Una');
    await type('Pangalawa');
    await type('Pangatlo');
    goOnline();
    await waitFor(() => expect(sent).toEqual(['Una', 'Pangalawa', 'Pangatlo']));
    expect(await screen.findByRole('button', { name: /Edit it/ })).toBeVisible();
    expect(screen.queryByText('Waiting for signal')).not.toBeInTheDocument();
  });

  test('a lost connection stops the offline line and offers Retry on every message left', async () => {
    given();
    const sent = sending(() => HttpResponse.error());
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    goOffline();
    await type('Una');
    await type('Pangalawa');
    await type('Pangatlo');
    goOnline();
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Not sent · Tap to retry' })).toHaveLength(3),
    );
    expect(sent).toEqual(['Una']);
    expect(screen.queryByText('Waiting for signal')).not.toBeInTheDocument();
  });

  test('a message written while the offline line is still going waits its turn', async () => {
    given();
    let n = 60;
    let release = () => {};
    const sent = sending(async (body) => {
      if (body === 'Una') await new Promise<void>((resolve) => (release = resolve));
      return created(mine(`01JC4MSG00000000000000M0${n++}`, body ?? ''));
    });
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    goOffline();
    await type('Una');
    await type('Pangalawa');
    goOnline();
    await waitFor(() => expect(sent).toEqual(['Una']));
    await type('Pangatlo');
    act(() => release());
    await waitFor(() => expect(sent).toEqual(['Una', 'Pangalawa', 'Pangatlo']));
  });

  test('messages written offline by someone who has since signed out here are never sent', async () => {
    given();
    const sent = sending((body) => created(mine('01JC4MSG00000000000000M070', body ?? '')));
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    goOffline();
    await type('Sa akin ito');
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ data: { ...meExample, ulid: '01JC4USR0000000000000OTHER' } }),
      ),
    );
    goOnline();
    await waitFor(() => expect(screen.queryByText('Sa akin ito')).not.toBeInTheDocument());
    expect(sent).toEqual([]);
  });

  test('a failed message is never sent by Retry once another account has signed in here', async () => {
    given();
    const sent = sending(() => HttpResponse.error());
    await renderRoute(path);
    const user = await type('Akin ito');
    const retry = await screen.findByRole('button', { name: 'Not sent · Tap to retry' });
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ data: { ...meExample, ulid: '01JC4USR0000000000000OTHER' } }),
      ),
    );
    await user.click(retry);
    await waitFor(() => expect(screen.queryByText('Akin ito')).not.toBeInTheDocument());
    expect(sent).toEqual(['Akin ito']);
  });

  test('a signed-out answer on the check before Retry sends nothing and hands over to sign-in', async () => {
    given();
    const sent = sending(() => HttpResponse.error());
    const { router } = await renderRoute(path);
    const user = await type('Hawak ko pa');
    const retry = await screen.findByRole('button', { name: 'Not sent · Tap to retry' });
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json(
          { message: 'Unauthenticated.', code: 'UNAUTHENTICATED', errors: {} },
          { status: 401 },
        ),
      ),
    );
    await user.click(retry);
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(sent).toEqual(['Hawak ko pa']);
  });

  test('messages written offline by someone else are dropped on reconnect, not offered for Retry', async () => {
    given();
    const sent = sending((body) => created(mine('01JC4MSG00000000000000M071', body ?? '')));
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    goOffline();
    await type('Hindi na ito');
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ data: { ...meExample, ulid: '01JC4USR0000000000000OTHER' } }),
      ),
    );
    goOnline();
    await waitFor(() => expect(screen.queryByText('Hindi na ito')).not.toBeInTheDocument());
    expect(
      screen.queryByRole('button', { name: 'Not sent · Tap to retry' }),
    ).not.toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  test('a text 429 counts down and holds Send', async () => {
    given();
    sending(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { limit: 'chat_text' } },
        { status: 429, headers: { 'Retry-After': '38' } },
      ),
    );
    await renderRoute(path);
    const user = await type('Isa');
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /You’re sending fast\. Try again in 0:3\d\./,
      ),
    );
    await user.type(screen.getByLabelText('Message Ana'), 'Dalawa');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  test('a photo 429 says text still works', async () => {
    given();
    sending(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { limit: 'chat_photo' } },
        { status: 429, headers: { 'Retry-After': '2400' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.upload(
      await screen.findByLabelText('Send a photo'),
      new File(['x'], 'p.jpg', { type: 'image/jpeg' }),
    );
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        'Photo limit reached. Text still works; photos again in 40 min.',
      ),
    );
    await user.type(screen.getByLabelText('Message Ana'), 'Text pa rin');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  test('CONTENT_BLOCKED marks the message, and Edit puts the text back', async () => {
    given();
    sending(() =>
      HttpResponse.json(
        { message: 'x', code: 'CONTENT_BLOCKED', errors: { fields: ['body'] } },
        { status: 422 },
      ),
    );
    await renderRoute(path);
    const user = await type('masamang salita');
    await user.click(
      await screen.findByRole('button', { name: 'Not sent: it has words we don’t allow. Edit it' }),
    );
    expect(screen.getByLabelText('Message Ana')).toHaveValue('masamang salita');
  });

  test('CHAT_LOCKED closes sending and keeps reading', async () => {
    given();
    sending(() =>
      HttpResponse.json(
        { message: 'x', code: 'CHAT_LOCKED', errors: { locked_at: '2027-01-22T01:40:00Z' } },
        { status: 409 },
      ),
    );
    await renderRoute(path);
    await type('Salamat ulit po!');
    expect(await screen.findByText('This chat is closed.')).toBeVisible();
    expect(screen.queryByLabelText('Message Ana')).not.toBeInTheDocument();
    expect((await bubbles()).at(-1)).toContain('Nasa gate na po ako');
  });

  test('a suspended account can read but not send', async () => {
    given();
    sending(() => HttpResponse.json({ message: 'x', code: 'ACCOUNT_SUSPENDED' }, { status: 403 }));
    await renderRoute(path);
    await type('Hello');
    expect(await screen.findByText('Your account is on hold')).toBeVisible();
    expect(screen.queryByLabelText('Message Ana')).not.toBeInTheDocument();
  });
});

describe('someone who is not on the task', () => {
  test('a stranger reads that this chat isn’t available, not that they left the task', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ message: 'x', code: 'NOT_FOUND', errors: {} }, { status: 404 }),
      ),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'This chat isn’t available' })).toBeVisible();
    expect(screen.queryByText(/You’re no longer on this task/)).not.toBeInTheDocument();
  });

  test('a viewer of an open task with no part in it reads the same', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({
          data: {
            ...workerTask('in_progress'),
            my_role: null,
            chat_channel: null,
            my_application: null,
          },
        }),
      ),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'This chat isn’t available' })).toBeVisible();
    expect(screen.queryByText(/You’re no longer on this task/)).not.toBeInTheDocument();
  });

  test('the poster before picking anyone is told the chat opens with the pick', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: openPosterTask() })),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'No chat yet' })).toBeVisible();
    expect(screen.getByText('The chat opens when you pick someone for this task.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'See applicants' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}/applicants`,
    );
    expect(screen.queryByText(/Only the poster and the picked worker/)).not.toBeInTheDocument();
  });

  test('the poster of a task that ended before any pick is told it has no chat', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({ data: openPosterTask({ status: 'cancelled' }) }),
      ),
    );
    await renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'No chat for this task' })).toBeVisible();
    expect(screen.getByText('It ended before anyone was picked.')).toBeVisible();
  });

  test('a worker who dropped out is told the chat closed for them', async () => {
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}`), () =>
        HttpResponse.json({
          data: {
            ...workerTask('in_progress'),
            my_role: null,
            chat_channel: null,
            my_application: { ulid: benApplicationUlid, status: 'released' },
          },
        }),
      ),
    );
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'This chat is closed to you' }),
    ).toBeVisible();
  });
});

describe('after the task ends', () => {
  test('before locked_at it says until when', async () => {
    given(chatPage(thread, { locked_at: '2099-01-22T01:40:00Z' }));
    await renderRoute(path);
    expect(
      await screen.findByText(
        sentence(
          /^You can message each other until 22 Jan, 9:40 AM, 7 days after the task ended\.$/,
        ),
      ),
    ).toBeVisible();
    expect(screen.getByLabelText('Message Ana')).toBeVisible();
  });

  test('the composer closes when locked_at passes while the chat is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const lockAt = new Date(Date.now() + 120_000).toISOString();
    given(chatPage(thread, { locked_at: lockAt }));
    await renderRoute(path);
    expect(await screen.findByLabelText('Message Ana')).toBeVisible();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(121_000);
    });
    await waitFor(() => expect(screen.queryByLabelText('Message Ana')).not.toBeInTheDocument());
    expect(
      screen.getByText(sentence(/^This chat closed .+\. You can still read it\.$/)),
    ).toBeVisible();
  });

  test('after locked_at it is read only', async () => {
    given(chatPage(thread, { locked_at: '2020-01-22T01:40:00Z' }));
    await renderRoute(path);
    expect(
      await screen.findByText(
        sentence(/^This chat closed 22 Jan, 9:40 AM\. You can still read it\.$/),
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText('Message Ana')).not.toBeInTheDocument();
  });
});

describe('loading, older pages, photos and the connection', () => {
  test('loading says so until the thread arrives', async () => {
    given();
    let release = () => {};
    server.use(
      http.get(
        apiUrl(`/tasks/${workUlid}/messages`),
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(HttpResponse.json(chatPage()));
          }),
      ),
    );
    await renderRoute(path);
    await screen.findByLabelText('Message Ana');
    expect(screen.getByText('Loading the chat')).toBeVisible();
    release();
    expect(await screen.findByText('Nasa gate na po ako')).toBeVisible();
    expect(screen.queryByText('Loading the chat')).not.toBeInTheDocument();
  });

  test('older messages load from next_cursor and go above', async () => {
    const older = message(
      '01JC4MSG00000000000000M000',
      'poster',
      'Kumusta po?',
      '2027-01-13T10:00:00Z',
    );
    const { gets } = given(chatPage(thread, { next_cursor: 'c2' }));
    server.use(
      http.get(apiUrl(`/tasks/${workUlid}/messages`), ({ request }) => {
        const url = new URL(request.url);
        gets.push(url);
        return HttpResponse.json(
          url.searchParams.get('cursor') === 'c2'
            ? chatPage([older])
            : chatPage(thread, { next_cursor: 'c2' }),
        );
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Load older messages' }));
    await waitFor(async () => expect((await bubbles())[0]).toContain('Kumusta po?'));
    expect(gets.some((url) => url.searchParams.get('cursor') === 'c2')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Load older messages' })).not.toBeInTheDocument();
  });

  test('a photo shows its upload, then the server’s image', async () => {
    given();
    let release = () => {};
    server.use(
      http.post(
        apiUrl(`/tasks/${workUlid}/messages`),
        ({ request }) =>
          new Promise<Response>((resolve) => {
            release = () => {
              const response = created(
                message('01JC4MSG00000000000000M050', 'worker', null, new Date().toISOString(), {
                  type: 'image',
                  image_url: 'http://localhost:8000/api/v1/tasks/x/messages/M050/image?signature=s',
                }),
              );
              Object.entries(cors(request)).forEach(([key, value]) =>
                response.headers.set(key, value),
              );
              resolve(response);
            };
          }),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.upload(
      await screen.findByLabelText('Send a photo'),
      new File(['x'], 'p.jpg', { type: 'image/jpeg' }),
    );
    expect(await screen.findByText(/^Sending \d+%$/)).toBeVisible();
    release();
    expect(await screen.findByRole('img', { name: 'Your photo' })).toBeVisible();
    expect(screen.queryByText(/^Sending/)).not.toBeInTheDocument();
  });

  test('an expired photo link reads the thread again once', async () => {
    const { gets } = given(
      chatPage([
        message('01JC4MSG00000000000000M060', 'poster', null, '2027-01-14T23:20:00Z', {
          type: 'image',
          image_url: 'http://localhost:8000/expired.jpg',
        }),
      ]),
    );
    await renderRoute(path);
    const photo = await screen.findByRole('img', { name: 'Photo from Ana' });
    const before = gets.length;
    fireEvent.error(photo);
    await waitFor(() => expect(gets.length).toBe(before + 1));
    fireEvent.error(await screen.findByRole('img', { name: 'Photo from Ana' }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(gets.length).toBe(before + 1);
  });

  test('links that expire again a while after the reload read the thread again', async () => {
    const { gets } = given(
      chatPage([
        message('01JC4MSG00000000000000M061', 'poster', null, '2027-01-14T23:20:00Z', {
          type: 'image',
          image_url: 'http://localhost:8000/expired.jpg',
        }),
      ]),
    );
    await renderRoute(path);
    const before = gets.length;
    fireEvent.error(await screen.findByRole('img', { name: 'Photo from Ana' }));
    await waitFor(() => expect(gets.length).toBe(before + 1));
    const later = Date.now() + 61_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    fireEvent.error(await screen.findByRole('img', { name: 'Photo from Ana' }));
    await waitFor(() => expect(gets.length).toBe(before + 2));
  });

  test('live: no polling', async () => {
    channel.status = 'live';
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { gets } = given();
    await renderRoute(path);
    await screen.findByText('Nasa gate na po ako');
    const before = gets.length;
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(gets.length).toBe(before);
    expect(screen.queryByText(/^Reconnecting/)).not.toBeInTheDocument();
  });

  test('reconnecting says new messages may be late', async () => {
    channel.status = 'reconnecting';
    given();
    await renderRoute(path);
    expect(
      await screen.findByText('Reconnecting… new messages may take a few seconds'),
    ).toBeVisible();
  });

  test('without the socket the thread is read every 15 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { gets } = given();
    await renderRoute(path);
    await screen.findByText('Nasa gate na po ako');
    const before = gets.length;
    await act(() => vi.advanceTimersByTimeAsync(15_500));
    await waitFor(() => expect(gets.length).toBeGreaterThan(before));
  });
});
