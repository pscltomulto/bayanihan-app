import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createQueryClient } from '@/auth/queryClient';
import { emptyDraft, type Draft } from '@/post/draft';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { quoteExample } from '@/test/msw/tasks';
import '@/i18n';
import { StepWhen, type WhenErrors } from './StepWhen';

// Wed 25 Nov 2026, 9:41 AM in Dumaguete.
const now = new Date('2026-11-25T01:41:00Z');

function Harness({
  start,
  tier = 1,
  errors,
  onNext,
  seen,
}: {
  start?: Partial<Draft>;
  tier?: 0 | 1 | 2;
  errors?: WhenErrors;
  onNext?: () => void;
  seen?: (draft: Draft) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ ...emptyDraft('me'), step: 3, ...start });
  seen?.(draft);
  return (
    <StepWhen
      draft={draft}
      tier={tier}
      errors={errors}
      onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
      onNext={onNext ?? (() => undefined)}
    />
  );
}

function show(props: Parameters<typeof Harness>[0] = {}) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <Harness {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function quotes(answer?: (points: number) => Response) {
  const asked: number[] = [];
  server.use(
    http.get(apiUrl('/tasks/quote'), ({ request }) => {
      const points = Number(new URL(request.url).searchParams.get('points'));
      asked.push(points);
      return answer?.(points) ?? HttpResponse.json({ data: { ...quoteExample, points } });
    }),
  );
  return asked;
}

const ready = { deadline: '2026-11-26T17:00', points: 400 };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Step 3 · When and points', () => {
  test('the fee box shows only what the quote returned', async () => {
    const asked = quotes();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    show({ start: ready });
    expect(
      await screen.findByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent === '50 to 1,000 pts for your account · 1,250 pts available',
      ),
    ).toBeVisible();
    const box = screen.getByRole('list', { name: 'What the offer pays' });
    expect(box).toHaveTextContent('Points held now400 pts · ₱400');
    expect(box).toHaveTextContent('Fee when done (5%, min ₱10)20 pts');
    expect(box).toHaveTextContent('Your neighbor receives380 pts · ₱380');
    expect(asked).toEqual([400]);
    expect(screen.getByText(/If you haven’t picked anyone by then/)).toHaveTextContent(
      'Done by Thu, 26 Nov, 5:00 PM. If you haven’t picked anyone by then, your points come back.',
    );
  });

  test('typing asks for one quote after it stops', async () => {
    const asked = quotes();
    show({ start: { deadline: ready.deadline } });
    const offer = screen.getByRole('textbox', { name: 'Your offer' });
    await userEvent.type(offer, '450');
    expect(await screen.findByText(/^Points held now/)).toBeInTheDocument();
    await waitFor(() => expect(asked).toEqual([450]));
    expect(screen.getByText('pts · ₱450')).toBeVisible();
  });

  test('while the fee loads, the box is busy and shows no amounts', async () => {
    let answer: (() => void) | undefined;
    quotes(
      (points) =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(HttpResponse.json({ data: { ...quoteExample, points } }));
        }) as unknown as Response,
    );
    show({ start: ready });
    const box = screen.getByRole('list', { name: 'What the offer pays' });
    expect(box).toHaveAttribute('aria-busy', 'true');
    expect(box).not.toHaveTextContent('pts');
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    await waitFor(() => expect(box).not.toHaveAttribute('aria-busy'));
    expect(box).toHaveTextContent('Points held now400 pts · ₱400');
  });

  test('the pickers allow 1 hour to 30 days from now', () => {
    quotes();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    show();
    const date = screen.getByLabelText('Date');
    expect(date).toHaveAttribute('min', '2026-11-25');
    expect(date).toHaveAttribute('max', '2026-12-25');
    expect(
      screen.getByText('Between 1 hour and 30 days from now (latest Fri, 25 Dec, 9:41 AM).'),
    ).toBeVisible();
  });

  test('less than 1 hour away is refused before Review', async () => {
    quotes();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const onNext = vi.fn();
    show({ start: { ...ready, deadline: '2026-11-25T10:15' }, onNext });
    await screen.findByText(/^Points held now/);
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByText('Pick a time at least 1 hour from now.')).toBeVisible();
    expect(screen.getByLabelText('Time')).toHaveFocus();
    expect(onNext).not.toHaveBeenCalled();
  });

  test('a blank deadline is asked for', async () => {
    quotes();
    show({ start: { points: 400 } });
    await screen.findByText(/^Points held now/);
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByText('Pick a date and time.')).toBeVisible();
    expect(screen.getByLabelText('Date')).toHaveFocus();
  });

  test('under the lowest offer asks for no quote', async () => {
    const asked = quotes();
    show({ start: { ...ready, points: 30 } });
    expect(screen.getByText('The lowest offer is 50 pts.')).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(asked).toEqual([]);
    expect(screen.queryByText(/^Points held now/)).toBeNull();
  });

  test('over the tier limit says the limit from the quote and how to raise it', async () => {
    quotes();
    show({ start: { ...ready, points: 1200 } });
    expect(
      await screen.findByText('Your account can offer up to 1,000 pts per task.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Verify your ID' })).toHaveAttribute('href', '/verify');
    expect(screen.queryByText(/^Points held now/)).toBeNull();
  });

  test('not enough points shows the shortfall and where to add it', async () => {
    quotes((points) => HttpResponse.json({ data: { ...quoteExample, points, available: 250 } }));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const onNext = vi.fn();
    show({ start: ready, onNext });
    expect(await screen.findByText('You need 150 more pts.')).toBeVisible();
    expect(screen.getByText(/You have 250 pts available\./)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add 150 pts' })).toHaveAttribute(
      'href',
      '/wallet?add=150',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(onNext).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Your offer' })).toHaveFocus();
  });

  test('too many fee checks counts down, then asks again', async () => {
    let refuse = true;
    const asked = quotes((points) =>
      refuse
        ? HttpResponse.json(
            {
              message: 'Too many requests.',
              code: 'TOO_MANY_REQUESTS',
              errors: { retry_after: 2 },
            },
            { status: 429 },
          )
        : HttpResponse.json({ data: { ...quoteExample, points } }),
    );
    show({ start: ready });
    expect(
      await screen.findByText('Too many fee checks in a minute. The fee updates in 0:02.'),
    ).toBeVisible();
    refuse = false;
    expect(await screen.findByText(/^Points held now/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(asked).toEqual([400, 400]);
  });

  test('offline, no quote is asked and the fee waits', async () => {
    const asked = quotes();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const onNext = vi.fn();
    show({ start: ready, onNext });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(asked).toEqual([]);
    expect(screen.getByText('The fee shows when you’re back online.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(onNext).not.toHaveBeenCalled();
  });

  test('photo proof is on by default and can be turned off', async () => {
    quotes();
    let last: Draft | undefined;
    show({ start: ready, seen: (draft) => (last = draft) });
    const proof = screen.getByRole('switch', { name: 'Ask for photos when it’s done' });
    expect(proof).toBeChecked();
    await userEvent.click(proof);
    expect(proof).not.toBeChecked();
    expect(last?.proof).toBe(false);
  });

  test('a complete step goes to Review', async () => {
    quotes();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const onNext = vi.fn();
    show({ start: ready, onNext });
    await screen.findByText(/^Points held now/);
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(onNext).toHaveBeenCalledOnce();
  });

  test('Review tapped before the fee arrives goes on once it does', async () => {
    quotes();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const onNext = vi.fn();
    show({ start: { deadline: ready.deadline }, onNext });
    await userEvent.type(screen.getByRole('textbox', { name: 'Your offer' }), '400');
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(onNext).not.toHaveBeenCalled();
    await waitFor(() => expect(onNext).toHaveBeenCalledOnce());
  });

  test('a refusal from posting marks the field it belongs to', () => {
    quotes();
    show({ start: ready, errors: { points: 'min', deadline: 'range' } });
    expect(screen.getByText('The lowest offer is 50 pts.')).toBeVisible();
    expect(screen.getByText('Pick a time between 1 hour and 30 days from now.')).toBeVisible();
  });

  test('changing the date keeps the time', () => {
    quotes();
    let last: Draft | undefined;
    show({ start: ready, seen: (draft) => (last = draft) });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-27' } });
    expect(last?.deadline).toBe('2026-11-27T17:00');
  });
});

describe('the app never works out the fee itself', () => {
  test('no fee arithmetic in the post form', () => {
    const sources = import.meta.glob(
      ['/src/post/**/*.{ts,tsx}', '/src/screens/post/**/*.{ts,tsx}'],
      {
        query: '?raw',
        import: 'default',
        eager: true,
      },
    );
    const code = Object.entries(sources).filter(([path]) => !/\.test\.tsx?$/.test(path));
    expect(code.length).toBeGreaterThan(5);
    for (const [path, text] of code) {
      expect(`${path}: ${String(text)}`).not.toMatch(/\*\s*5\s*\/\s*100|0\.05|intdiv/);
    }
  });
});
