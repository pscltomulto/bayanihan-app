import { useSyncExternalStore } from 'react';
import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import { upload } from '@/api/upload';
import type { PosterTask } from '@/tasks/types';
import type { DraftPhoto } from './draft';

export type UploadItem = { state: 'waiting' | 'sending' | 'added' | 'failed'; progress: number };
export type Uploads = { items: UploadItem[]; busy: boolean };

type Batch = {
  task: string;
  photos: DraftPhoto[];
  view: Uploads;
  // How many photos the API is known to hold, to tell a lost answer from a failed upload.
  stored: number;
  // Photos whose upload may have been stored: the answer was lost or was a server error.
  doubt: Set<number>;
  // Aborted on sign-out, so another account never sends this one's photos.
  stop: AbortController;
};

// Photos go up from here, not from the screen, so leaving the screen does not stop them.
const batches = new Map<string, Batch>();
// A batch with every photo added keeps only its result, so the photos themselves can go.
const finished = new Map<string, Uploads>();
const listeners = new Set<() => void>();
const empty: Uploads = { items: [], busy: false };

// Closing the tab would drop photos that are not up yet; moving around the app does not.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (event) => {
    if ([...batches.values()].some((batch) => batch.view.busy)) event.preventDefault();
  });
}

function notify() {
  for (const listener of listeners) listener();
}

function set(batch: Batch, change: Partial<Uploads> & { index?: number; item?: UploadItem }) {
  const items =
    change.index === undefined
      ? batch.view.items
      : batch.view.items.map((old, n) => (n === change.index ? change.item! : old));
  batch.view = { items, busy: change.busy ?? batch.view.busy };
  notify();
}

function added(batch: Batch, index: number) {
  batch.doubt.delete(index);
  set(batch, { index, item: { state: 'added', progress: 1 } });
}

const gone = (batch: Batch) => batch.stop.signal.aborted;

function idle(batch: Batch) {
  set(batch, { busy: false });
  if (gone(batch) || !batch.view.items.every((item) => item.state === 'added')) return;
  batches.delete(batch.task);
  finished.set(batch.task, batch.view);
}

async function send(batch: Batch, index: number) {
  if (gone(batch)) return;
  const photo = batch.photos[index]!;
  set(batch, { index, item: { state: 'sending', progress: 0 } });
  const form = new FormData();
  // The name on the phone can carry a person's name or a date; the API needs neither.
  form.append('photo', new File([photo.blob], 'photo.jpg', { type: photo.blob.type }));
  try {
    await upload(`/tasks/${encodeURIComponent(batch.task)}/photos`, form, {
      onProgress: (fraction) =>
        set(batch, { index, item: { state: 'sending', progress: fraction } }),
      signal: batch.stop.signal,
    });
    batch.stored += 1;
    added(batch, index);
  } catch (error) {
    if (gone(batch)) return;
    if (error instanceof ApiError && error.kind === 'http') batch.doubt.delete(index);
    else batch.doubt.add(index);
    set(batch, { index, item: { state: 'failed', progress: 0 } });
  }
}

export function startUploads(task: PosterTask, photos: DraftPhoto[]) {
  if (batches.has(task.ulid) || finished.has(task.ulid) || photos.length === 0) return;
  // A replayed post (the same key answered again) already holds the photos that went up the first time.
  const already = Math.min(task.photos.length, photos.length);
  const batch: Batch = {
    task: task.ulid,
    photos,
    view: {
      items: photos.map((_, index) =>
        index < already ? { state: 'added', progress: 1 } : { state: 'waiting', progress: 0 },
      ),
      busy: already < photos.length,
    },
    stored: task.photos.length,
    doubt: new Set(),
    stop: new AbortController(),
  };
  batches.set(task.ulid, batch);
  notify();
  void (async () => {
    for (let index = already; index < photos.length; index++) await send(batch, index);
    idle(batch);
  })();
}

export async function retryUpload(task: string, index: number) {
  const batch = batches.get(task);
  if (!batch || batch.view.busy) return;
  set(batch, { busy: true });
  try {
    if (!batch.doubt.has(index)) {
      await send(batch, index);
      return;
    }
    const fresh = (await api<{ data: PosterTask }>(`/tasks/${encodeURIComponent(task)}`)).data;
    const surplus = fresh.photos.length - batch.stored;
    // A surplus can be credited only when it covers every photo in doubt; otherwise we cannot tell which one landed.
    if (surplus > 0 && surplus >= batch.doubt.size) {
      for (const landed of [...batch.doubt]) {
        batch.stored += 1;
        added(batch, landed);
      }
    } else {
      // A surplus we cannot attribute is absorbed once: the worst case is a duplicate, never a lost photo shown as added.
      batch.stored = fresh.photos.length;
      await send(batch, index);
    }
  } catch {
    set(batch, { index, item: { state: 'failed', progress: 0 } });
  } finally {
    idle(batch);
  }
}

export function useUploads(task: string): Uploads {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => batches.get(task)?.view ?? finished.get(task) ?? empty,
  );
}

export function forgetUploads() {
  for (const batch of batches.values()) batch.stop.abort();
  batches.clear();
  finished.clear();
  notify();
}
