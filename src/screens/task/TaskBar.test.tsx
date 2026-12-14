import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api/types';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { taskDetail } from '@/test/msw/tasks';
import type { PublicTask } from '@/tasks/types';
import { renderRoute } from '@/test/renderRoute';

const path = `/tasks/${taskDetail.ulid}`;

function given(me: Partial<Me>, task: Partial<PublicTask> = {}) {
  server.use(
    http.get(apiUrl('/me'), () =>
      HttpResponse.json({ data: { ...meExample, language: 'en', tier: 1, ...me } }),
    ),
    http.get(apiUrl('/tasks/:ulid'), () => HttpResponse.json({ data: { ...taskDetail, ...task } })),
  );
}

async function bar() {
  await screen.findByRole('heading', { level: 2, name: taskDetail.title });
  return screen.getByRole('region', { name: 'Apply' });
}

afterEach(() => vi.restoreAllMocks());

describe('"I can do this" bar', () => {
  test('a complete profile can apply', async () => {
    given({});
    await renderRoute(path);
    const link = within(await bar()).getByRole('link', { name: 'I can do this' });
    expect(link).toHaveAttribute('href', `/tasks/${taskDetail.ulid}/apply`);
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Apply' })).toBeVisible();
  });

  test('tier 0 finishes the profile first and comes back to the task', async () => {
    given({ tier: 0, missing: ['display_name', 'photo', 'bio', 'barangay'] });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent('Applying needs a complete profile · 1 of 5 done');
    expect(
      within(region).getByRole('link', { name: 'Finish your profile to apply' }),
    ).toHaveAttribute('href', `/profile?return=${encodeURIComponent(`/tasks/${taskDetail.ulid}`)}`);
  });

  test('an application already sent leads to it', async () => {
    given({}, { my_application: { ulid: '01JBH0A1', status: 'pending' } });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent(/You applied\. The poster picks someone before /);
    expect(within(region).getByRole('link', { name: 'See my application' })).toHaveAttribute(
      'href',
      '/applications/01JBH0A1',
    );
  });

  test('a withdrawn application cannot be sent again', async () => {
    given({}, { my_application: { ulid: '01JBH0A1', status: 'withdrawn' } });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent('You withdrew. Each task takes one application per person.');
    expect(within(region).getByRole('button', { name: 'Applied once' })).toBeDisabled();
  });

  test('a worker who dropped out after the pick is closed out', async () => {
    given({}, { my_application: { ulid: '01JBH0A1', status: 'released' } });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent(
      'You left this task after being picked, so it’s closed to you.',
    );
    expect(within(region).getByRole('button', { name: 'You can’t apply again' })).toBeDisabled();
  });

  test('the poster manages their own task', async () => {
    given({}, { my_role: 'poster', applicant_count: 4 });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent('This is your task · 4 applied');
    expect(within(region).getByRole('link', { name: 'Manage my task' })).toHaveAttribute(
      'href',
      `/tasks/${taskDetail.ulid}/applicants`,
    );
  });

  test('closed or full reads the same until the API says which', async () => {
    given({}, { applications_open: false });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent('The poster closed applications.');
    expect(within(region).getByRole('button', { name: 'Not taking applications' })).toBeDisabled();
  });

  test('a passed deadline takes no helpers', async () => {
    given({}, { deadline_at: '2026-01-01T00:00:00Z' });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent('This task can’t take new helpers.');
    expect(within(region).getByRole('button', { name: 'Deadline passed' })).toBeDisabled();
  });

  test('a suspended account can look but not apply', async () => {
    given({ status: 'suspended', suspended_reason: 'Repeated no-shows.' });
    await renderRoute(path);
    const region = await bar();
    expect(region).toHaveTextContent(
      'Your account is suspended. You can look, but not apply. See Me for the reason.',
    );
    expect(within(region).getByRole('button', { name: 'I can do this' })).toBeDisabled();
  });

  test('offline, applying waits for a connection', async () => {
    given({});
    await renderRoute(path);
    const region = await bar();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(region).toHaveTextContent('Applying needs a connection.');
    expect(within(region).getByRole('button', { name: 'I can do this' })).toBeDisabled();
  });
});
