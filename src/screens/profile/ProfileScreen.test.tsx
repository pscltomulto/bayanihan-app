import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { consentedNewUser, errors, meExample } from '@/test/msw/fixtures';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { sessionEnded } from '@/api/session';
import { signOut } from '@/auth/signOut';

vi.mock('@/lib/image/compress', async (original) => ({
  ...(await original<typeof import('@/lib/image/compress')>()),
  prepareImage: vi.fn((file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return Promise.reject(
        Object.assign(new Error('type'), { reason: 'type', name: 'ImageError' }),
      );
    }
    return Promise.resolve(new File([new Uint8Array(2048)], 'me.jpg', { type: 'image/jpeg' }));
  }),
}));

function signedInAs(user: Me) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })));
}

const fresh: Me = { ...consentedNewUser, language: 'en' };

async function openProfile(user: Me = fresh) {
  signedInAs(user);
  return renderRoute('/profile');
}

function draftKeys() {
  return Object.keys(sessionStorage).filter((key) => key.startsWith('bayanihan.profile-draft'));
}

function nameField() {
  return screen.getByRole('textbox', { name: 'Your name' });
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Your profile', () => {
  test('shows how far it is, with the name hint and every field', async () => {
    await openProfile();
    expect(screen.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
    const progress = screen.getByRole('progressbar', { name: '1 of 5 done' });
    expect(progress).toHaveAttribute('aria-valuenow', '1');
    expect(progress).toHaveAttribute('aria-valuemax', '5');
    expect(nameField()).toHaveAccessibleDescription(
      'Neighbors see this name. To get ID verified later, it has to match your ID.',
    );
    expect(screen.getByRole('button', { name: /Barangay/ })).toHaveTextContent(
      'Choose your barangay',
    );
    expect(screen.getByRole('textbox', { name: 'Short bio' })).toHaveAttribute('maxlength', '300');
    expect(screen.getByRole('button', { name: 'Add photo' })).toBeVisible();
  });

  test('a one-letter name is refused on the phone, with focus on the field', async () => {
    const user = userEvent.setup();
    const patches: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        patches.push(await request.json());
        return HttpResponse.json({ data: meExample });
      }),
    );
    await openProfile();
    await user.type(nameField(), 'L');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Your name needs at least 2 characters.')).toBeVisible();
    expect(nameField()).toHaveFocus();
    expect(patches).toEqual([]);
  });

  test('saves the name and bio, then shows the new progress', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          data: {
            ...fresh,
            display_name: 'Lea Mendoza',
            bio: 'Errands.',
            missing: ['photo', 'barangay'],
          },
        });
      }),
    );
    await openProfile();
    await user.type(nameField(), 'Lea Mendoza');
    await user.type(screen.getByRole('textbox', { name: 'Short bio' }), 'Errands.');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('progressbar', { name: '3 of 5 done' })).toBeVisible();
    expect(bodies).toEqual([{ display_name: 'Lea Mendoza', bio: 'Errands.' }]);
  });

  test('while saving the button says so', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(apiUrl('/me'), async () => {
        await delay('infinite');
        return new HttpResponse(null);
      }),
    );
    await openProfile();
    await user.type(nameField(), 'Lea');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  test('a 422 from the API lands on its field', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(apiUrl('/me'), () => HttpResponse.json(errors.nameTooShort, { status: 422 })),
    );
    await openProfile();
    await user.type(nameField(), 'Lx');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText(errors.nameTooShort.errors.display_name[0]!)).toBeVisible();
    expect(nameField()).toHaveAttribute('aria-invalid', 'true');
  });

  test('a chosen photo is made smaller and uploaded with its progress', async () => {
    const user = userEvent.setup();
    let fileType: string | undefined;
    server.use(
      http.post(apiUrl('/me/photo'), async ({ request }) => {
        fileType = ((await request.formData()).get('photo') as File).type;
        return HttpResponse.json(
          {
            data: {
              ...fresh,
              photo_url: 'http://localhost:8000/storage/users/x.jpg',
              missing: ['display_name', 'barangay', 'bio'],
            },
          },
          { headers: cors(request) },
        );
      }),
    );
    await openProfile();
    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Profile photo' });
    expect(within(sheet).getByText('Take a photo')).toBeVisible();
    await user.upload(
      within(sheet).getByLabelText('Choose from gallery'),
      new File(['x'], 'me.png', { type: 'image/png' }),
    );
    expect(await screen.findByRole('progressbar', { name: '2 of 5 done' })).toBeVisible();
    expect(fileType).toBe('image/jpeg');
    expect(screen.getByRole('img', { name: 'Your photo' })).toHaveAttribute(
      'src',
      'http://localhost:8000/storage/users/x.jpg',
    );
  });

  test('a GIF is refused on the phone with the accepted kinds', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await openProfile();
    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Profile photo' });
    await user.upload(
      within(sheet).getByLabelText('Choose from gallery'),
      new File(['GIF89a'], 'me.gif', { type: 'image/gif' }),
    );
    expect(await screen.findByText('Use a JPG, PNG or WebP photo up to 5 MB.')).toBeVisible();
  });

  test('a photo the API refuses shows the same message', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/me/photo'), ({ request }) =>
        HttpResponse.json(errors.photoType, { status: 422, headers: cors(request) }),
      ),
    );
    await openProfile();
    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Profile photo' });
    await user.upload(
      within(sheet).getByLabelText('Choose from gallery'),
      new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
    );
    expect(await screen.findByText('Use a JPG, PNG or WebP photo up to 5 MB.')).toBeVisible();
  });

  test('offline: says the entries are kept, keeps them on the phone and disables Save', async () => {
    const user = userEvent.setup();
    const { unmount } = await openProfile();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      screen.getByText(/What you typed is kept on this phone\. Save when you are back online\./),
    ).toBeVisible();
    await user.type(nameField(), 'Lea Mendoza');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
    unmount();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    await openProfile();
    expect(nameField()).toHaveValue('Lea Mendoza');
  });

  test("one account's kept entries never show for the next one after sign-out", async () => {
    const user = userEvent.setup();
    server.use(http.delete(apiUrl('/auth/token'), () => new HttpResponse(null, { status: 204 })));
    const { unmount, client } = await openProfile();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await user.type(nameField(), 'Lea Mendoza');
    expect(draftKeys()).toHaveLength(1);
    await act(() => signOut(client));
    unmount();
    expect(draftKeys()).toEqual([]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    await openProfile({ ...fresh, ulid: '01JB3X5V8Y2K4M6N8P0Q2R4ZZZ', display_name: 'Ana' });
    expect(nameField()).toHaveValue('Ana');
  });

  test('entries kept for one account are not shown to another on the same phone', async () => {
    sessionStorage.setItem(
      `bayanihan.profile-draft.${fresh.ulid}`,
      JSON.stringify({ display_name: 'Lea Mendoza', bio: '' }),
    );
    await openProfile({ ...fresh, ulid: '01JB3X5V8Y2K4M6N8P0Q2R4ZZZ', display_name: 'Ana' });
    expect(nameField()).toHaveValue('Ana');
  });

  test('kept entries are dropped once they match the saved profile', async () => {
    sessionStorage.setItem(
      `bayanihan.profile-draft.${fresh.ulid}`,
      JSON.stringify({ display_name: fresh.display_name ?? '', bio: fresh.bio ?? '' }),
    );
    await openProfile();
    await waitFor(() => expect(draftKeys()).toEqual([]));
  });

  test('a session that ends forgets the kept entries', async () => {
    const user = userEvent.setup();
    localStorage.setItem('bayanihan.signed-in', '1');
    await openProfile();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await user.type(nameField(), 'Lea Mendoza');
    expect(draftKeys()).toHaveLength(1);
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    await act(() => sessionEnded());
    expect(draftKeys()).toEqual([]);
    localStorage.clear();
  });

  test('too many saves: the wait is shown and Save waits for it', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(apiUrl('/me'), () =>
        HttpResponse.json(
          { ...errors.tooMany, errors: { retry_after: 45 } },
          { status: 429, headers: { 'Retry-After': '45' } },
        ),
      ),
    );
    await openProfile();
    await user.type(nameField(), 'Lea');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    const notice = await screen.findByText(/Too many changes at once\./, {
      selector: '[data-countdown] *',
    });
    expect(notice.closest('[data-countdown]')).toHaveTextContent(
      'Too many changes at once. Try again in 0:45.',
    );
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  });

  test('a suspended account sees why it cannot change the profile', async () => {
    await openProfile({
      ...meExample,
      status: 'suspended',
      suspended_reason: 'Repeated no-shows on accepted tasks.',
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Your account is suspended' }),
    ).toBeVisible();
    expect(screen.getByText('Repeated no-shows on accepted tasks.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
  });

  test('a save refused as suspended shows the same screen', async () => {
    const user = userEvent.setup();
    let suspended = false;
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({
          data: suspended ? { ...fresh, status: 'suspended', suspended_reason: 'Spam.' } : fresh,
        }),
      ),
      http.patch(apiUrl('/me'), () => {
        suspended = true;
        return HttpResponse.json(errors.accountSuspended, { status: 403 });
      }),
    );
    await renderRoute('/profile');
    await user.type(nameField(), 'Lea');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your account is suspended' }),
    ).toBeVisible();
  });

  test('a photo refused as suspended shows the suspended screen', async () => {
    const user = userEvent.setup();
    let suspended = false;
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({
          data: suspended ? { ...fresh, status: 'suspended', suspended_reason: 'Spam.' } : fresh,
        }),
      ),
      http.post(apiUrl('/me/photo'), ({ request }) => {
        suspended = true;
        return HttpResponse.json(errors.accountSuspended, { status: 403, headers: cors(request) });
      }),
    );
    await renderRoute('/profile');
    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    const sheet = await screen.findByRole('dialog', { name: 'Profile photo' });
    await user.upload(
      within(sheet).getByLabelText('Choose from gallery'),
      new File(['x'], 'me.png', { type: 'image/png' }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your account is suspended' }),
    ).toBeVisible();
    expect(screen.getByText('Spam.')).toBeVisible();
  });

  test('a save answered 401 ends the session on the sign-in screen', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    localStorage.setItem('bayanihan.signed-in', '1');
    const { router } = await openProfile();
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json(errors.unauthenticated, { status: 401 })),
    );
    await user.type(nameField(), 'Lea');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toBe('?expired=1');
    localStorage.clear();
  });

  test('a finished profile moves on', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(apiUrl('/me'), () =>
        HttpResponse.json({ data: { ...meExample, language: 'en', tier: 1, missing: [] } }),
      ),
    );
    const { router } = await openProfile({ ...fresh, missing: ['display_name'] });
    await user.type(nameField(), 'Lea Mendoza');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/profile'));
  });
});
