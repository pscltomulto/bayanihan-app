import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import {
  consentedNewUser,
  errors,
  meExample,
  verificationPending,
  verificationRejected,
} from '@/test/msw/fixtures';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

vi.mock('@/lib/image/compress', async (original) => ({
  ...(await original<typeof import('@/lib/image/compress')>()),
  prepareImage: vi.fn((file: File) =>
    Promise.resolve(
      new File([new Uint8Array(4096)], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }),
    ),
  ),
}));

const tier1: Me = { ...meExample, language: 'en', tier: 1, verification: null };

function as(user: Me) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })));
}

type Sent = { fields: Record<string, string>; files: Record<string, string> };

function answerSubmit(answer: (request: Request) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  server.use(
    http.post(apiUrl('/me/verification'), async ({ request }) => {
      const form = await request.clone().formData();
      const entry: Sent = { fields: {}, files: {} };
      form.forEach((value, key) => {
        if (typeof value === 'string') entry.fields[key] = value;
        else entry.files[key] = value.type;
      });
      sent.push(entry);
      return answer(request);
    }),
  );
  return sent;
}

async function toCheckAndSend(user = userEvent.setup()) {
  as(tier1);
  const view = await renderRoute('/verify');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Type of ID' }), 'passport');
  await user.click(
    screen.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo and selfie/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Take ID photo' }));
  await user.upload(
    await screen.findByLabelText('ID photo'),
    new File(['x'], 'id.png', { type: 'image/png' }),
  );
  await user.upload(
    screen.getByLabelText('Selfie'),
    new File(['x'], 'me.png', { type: 'image/png' }),
  );
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { level: 1, name: 'Check and send' });
  return { ...view, user };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Verify your ID: intro', () => {
  test('lists what is needed; the button waits for the ID and selfie consent', async () => {
    const user = userEvent.setup();
    as(tier1);
    await renderRoute('/verify');
    expect(screen.getByText('A photo of your ID, all four corners visible')).toBeVisible();
    const type = screen.getByRole('combobox', { name: 'Type of ID' });
    expect(
      within(type)
        .getAllByRole('option')
        .map((o) => o.getAttribute('value')),
    ).toEqual(['philsys', 'drivers_license', 'passport', 'umid', 'postal', 'voters', 'other']);
    const consent = screen.getByRole('checkbox', { name: /deleted 90 days after the review/ });
    expect(consent).not.toBeChecked();
    expect(screen.getByText('Tick the box to continue.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Take ID photo' })).toBeDisabled();
    await user.click(consent);
    expect(screen.getByRole('button', { name: 'Take ID photo' })).toBeEnabled();
  });

  test('tier 0 is asked to finish the profile first', async () => {
    as({ ...consentedNewUser, language: 'en' });
    await renderRoute('/verify');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Finish your profile first' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Complete profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
  });

  test('a check already waiting says so', async () => {
    as({ ...tier1, verification: { status: 'pending' } });
    server.use(
      http.get(apiUrl('/me/verification'), () => HttpResponse.json({ data: verificationPending })),
    );
    await renderRoute('/verify');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Your ID is already waiting for review' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'See ID check' })).toHaveAttribute(
      'href',
      '/verify/status',
    );
  });

  test('re-verification explains why', async () => {
    as({ ...tier1, tier: 2, reverify_required: true, verification: { status: 'approved' } });
    localStorage.setItem(`bayanihan.sheet.${meExample.ulid}.reverify_required`, '1');
    await renderRoute('/verify');
    expect(screen.getByText(/Verifying again\./).closest('div')).toHaveTextContent(
      'Verifying again. You were away 90 days or more. Use an ID with the same name and birth date as before.',
    );
    localStorage.clear();
  });

  test('an account already verified is shown its ID check instead', async () => {
    as({ ...tier1, tier: 2, verification: { status: 'approved' } });
    server.use(
      http.get(apiUrl('/me/verification'), () =>
        HttpResponse.json({
          data: {
            status: 'approved',
            submitted_at: '2026-11-25T01:12:00Z',
            reject_reason: null,
            reviewed_at: '2026-11-26T02:00:00Z',
          },
        }),
      ),
    );
    const { router } = await renderRoute('/verify');
    expect(router.state.location.pathname).toBe('/verify/status');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'You are ID verified' }),
    ).toBeVisible();
  });

  test('an account refused as under 18 sees that state, not the form', async () => {
    as({ ...tier1, verification: { status: 'rejected' } });
    server.use(
      http.get(apiUrl('/me/verification'), () =>
        HttpResponse.json({ data: { ...verificationRejected, reject_reason: 'underage' } }),
      ),
    );
    const { router } = await renderRoute('/verify');
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/status'));
    expect(
      await screen.findByText('You can keep using Bayanihan within your current tier.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Take ID photo' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Send/ })).toBeNull();
  });

  test('Check and send without the consent goes back to the intro', async () => {
    as(tier1);
    const { router } = await renderRoute('/verify/send');
    expect(router.state.location.pathname).toBe('/verify');
  });
});

describe('Check and send', () => {
  test('sends one multipart request with the type, both photos and the consent version', async () => {
    const sent = answerSubmit((request) =>
      HttpResponse.json({ data: verificationPending }, { status: 201, headers: cors(request) }),
    );
    const { user } = await toCheckAndSend();
    expect(screen.getByText('ID photo · Passport')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sent for review' })).toBeVisible();
    expect(sent).toEqual([
      {
        fields: { id_type: 'passport', id_consent_version: '2026-12-01' },
        files: { id_image: 'image/jpeg', selfie: 'image/jpeg' },
      },
    ]);
    expect(screen.getByRole('link', { name: 'Back to Me' })).toHaveAttribute('href', '/me');
  });

  test('while sending it shows progress and keeps the screen open', async () => {
    answerSubmit(async () => {
      await delay('infinite');
      return new HttpResponse(null);
    });
    const { user } = await toCheckAndSend();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(
      await screen.findByText('Keep this screen open. On slow data this can take a minute.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sending…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  test('a failed send keeps the photos and offers Try again', async () => {
    let calls = 0;
    const sent = answerSubmit((request) => {
      calls++;
      return calls === 1
        ? HttpResponse.error()
        : HttpResponse.json({ data: verificationPending }, { status: 201, headers: cors(request) });
    });
    const { user } = await toCheckAndSend();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sending failed. Your photos are kept on this phone. Try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sent for review' })).toBeVisible();
    expect(sent).toHaveLength(2);
  });

  test('offline: says the photos are kept and sends nothing', async () => {
    const sent = answerSubmit(() => new HttpResponse(null, { status: 500 }));
    await toCheckAndSend();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/Your photos are kept\. Connect to send them\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send for review' })).toBeDisabled();
    expect(sent).toEqual([]);
  });

  test.each([
    [
      { message: 'x', code: 'VALIDATION_FAILED', errors: { id_image: ['x'] } },
      422,
      'The ID photo could not be used. Use a JPG, PNG or WebP photo up to 8 MB. Retake it and send again.',
    ],
    [
      { message: 'x', code: 'VALIDATION_FAILED', errors: { selfie: ['x'] } },
      422,
      'The selfie could not be used. Use a JPG, PNG or WebP photo up to 8 MB. Retake it and send again.',
    ],
    [
      errors.accountSuspended,
      403,
      'Your account is suspended. You cannot send an ID check while the suspension lasts.',
    ],
  ])('a refusal is explained: %o', async (body, status, text) => {
    answerSubmit((request) => HttpResponse.json(body, { status, headers: cors(request) }));
    const { user } = await toCheckAndSend();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  test('too many tries shows the wait', async () => {
    answerSubmit((request) =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 50 } },
        { status: 429, headers: { ...cors(request), 'Retry-After': '50' } },
      ),
    );
    const { user } = await toCheckAndSend();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    const notice = await screen.findByText(/Too many tries\./, { selector: '[data-countdown] *' });
    expect(notice.closest('[data-countdown]')).toHaveTextContent(
      'Too many tries. You can send again in 0:50.',
    );
    expect(screen.getByRole('button', { name: 'Send for review' })).toBeDisabled();
  });

  test('a changed ID consent asks to reload so the new text loads', async () => {
    answerSubmit((request) =>
      HttpResponse.json(errors.idConsentMissing, { status: 422, headers: cors(request) }),
    );
    const { user } = await toCheckAndSend();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'The ID consent has changed. Reload, read it and tick it again.',
    );
    expect(within(alert).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  test('a check already waiting refreshes the account before opening its status', async () => {
    answerSubmit((request) =>
      HttpResponse.json(errors.verificationPending, { status: 409, headers: cors(request) }),
    );
    let checks = 0;
    server.use(
      http.get(apiUrl('/me/verification'), () => {
        checks++;
        return HttpResponse.json({ data: verificationPending });
      }),
    );
    const { user, router, client } = await toCheckAndSend();
    let meLoads = 0;
    server.use(
      http.get(apiUrl('/me'), () => {
        meLoads++;
        return HttpResponse.json({ data: { ...tier1, verification: { status: 'pending' } } });
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/status'));
    await waitFor(() => expect(meLoads).toBeGreaterThan(0));
    await waitFor(() => expect(checks).toBeGreaterThan(0));
    await waitFor(() =>
      expect(client.getQueryData<Me>(['me'])?.verification).toEqual({ status: 'pending' }),
    );
  });

  test('refused as below tier 1, the intro asks to finish the profile first', async () => {
    answerSubmit((request) =>
      HttpResponse.json(errors.tierTooLow, { status: 403, headers: cors(request) }),
    );
    const { user, router } = await toCheckAndSend();
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({
          data: { ...tier1, tier: 0, missing: ['bio'], bio: null },
        }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify'));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Finish your profile first' }),
    ).toBeVisible();
  });

  test('a check already waiting opens its status', async () => {
    answerSubmit((request) =>
      HttpResponse.json(errors.verificationPending, { status: 409, headers: cors(request) }),
    );
    server.use(
      http.get(apiUrl('/me/verification'), () => HttpResponse.json({ data: verificationPending })),
    );
    const { user, router } = await toCheckAndSend();
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/status'));
  });
});
