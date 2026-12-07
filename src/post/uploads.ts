import { useSyncExternalStore } from 'react';
import { api } from '@/api/client';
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
};

// Photos go up from here, not from the screen, so leaving the screen does not stop them.
const batches = new Map<string, Batch>();
const listeners = new Set<() => void>();
const empty: Uploads = { items: [], busy: false };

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

async function send(batch: Batch, index: number) {
  const photo = batch.photos[index]!;
  set(batch, { index, item: { state: 'sending', progress: 0 } });
  const form = new FormData();
  form.append('photo', new File([photo.blob], photo.name, { type: photo.blob.type }));
  try {
    await upload(`/tasks/${batch.task}/photos`, form, {
      onProgress: (fraction) =>
        set(batch, { index, item: { state: 'sending', progress: fraction } }),
    });
    batch.stored += 1;
    set(batch, { index, item: { state: 'added', progress: 1 } });
  } catch {
    set(batch, { index, item: { state: 'failed', progress: 0 } });
  }
}

export function startUploads(task: PosterTask, photos: DraftPhoto[]) {
  if (batches.has(task.ulid) || photos.length === 0) return;
  const batch: Batch = {
    task: task.ulid,
    photos,
    view: { items: photos.map(() => ({ state: 'waiting', progress: 0 })), busy: true },
    stored: 0,
  };
  batches.set(task.ulid, batch);
  notify();
  void (async () => {
    for (let index = 0; index < photos.length; index++) await send(batch, index);
    set(batch, { busy: false });
  })();
}

export async function retryUpload(task: string, index: number) {
  const batch = batches.get(task);
  if (!batch || batch.view.busy) return;
  set(batch, { busy: true });
  try {
    const fresh = (await api<{ data: PosterTask }>(`/tasks/${task}`)).data;
    if (fresh.photos.length > batch.stored) {
      batch.stored += 1;
      set(batch, { index, item: { state: 'added', progress: 1 } });
    } else {
      await send(batch, index);
    }
  } catch {
    set(batch, { index, item: { state: 'failed', progress: 0 } });
  } finally {
    set(batch, { busy: false });
  }
}

export function useUploads(task: string): Uploads {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => batches.get(task)?.view ?? empty,
  );
}

export function forgetUploads() {
  batches.clear();
  notify();
}
