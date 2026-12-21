import { describe, expect, test } from 'vitest';
import { noticeKinds } from '@/notifications/types';
import { apiUrl } from './handlers';
import { benNotices, notice, noticeHandlers } from './me';
import { server } from './server';

async function json(path: string, init?: RequestInit) {
  const response = await fetch(apiUrl(path), { credentials: 'include', ...init });
  return (await response.json()) as {
    data: { id: string; read_at: string | null }[] & { unread_count?: number };
    meta: { next_cursor: string | null; unread_count: number };
  };
}

describe('the U8 stand-in', () => {
  test('has a notice with a title and body for each of the 27 kinds', () => {
    expect(noticeKinds).toHaveLength(27);
    for (const kind of noticeKinds) {
      const item = notice(kind);
      expect(item.title, kind).toBeTruthy();
      expect(item.body, kind).toBeTruthy();
    }
    expect(new Set(noticeKinds.map((kind) => notice(kind).id)).size).toBe(27);
  });

  test('pages notices by cursor, filters unread, and reading one drops the count', async () => {
    const { handlers } = noticeHandlers(benNotices, { perPage: 2 });
    server.use(...handlers);
    const first = await json('/me/notifications');
    expect(first.data.map((item) => item.id)).toEqual([benNotices[0]!.id, benNotices[1]!.id]);
    expect(first.meta.unread_count).toBe(2);
    const second = await json(`/me/notifications?cursor=${first.meta.next_cursor}`);
    expect(second.data).toHaveLength(2);
    const unread = await json('/me/notifications?unread=1&per_page=20');
    expect(unread.data).toHaveLength(2);

    const read = await fetch(apiUrl('/me/notifications/read'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [benNotices[0]!.id] }),
    });
    expect(await read.json()).toEqual({ data: { unread_count: 1 } });
    const all = await fetch(apiUrl('/me/notifications/read'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(await all.json()).toEqual({ data: { unread_count: 0 } });
  });

  test('answers the bell with an empty list by default', async () => {
    const page = await json('/me/notifications?per_page=1');
    expect(page.data).toEqual([]);
    expect(page.meta.unread_count).toBe(0);
  });
});
