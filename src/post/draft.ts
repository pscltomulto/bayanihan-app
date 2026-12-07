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

export type DraftStore = {
  persistent: boolean;
  get(id: string): Promise<Draft | undefined>;
  put(id: string, draft: Draft): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
  keys(): Promise<string[]>;
};

export function memoryStore(): DraftStore {
  const drafts = new Map<string, Draft>();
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
    get: (id) => request((store) => store.get(id) as IDBRequest<Draft | undefined>, 'readonly'),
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

export async function loadDraft(user: string) {
  const drafts = await usable();
  const draft = await drafts.get(id(user));
  if (draft && Date.now() - draft.savedAt > maxAge) {
    await drafts.remove(id(user));
    return undefined;
  }
  return draft;
}

export async function discardOtherDrafts(user: string) {
  const drafts = await usable();
  for (const key of await drafts.keys()) {
    if (key.startsWith('draft:') && key !== id(user)) await drafts.remove(key);
  }
}

export async function saveDraft(draft: Draft) {
  await (await usable()).put(id(draft.user), { ...draft, savedAt: Date.now() });
}

export async function discardDraft(user: string) {
  await (await usable()).remove(id(user));
}

export async function clearDrafts() {
  await (await usable()).clear();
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
