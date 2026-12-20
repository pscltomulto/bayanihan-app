import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { landmark, people, posterWorkTask, workerTask, workPin, workUlid } from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { TaskDetail } from '@/tasks/types';

const path = `/tasks/${workUlid}`;

function given(task: TaskDetail) {
  let reads = 0;
  server.use(
    http.get(apiUrl(`/tasks/${workUlid}`), () => {
      reads += 1;
      return HttpResponse.json({ data: task });
    }),
  );
  return () => reads;
}

// Text that wraps a <time> element: match the whole sentence on the innermost element holding it.
const sentence = (pattern: RegExp) => (_: string, element: Element | null) =>
  !!element &&
  pattern.test(element.textContent ?? '') &&
  ![...element.children].some((child) => pattern.test(child.textContent ?? ''));

const steps = async () => {
  const bar = await screen.findByRole('list', { name: 'Progress' });
  return {
    now: bar.querySelector('[aria-current="step"]')?.textContent ?? null,
    items: within(bar)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the worker', () => {
  test('assigned: the step bar, what they receive, who posted, and the exact spot with directions', async () => {
    given(workerTask('assigned'));
    await renderRoute(path);
    expect(await screen.findByText('Your job')).toBeVisible();
    expect((await steps()).now).toMatch(/^1Picked/);
    expect(screen.getByText('you’ll receive')).toBeVisible();
    expect(screen.getByText('380')).toBeVisible();
    expect(screen.getAllByText('Ana gets a notice when you start.')).toHaveLength(1);
    expect(screen.getByText('Posted by')).toBeVisible();
    expect(screen.getByRole('link', { name: people.ana.display_name })).toHaveAttribute(
      'href',
      `/users/${people.ana.ulid}`,
    );
    expect(screen.getByText(landmark)).toBeVisible();
    expect(screen.getByText('Only you and Ana see this')).toBeVisible();
    const directions = screen.getByRole('link', { name: 'Open in Google Maps' });
    expect(directions).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=9.301870,123.294610',
    );
    expect(screen.getByText('Opens Google Maps with the exact spot.')).toBeVisible();
    expect(directions).toHaveAttribute('rel', 'noopener noreferrer');
    expect(directions).toHaveAttribute('target', '_blank');
  });

  test('once the API stops sending the pin, only the area shows and nothing hints at the spot', async () => {
    const task = workerTask('completed');
    delete task.location;
    given(task);
    await renderRoute(path);
    expect(await screen.findByText('The exact spot is hidden now.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Open in Google Maps' })).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(String(workPin.lat));
    expect(document.body).not.toHaveTextContent(landmark);
  });

  test('proof sent: their report, and nothing to do', async () => {
    given(
      workerTask('proof_submitted', {
        work: {
          note: 'Tapos na po.',
          before_photos: [],
          after_photos: [{ url: 'https://files.example.test/after1.jpg', sort: 1 }],
        },
      }),
    );
    await renderRoute(path);
    expect((await steps()).now).toMatch(/^3Work sent/);
    expect(screen.getByText('“Tapos na po.”')).toBeVisible();
    expect(screen.getByText('Nothing to do. Ana checks your photos.')).toBeVisible();
  });

  test('completed by the poster: what was received and the card to rate Ana', async () => {
    given(workerTask('completed'));
    await renderRoute(path);
    expect(
      await screen.findByText(
        sentence(/^Ana confirmed on 15 Jan, 11:05 AM\. You received 380 pts · ₱380\.$/),
      ),
    ).toBeVisible();
    expect((await steps()).now).toBeNull();
    const card = screen.getByRole('region', { name: 'How was working with Ana?' });
    expect(card).toHaveTextContent(
      /^How was working with Ana\?Rate by 29 Jan, 11:05 AM\. Ana sees your stars only after rating you too, or after 22 Jan, 11:05 AM\./,
    );
    expect(within(card).getByRole('button', { name: 'Rate Ana' })).toBeVisible();
  });

  test('cancelled: no pin, and a way to find another task', async () => {
    given(workerTask('cancelled'));
    await renderRoute(path);
    expect(
      await screen.findByText(
        'The task was cancelled. Ana got the points back. The exact spot is no longer shown.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Progress' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find another task' })).toHaveAttribute('href', '/');
  });

  test('disputed: the worker is told, with the due time, Ana’s side and Give your side', async () => {
    given(workerTask('disputed'));
    await renderRoute(path);
    const note = await screen.findByRole('region', { name: 'Ana reported a problem' });
    expect(note).toHaveTextContent('Your 380 pts are on hold until our team decides.');
    expect(note).toHaveTextContent(/Your side is due 16 Jan, 10:15 AM\d+ h \d+ m left/);
    const theirs = await screen.findByRole('region', { name: 'Ana’s side' });
    expect(theirs).toHaveTextContent(
      'Ana’s sideNot doneKalahati lang ng bakuran ang nalinis. Naiwan pa ang mga dahon sa likod.',
    );
    expect(screen.getByRole('link', { name: 'Give your side' })).toHaveAttribute(
      'href',
      '/disputes/01JC4D1SPVTE00000000000D01/respond',
    );
    expect(screen.getByText('Late answers are still read until the decision.')).toBeVisible();
  });
});

describe('the poster', () => {
  test('assigned: held points, the worker, own pin without directions, and when a no-start cancel opens', async () => {
    given(posterWorkTask('assigned'));
    await renderRoute(path);
    expect(await screen.findByText('Your task')).toBeVisible();
    expect(screen.getByText('held')).toBeVisible();
    expect(screen.getByText('400')).toBeVisible();
    expect(screen.getByText('Your worker')).toBeVisible();
    expect(screen.getByText('Only you and Ben see this')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Open in Google Maps' })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        sentence(
          /^Waiting for Ben to start\. If Ben hasn’t started by 15 Jan, 5:00 PM, you can cancel without them\.$/,
        ),
      ),
    ).toBeVisible();
  });

  test('in progress: when it started, the check-in distance and a far check-in flagged', async () => {
    given(
      posterWorkTask('in_progress', {
        checkin: { start_distance_m: 1450, proof_distance_m: null, flagged: true },
      }),
    );
    await renderRoute(path);
    expect(await screen.findByText(sentence(/^Ben started on 15 Jan, 7:10 AM\.$/))).toBeVisible();
    expect(screen.getByText(/Checked in 1\.4 km from your pin/)).toHaveTextContent(
      'Far from your pin',
    );
  });

  test('a near check-in reads in metres, unflagged', async () => {
    given(
      posterWorkTask('in_progress', {
        checkin: { start_distance_m: 40, proof_distance_m: null, flagged: false },
      }),
    );
    await renderRoute(path);
    expect(await screen.findByText('Checked in 40 m from your pin')).toBeVisible();
  });

  test('proof sent: Ben’s report with photos; an expired photo link reloads the task at most once a minute', async () => {
    const reads = given(
      posterWorkTask('proof_submitted', {
        work: {
          note: 'Dalawang sako ng dahon.',
          before_photos: [],
          after_photos: [
            { url: 'https://files.example.test/after1.jpg', sort: 1 },
            { url: 'https://files.example.test/after2.jpg', sort: 2 },
            { url: 'https://files.example.test/after3.jpg', sort: 3 },
          ],
        },
      }),
    );
    await renderRoute(path);
    expect(await screen.findByText(sentence(/^Ben’s report · 15 Jan, 9:40 AM$/))).toBeVisible();
    expect(screen.getByText('“Dalawang sako ng dahon.”')).toBeVisible();
    const before = reads();
    fireEvent.error(
      screen.getByRole('button', { name: 'Task photo 1 of 3' }).querySelector('img')!,
    );
    await waitFor(() => expect(reads()).toBe(before + 1));
    fireEvent.error(
      screen.getByRole('button', { name: 'Task photo 2 of 3' }).querySelector('img')!,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reads()).toBe(before + 1);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    fireEvent.error(
      screen.getByRole('button', { name: 'Task photo 3 of 3' }).querySelector('img')!,
    );
    await waitFor(() => expect(reads()).toBe(before + 2));
  });

  test('completed automatically says why and what Ben received', async () => {
    given(posterWorkTask('completed', { completed_by: 'system' }));
    await renderRoute(path);
    expect(
      await screen.findByText(
        sentence(
          /^Paid automatically on 15 Jan, 11:05 AM because there was no answer within 24 hours\. Ben received 380 pts\.$/,
        ),
      ),
    ).toBeVisible();
  });

  test('completed: the header says the points were paid, not held', async () => {
    given(posterWorkTask('completed'));
    await renderRoute(path);
    expect(await screen.findByText('paid')).toBeVisible();
    expect(screen.queryByText('held')).toBeNull();
  });

  test('disputed: the poster sees the problem is reported, until when Ben can answer, and nothing to confirm', async () => {
    given(posterWorkTask('disputed'));
    await renderRoute(path);
    const note = await screen.findByRole('region', { name: 'You reported a problem' });
    expect(note).toHaveTextContent(
      'The 400 pts stay held until our team decides. Automatic payment is off.',
    );
    expect(note).toHaveTextContent(/Ben can answer until 16 Jan, 10:15 AM · \d+ h \d+ m left/);
    expect(within(note).getByRole('link', { name: 'See the problem' })).toHaveAttribute(
      'href',
      '/disputes/01JC4D1SPVTE00000000000D01',
    );
    expect(screen.queryByRole('button', { name: /^Confirm and pay/ })).not.toBeInTheDocument();
  });

  test('cancelled: the refund in the poster’s own words', async () => {
    given(
      posterWorkTask('cancelled', {
        cancelled_at: '2027-01-15T09:12:00Z',
        cancel_reason: 'mutual',
      }),
    );
    await renderRoute(path);
    expect(
      await screen.findByText(
        sentence(
          /^Cancelled on 15 Jan, 5:12 PM\. 400 pts · ₱400 are back in your available balance\.$/,
        ),
      ),
    ).toBeVisible();
  });
});
