import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { keptPhone, wasSignedIn } from '@/auth/keep';
import { consentedNewUser, errors, meExample, newUserExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

type Verify = { body: { phone: string; code: string }; csrf: string | null };

const sentNow = () => ({ phone: '9175550123', expiresIn: 300, resendIn: 60, sentAt: Date.now() });

function signedOut() {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
  );
}

function answerVerify(answer: () => Response | Promise<Response>) {
  const calls: Verify[] = [];
  server.use(
    http.post(apiUrl('/auth/otp/verify'), async ({ request }) => {
      calls.push({
        body: (await request.clone().json()) as Verify['body'],
        csrf: request.headers.get('X-CSRF-TOKEN'),
      });
      return answer();
    }),
  );
  return calls;
}

function signedIn(user: Me, isNew = false) {
  return () => HttpResponse.json({ data: { is_new: isNew, csrf_token: 'after-sign-in', user } });
}

async function openCode(state: object | null = sentNow()) {
  signedOut();
  const view = await renderRoute({ pathname: '/sign-in/code', state });
  return { ...view, field: () => screen.getByRole('textbox', { name: 'Code' }) };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Code', () => {
  test('one field for SMS autofill and a number keypad, with the number it was sent to', async () => {
    const { field } = await openCode();
    expect(field()).toHaveAttribute('autocomplete', 'one-time-code');
    expect(field()).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByText(/Sent to 0917 555 0123\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change the number' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
  });

  test('without a sent code it goes back to the phone screen', async () => {
    const { router } = await openCode(null);
    expect(router.state.location.pathname).toBe('/sign-in');
  });

  test('the sixth digit sends the code once, and says it is checking', async () => {
    const user = userEvent.setup();
    const calls = answerVerify(async () => {
      await delay('infinite');
      return new HttpResponse(null);
    });
    const { field } = await openCode();
    await user.type(field(), '48291');
    expect(calls).toHaveLength(0);
    await user.type(field(), '3');
    expect(await screen.findByText('Checking the code…')).toBeInTheDocument();
    await user.type(field(), '9');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toEqual({ phone: '09175550123', code: '482913' });
    expect(calls[0]!.csrf).toBeTruthy();
    expect(field()).toHaveValue('482913');
  });

  test('a pasted or autofilled code with spaces is sent as six digits', async () => {
    const user = userEvent.setup();
    const calls = answerVerify(async () => {
      await delay('infinite');
      return new HttpResponse(null);
    });
    const { field } = await openCode();
    await user.click(field());
    await user.paste('482 913');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body.code).toBe('482913');
  });

  test('an existing account with a finished profile lands on Browse, signed in', async () => {
    const user = userEvent.setup();
    answerVerify(signedIn({ ...meExample, language: 'en' }));
    const patches: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        patches.push({ body: await request.json(), csrf: request.headers.get('X-CSRF-TOKEN') });
        return HttpResponse.json({ data: meExample });
      }),
    );
    // A Welcome choice is kept with its not-yet-sent marker since I8.
    localStorage.setItem('bayanihan.language', 'fil');
    localStorage.setItem('bayanihan.language.unsynced', '1');
    const { field, router } = await openCode();
    await user.type(field(), '482913');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    const browse = await screen.findByRole('heading', { level: 1, name: 'Tasks near you' });
    await waitFor(() => expect(browse).toHaveFocus());
    expect(wasSignedIn()).toBe(true);
    expect(keptPhone()).toBe('9175550123');
    await waitFor(() =>
      expect(patches).toEqual([{ body: { language: 'fil' }, csrf: 'after-sign-in' }]),
    );
  });

  test('an account that still has to accept goes to Before you start, new or not', async () => {
    const user = userEvent.setup();
    answerVerify(signedIn(newUserExample, false));
    const { field, router } = await openCode();
    await user.type(field(), '482913');
    await waitFor(() => expect(router.state.location.pathname).toBe('/start'));
    const start = await screen.findByRole('heading', { level: 1, name: 'Before you start' });
    await waitFor(() => expect(start).toHaveFocus());
  });

  test('an account that has accepted but has fields missing goes to the first run', async () => {
    const user = userEvent.setup();
    answerVerify(signedIn({ ...consentedNewUser, language: 'en' }));
    const { field, router } = await openCode();
    await user.type(field(), '482913');
    await waitFor(() => expect(router.state.location.pathname).toBe('/first-run'));
  });

  test.each([
    [0, 'That code is not right. Send a new one.'],
    [3, 'That code is not right. 3 tries left.'],
    [1, 'That code is not right. 1 try left.'],
  ])('a wrong code with %i left says so on the field', async (left, message) => {
    const user = userEvent.setup();
    answerVerify(() =>
      HttpResponse.json({ ...errors.otpInvalid, errors: { attempts_left: left } }, { status: 422 }),
    );
    const { field } = await openCode();
    await user.type(field(), '482931');
    expect(await screen.findByText(message)).toBeVisible();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(message);
    expect(field()).toHaveFocus();
  });

  test('a corrected code is sent again after a wrong one', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.post(apiUrl('/auth/otp/verify'), () => {
        calls++;
        return calls === 1
          ? HttpResponse.json(errors.otpInvalid, { status: 422 })
          : signedIn(meExample)();
      }),
    );
    const { field, router } = await openCode();
    await user.type(field(), '482931');
    await screen.findByText(/That code is not right/);
    await user.type(field(), '{Backspace}{Backspace}13');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(calls).toBe(2);
  });

  test('an expired code offers Send a new code, which asks for one and clears the field', async () => {
    const user = userEvent.setup();
    answerVerify(() => HttpResponse.json(errors.otpExpired, { status: 422 }));
    let requests = 0;
    server.use(
      http.post(apiUrl('/auth/otp/request'), () => {
        requests++;
        return HttpResponse.json({ data: { expires_in: 300, resend_in: 60 } }, { status: 202 });
      }),
    );
    const { field } = await openCode();
    await user.type(field(), '482913');
    expect(await screen.findByText('That code has expired. Send a new one.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(requests).toBe(1));
    expect(await screen.findByText('We sent a new code.')).toBeInTheDocument();
    expect(field()).toHaveValue('');
    expect(screen.queryByText('That code has expired. Send a new one.')).toBeNull();
  });

  test('five wrong codes lock it: the alert says to send a new one', async () => {
    const user = userEvent.setup();
    answerVerify(() => HttpResponse.json(errors.otpLocked, { status: 429 }));
    const { field } = await openCode();
    await user.type(field(), '111111');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many wrong codes. This code no longer works. Send a new one.',
    );
    expect(field()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeEnabled();
  });

  test('Resend waits for resend_in, then asks for a new code', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    let requests = 0;
    server.use(
      http.post(apiUrl('/auth/otp/request'), () => {
        requests++;
        return HttpResponse.json({ data: { expires_in: 300, resend_in: 60 } }, { status: 202 });
      }),
    );
    await openCode({ ...sentNow(), sentAt: Date.now() - 18_000 });
    expect(screen.getByText(/Resend in/)).toHaveTextContent('Resend in 0:42');
    expect(screen.queryByRole('button', { name: 'Resend code' })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(42_000);
    });
    await user.click(await screen.findByRole('button', { name: 'Resend code' }));
    await waitFor(() => expect(requests).toBe(1));
    expect(await screen.findByText(/Resend in/)).toHaveTextContent('Resend in 1:00');
  });

  test('a second resend with the same resend_in starts the timer again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    server.use(
      http.post(apiUrl('/auth/otp/request'), () =>
        HttpResponse.json({ data: { expires_in: 300, resend_in: 60 } }, { status: 202 }),
      ),
    );
    await openCode({ ...sentNow(), sentAt: Date.now() - 61_000 });
    await user.click(screen.getByRole('button', { name: 'Resend code' }));
    expect(await screen.findByText(/Resend in/)).toHaveTextContent('Resend in 1:00');
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    await user.click(await screen.findByRole('button', { name: 'Resend code' }));
    expect(await screen.findByText(/Resend in/)).toHaveTextContent('Resend in 1:00');
  });

  test('a refused resend shows the wait and that the last code still works', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/otp/request'), () =>
        HttpResponse.json(
          { ...errors.tooMany, errors: { retry_after: 2530 } },
          { status: 429, headers: { 'Retry-After': '2530' } },
        ),
      ),
    );
    await openCode({ ...sentNow(), sentAt: Date.now() - 61_000 });
    await user.click(screen.getByRole('button', { name: 'Resend code' }));
    const notice = await screen.findByText(/Too many codes for this number\./, {
      selector: '[data-countdown] *',
    });
    expect(notice.closest('[data-countdown]')).toHaveTextContent(
      'Too many codes for this number. You can ask for a new one in 42:10. The last code still works until it expires.',
    );
  });

  test('too many tries for the number waits out the retry time with the field locked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    answerVerify(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 120 } },
        { status: 429, headers: { 'Retry-After': '120' } },
      ),
    );
    const { field } = await openCode();
    await user.type(field(), '482913');
    const notice = await screen.findByText(/Too many tries for this number\./, {
      selector: '[data-countdown] *',
    });
    expect(notice.closest('[data-countdown]')).toHaveTextContent(
      'Too many tries for this number. You can try again in 2:00.',
    );
    expect(field()).toHaveAttribute('readonly');
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    await waitFor(() => expect(field()).not.toHaveAttribute('readonly'));
  });

  test('after a failed check, Try again sends the same code again', async () => {
    const user = userEvent.setup();
    let calls = 0;
    const codes: string[] = [];
    server.use(
      http.post(apiUrl('/auth/otp/verify'), async ({ request }) => {
        calls++;
        codes.push(((await request.json()) as { code: string }).code);
        return calls === 1
          ? new HttpResponse('Bad gateway', { status: 502 })
          : signedIn(meExample)();
      }),
    );
    const { field, router } = await openCode();
    await user.type(field(), '482913');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(codes).toEqual(['482913', '482913']);
  });

  test('the code runs out on the phone at expires_in and the field locks until a new one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openCode();
    expect(screen.queryByText('That code has expired. Send a new one.')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(300_000);
    });
    expect(await screen.findByText('That code has expired. Send a new one.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Code' })).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeEnabled();
  });

  test('a code held offline past its life is not sent when the connection returns', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const calls = answerVerify(signedIn(meExample));
    const { field } = await openCode();
    await user.type(field(), '482913');
    act(() => {
      vi.advanceTimersByTime(300_000);
    });
    expect(await screen.findByText('That code has expired. Send a new one.')).toBeVisible();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(calls).toEqual([]);
  });

  test.each([
    ['locked', () => HttpResponse.json(errors.otpLocked, { status: 429 })],
    ['expired', () => HttpResponse.json(errors.otpExpired, { status: 422 })],
    [
      'out of tries',
      () =>
        HttpResponse.json({ ...errors.otpInvalid, errors: { attempts_left: 0 } }, { status: 422 }),
    ],
  ])(
    'when %s, the field takes no more entries until a new code arrives',
    async (_state, answer) => {
      const user = userEvent.setup();
      answerVerify(answer);
      server.use(
        http.post(apiUrl('/auth/otp/request'), () =>
          HttpResponse.json({ data: { expires_in: 300, resend_in: 60 } }, { status: 202 }),
        ),
      );
      const { field } = await openCode();
      await user.type(field(), '482913');
      await screen.findByRole('button', { name: 'Send a new code' });
      expect(field()).toHaveAttribute('readonly');
      await user.click(screen.getByRole('button', { name: 'Send a new code' }));
      await waitFor(() => expect(field()).not.toHaveAttribute('readonly'));
      expect(field()).toHaveValue('');
    },
  );

  test('a closed account cannot sign in', async () => {
    const user = userEvent.setup();
    answerVerify(() => HttpResponse.json(errors.accountClosed, { status: 403 }));
    const { field } = await openCode();
    await user.type(field(), '482913');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This account is closed' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This number belongs to a closed account, so it cannot sign in\./),
    ).toBeInTheDocument();
  });

  test('offline, the code waits and is sent once when the connection returns', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const calls = answerVerify(signedIn(meExample));
    const { field, router } = await openCode();
    expect(
      screen.getByText(/Your code will be checked when you are back online\./),
    ).toBeInTheDocument();
    await user.type(field(), '482913');
    expect(calls).toHaveLength(0);

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(calls).toHaveLength(1);
  });
});
