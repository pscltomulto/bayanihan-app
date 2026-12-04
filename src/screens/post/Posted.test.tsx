import { render, screen, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createQueryClient } from '@/auth/queryClient';
import type { DraftPhoto } from '@/post/draft';
import { apiUrl, cors } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { posterTask, taskErrors } from '@/test/msw/tasks';
import type { PosterTask } from '@/tasks/types';
import '@/i18n';
import { Posted } from './Posted';

const offerInstall = vi.hoisted(() => vi.fn());
vi.mock('@/pwa/useInstall', async (original) => ({
  ...(await original<typeof import('@/pwa/useInstall')>()),
  offerInstall,
}));

const photo = (id: string): DraftPhoto => ({
  id,
  blob: new File([id.repeat(100)], `${id}.jpg`, { type: 'image/jpeg' }),
  name: `${id}.jpg`,
});

function show(task: PosterTask = posterTask, photos: DraftPhoto[] = []) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <Posted task={task} photos={photos} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// The API's side of the photos: what it stored, and what each upload answers.
function photosApi(answer: (n: number) => 'ok' | 'fail' | 'lost' | 'slow' = () => 'ok') {
  const stored: number[] = [];
  let calls = 0;
  server.use(
    http.post(apiUrl('/tasks/:ulid/photos'), async ({ request }) => {
      calls += 1;
      const kind = answer(calls);
      if (kind === 'fail') {
        return HttpResponse.json(taskErrors.serverError, { status: 500, headers: cors(request) });
      }
      if (kind === 'slow') await delay(80);
      stored.push(calls);
      if (kind === 'lost') return HttpResponse.error();
      return HttpResponse.json(
        { data: { url: 'http://localhost:8000/storage/p.jpg', sort: stored.length - 1 } },
        { status: 201, headers: cors(request) },
      );
    }),
    http.get(apiUrl('/tasks/:ulid'), () =>
      HttpResponse.json({
        data: {
          ...posterTask,
          photos: stored.map((_, sort) => ({ url: 'http://localhost:8000/storage/p.jpg', sort })),
        },
      }),
    ),
  );
  return { stored, calls: () => calls };
}

beforeEach(() => {
  localStorage.clear();
  offerInstall.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('After posting', () => {
  test('the task is live and its photos go up one by one', async () => {
    const api = photosApi((n) => (n === 1 ? 'slow' : 'ok'));
    show(posterTask, [photo('a'), photo('b')]);
    expect(screen.getByRole('heading', { name: 'Your task is live' })).toHaveFocus();
    expect(screen.getByText('Clean the roof gutter before the rains')).toBeVisible();
    expect(screen.getByText(/held until the job is done/)).toHaveTextContent(
      '400 pts · ₱400 held until the job is done',
    );
    const list = screen.getByRole('list', { name: 'Photos' });
    expect(within(list).getAllByRole('listitem')[1]).toHaveTextContent('Waiting');
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Photo 1Added', 'Photo 2Added']);
    expect(api.stored).toEqual([1, 2]);
    expect(screen.getByRole('link', { name: 'See my task' })).toHaveAttribute(
      'href',
      `/tasks/${posterTask.ulid}`,
    );
    expect(screen.getByRole('link', { name: 'Back to Browse' })).toHaveAttribute('href', '/');
  });

  test('a photo that fails can be retried and is added once', async () => {
    const api = photosApi((n) => (n === 2 ? 'fail' : 'ok'));
    show(posterTask, [photo('a'), photo('b')]);
    expect(await screen.findByText('Photo 2 didn’t upload')).toBeVisible();
    expect(screen.getByText('Your task is live without it.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Retry photo 2' }));
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(api.stored).toHaveLength(2);
  });

  test('an upload whose answer was lost is not sent twice', async () => {
    const api = photosApi((n) => (n === 2 ? 'lost' : 'ok'));
    show(posterTask, [photo('a'), photo('b')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Retry photo 2' }));
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(api.calls()).toBe(2);
    expect(api.stored).toHaveLength(2);
  });

  test('a task held for review says so', () => {
    show({ ...posterTask, moderation: 'held' });
    expect(screen.getByRole('heading', { name: 'Posted · we’re checking it' })).toBeVisible();
    expect(screen.getByText(/needs a quick look by our team/)).toBeVisible();
    expect(screen.getByText(/^400/).closest('p')).toHaveTextContent('400 pts · ₱400 held');
    expect(screen.queryByRole('list', { name: 'Photos' })).toBeNull();
  });

  test('the install sheet is offered after the first post only', () => {
    show();
    expect(offerInstall).toHaveBeenCalledOnce();
    offerInstall.mockClear();
    show();
    expect(offerInstall).not.toHaveBeenCalled();
  });
});
