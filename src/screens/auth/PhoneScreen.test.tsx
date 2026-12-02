import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

type Sent = { body: unknown; device: string | null; csrf: string | null };

function signedOut() {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
  );
}

function recordRequests() {
  const sent: Sent[] = [];
  server.events.on('request:start', ({ request }) => {
    if (!request.url.endsWith('/auth/otp/request')) return;
    void request
      .clone()
      .json()
      .then((body: unknown) =>
        sent.push({
          body,
          device: request.headers.get('X-Device-Id'),
          csrf: request.headers.get('X-CSRF-TOKEN'),
        }),
      );
  });
  return sent;
}

async function openPhone() {
  signedOut();
  const view = await renderRoute('/sign-in');
  return { ...view, field: screen.getByRole('textbox', { name: 'Mobile number' }) };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  server.events.removeAllListeners();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Phone', () => {
  test('the field takes a tel keypad, suggests the national number and shows +63 and the hint', async () => {
    const { field } = await openPhone();
    expect(field).toHaveAttribute('type', 'tel');
    expect(field).toHaveAttribute('inputmode', 'tel');
    expect(field).toHaveAttribute('autocomplete', 'tel-national');
    expect(field).toHaveAccessibleDescription('We will text you a 6-digit code.');
    expect(screen.getByText('+63')).toBeInTheDocument();
    expect(
      screen.getByText('We use your number only to sign you in and about your tasks.'),
    ).toBeInTheDocument();
  });

  test('typing groups the number as 917 555 0123, also when pasted with 0 or +63', async () => {
    const user = userEvent.setup();
    const { field } = await openPhone();
    await user.type(field, '09175550123');
    expect(field).toHaveValue('917 555 0123');
    await user.clear(field);
    await user.paste('+63 917-555-0123');
    expect(field).toHaveValue('917 555 0123');
  });

  test('a short number is refused on the phone without a request, and the field takes focus', async () => {
    const user = userEvent.setup();
    const sent = recordRequests();
    const { field } = await openPhone();
    await user.type(field, '917 555 012');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(
      await screen.findByText('Enter a Philippine mobile number, e.g. 09XXXXXXXXX.'),
    ).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveFocus();
    expect(sent).toEqual([]);
  });

  test('sends 09… with the device id and the CSRF token, then opens the code screen', async () => {
    const user = userEvent.setup();
    const sent = recordRequests();
    const { field, router } = await openPhone();
    await user.type(field, '9175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in/code'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ phone: '09175550123' });
    expect(sent[0]!.device).toMatch(/^.{8,100}$/);
    expect(sent[0]!.csrf).toBeTruthy();
    expect(router.state.location.state).toMatchObject({
      phone: '9175550123',
      resendIn: 60,
      expiresIn: 300,
    });
  });

  test('while sending, the button says so and is disabled', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/otp/request'), async () => {
        await delay('infinite');
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const { field } = await openPhone();
    await user.type(field, '9175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    const button = await screen.findByRole('button', { name: 'Sending code…' });
    expect(button).toBeDisabled();
  });

  test('a 422 from the API lands on the field', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/otp/request'), () =>
        HttpResponse.json(errors.phoneInvalid, { status: 422 }),
      ),
    );
    const { field } = await openPhone();
    await user.type(field, '8175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText(errors.phoneInvalid.errors.phone[0]!)).toBeVisible();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveFocus();
  });

  test('a 422 about something other than the number is shown in the form alert', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/otp/request'), () =>
        HttpResponse.json(
          {
            message: 'The device id field is required.',
            code: 'VALIDATION_FAILED',
            errors: { device_id: ['The device id field is required.'] },
          },
          { status: 422 },
        ),
      ),
    );
    const { field } = await openPhone();
    await user.type(field, '9175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The device id field is required.');
    expect(field).not.toHaveAttribute('aria-invalid');
  });

  test('a 429 shows the wait, counts down and keeps Send code disabled until 0:00', async () => {
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.use(
      http.post(apiUrl('/auth/otp/request'), () =>
        HttpResponse.json(
          { ...errors.tooMany, errors: { retry_after: 2530 } },
          { status: 429, headers: { 'Retry-After': '2530' } },
        ),
      ),
    );
    const { field } = await openPhone();
    await user.type(field, '9175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    const notice = await screen.findByText(/Too many codes for this number\./, {
      selector: '[data-countdown] *',
    });
    expect(notice.closest('[data-countdown]')).toHaveTextContent(
      'Too many codes for this number. You can ask again in 42:10.',
    );
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(2530_000);
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send code' })).toBeEnabled());
  });

  test('two refusals with the same wait are both shown and announced', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/otp/request'), () =>
        HttpResponse.json(
          { ...errors.tooMany, errors: { retry_after: 1 } },
          { status: 429, headers: { 'Retry-After': '1' } },
        ),
      ),
    );
    const { field } = await openPhone();
    await user.type(field, '9175550123');
    const live = screen.getByTestId('retry-live');
    for (let round = 0; round < 2; round++) {
      await waitFor(() => expect(screen.getByRole('button', { name: 'Send code' })).toBeEnabled());
      await user.click(screen.getByRole('button', { name: 'Send code' }));
      expect(
        await screen.findByText(/Too many codes/, { selector: '[data-countdown] *' }),
      ).toBeVisible();
      await waitFor(() => expect(live).toHaveTextContent('You can ask again in 0:01.'));
    }
  });

  test('offline: the banner says why, Send code is disabled and nothing is sent', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const sent = recordRequests();
    await openPhone();
    expect(screen.getByText(/Connect to mobile data or Wi-Fi to get your code\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDisabled();
    expect(sent).toEqual([]);
  });

  test('a server error says the code was not sent and offers Try again', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.post(apiUrl('/auth/otp/request'), () => {
        calls++;
        return calls === 1
          ? new HttpResponse('Bad gateway', { status: 502 })
          : HttpResponse.json({ data: { expires_in: 300, resend_in: 60 } }, { status: 202 });
      }),
    );
    const { field, router } = await openPhone();
    await user.type(field, '9175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'We could not send the code. Something went wrong on our side. Please try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in/code'));
  });

  test('a dropped connection says to check the connection', async () => {
    const user = userEvent.setup();
    server.use(http.post(apiUrl('/auth/otp/request'), () => HttpResponse.error()));
    const { field } = await openPhone();
    await user.type(field, '9175550123');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not send the code. We could not reach Bayanihan. Check your connection and try again.',
    );
  });

  test('Back goes to Welcome', async () => {
    const user = userEvent.setup();
    const { router } = await openPhone();
    await user.click(screen.getByRole('link', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
  });
});

describe('Welcome', () => {
  test('Continue opens the phone screen', async () => {
    const user = userEvent.setup();
    signedOut();
    const { router } = await renderRoute('/welcome');
    await user.click(screen.getByRole('button', { name: 'Continue with phone number' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(
      await within(screen.getByRole('main')).findByRole('heading', {
        level: 1,
        name: 'What is your mobile number?',
      }),
    ).toBeInTheDocument();
  });
});
