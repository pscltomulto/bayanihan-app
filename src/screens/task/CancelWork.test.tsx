import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { benApplicationUlid, posterWorkTask, workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { CancelRequest, TaskDetail } from '@/tasks/types';

const path = `/tasks/${workUlid}`;
const askedAt = '2027-01-14T22:52:00Z';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
});

function given(task: TaskDetail) {
  const current = { task };
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => HttpResponse.json({ data: current.task })),
  );
  return current;
}

const request = (extra: Partial<CancelRequest>): CancelRequest => ({
  requested_by: null,
  requested_at: null,
  cooldown_until: null,
  ...extra,
});

function answering(
  method: 'post' | 'delete',
  url: string,
  answer: () => Response,
): { calls: number } {
  const seen = { calls: 0 };
  server.use(
    http[method](apiUrl(url), () => {
      seen.calls += 1;
      return answer();
    }),
  );
  return seen;
}

const refused = (code: string, errors: Record<string, string>) =>
  HttpResponse.json({ message: code, code, errors }, { status: 409 });

// Text that wraps a <time> element: match the whole sentence on the innermost element holding it.
const sentence = (pattern: RegExp) => (_: string, element: Element | null) =>
  !!element &&
  pattern.test(element.textContent ?? '') &&
  ![...element.children].some((child) => pattern.test(child.textContent ?? ''));

async function menu(name: string | RegExp) {
  const user = userEvent.setup();
  await renderRoute(path);
  await user.click(await screen.findByRole('button', { name: 'More actions' }));
  return { user, item: screen.getByRole('menuitem', { name }) };
}

describe('asking to cancel', () => {
  test('the poster’s ask names the refund and the standing cost, then waits for Ben', async () => {
    const current = given(posterWorkTask('assigned'));
    const seen = answering('post', `/tasks/${workUlid}/cancel-request`, () => {
      current.task = posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'poster', requested_at: askedAt }),
      });
      return HttpResponse.json({ data: current.task });
    });
    const { user, item } = await menu('Ask Ben to cancel');
    await user.click(item);
    const dialog = screen.getByRole('alertdialog', { name: 'Ask Ben to cancel?' });
    expect(dialog).toHaveTextContent('If Ben agrees, you get all 400 pts back.');
    expect(dialog).toHaveTextContent('Your standing goes down by 10 · only you see it');
    expect(dialog).toHaveTextContent('If Ben says no, you can ask again after 12 hours');
    await user.click(within(dialog).getByRole('button', { name: 'Ask to cancel' }));
    const pending = await screen.findByRole('region', { name: 'Waiting for Ben' });
    expect(pending).toHaveTextContent(
      'You asked to cancel at 15 Jan, 6:52 AM. Ben can agree or keep the task.',
    );
    expect(seen.calls).toBe(1);
  });

  test('the worker’s ask says nothing changes for their standing and never mentions the poster’s', async () => {
    given(
      workerTask('assigned', { my_application: { ulid: benApplicationUlid, status: 'accepted' } }),
    );
    const { user, item } = await menu('Ask Ana to cancel');
    expect(screen.getByRole('menuitem', { name: 'Drop out of this task' })).toHaveAttribute(
      'href',
      `/applications/${benApplicationUlid}`,
    );
    await user.click(item);
    const dialog = screen.getByRole('alertdialog', { name: 'Ask Ana to cancel?' });
    expect(dialog).toHaveTextContent('Nothing changes for your standing');
    expect(dialog).not.toHaveTextContent(/goes down/);
  });

  test('my pending request says when I asked, what happens next, and offers Withdraw', async () => {
    given(
      workerTask('assigned', {
        cancel_request: request({ requested_by: 'worker', requested_at: askedAt }),
      }),
    );
    await renderRoute(path);
    const pending = await screen.findByRole('region', { name: 'Waiting for Ana' });
    expect(
      within(pending).getByText(
        sentence(
          /^You asked to cancel at .+\. Ana can agree or keep the task\. If the work starts, your request ends\.$/,
        ),
      ),
    ).toBeVisible();
    expect(within(pending).getByRole('time')).toHaveAttribute('dateTime', askedAt);
    expect(within(pending).getByRole('button', { name: 'Withdraw request' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Agree to cancel' })).not.toBeInTheDocument();
  });

  test('Try again after a lost ask that did land closes the dialog and shows my request', async () => {
    const current = given(posterWorkTask('assigned'));
    const seen = answering('post', `/tasks/${workUlid}/cancel-request`, () => {
      current.task = posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'poster', requested_at: askedAt }),
      });
      if (seen.calls === 1) return HttpResponse.error();
      return refused('CANCEL_REQUEST_PENDING', { requested_by: 'poster' });
    });
    const { user, item } = await menu('Ask Ben to cancel');
    await user.click(item);
    const dialog = screen.getByRole('alertdialog', { name: 'Ask Ben to cancel?' });
    await user.click(within(dialog).getByRole('button', { name: 'Ask to cancel' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Waiting for Ben' })).toBeVisible();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/already asked/)).not.toBeInTheDocument();
    expect(seen.calls).toBe(2);
  });

  test('a lost withdraw says so, and withdrawing again goes through', async () => {
    const current = given(
      posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'poster', requested_at: askedAt }),
      }),
    );
    const seen = answering('delete', `/tasks/${workUlid}/cancel-request`, () => {
      if (seen.calls === 1) return HttpResponse.error();
      current.task = posterWorkTask('assigned', {
        cancel_request: request({ cooldown_until: '2027-12-01T00:00:00Z' }),
      });
      return HttpResponse.json({ data: current.task });
    });
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }));
    expect(
      await screen.findByText(
        'We couldn’t confirm that went through. Trying again is safe: it won’t happen twice.',
      ),
    ).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }));
    expect(await screen.findByText('Request withdrawn.')).toBeVisible();
    expect(seen.calls).toBe(2);
  });

  test('withdrawing my request', async () => {
    const current = given(
      posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'poster', requested_at: askedAt }),
      }),
    );
    const seen = answering('delete', `/tasks/${workUlid}/cancel-request`, () => {
      current.task = posterWorkTask('assigned', {
        cancel_request: request({ cooldown_until: '2027-12-01T00:00:00Z' }),
      });
      return HttpResponse.json({ data: current.task });
    });
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }));
    expect(await screen.findByText('Request withdrawn.')).toBeVisible();
    expect(seen.calls).toBe(1);
  });

  test.each([
    [
      'CANCEL_REQUEST_PENDING',
      { requested_by: 'worker' },
      /^Ben already asked to cancel\. Agree to theirs instead\.$/,
    ],
    [
      'CANCEL_REQUEST_COOLDOWN',
      { retry_at: '2027-01-15T10:52:00Z' },
      /^You asked recently\. You can ask again after 15 Jan, 6:52 PM\.$/,
    ],
  ])('a 409 %s says why', async (code, errors, text) => {
    given(posterWorkTask('assigned'));
    answering('post', `/tasks/${workUlid}/cancel-request`, () => refused(code, errors));
    const { user, item } = await menu('Ask Ben to cancel');
    await user.click(item);
    await user.click(screen.getByRole('button', { name: 'Ask to cancel' }));
    expect(await screen.findByText(sentence(text))).toBeVisible();
  });

  test('a 409 because the work started says a started task can’t be cancelled', async () => {
    given(posterWorkTask('assigned'));
    answering('post', `/tasks/${workUlid}/cancel-request`, () =>
      refused('INVALID_TRANSITION', { status: 'in_progress' }),
    );
    const { user, item } = await menu('Ask Ben to cancel');
    await user.click(item);
    await user.click(screen.getByRole('button', { name: 'Ask to cancel' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Ben already started' }),
    ).toHaveTextContent('A started task can’t be cancelled.');
  });

  test('during my cooldown Ask is off and the time is shown', async () => {
    given(
      posterWorkTask('assigned', {
        cancel_request: request({ cooldown_until: '2027-12-01T10:52:00Z' }),
      }),
    );
    const { item } = await menu('Ask Ben to cancel');
    expect(item).toHaveAttribute('data-disabled');
    expect(
      screen.getByText(sentence(/^You asked recently\. You can ask again after 1 Dec, 6:52 PM\.$/)),
    ).toBeVisible();
  });
});

describe('asking again', () => {
  test('Ask turns on when the cooldown ends with the page open', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-12-01T10:51:00Z'), shouldAdvanceTime: true });
    given(
      posterWorkTask('assigned', {
        cancel_request: request({ cooldown_until: '2027-12-01T10:52:00Z' }),
      }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute(path);
    await screen.findByText(sentence(/^You asked recently\. You can ask again after .+\.$/));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    await waitFor(() =>
      expect(screen.queryByText(sentence(/^You asked recently\./))).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Ask Ben to cancel' })).not.toHaveAttribute(
      'data-disabled',
    );
  });
});

describe('answering a request', () => {
  test('the poster sees Ben’s request with its standing cost, and agrees', async () => {
    const current = given(
      posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'worker', requested_at: askedAt }),
      }),
    );
    const seen = answering('post', `/tasks/${workUlid}/cancel-request/accept`, () => {
      current.task = posterWorkTask('cancelled', { cancelled_at: '2027-01-15T00:00:00Z' });
      return HttpResponse.json({ data: current.task });
    });
    const user = userEvent.setup();
    await renderRoute(path);
    const banner = await screen.findByRole('region', { name: 'Ben asked to cancel' });
    expect(banner).toHaveTextContent(
      'Ben asked to cancel 15 Jan, 6:52 AM. If you agree, you get all 400 pts back and your standing goes down by 10 (only you see it).',
    );
    await user.click(within(banner).getByRole('button', { name: 'Agree to cancel' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Agree to cancel?' });
    expect(dialog).toHaveTextContent('400 pts · ₱400. Ben loses the exact spot.');
    await user.click(within(dialog).getByRole('button', { name: 'Agree to cancel' }));
    expect(await screen.findByText('Task cancelled. Your points are back.')).toBeVisible();
    expect(seen.calls).toBe(1);
  });

  test('a lost answer keeps the dialog open with Try again, which cancels once', async () => {
    const current = given(
      posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'worker', requested_at: askedAt }),
      }),
    );
    const seen = answering('post', `/tasks/${workUlid}/cancel-request/accept`, () => {
      if (seen.calls === 1) return HttpResponse.error();
      current.task = posterWorkTask('cancelled', { cancelled_at: '2027-01-15T00:00:00Z' });
      return HttpResponse.json({ data: current.task });
    });
    const user = userEvent.setup();
    await renderRoute(path);
    const banner = await screen.findByRole('region', { name: 'Ben asked to cancel' });
    await user.click(within(banner).getByRole('button', { name: 'Agree to cancel' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Agree to cancel?' });
    await user.click(within(dialog).getByRole('button', { name: 'Agree to cancel' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'We couldn’t confirm that went through. Trying again is safe: it won’t happen twice.',
      ),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Task cancelled. Your points are back.')).toBeVisible();
    expect(seen.calls).toBe(2);
  });

  test('the worker keeps the task', async () => {
    const current = given(
      workerTask('assigned', {
        cancel_request: request({ requested_by: 'poster', requested_at: askedAt }),
      }),
    );
    const seen = answering('delete', `/tasks/${workUlid}/cancel-request`, () => {
      current.task = workerTask('assigned');
      return HttpResponse.json({ data: current.task });
    });
    const user = userEvent.setup();
    await renderRoute(path);
    const banner = await screen.findByRole('region', { name: 'Ana asked to cancel' });
    expect(banner).toHaveTextContent('Nothing changes for your standing.');
    expect(banner).not.toHaveTextContent(/goes down/);
    await user.click(within(banner).getByRole('button', { name: 'Keep the task' }));
    expect(
      await screen.findByText('You kept the task. Ana can ask again after 12 hours.'),
    ).toBeVisible();
    expect(seen.calls).toBe(1);
  });

  test('a request that is gone reloads and says so', async () => {
    given(
      workerTask('assigned', {
        cancel_request: request({ requested_by: 'poster', requested_at: askedAt }),
      }),
    );
    answering('post', `/tasks/${workUlid}/cancel-request/accept`, () =>
      refused('INVALID_TRANSITION', { status: 'assigned' }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Agree to cancel' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Agree to cancel' }),
    );
    expect(
      await screen.findByText('There’s no request to answer any more. We’ve reloaded the task.'),
    ).toBeVisible();
  });
});

describe('cancelling without the worker', () => {
  test('before the no-start time the item is off and says from when', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T08:00:00Z') });
    given(posterWorkTask('assigned'));
    const { item } = await menu('Cancel without Ben · from 15 Jan, 5:00 PM');
    expect(item).toHaveAttribute('data-disabled');
  });

  test('the item turns on when the no-start time passes with the page open', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-15T08:59:00Z'), shouldAdvanceTime: true });
    given(posterWorkTask('assigned'));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderRoute(path);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Cancel without Ben' })).not.toHaveAttribute(
      'data-disabled',
    );
  });

  test('after it, the dialog says nobody’s standing changes, and the API cancels', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T10:00:00Z') });
    given(posterWorkTask('assigned'));
    const seen = answering('post', `/tasks/${workUlid}/cancel`, () =>
      HttpResponse.json({ data: posterWorkTask('cancelled') }),
    );
    const { user, item } = await menu('Cancel without Ben');
    await user.click(item);
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel without Ben?' });
    expect(dialog).toHaveTextContent('No standing change for anyone');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel task' }));
    await waitFor(() => expect(seen.calls).toBe(1));
  });

  test('the API’s CANCEL_NEEDS_AGREEMENT shows its time', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T10:00:00Z') });
    given(posterWorkTask('assigned'));
    answering('post', `/tasks/${workUlid}/cancel`, () =>
      refused('CANCEL_NEEDS_AGREEMENT', { no_start_at: '2027-01-15T11:00:00Z' }),
    );
    const { user, item } = await menu('Cancel without Ben');
    await user.click(item);
    await user.click(screen.getByRole('button', { name: 'Cancel task' }));
    expect(
      await screen.findByText(
        sentence(/^Ben has until 15 Jan, 7:00 PM to start\. Before then, ask Ben to cancel\.$/),
      ),
    ).toBeVisible();
  });
});

describe('waits', () => {
  test('a 429 counts down, and the answer buttons wait', async () => {
    given(
      posterWorkTask('assigned', {
        cancel_request: request({ requested_by: 'worker', requested_at: askedAt }),
      }),
    );
    answering('delete', `/tasks/${workUlid}/cancel-request`, () =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 42 } },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    const banner = await screen.findByRole('region', { name: 'Ben asked to cancel' });
    await user.click(within(banner).getByRole('button', { name: 'Keep the task' }));
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many actions just now\. Try again in 0:4\d\./,
      ),
    );
    expect(within(banner).getByRole('button', { name: 'Agree to cancel' })).toBeDisabled();
  });

  test('offline, cancelling waits for a connection', async () => {
    given(
      workerTask('assigned', {
        cancel_request: request({ requested_by: 'worker', requested_at: askedAt }),
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    const pending = await screen.findByRole('region', { name: 'Waiting for Ana' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(await screen.findByText('Cancelling needs a connection.')).toBeVisible();
    expect(within(pending).getByRole('button', { name: 'Withdraw request' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Ask Ana to cancel' })).toHaveAttribute(
      'data-disabled',
    );
  });
});
