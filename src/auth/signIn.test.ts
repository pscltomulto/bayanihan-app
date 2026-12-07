import { beforeEach, expect, test } from 'vitest';
import { emptyDraft, loadDraft, memoryStore, saveDraft, setDraftStore } from '@/post/draft';
import { csrfToken, meExample } from '@/test/msw/fixtures';
import { createQueryClient } from './queryClient';
import { completeSignIn } from './signIn';

beforeEach(() => setDraftStore(memoryStore()));

test('signing in drops drafts left on the phone by other accounts and keeps your own', async () => {
  await saveDraft({ ...emptyDraft('01JOTHERUSER0000000000000A'), title: 'Someone else’s task' });
  await saveDraft({ ...emptyDraft(meExample.ulid), title: 'My own task' });
  await completeSignIn(createQueryClient(), '9175550123', {
    is_new: false,
    csrf_token: csrfToken,
    user: meExample,
  });
  expect(await loadDraft('01JOTHERUSER0000000000000A')).toBeUndefined();
  expect(await loadDraft(meExample.ulid)).toMatchObject({ title: 'My own task' });
});
