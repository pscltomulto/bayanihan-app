import { beforeEach, describe, expect, test } from 'vitest';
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

  test('an untouched form is not worth resuming', () => {
    expect(hasContent(emptyDraft('ana'))).toBe(false);
    expect(hasContent({ ...emptyDraft('ana'), title: 'x' })).toBe(true);
  });
});
