import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import type { PosterTask } from '@/tasks/types';
import { discardDraft, releaseKey, saveDraft, type Draft, type DraftPhoto } from './draft';
import { taskBody, timing } from './posting';
import { startUploads } from './uploads';

export type Outcome = { key: string } & (
  | { kind: 'posted'; task: PosterTask; photos: DraftPhoto[] }
  | { kind: 'refused'; error: ApiError }
  | { kind: 'unconfirmed' }
);

// A post outlives the screen that sent it: the answer is recorded even after the poster leaves the form.
const running = new Map<string, Promise<Outcome>>();
const posted = new Map<string, { task: PosterTask; photos: DraftPhoto[]; at: number }>();
// Long after, the form opens fresh: the task is on My tasks by then.
const postedFor = 10 * 60_000;
let session = 0;
// The account signed in now; an answer for any other account is not written to this phone.
let owner: string | null = null;

export function postingAs(user: string | null) {
  owner = user;
}

export function postingFor(user: string) {
  return running.get(user);
}

// A post that went through while its form was closed, shown the next time the form opens.
// Read during render; removed only once that screen is shown, since React may throw a render away.
export function peekPosted(user: string) {
  const found = posted.get(user);
  if (!found || Date.now() - found.at > postedFor) return undefined;
  return { task: found.task, photos: found.photos };
}

export function takePosted(user: string) {
  const found = peekPosted(user);
  posted.delete(user);
  return found;
}

export function forgetPosting() {
  session += 1;
  owner = null;
  running.clear();
  posted.clear();
}

async function record(draft: Draft, key: string, outcome: Outcome) {
  if (owner !== draft.user) return;
  try {
    if (outcome.kind !== 'unconfirmed') releaseKey(draft.user);
    if (outcome.kind === 'posted') {
      posted.set(draft.user, { task: outcome.task, photos: outcome.photos, at: Date.now() });
      startUploads(outcome.task, outcome.photos);
      await discardDraft(draft.user);
    } else if (outcome.kind === 'unconfirmed') {
      await saveDraft({ ...draft, key, attempt: 'unconfirmed' });
    } else {
      const conflict = outcome.error.code === 'IDEMPOTENCY_CONFLICT';
      await saveDraft({ ...draft, key: conflict ? null : key, attempt: 'answered' });
    }
  } catch {
    // The phone refused the write; the screen, if open, still has the answer.
  }
}

export function sendTask(draft: Draft, key: string): Promise<Outcome> {
  const existing = running.get(draft.user);
  if (existing) return existing;
  const started = session;
  const work = (async (): Promise<Outcome> => {
    const controller = new AbortController();
    const giveUp = setTimeout(() => controller.abort(), timing.giveUp);
    let outcome: Outcome;
    try {
      const task = await api<{ data: PosterTask }>('/tasks', {
        method: 'POST',
        body: taskBody(draft),
        idempotencyKey: key,
        signal: controller.signal,
      });
      outcome = { key, kind: 'posted', task: task.data, photos: draft.photos };
    } catch (error) {
      // Only a 4xx is a definite answer; after a 5xx or a lost answer the task may have been saved.
      outcome =
        error instanceof ApiError && error.kind === 'http'
          ? { key, kind: 'refused', error }
          : { key, kind: 'unconfirmed' };
    } finally {
      clearTimeout(giveUp);
    }
    // A stuck save must not keep the answer from the screen; the held key covers a reopen.
    if (started === session) {
      await Promise.race([
        record(draft, key, outcome),
        new Promise((resolve) => setTimeout(resolve, timing.flush)),
      ]);
    }
    return outcome;
  })();
  running.set(draft.user, work);
  void work.finally(() => {
    if (running.get(draft.user) === work) running.delete(draft.user);
  });
  return work;
}
