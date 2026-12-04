import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import {
  barangaysExample,
  categoriesExample,
  consentedNewUser,
  meExample,
} from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { matches } from './BarangaySheet';

function signedInAs(user: Me) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: user })));
}

const fresh: Me = { ...consentedNewUser, language: 'en' };

afterEach(() => {
  vi.restoreAllMocks();
});

async function openSheet(user = userEvent.setup(), me: Me = fresh, path = '/profile') {
  signedInAs(me);
  const view = await renderRoute(path);
  await user.click(screen.getByRole('button', { name: /Barangay/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Your barangay' });
  return { ...view, sheet, user };
}

describe('matches', () => {
  test('ignores case and accents', () => {
    expect(matches('Candau-ay', 'CANDAU')).toBe(true);
    expect(matches('Daro', 'dàro')).toBe(true);
    expect(matches('Piapi', 'ba')).toBe(false);
  });
});

describe('Barangay sheet', () => {
  test('shows a skeleton while loading, then every barangay', async () => {
    server.use(
      http.get(apiUrl('/barangays'), async () => {
        await delay(100);
        return HttpResponse.json({ data: barangaysExample });
      }),
    );
    const { sheet } = await openSheet();
    expect(within(sheet).getByTestId('barangay-skeleton')).toBeInTheDocument();
    const list = await within(sheet).findByRole('list', { name: 'All barangays' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(barangaysExample.map((b) => b.name));
    expect(within(sheet).getByRole('searchbox')).toHaveAttribute(
      'placeholder',
      'Search 6 barangays',
    );
  });

  test('the current barangay is ticked', async () => {
    const { sheet } = await openSheet(userEvent.setup(), {
      ...fresh,
      barangay: { key: 'piapi', name: 'Piapi' },
    });
    const piapi = await within(sheet).findByRole('button', { name: 'Piapi, chosen' });
    expect(piapi).toHaveAttribute('aria-current', 'true');
  });

  test('search filters as you type and says how many match', async () => {
    const { sheet, user } = await openSheet();
    await within(sheet).findByRole('list', { name: 'All barangays' });
    await user.type(within(sheet).getByRole('searchbox'), 'ba');
    const list = within(sheet).getByRole('list', { name: '2 matches' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Bagacay', 'Bajumpandan']);
  });

  test('no match says so and Clear search brings the list back', async () => {
    const { sheet, user } = await openSheet();
    await within(sheet).findByRole('list', { name: 'All barangays' });
    await user.type(within(sheet).getByRole('searchbox'), 'Sibulan');
    expect(within(sheet).getByText('No barangay called "Sibulan"')).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'Clear search' }));
    expect(within(sheet).getByRole('list', { name: 'All barangays' })).toBeVisible();
  });

  test('a failed load offers Try again', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/barangays'), () => {
        calls++;
        // The first try and its two automatic retries fail.
        return calls <= 3 ? HttpResponse.error() : HttpResponse.json({ data: barangaysExample });
      }),
    );
    const { sheet, user } = await openSheet();
    expect(
      await within(sheet).findByText('Could not load barangays', {}, { timeout: 8000 }),
    ).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'Try again' }));
    expect(await within(sheet).findByRole('list', { name: 'All barangays' })).toBeVisible();
  });

  test('choosing one saves it and closes the sheet', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          data: {
            ...fresh,
            barangay: { key: 'piapi', name: 'Piapi' },
            missing: ['display_name', 'photo', 'bio'],
          },
        });
      }),
    );
    const { sheet, user } = await openSheet();
    await user.click(await within(sheet).findByRole('button', { name: 'Piapi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(bodies).toEqual([{ barangay: 'piapi' }]);
    expect(screen.getByRole('button', { name: /Barangay/ })).toHaveTextContent('Piapi');
  });

  test('focus goes back to the Barangay button when the sheet closes, chosen or dismissed', async () => {
    server.use(
      http.patch(apiUrl('/me'), () =>
        HttpResponse.json({
          data: { ...fresh, barangay: { key: 'piapi', name: 'Piapi' }, missing: ['photo'] },
        }),
      ),
    );
    const { sheet, user } = await openSheet();
    await user.click(await within(sheet).findByRole('button', { name: 'Piapi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const trigger = screen.getByRole('button', { name: /Barangay/ });
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'Short bio' })).toHaveFocus();

    await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}');
    await screen.findByRole('dialog', { name: 'Your barangay' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  test('focus goes back to Add photo when the photo sheet closes', async () => {
    const user = userEvent.setup();
    signedInAs(fresh);
    await renderRoute('/profile');
    const add = screen.getByRole('button', { name: 'Add photo' });
    await user.click(add);
    await screen.findByRole('dialog', { name: 'Profile photo' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(add).toHaveFocus());
  });

  test('the last missing field done opens the tier 1 screen', async () => {
    server.use(
      http.patch(apiUrl('/me'), () =>
        HttpResponse.json({
          data: { ...meExample, language: 'en', tier: 1, missing: [], skills: [] },
        }),
      ),
    );
    const { sheet, user, router } = await openSheet(userEvent.setup(), {
      ...fresh,
      missing: ['barangay'],
    });
    await user.click(await within(sheet).findByRole('button', { name: 'Piapi' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile/done'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You can now post and apply' }),
    ).toBeVisible();
  });
});

describe('Coming from a task', () => {
  const task = '/tasks/01jbf6q2m8r4t6v8x0z2b4d6f2';

  test('finishing the profile keeps the way back to the task', async () => {
    server.use(
      http.patch(apiUrl('/me'), () =>
        HttpResponse.json({
          data: { ...meExample, language: 'en', tier: 1, missing: [], skills: [] },
        }),
      ),
    );
    const { sheet, user, router } = await openSheet(
      userEvent.setup(),
      { ...fresh, missing: ['barangay'] },
      `/profile?return=${encodeURIComponent(task)}`,
    );
    // The open barangay sheet hides the page behind it from the accessibility tree.
    expect(screen.getByRole('link', { name: 'Back', hidden: true })).toHaveAttribute('href', task);
    await user.click(await within(sheet).findByRole('button', { name: 'Piapi' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile/done'));
    await user.click(await screen.findByRole('button', { name: 'Start browsing' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(task));
  });

  test('a return that is not a task page goes to Browse', async () => {
    signedInAs({ ...meExample, language: 'en', tier: 1, missing: [], skills: [] });
    const { router } = await renderRoute('/profile/done?return=https%3A%2F%2Fexample.com');
    await userEvent.click(await screen.findByRole('button', { name: 'Start browsing' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('Tier 1 reached, skills', () => {
  const tier1: Me = { ...meExample, language: 'en', tier: 1, missing: [], skills: [] };

  test('nothing chosen: Start browsing sends nothing', async () => {
    const user = userEvent.setup();
    let puts = 0;
    server.use(
      http.put(apiUrl('/me/skills'), () => {
        puts++;
        return HttpResponse.json({ data: [] });
      }),
    );
    signedInAs(tier1);
    const { router } = await renderRoute('/profile/done');
    expect(await screen.findByRole('button', { name: 'House cleaning' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Start browsing' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(puts).toBe(0);
  });

  test('up to 5 can be chosen; the rest wait, with the reason', async () => {
    const user = userEvent.setup();
    signedInAs(tier1);
    await renderRoute('/profile/done');
    for (const { label } of categoriesExample.slice(0, 5)) {
      await user.click(await screen.findByRole('button', { name: label }));
    }
    expect(screen.getByText('5 chosen. Unselect one to pick another.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tutoring' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Laundry' }));
    expect(screen.getByRole('button', { name: 'Tutoring' })).toBeEnabled();
  });

  test('Save and start browsing sends the chosen keys once', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      http.put(apiUrl('/me/skills'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ data: [{ key: 'laundry', label: 'Laundry' }] });
      }),
    );
    signedInAs(tier1);
    const { router } = await renderRoute('/profile/done');
    await user.click(await screen.findByRole('button', { name: 'Laundry' }));
    await user.click(screen.getByRole('button', { name: 'Tutoring' }));
    await user.click(screen.getByRole('button', { name: 'Save and start browsing' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(bodies).toEqual([{ categories: ['laundry', 'tutoring'] }]);
  });

  test('while saving the button shows it is busy and cannot be pressed again', async () => {
    const user = userEvent.setup();
    server.use(
      http.put(apiUrl('/me/skills'), async () => {
        await delay('infinite');
        return new HttpResponse(null);
      }),
    );
    signedInAs(tier1);
    await renderRoute('/profile/done');
    await user.click(await screen.findByRole('button', { name: 'Laundry' }));
    await user.click(screen.getByRole('button', { name: 'Save and start browsing' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save and start browsing' })).toBeDisabled(),
    );
  });

  test('a failed save says so; Skip still leaves', async () => {
    const user = userEvent.setup();
    server.use(
      http.put(apiUrl('/me/skills'), () =>
        HttpResponse.json(
          { message: 'x', code: 'VALIDATION_FAILED', errors: { 'categories.0': ['x'] } },
          { status: 422 },
        ),
      ),
    );
    signedInAs(tier1);
    const { router } = await renderRoute('/profile/done');
    await user.click(await screen.findByRole('button', { name: 'Laundry' }));
    await user.click(screen.getByRole('button', { name: 'Save and start browsing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save your skills. Try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  test('labels follow the account language and are asked again when it changes', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/categories'), () => {
        calls++;
        return HttpResponse.json({ data: categoriesExample });
      }),
    );
    signedInAs(tier1);
    const { client } = await renderRoute('/profile/done');
    await screen.findByRole('button', { name: 'Laundry' });
    expect(calls).toBe(1);
    act(() => {
      client.setQueryData(['me'], { ...tier1, language: 'fil' });
    });
    await waitFor(() => expect(calls).toBe(2));
  });
});
