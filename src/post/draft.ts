// One draft per account on this phone, kept in IndexedDB with its photos and its Idempotency-Key.
// It never posts by itself; it is cleared after a post, on Discard, on sign-out, after 30 days,
// and when another account signs in on this phone.

export type Attempt = 'none' | 'sending' | 'unconfirmed' | 'answered';
export type Step = 1 | 2 | 3 | 'review';
export type Spot = { lat: number; lng: number; accuracy: number; at: number };
export type DraftPhoto = { id: string; blob: Blob; name: string };

export type Draft = {
  user: string;
  step: Step;
  savedAt: number;
  category: string | null;
  title: string;
  description: string;
  photos: DraftPhoto[];
  spot: Spot | null;
  landmark: string;
  address: string;
  deadline: string;
  points: number | null;
  proof: boolean;
  key: string | null;
  attempt: Attempt;
};

export function emptyDraft(user: string): Draft {
  return {
    user,
    step: 1,
    savedAt: Date.now(),
    category: null,
    title: '',
    description: '',
    photos: [],
    spot: null,
    landmark: '',
    address: '',
    deadline: '',
    points: null,
    proof: true,
    key: null,
    attempt: 'none',
  };
}

// Safari in a private or ephemeral session refuses to put a Blob or File into IndexedDB,
// so a photo is kept as its bytes and type and turned back into a Blob when the draft is read.
type StoredPhoto = { id: string; name: string; bytes: ArrayBuffer; type: string };
// Drafts saved before this change still hold their photos as Blobs.
export type StoredDraft = Omit<Draft, 'photos'> & { photos: (StoredPhoto | DraftPhoto)[] };

async function toStored(draft: Draft): Promise<StoredDraft> {
  const photos = await Promise.all(
    draft.photos.map(async (photo) => ({
      id: photo.id,
      name: photo.name,
      bytes: await photo.blob.arrayBuffer(),
      type: photo.blob.type,
    })),
  );
  return { ...draft, photos };
}

function fromStored(draft: StoredDraft): Draft {
  const photos = draft.photos.map((photo) =>
    'bytes' in photo
      ? { id: photo.id, name: photo.name, blob: new Blob([photo.bytes], { type: photo.type }) }
      : photo,
  );
  return { ...draft, photos };
}

export type DraftStore = {
  persistent: boolean;
  get(id: string): Promise<StoredDraft | undefined>;
  put(id: string, draft: StoredDraft): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
  keys(): Promise<string[]>;
};

export function memoryStore(): DraftStore {
  const drafts = new Map<string, StoredDraft>();
  return {
    persistent: false,
    get: (id) => Promise.resolve(drafts.get(id)),
    put: (id, draft) => {
      drafts.set(id, draft);
      return Promise.resolve();
    },
    remove: (id) => {
      drafts.delete(id);
      return Promise.resolve();
    },
    clear: () => {
      drafts.clear();
      return Promise.resolve();
    },
    keys: () => Promise.resolve([...drafts.keys()]),
  };
}

function request<T>(build: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('bayanihan', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('drafts');
    open.onerror = () => reject(open.error ?? new Error('IndexedDB did not open.'));
    // Another tab holding an older version would otherwise keep this open forever.
    open.onblocked = () => reject(new Error('IndexedDB is blocked by another tab.'));
    open.onsuccess = () => {
      const db = open.result;
      const fail = (error: unknown) => {
        db.close();
        reject(error instanceof Error ? error : new Error('IndexedDB refused the change.'));
      };
      try {
        const tx = db.transaction('drafts', mode);
        const req = build(tx.objectStore('drafts'));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => fail(tx.error);
        tx.onabort = () => fail(tx.error);
      } catch (error) {
        fail(error);
      }
    };
  });
}

function idbStore(): DraftStore {
  return {
    persistent: true,
    get: (id) =>
      request((store) => store.get(id) as IDBRequest<StoredDraft | undefined>, 'readonly'),
    put: async (id, draft) => {
      await request((store) => store.put(draft, id), 'readwrite');
    },
    remove: async (id) => {
      await request((store) => store.delete(id), 'readwrite');
    },
    clear: async () => {
      await request((store) => store.clear(), 'readwrite');
    },
    keys: async () =>
      (await request((store) => store.getAllKeys(), 'readonly')).filter(
        (key): key is string => typeof key === 'string',
      ),
  };
}

let store: DraftStore = typeof indexedDB === 'undefined' ? memoryStore() : idbStore();

// Private browsing can refuse IndexedDB; the draft then lives for this visit only.
async function usable(): Promise<DraftStore> {
  if (!store.persistent) return store;
  try {
    await store.get('probe');
    return store;
  } catch {
    store = memoryStore();
    return store;
  }
}

export function setDraftStore(next: DraftStore) {
  store = next;
}

export function draftsPersist() {
  return store.persistent;
}

const id = (user: string) => `draft:${user}`;
const maxAge = 30 * 24 * 60 * 60 * 1000;

// When the save before sending is cut off, the key of a post that may have gone through waits here,
// so a reopened draft still tries again with it.
const heldKeyName = 'bayanihan.posting-key';
type HeldKey = { user: string; key: string; attempt: 'sending'; at: number };

function heldKey(user: string): HeldKey | null {
  try {
    const held = JSON.parse(localStorage.getItem(heldKeyName) ?? 'null') as HeldKey | null;
    return held?.user === user && typeof held.key === 'string' && typeof held.at === 'number'
      ? held
      : null;
  } catch {
    return null;
  }
}

export function holdKey(user: string, key: string) {
  try {
    const held: HeldKey = { user, key, attempt: 'sending', at: Date.now() };
    localStorage.setItem(heldKeyName, JSON.stringify(held));
  } catch {
    // Nothing more can be kept; the screen still has the key while it is open.
  }
}

export function releaseKey(user?: string) {
  try {
    if (user === undefined || heldKey(user)) localStorage.removeItem(heldKeyName);
  } catch {
    // Nothing was kept.
  }
}

export async function loadDraft(user: string) {
  const drafts = await usable();
  const found = await drafts.get(id(user));
  const held = heldKey(user);
  const draft = found && fromStored(found);
  if (draft && Date.now() - draft.savedAt > maxAge) {
    releaseKey(user);
    await drafts.remove(id(user));
    return undefined;
  }
  if (!held) return draft;
  // The hold belongs to the save that was cut off; a draft saved after it has moved on.
  if (!draft || draft.savedAt >= held.at) {
    releaseKey(user);
    return draft;
  }
  if (draft.step === 'review' && (draft.attempt === 'none' || draft.attempt === 'sending')) {
    return { ...draft, key: held.key, attempt: held.attempt };
  }
  return draft;
}

export async function discardOtherDrafts(user: string) {
  const drafts = await usable();
  try {
    const held = JSON.parse(localStorage.getItem(heldKeyName) ?? 'null') as HeldKey | null;
    if (held && held.user !== user) localStorage.removeItem(heldKeyName);
  } catch {
    // Nothing was kept.
  }
  for (const key of await drafts.keys()) {
    if (key.startsWith('draft:') && key !== id(user)) await drafts.remove(key);
  }
}

export async function saveDraft(draft: Draft) {
  const stored = await toStored({ ...draft, savedAt: Date.now() });
  await (await usable()).put(id(draft.user), stored);
  if (draft.key !== null && heldKey(draft.user)?.key === draft.key) releaseKey(draft.user);
}

export async function discardDraft(user: string) {
  releaseKey(user);
  await (await usable()).remove(id(user));
}

export async function clearDrafts(except?: string) {
  releaseKey();
  if (!except) return (await usable()).clear();
  await removeRecords('', (name) => !name.startsWith(except));
}

// Other records kept beside the drafts (money attempts), in the same store so clearing it on sign-out clears them.
export async function readRecord<T>(name: string) {
  return (await (await usable()).get(name)) as T | undefined;
}

export async function writeRecord(name: string, value: unknown) {
  await (await usable()).put(name, value as StoredDraft);
}

export async function removeRecords(prefix: string, also: (name: string) => boolean = () => true) {
  const drafts = await usable();
  for (const key of await drafts.keys()) {
    if (key.startsWith(prefix) && also(key)) await drafts.remove(key);
  }
}

// Something worth resuming: anything typed, picked or found.
export function hasContent(draft: Draft) {
  return (
    !!draft.category ||
    draft.title.trim() !== '' ||
    draft.description.trim() !== '' ||
    draft.photos.length > 0 ||
    draft.spot !== null ||
    draft.points !== null ||
    draft.key !== null
  );
}
