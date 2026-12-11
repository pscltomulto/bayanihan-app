import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createQueryClient } from '@/auth/queryClient';
import { signOut } from '@/auth/signOut';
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
type Answer = 'ok' | 'fail' | 'refused' | 'lost' | 'dropped' | 'slow';

function photosApi(answer: (n: number) => Answer = () => 'ok', existing = 0) {
  const stored: number[] = [];
  // Which photo each stored upload held (its first letter), and the file name it came with.
  const held: string[] = [];
  const names: string[] = [];
  let calls = 0;
  server.use(
    http.post(apiUrl('/tasks/:ulid/photos'), async ({ request }) => {
      calls += 1;
      const kind = answer(calls);
      const file = (await request.formData()).get('photo') as File;
      names.push(file.name);
      if (kind === 'fail') {
        return HttpResponse.json(taskErrors.serverError, { status: 500, headers: cors(request) });
      }
      if (kind === 'refused') {
        return HttpResponse.json(
          { message: 'The photo is too large.', code: 'VALIDATION_FAILED', errors: {} },
          { status: 422, headers: cors(request) },
        );
      }
      if (kind === 'dropped') return HttpResponse.error();
      if (kind === 'slow') await delay(80);
      stored.push(calls);
      held.push((await file.text())[0]!);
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
          photos: [...Array(existing).keys(), ...stored].map((_, sort) => ({
            url: 'http://localhost:8000/storage/p.jpg',
            sort,
          })),
        },
      }),
    ),
  );
  return { stored, held, names, calls: () => calls };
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

  test('a refused photo is sent again, and only the photo whose answer was lost is credited', async () => {
    const api = photosApi((n) => (n === 2 ? 'refused' : n === 3 ? 'lost' : 'ok'));
    show(posterTask, [photo('a'), photo('b'), photo('c')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Retry photo 2' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Retry photo 3' }));
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect([...api.held].sort()).toEqual(['a', 'b', 'c']);
    expect(api.calls()).toBe(4);
  });

  test('a surplus that cannot be told apart is absorbed once, so a photo that never landed is sent, not credited', async () => {
    // A lands; B's answer is lost though B landed; C's answer is lost and C never landed.
    const api = photosApi((n) => (n === 2 ? 'lost' : n === 3 ? 'dropped' : 'ok'));
    show(posterTask, [photo('a'), photo('b'), photo('c')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Retry photo 2' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Retry photo 3' }));
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(api.held).toContain('c');
    expect([...api.held].sort()).toEqual(['a', 'b', 'b', 'c']);
  });

  test('photos the task already had are not taken for a lost answer', async () => {
    // A replayed post already holds photo 1; photo 2's upload is dropped before it lands.
    const api = photosApi((n) => (n === 1 ? 'dropped' : 'ok'), 1);
    show({ ...posterTask, photos: [{ url: 'http://localhost:8000/storage/p.jpg', sort: 0 }] }, [
      photo('a'),
      photo('b'),
    ]);
    await userEvent.click(await screen.findByRole('button', { name: 'Retry photo 2' }));
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(api.held).toEqual(['b']);
  });

  test('a post replayed with its photos already up sends none of them again', async () => {
    const api = photosApi();
    const stored = [0, 1].map((sort) => ({ url: 'http://localhost:8000/storage/p.jpg', sort }));
    show({ ...posterTask, photos: stored }, [photo('a'), photo('b')]);
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Photos' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Photo 1Added', 'Photo 2Added']);
    expect(api.calls()).toBe(0);
  });

  test('a batch whose photos are all added is not sent again when the screen opens again', async () => {
    const api = photosApi();
    show(posterTask, [photo('a'), photo('b')]);
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    cleanup();
    show(posterTask, [photo('a'), photo('b')]);
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.calls()).toBe(2);
  });

  test('photos go up as photo.jpg, never under the name they had on the phone', async () => {
    const api = photosApi();
    show(posterTask, [
      { ...photo('a'), name: 'IMG_20250114_Juan_dela_Cruz.jpg' },
      { ...photo('b'), name: 'Screenshot 2025-01-14 at 09.12.jpg' },
    ]);
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    expect(api.names).toEqual(['photo.jpg', 'photo.jpg']);
  });

  test('leaving the page while photos go up asks first, and stops asking once they are done', async () => {
    photosApi((n) => (n === 1 ? 'slow' : 'ok'));
    show(posterTask, [photo('a')]);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    expect(await screen.findByText('Photos sent.')).toBeInTheDocument();
    const later = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(later);
    expect(later.defaultPrevented).toBe(false);
  });

  test('signing out while photos go up stops them, and leaving no longer asks', async () => {
    const api = photosApi(() => 'slow');
    show(posterTask, [photo('a'), photo('b'), photo('c')]);
    await waitFor(() => expect(api.calls()).toBe(1));
    await act(() => signOut(createQueryClient()));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(api.calls()).toBe(1);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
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
