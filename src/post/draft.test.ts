import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  clearDrafts,
  discardDraft,
  emptyDraft,
  hasContent,
  loadDraft,
  memoryStore,
  saveDraft,
  setDraftStore,
} from './draft';

beforeEach(() => setDraftStore(memoryStore()));

describe('drafts', () => {
  test('a draft is saved with its photos and resumed', async () => {
    const photo = new Blob(['x'], { type: 'image/jpeg' });
    await saveDraft({
      ...emptyDraft('ana'),
      title: 'Clean the roof gutter',
      photos: [{ id: 'p1', blob: photo, name: 'gutter.jpg' }],
      step: 3,
    });
    const back = await loadDraft('ana');
    expect(back).toMatchObject({ title: 'Clean the roof gutter', step: 3 });
    expect(back!.photos[0]!.blob).toBe(photo);
  });

  test('each account has its own draft', async () => {
    await saveDraft({ ...emptyDraft('ana'), title: 'Ana’s task' });
    expect(await loadDraft('ben')).toBeUndefined();
  });

  test('discard removes only that account’s draft; sign-out clears them all', async () => {
    await saveDraft({ ...emptyDraft('ana'), title: 'One' });
    await saveDraft({ ...emptyDraft('ben'), title: 'Two' });
    await discardDraft('ana');
    expect(await loadDraft('ana')).toBeUndefined();
    expect(await loadDraft('ben')).toBeDefined();
    await clearDrafts();
    expect(await loadDraft('ben')).toBeUndefined();
  });

  test('a draft left for more than 30 days is dropped, a younger one is kept', async () => {
    const day = 24 * 60 * 60 * 1000;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
      await saveDraft({ ...emptyDraft('ana'), title: 'Old' });
      await saveDraft({ ...emptyDraft('ben'), title: 'Young' });
      vi.setSystemTime(new Date(Date.now() + 29 * day));
      expect(await loadDraft('ben')).toMatchObject({ title: 'Young' });
      vi.setSystemTime(new Date(Date.now() + 2 * day));
      expect(await loadDraft('ana')).toBeUndefined();
      vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
      expect(await loadDraft('ana')).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  test('an untouched form is not worth resuming', () => {
    expect(hasContent(emptyDraft('ana'))).toBe(false);
    expect(hasContent({ ...emptyDraft('ana'), title: 'x' })).toBe(true);
  });
});

// A stand-in for IndexedDB that misbehaves in the ways phones do: blocked, throwing or aborting.
function brokenIndexedDb(fault: 'blocked' | 'throws' | 'aborts') {
  return {
    open() {
      const open: Record<string, unknown> = {};
      queueMicrotask(() => {
        if (fault === 'blocked') {
          (open.onblocked as (() => void) | undefined)?.();
          return;
        }
        open.result = {
          close() {},
          transaction() {
            if (fault === 'throws')
              throw new DOMException('The database is closing.', 'InvalidStateError');
            const tx: Record<string, unknown> = {
              error: null,
              objectStore: () => ({
                get: () => ({}),
                put: () => ({}),
                delete: () => ({}),
                clear: () => ({}),
              }),
            };
            queueMicrotask(() => (tx.onabort as (() => void) | undefined)?.());
            return tx;
          },
        };
        (open.onsuccess as (() => void) | undefined)?.();
      });
      return open;
    },
  };
}

describe('a phone whose IndexedDB misbehaves', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  test.each(['blocked', 'throws', 'aborts'] as const)(
    'drafts still save and load for this visit when IndexedDB %s',
    async (fault) => {
      vi.stubGlobal('indexedDB', brokenIndexedDb(fault));
      vi.resetModules();
      const drafts = await import('./draft');
      await drafts.saveDraft({ ...drafts.emptyDraft('ana'), title: 'Kept for this visit' });
      expect(await drafts.loadDraft('ana')).toMatchObject({ title: 'Kept for this visit' });
      expect(drafts.draftsPersist()).toBe(false);
    },
    2_000,
  );
});
