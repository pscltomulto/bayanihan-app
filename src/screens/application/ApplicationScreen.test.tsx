import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { errors } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import {
  benApplicationUlid,
  myApplication,
  openPublicTask,
  questions,
  workUlid,
} from '@/test/msw/work';
import { renderRoute } from '@/test/renderRoute';
import type { MyApplication } from '@/tasks/types';

const path = `/applications/${benApplicationUlid}`;

function mine(extra: Partial<MyApplication> = {}) {
  server.use(
    http.get(apiUrl(`/applications/${benApplicationUlid}`), () =>
      HttpResponse.json({ data: myApplication(extra) }),
    ),
    http.get(apiUrl(`/tasks/${workUlid}`), () =>
      HttpResponse.json({ data: openPublicTask({ applicant_count: 6 }) }),
    ),
  );
}

function asked(answer: () => Response) {
  server.use(http.post(apiUrl(`/applications/${benApplicationUlid}/messages`), answer));
}

const refused = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  HttpResponse.json({ message: code, code, errors: extra }, { status });

afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
});

describe('waiting', () => {
  test('shows the task, what was sent, the questions and how many are left', async () => {
    mine({ note: 'Malapit lang ako.' });
    await renderRoute(path);
    expect(await screen.findByText('6 applied')).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(screen.getByText('“Malapit lang ako.”')).toBeInTheDocument();
    expect(screen.getByText(questions[0]!.body)).toBeInTheDocument();
    expect(screen.getByText('You have 2 of 3 questions left. Ana has 2.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: openPublicTask().title })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}`,
    );
  });

  test('offline, the copy from this visit stays and withdrawing and questions wait', async () => {
    mine();
    await renderRoute(path);
    await screen.findByText('6 applied');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await screen.findByText(
        /^Saved at \d{1,2}:\d\d [AP]M\. Withdrawing and questions need a connection\.$/,
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Withdraw application' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send question' })).toBeDisabled();
  });

  test('a question is sent and joins the thread with the new count', async () => {
    mine();
    asked(() =>
      HttpResponse.json(
        {
          data: { from: 'worker', body: 'Pwede po 7am?', created_at: '2027-01-13T06:10:00Z' },
          meta: { poster_questions: 1, worker_questions: 2, max_questions: 3 },
        },
        { status: 201 },
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.type(await screen.findByLabelText('Your question'), 'Pwede po 7am?');
    await user.click(screen.getByRole('button', { name: 'Send question' }));
    expect(await screen.findByText('Pwede po 7am?')).toBeInTheDocument();
    expect(screen.getByText('You have 1 of 3 questions left. Ana has 2.')).toBeInTheDocument();
    expect(screen.getByLabelText('Your question')).toHaveValue('');
  });

  test('a 429 on a question counts down from Retry-After', async () => {
    mine();
    const user = userEvent.setup();
    await renderRoute(path);
    const box = await screen.findByLabelText('Your question');

    asked(() =>
      HttpResponse.json(
        { ...errors.tooMany, errors: { retry_after: 250 } },
        { status: 429, headers: { 'Retry-After': '250' } },
      ),
    );
    await user.type(box, 'Isa pa');
    await user.click(screen.getByRole('button', { name: 'Send question' }));
    await waitFor(() =>
      expect(document.querySelector('[data-countdown]')).toHaveTextContent(
        /Too many messages\. Try again in 4:1\d\./,
      ),
    );
  });

  test('CONTENT_BLOCKED marks the question without naming the word', async () => {
    mine();
    asked(() => refused(422, 'CONTENT_BLOCKED', { fields: ['body'] }));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.type(await screen.findByLabelText('Your question'), 'x');
    await user.click(screen.getByRole('button', { name: 'Send question' }));
    expect(
      await screen.findByText('Please reword this; it has words we don’t allow.'),
    ).toBeInTheDocument();
  });

  test('LIMIT_REACHED re-reads the counts and closes the box', async () => {
    mine();
    asked(() => refused(409, 'LIMIT_REACHED', { limit: 'max_questions', max: 3 }));
    const user = userEvent.setup();
    await renderRoute(path);
    await user.type(await screen.findByLabelText('Your question'), 'x');
    server.use(
      http.get(apiUrl(`/applications/${benApplicationUlid}/messages`), () =>
        HttpResponse.json({
          data: questions,
          meta: { poster_questions: 1, worker_questions: 3, max_questions: 3 },
        }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Send question' }));
    expect(await screen.findByText('You’ve asked 3 questions')).toBeInTheDocument();
  });

  test('Withdraw asks first, then the API’s 204 shows the toast', async () => {
    mine();
    let deleted = 0;
    server.use(
      http.delete(apiUrl(`/applications/${benApplicationUlid}`), () => {
        deleted += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Withdraw application' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Withdraw your application?' });
    expect(dialog).toHaveTextContent(
      'Ana won’t see it anymore, and you can’t apply to this task again.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    expect(await screen.findByText('Application withdrawn.')).toBeInTheDocument();
    expect(deleted).toBe(1);
  });

  test('a withdraw that meets a pick opens the task instead', async () => {
    mine();
    server.use(
      http.delete(apiUrl(`/applications/${benApplicationUlid}`), () =>
        refused(409, 'APPLICATION_NOT_PENDING', { status: 'accepted' }),
      ),
    );
    const user = userEvent.setup();
    const { router } = await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Withdraw application' }));
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/tasks/${workUlid}`));
    expect(await screen.findByText('You were just picked! Opening the task…')).toBeInTheDocument();
  });
});

describe('after the pick', () => {
  test('picked: questions close, the task opens, and Drop out names the standing cost', async () => {
    mine({ status: 'accepted' });
    let sent: unknown = null;
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/withdraw`), async ({ request }) => {
        sent = await request.json();
        mine({ status: 'released' });
        return HttpResponse.json({ data: myApplication({ status: 'released' }) });
      }),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    expect(await screen.findByText('You’re picked')).toBeInTheDocument();
    expect(screen.getByText('Questions are closed now. Use the task chat.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your question')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the task and chat' })).toHaveAttribute(
      'href',
      `/tasks/${workUlid}`,
    );
    await user.click(screen.getByRole('button', { name: 'Drop out of this task' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Drop out of this task?' });
    expect(dialog).toHaveTextContent('Your standing goes down by 10 (only you see it).');
    await user.type(within(dialog).getByLabelText(/Why\?/), 'Nagkasakit po');
    await user.click(within(dialog).getByRole('button', { name: 'Drop out' }));
    expect(
      await screen.findByText('You dropped out. Ana can pick someone else.'),
    ).toBeInTheDocument();
    expect(sent).toEqual({ reason: 'Nagkasakit po' });
    expect(await screen.findByText('Dropped out')).toBeInTheDocument();
  });

  test('a drop-out after the start meets the API’s 409 and says why', async () => {
    mine({ status: 'accepted' });
    server.use(
      http.post(apiUrl(`/tasks/${workUlid}/withdraw`), () =>
        refused(409, 'INVALID_TRANSITION', { status: 'in_progress' }),
      ),
    );
    const user = userEvent.setup();
    await renderRoute(path);
    await user.click(await screen.findByRole('button', { name: 'Drop out of this task' }));
    await user.click(screen.getByRole('button', { name: 'Drop out' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'You’ve already started' }),
    ).toHaveTextContent('Ask Ana to cancel together from the task instead.');
  });

  test.each([
    ['not_selected', 'Not picked', 'Someone else was picked'],
    ['expired', 'Closed', 'The task closed. Your points weren’t involved.'],
    ['withdrawn', 'Withdrawn', 'You can’t reapply'],
    ['released', 'Dropped out', 'You gave the task back'],
  ] as const)('%s reads “%s”, with no actions', async (status, word, note) => {
    mine({ status });
    await renderRoute(path);
    expect(await screen.findByText(word)).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Withdraw|Drop out/ })).not.toBeInTheDocument();
  });

  test('a removed application is a 404 with a way back', async () => {
    server.use(
      http.get(apiUrl(`/applications/${benApplicationUlid}`), () => refused(404, 'NOT_FOUND')),
    );
    await renderRoute(path);
    expect(
      await screen.findByRole('heading', { name: 'This application is gone' }),
    ).toBeInTheDocument();
  });
});
