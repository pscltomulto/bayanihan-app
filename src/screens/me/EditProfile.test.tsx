import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { apiUrl, cors } from '@/test/msw/handlers';
import { ana, ben, meHandlers, meStates, notice, noticeHandlers } from '@/test/msw/me';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';

vi.mock('@/lib/image/compress', async (original) => ({
  ...(await original<typeof import('@/lib/image/compress')>()),
  prepareImage: vi.fn((file: File) =>
    file.size > 1_000
      ? Promise.reject(Object.assign(new Error('size'), { reason: 'size', name: 'ImageError' }))
      : Promise.resolve(new File([new Uint8Array(512)], 'me.jpg', { type: 'image/jpeg' })),
  ),
}));

function as(user: Me) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })));
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

async function pickPhoto(file: File) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Add photo' }));
  const sheet = await screen.findByRole('dialog', { name: 'Profile photo' });
  await user.upload(within(sheet).getByLabelText('Choose from gallery'), file);
}

const smallPhoto = () => new File(['x'], 'me.png', { type: 'image/png' });

function save() {
  return screen.getByRole('button', { name: 'Save changes' });
}

describe('Edit profile', () => {
  test('prefilled, Save off until something changes, then only the changed field is sent', async () => {
    as(ana);
    const sent: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        const body = (await request.json()) as Partial<Me>;
        sent.push(body);
        return HttpResponse.json({ data: { ...ana, ...body } });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit profile' })).toBeVisible();
    expect(screen.getByLabelText('Name')).toHaveValue('Ana Reyes');
    expect(screen.getByLabelText('About you')).toHaveValue(ana.bio);
    expect(screen.getByText('78/300')).toBeVisible();
    expect(screen.getByRole('link', { name: 'See how neighbors see you' })).toHaveAttribute(
      'href',
      `/users/${ana.ulid}`,
    );
    expect(save()).toBeDisabled();

    await user.type(screen.getByLabelText('About you'), ' And Daro.');
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(await screen.findByText('Profile saved')).toBeVisible();
    expect(sent).toEqual([{ bio: `${ana.bio} And Daro.` }]);
    expect(save()).toBeDisabled();
  });

  test('skills: 3 of 5 chosen; a sixth tap explains the limit; a change sends PUT with the keys', async () => {
    as(ana);
    const put: unknown[] = [];
    server.use(
      http.put(apiUrl('/me/skills'), async ({ request }) => {
        put.push(await request.json());
        return HttpResponse.json({ data: [] });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    const skills = await screen.findByRole('group', { name: /What can you help with\?/ });
    expect(within(skills).getByText('3 of 5')).toBeVisible();
    expect(within(skills).getByRole('button', { name: 'Laundry' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(skills).getByRole('button', { name: 'Gardening' }));
    await user.click(within(skills).getByRole('button', { name: 'Tutoring' }));
    expect(within(skills).getByText('5 of 5')).toBeVisible();
    await user.click(within(skills).getByRole('button', { name: 'Repairs' }));
    expect(screen.getByText('You’ve chosen 5. Remove one to pick another.')).toBeVisible();
    expect(within(skills).getByRole('button', { name: 'Repairs' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await user.click(save());
    await waitFor(() =>
      expect(put).toEqual([
        { categories: ['laundry', 'errands_delivery', 'house_cleaning', 'gardening', 'tutoring'] },
      ]),
    );
  });

  test('none chosen sends an empty list', async () => {
    as(ana);
    const put: unknown[] = [];
    server.use(
      http.put(apiUrl('/me/skills'), async ({ request }) => {
        put.push(await request.json());
        return HttpResponse.json({ data: [] });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    for (const name of ['Laundry', 'Errands and delivery', 'House cleaning']) {
      await user.click(await screen.findByRole('button', { name }));
    }
    expect(screen.getByText('0 of 5')).toBeVisible();
    await user.click(save());
    await waitFor(() => expect(put).toEqual([{ categories: [] }]));
  });

  test('the barangay is held until Save and sent with the other changes', async () => {
    as(ana);
    const sent: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        const body = (await request.json()) as Record<string, string>;
        sent.push(body);
        return HttpResponse.json({
          data: { ...ana, barangay: { key: 'calindagan', name: 'Calindagan' } },
        });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.click(await screen.findByRole('button', { name: /Barangay/ }));
    await user.click(await screen.findByRole('button', { name: 'Calindagan' }));
    expect(sent).toEqual([]);
    expect(screen.getByRole('button', { name: /Barangay/ })).toHaveTextContent('Calindagan');
    await user.click(save());
    await waitFor(() => expect(sent).toEqual([{ barangay: 'calindagan' }]));
  });

  test('a photo that fails to load shows the initials, not a broken image', async () => {
    as({ ...ana, photo_url: 'https://photos.example/ana.jpg' });
    await renderRoute('/me/edit');
    const photo = await screen.findByRole('img', { name: 'Your photo' });
    fireEvent.error(photo);
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Your photo' })).toBeNull());
    expect(screen.getByText('AR')).toBeVisible();
  });

  test('Me’s skills link lands on the skills, scrolled into view', async () => {
    as(ana);
    const scrolled: Element[] = [];
    // jsdom has no scrolling; record what would be scrolled to.
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    await renderRoute('/me/edit#skills');
    const group = await screen.findByRole('group', { name: /What can you help with\?/ });
    expect(group).toHaveAttribute('id', 'skills');
    await screen.findByRole('button', { name: 'Tutoring' });
    await waitFor(() => expect(scrolled).toContain(group));
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  test('one of two requests failed: the saved part stays, Try skills again sends only skills', async () => {
    as(ana);
    let skillsFail = true;
    let patches = 0;
    server.use(
      http.patch(apiUrl('/me'), () => {
        patches += 1;
        return HttpResponse.json({ data: { ...ana, bio: 'New about.' } });
      }),
      http.put(apiUrl('/me/skills'), () =>
        skillsFail
          ? HttpResponse.json({ message: 'x', code: 'SERVER_ERROR', errors: {} }, { status: 500 })
          : HttpResponse.json({ data: [] }),
      ),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    const about = await screen.findByLabelText('About you');
    await user.clear(about);
    await user.type(about, 'New about.');
    await user.click(screen.getByRole('button', { name: 'Tutoring' }));
    await user.click(save());
    expect(
      await screen.findByText(
        'Your name, barangay and about were saved. Your skills weren’t: something went wrong on our side.',
      ),
    ).toBeVisible();
    skillsFail = false;
    await user.click(screen.getByRole('button', { name: 'Try skills again' }));
    expect(await screen.findByText('Profile saved')).toBeVisible();
    expect(patches).toBe(1);
  });

  test('skills lost on the network after the profile saved: says what was saved and offers skills again', async () => {
    as(ana);
    server.use(
      http.patch(apiUrl('/me'), () => HttpResponse.json({ data: { ...ana, bio: 'New about.' } })),
      http.put(apiUrl('/me/skills'), () => HttpResponse.error()),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    const about = await screen.findByLabelText('About you');
    await user.clear(about);
    await user.type(about, 'New about.');
    await user.click(screen.getByRole('button', { name: 'Tutoring' }));
    await user.click(save());
    expect(
      await screen.findByText(
        'Your name, barangay and about were saved. Your skills weren’t: check your connection and try again.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try skills again' })).toBeVisible();
    expect(screen.queryByText(/^Couldn’t save/)).toBeNull();
  });

  test('422 name blank and too short come back under the field', async () => {
    as(ana);
    server.use(
      meHandlers.patchRefused(422, {
        errors: { display_name: ['The display name field must be at least 2 characters.'] },
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.click(save());
    expect(await screen.findByText('Your name can’t be empty once it’s set.')).toBeVisible();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    await user.type(name, 'A');
    await user.click(save());
    expect(await screen.findByText('Use 2 to 40 letters.')).toBeVisible();
  });

  test('about over 300 counts what to remove', async () => {
    as(ana);
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    const about = await screen.findByLabelText('About you');
    await user.clear(about);
    await user.click(about);
    await user.paste('x'.repeat(312));
    expect(screen.getByText('312/300')).toBeVisible();
    await user.click(save());
    expect(await screen.findByText('Keep it to 300 characters. Remove 12.')).toBeVisible();
  });

  test('a barangay the API refuses says so', async () => {
    as(ana);
    server.use(
      meHandlers.patchRefused(422, { errors: { barangay: ['The selected barangay is invalid.'] } }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.click(await screen.findByRole('button', { name: /Barangay/ }));
    await user.click(await screen.findByRole('button', { name: 'Bagacay' }));
    await user.click(save());
    expect(
      await screen.findByText('Pick a barangay from the list. That one isn’t served yet.'),
    ).toBeVisible();
  });

  test('403 suspended: the page says editing is paused', async () => {
    as(ana);
    server.use(meHandlers.patchRefused(403));
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.type(await screen.findByLabelText('About you'), '!');
    server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: meStates.suspended })));
    await user.click(save());
    expect(
      await screen.findByText(
        'Your account is suspended, so your profile can’t be changed right now.',
      ),
    ).toBeVisible();
  });

  test('429 counts down; Save waits for it', async () => {
    as(ana);
    server.use(meHandlers.patchRefused(429));
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.type(await screen.findByLabelText('About you'), '!');
    await user.click(save());
    const note = await screen.findByText(/Too many tries\. Try saving again in/);
    expect(note.closest('div')).toHaveTextContent(/Try saving again in 0:[23]\d\./);
    expect(save()).toBeDisabled();
  });

  test('5xx keeps the edits and says so', async () => {
    as(ana);
    server.use(meHandlers.patchRefused(500));
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.type(await screen.findByLabelText('About you'), '!');
    await user.click(save());
    expect(
      await screen.findByText(
        'Couldn’t save. Something went wrong on our side; your edits are still here.',
      ),
    ).toBeVisible();
    expect(screen.getByLabelText('About you')).toHaveValue(`${ana.bio}!`);
  });

  test('leaving with changes asks first; Keep editing stays, Leave goes', async () => {
    as(ana);
    const user = userEvent.setup();
    const { router } = await renderRoute('/me/edit');
    await user.type(await screen.findByLabelText('About you'), '!');
    act(() => void router.navigate('/me'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' });
    expect(dialog).toHaveTextContent('Your changes will be lost.');
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe('/me/edit');
    act(() => void router.navigate('/me'));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/me'));
  });
});

describe('your public profile', () => {
  test('your own profile page notes it is what neighbors see, with no report menu', async () => {
    as(ana);
    await renderRoute(`/users/${ana.ulid}`);
    expect(await screen.findByText('This is exactly what neighbors see.')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Your public profile' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });
});

describe('Standing', () => {
  test('good, with the latest drop from the newest standing_lowered notice', async () => {
    as(ben);
    server.use(
      ...noticeHandlers([
        notice('standing_lowered', {
          reason: 'worker_dropout',
          standing: 90,
          created_at: '2026-11-22T08:10:00Z',
        }),
      ]).handlers,
    );
    await renderRoute('/me/standing');
    expect(await screen.findByRole('heading', { level: 1, name: 'Standing' })).toBeVisible();
    expect(screen.getByText('92 of 100')).toBeVisible();
    const meter = screen.getByRole('meter', { name: 'Your standing' });
    expect(meter).toHaveAttribute('aria-valuenow', '92');
    expect(meter).toHaveAttribute('aria-valuetext', '92 of 100, Good');
    expect(screen.getByText('Only you see this. Neighbors never do.')).toBeVisible();
    const latest = screen.getByRole('region', { name: 'Latest change' });
    expect(latest).toHaveTextContent('Dropped out after the pick');
    expect(latest).toHaveTextContent('Sun 22 Nov, 4:10 PM');
    expect(latest).toHaveTextContent('now 90');
    expect(screen.getByText('Good standing puts your tasks and applications first.')).toBeVisible();
  });

  test('a drop older than the first page of notices is still found', async () => {
    as(ben);
    const filler = Array.from({ length: 45 }, (_, index) =>
      notice('new_message', {
        id: `filler-${index}`,
        created_at: `2026-11-2${index < 20 ? 6 : 5}T08:00:00Z`,
      }),
    );
    server.use(
      ...noticeHandlers([
        ...filler,
        notice('standing_lowered', {
          id: 'old-drop',
          reason: 'worker_dropout',
          standing: 90,
          created_at: '2026-11-22T08:10:00Z',
        }),
      ]).handlers,
    );
    await renderRoute('/me/standing');
    const latest = await screen.findByRole('region', { name: 'Latest change' });
    await waitFor(() => expect(latest).toHaveTextContent('Dropped out after the pick'));
    expect(latest).toHaveTextContent('now 90');
  });

  test('fair and low say what that means', async () => {
    as(meStates.fair);
    const view = await renderRoute('/me/standing');
    expect(
      await screen.findByText(/^Fair standing: your tasks and applications show after/),
    ).toBeVisible();
    view.unmount();
    as(meStates.low);
    await renderRoute('/me/standing');
    expect(
      await screen.findByText(
        'Below 50, our team takes a look. Nothing is blocked; finishing tasks brings it back up.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('meter', { name: 'Your standing' })).toHaveAttribute(
      'aria-valuetext',
      '42 of 100, Low',
    );
  });

  test('no drops loaded says so', async () => {
    as(ana);
    await renderRoute('/me/standing');
    expect(await screen.findByText('No drops. Keep finishing what you start.')).toBeVisible();
  });
});

describe('Edit profile photo', () => {
  test('photo uploading: says so and the photo button waits', async () => {
    as(ana);
    let release = () => {};
    const answered = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.post(apiUrl('/me/photo'), async ({ request }) => {
        await answered;
        return HttpResponse.json({ data: ana }, { headers: cors(request) });
      }),
    );
    await renderRoute('/me/edit');
    await pickPhoto(smallPhoto());
    expect(await screen.findByText('Uploading photo…')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add photo' })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.queryByText('Uploading photo…')).toBeNull());
    expect(screen.getByRole('button', { name: 'Add photo' })).toBeEnabled();
  });

  test('a photo too big even after shrinking is refused on the phone, with the limit', async () => {
    as(ana);
    let sent = false;
    server.use(
      http.post(apiUrl('/me/photo'), ({ request }) => {
        sent = true;
        return HttpResponse.json({ data: ana }, { headers: cors(request) });
      }),
    );
    await renderRoute('/me/edit');
    await pickPhoto(new File([new Uint8Array(4_000)], 'big.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Use a JPG, PNG or WebP photo up to 5 MB.',
    );
    expect(sent).toBe(false);
  });

  test('429 photo: Too many tries counts down, and the photo waits for it', async () => {
    as(ana);
    server.use(
      http.post(apiUrl('/me/photo'), ({ request }) =>
        HttpResponse.json(
          { message: 'Too many requests.', code: 'TOO_MANY_REQUESTS', errors: { retry_after: 30 } },
          { status: 429, headers: cors(request) },
        ),
      ),
    );
    await renderRoute('/me/edit');
    await pickPhoto(smallPhoto());
    const alert = await screen.findByText(/Too many tries\. Try again in/);
    expect(alert).toHaveTextContent(/0:(30|29)/);
    expect(screen.queryByText(/Check your connection/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add photo' })).toBeDisabled();
  });
});

describe('Edit profile, waiting', () => {
  test('saving: the button says so and the form waits for the answer', async () => {
    as(ana);
    let release = () => {};
    const answered = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.patch(apiUrl('/me'), async () => {
        await answered;
        return HttpResponse.json({ data: { ...ana, bio: `${ana.bio}!` } });
      }),
    );
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.type(await screen.findByLabelText('About you'), '!');
    await user.click(save());
    const saving = screen.getByRole('button', { name: 'Saving…' });
    expect(saving).toBeDisabled();
    release();
    expect(await screen.findByText('Profile saved')).toBeVisible();
  });

  test('offline: edits stay on the page and Save says it needs a connection', async () => {
    as(ana);
    const user = userEvent.setup();
    await renderRoute('/me/edit');
    await user.type(await screen.findByLabelText('About you'), ' Daro too.');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('Your edits stay here until you’re back.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save needs a connection' })).toBeDisabled();
    expect(screen.getByLabelText('About you')).toHaveValue(`${ana.bio} Daro too.`);
  });

  test('standing offline: the page stays, with the time it was loaded', async () => {
    as(ben);
    await renderRoute('/me/standing');
    expect(await screen.findByText('92 of 100')).toBeVisible();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/^Showing your standing from \d{1,2}:\d{2} (AM|PM)\.$/)).toBeVisible();
    expect(screen.getByText('92 of 100')).toBeVisible();
  });
});
