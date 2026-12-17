import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { posterWorkTask, workerTask, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { TaskDetail } from '@/tasks/types';

const path = `/tasks/${workUlid}`;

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

function confirming(answer: () => Response) {
  let calls = 0;
  server.use(
    http.post(apiUrl(`/tasks/${workUlid}/confirm`), () => {
      calls += 1;
      return answer();
    }),
  );
  return () => calls;
}

const openSheet = async () => {
  const user = userEvent.setup();
  await renderRoute(path);
  await user.click(await screen.findByRole('button', { name: 'Confirm and pay Ben' }));
  return { user, dialog: screen.getByRole('alertdialog', { name: 'Pay Ben now?' }) };
};

describe('Confirm and pay', () => {
  test('the sheet shows held, fee and what Ben receives from the API, and a confirm pays once', async () => {
    const current = given(posterWorkTask('proof_submitted'));
    const calls = confirming(() => {
      current.task = posterWorkTask('completed');
      return HttpResponse.json({ data: current.task });
    });
    const { user, dialog } = await openSheet();
    expect(dialog).toHaveTextContent('This finishes the task. It can’t be undone.');
    expect(dialog).toHaveTextContent('Held for this task400 pts · ₱400');
    expect(dialog).toHaveTextContent('Fee (5%, min ₱10)20 pts');
    expect(dialog).toHaveTextContent('Ben receives380 pts · ₱380');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and pay' }));
    expect(await screen.findByRole('dialog', { name: 'Ben is paid' })).toHaveTextContent(
      '380 pts went to Ben. The 20 pts fee went to Bayanihan.',
    );
    expect(calls()).toBe(1);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Confirm and pay Ben' })).not.toBeInTheDocument(),
    );
  });

  test('while confirming, the sheet stays open and its buttons wait', async () => {
    given(posterWorkTask('proof_submitted'));
    let release = () => {};
    server.use(
      http.post(
        apiUrl(`/tasks/${workUlid}/confirm`),
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(HttpResponse.json({ data: posterWorkTask('completed') }));
          }),
      ),
    );
    const { user, dialog } = await openSheet();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and pay' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: /Confirm/ })).toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
    expect(within(dialog).getByRole('button', { name: 'Not yet' })).toBeDisabled();
    release();
    expect(await screen.findByRole('dialog', { name: 'Ben is paid' })).toHaveTextContent(
      '380 pts went to Ben. The 20 pts fee went to Bayanihan.',
    );
  });

  test('already paid automatically: the 200 says so, nothing more', async () => {
    given(posterWorkTask('proof_submitted'));
    confirming(() =>
      HttpResponse.json({ data: posterWorkTask('completed', { completed_by: 'system' }) }),
    );
    const { user, dialog } = await openSheet();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and pay' }));
    expect(
      await screen.findByRole('dialog', { name: 'This was already paid automatically' }),
    ).toBeVisible();
  });

  test('a 409 while a problem report is open says the task is on hold', async () => {
    given(posterWorkTask('proof_submitted'));
    confirming(() =>
      HttpResponse.json(
        { message: 'x', code: 'INVALID_TRANSITION', errors: { status: 'disputed' } },
        { status: 409 },
      ),
    );
    const { user, dialog } = await openSheet();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and pay' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'This task is on hold' }),
    ).toHaveTextContent(
      'A problem report is open, so the points stay held until our team decides.',
    );
  });

  test('a lost answer keeps the sheet open with Try again, which pays once', async () => {
    const current = given(posterWorkTask('proof_submitted'));
    let calls = 0;
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/confirm`), () => {
        calls += 1;
        if (calls === 1) return HttpResponse.error();
        current.task = posterWorkTask('completed');
        return HttpResponse.json({ data: current.task });
      }),
    );
    const { user, dialog } = await openSheet();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and pay' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'We couldn’t confirm that went through. Trying again is safe: it won’t happen twice.',
      ),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('dialog', { name: 'Ben is paid' })).toHaveTextContent(
      '380 pts went to Ben. The 20 pts fee went to Bayanihan.',
    );
    expect(calls).toBe(2);
  });

  test('a 429 keeps the sheet open with the countdown', async () => {
    given(posterWorkTask('proof_submitted'));
    confirming(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 42 } },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    );
    const { user, dialog } = await openSheet();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and pay' }));
    await waitFor(() =>
      expect(dialog.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many actions just now\. Try again in 0:4\d\./,
      ),
    );
    expect(within(dialog).getByRole('button', { name: 'Confirm and pay' })).toBeDisabled();
  });

  test('offline, confirming waits for a connection', async () => {
    given(posterWorkTask('proof_submitted'));
    await renderRoute(path);
    await screen.findByRole('button', { name: 'Confirm and pay Ben' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('button', { name: 'Confirm and pay Ben' })).toBeDisabled();
    expect(screen.getByText('Confirming needs a connection.')).toBeVisible();
  });

  test('the worker has nothing to confirm', async () => {
    given(workerTask('proof_submitted'));
    await renderRoute(path);
    await screen.findByText('Your job');
    expect(screen.queryByRole('button', { name: /^Confirm and pay/ })).not.toBeInTheDocument();
  });
});

describe('Not quite done?', () => {
  test('points to the chat and says the clock keeps running', async () => {
    given(posterWorkTask('proof_submitted'));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Not quite done?' }));
    const sheet = screen.getByRole('dialog', { name: 'Not quite done?' });
    expect(sheet).toHaveTextContent(
      'Ask Ben in the chat first. Most small fixes are sorted there.',
    );
    expect(within(sheet).getByRole('link', { name: 'Message Ben' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}/chat`,
    );
    expect(sheet).toHaveTextContent(
      'Ben is still paid automatically on 16 Jan, 9:40 AM unless you confirm or report a problem first.',
    );
    expect(within(sheet).getByRole('link', { name: 'Report a problem' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}/problem`,
    );
    expect(sheet).toHaveTextContent(
      'Holds the 400 pts while our team looks. Until 16 Jan, 9:40 AM.',
    );
  });
});

describe('the automatic payment countdown', () => {
  const region = (name: RegExp) => screen.findByRole('region', { name });

  test('shows the exact time and the time left, in the normal colours', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T07:20:00Z') });
    given(posterWorkTask('proof_submitted'));
    await renderRoute(path);
    const box = await region(/Ben is paid automatically/);
    expect(box).toHaveTextContent('16 Jan, 9:40 AM');
    expect(box.querySelector('[data-left]')).toHaveTextContent('18 h 20 m left');
    expect(box).not.toHaveClass('bg-warn-soft');
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '24');
  });

  test('the bar measures the window the API set, from the proof to the automatic payment', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-15T01:40:00Z') });
    given(posterWorkTask('proof_submitted', { proof_submitted_at: '2027-01-14T01:40:00Z' }));
    await renderRoute(path);
    const box = await region(/Ben is paid automatically/);
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  test('turns amber in the last 2 hours', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-16T00:28:00Z') });
    given(workerTask('proof_submitted'));
    await renderRoute(path);
    const box = await region(/Paid to you automatically/);
    expect(box.querySelector('[data-left]')).toHaveTextContent('1 h 12 m left');
    expect(box).toHaveClass('bg-warn-soft');
  });

  test('is gone once the task is no longer waiting', async () => {
    given(posterWorkTask('disputed'));
    await renderRoute(path);
    await screen.findByText('Our team is looking at this. The points are on hold.');
    expect(screen.queryByRole('region', { name: /paid automatically/ })).not.toBeInTheDocument();
  });
});
