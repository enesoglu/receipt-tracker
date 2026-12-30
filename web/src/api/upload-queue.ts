import {
  uploadReceiptFile,
  uploadReceiptFileWithFetch,
  type UploadFileOptions,
  type UploadFileOutcome,
} from './uploads';
import { ApiError } from './client';
import { uploadMessages } from './upload-messages';

/**
 * The durable upload queue. Files chosen for upload — or captured by the
 * document scanner, which feeds the warped scan in beside the photo it
 * was made from — are stored in IndexedDB before anything is sent, so a
 * closed tab, a lost connection or a drained battery never loses a
 * photo: whatever is pending resumes on the next app open, or in the
 * service worker where the browser supports Background Sync. Stored
 * bytes are never downscaled or recompressed here.
 */

/** Where one queued file stands. */
export type UploadItemState =
  'pending' | 'uploading' | 'done' | 'failed' | 'needs_signin';

/** One queued file. `receiptId` is set once the server has the file. */
export interface UploadItem {
  id: string;
  /**
   * The signed-in user who queued this file. Absent only on items
   * stored before the queue knew its owner: such an item belongs to
   * nobody we can name, so it is never listed or sent.
   */
  userId?: string;
  fileName: string;
  sizeBytes: number;
  /**
   * The photo, stored exactly as selected: the file of a plain item,
   * the untouched `original` a scanned item sends beside its scan.
   */
  blob: File;
  /**
   * A scanned version of the same photo, from the document scanner:
   * sent as the `files` part, with the photo above as the `original`
   * part beside it.
   */
  scannedBlob?: File;
  createdAt: number;
  /** When the server took the file; absent on items stored before this was kept. */
  uploadedAt?: number;
  state: UploadItemState;
  receiptId: string | null;
  /** How the server took the file once done: a fresh receipt or an upload of
   * bytes it already had. `null` until the file is done. */
  outcome: 'created' | 'duplicate' | null;
  error: string | null;
}

/** The persistence the queue needs; the in-memory store is the fake and the fallback. */
export interface UploadStore {
  list(): Promise<UploadItem[]>;
  put(item: UploadItem): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB_NAME = 'receipt-tracker-uploads';
const STORE = 'items';
const DB_VERSION = 1;

function request<T>(run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction(STORE, 'readwrite');
      const request_ = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        db.close();
        resolve(request_.result);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error ?? new Error('IndexedDB is unavailable'));
      };
      transaction.onerror = () => {
        db.close();
        reject(transaction.error ?? new Error('IndexedDB is unavailable'));
      };
    };
    open.onerror = () =>
      reject(open.error ?? new Error('IndexedDB is unavailable'));
    open.onblocked = () =>
      reject(new Error('IndexedDB is blocked by another tab'));
  });
}

/** Opens the IndexedDB-backed store. Rejects when IndexedDB is unusable. */
export function openUploadStore(): Promise<UploadStore> {
  // Prove the database can be opened before handing out a working store.
  return request((store) => store.count()).then(() => ({
    list: () => request((store) => store.getAll()) as Promise<UploadItem[]>,
    put: (item: UploadItem) =>
      request((store) => store.put(item)).then(() => undefined),
    remove: (id: string) =>
      request((store) => store.delete(id)).then(() => undefined),
  }));
}

/** The in-memory store: the fake for tests and the fallback in private mode. */
export class MemoryUploadStore implements UploadStore {
  private readonly items = new Map<string, UploadItem>();

  async list(): Promise<UploadItem[]> {
    return [...this.items.values()].map((item) => ({ ...item }));
  }

  async put(item: UploadItem): Promise<void> {
    this.items.set(item.id, { ...item });
  }

  async remove(id: string): Promise<void> {
    this.items.delete(id);
  }
}

/** Sends one file; the page uses the XHR sender, the worker the fetch sender. */
export type UploadSender = (
  file: File,
  options: UploadFileOptions,
) => Promise<UploadFileOutcome>;

/** What a view listens to. */
export interface UploadQueueEvents {
  /** Called after every change to the queue's contents. */
  changed?: () => void;
  /** Called with upload bytes of one file; progress is never persisted. */
  progress?: (id: string, uploaded: number, total: number) => void;
}

/** A settled item will not be tried again. */
export function isSettled(item: UploadItem): boolean {
  return item.state === 'done' || item.state === 'failed';
}

/** The server has an uploaded photo, so this device keeps its copy only for a day. */
const PRUNE_UPLOADED_AFTER_MS = 24 * 60 * 60 * 1000;

/** How long an item without a known owner is kept. */
const PRUNE_OWNERLESS_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * UploadQueue drains FIFO: one file per request, pending items first,
 * until nothing is left or an attempt fails. Every item remembers the
 * user who queued it, and the queue only ever lists, sends or clears
 * the current owner's items; every send also names that owner, and the
 * server refuses an upload whose session belongs to someone else — so
 * one browser never hands a user's photos to another account. The
 * server dedupes by content hash, so a resumed or doubly-sent file
 * never creates a second receipt; the duplicate outcome completes the
 * item with the existing receipt id.
 */
export class UploadQueue {
  private draining = false;
  /** The item being sent right now, which a resume must leave alone. */
  private sending: string | null = null;
  /**
   * The user whose items this queue works on, or null when nobody is
   * signed in: then nothing is listed, sent or enqueued.
   */
  private owner: string | null = null;
  /** Items the store refused (a full disk): kept in memory, still sent. */
  private readonly unstored = new Map<string, UploadItem>();

  constructor(
    private readonly store: UploadStore,
    private sender: UploadSender,
    private events: UploadQueueEvents = {},
  ) {}

  /** Subscribes a view; the returned function unsubscribes it. */
  subscribe(events: UploadQueueEvents): () => void {
    const previous = this.events;
    this.events = events;
    return () => {
      this.events = previous;
    };
  }

  /**
   * Sets the user whose items the queue lists, sends and clears.
   * Another user's items stay in the store, untouched, until that user
   * signs in again.
   */
  setOwner(userId: string | null): void {
    this.owner = userId;
  }

  /** True only for items the current owner queued; legacy items match nobody. */
  private owns(item: UploadItem): boolean {
    return item.userId === this.owner;
  }

  /** The current owner's items, stored and unstored; none while nobody is signed in. */
  async list(): Promise<UploadItem[]> {
    const stored = await this.store.list();
    return [...stored, ...this.unstored.values()]
      .filter((item) => this.owns(item))
      .map((item) => ({ ...item }));
  }

  /** Stores the files as pending items of the current owner and starts draining. */
  async enqueue(files: readonly File[]): Promise<void> {
    const owner = this.requireOwner();
    const now = Date.now();
    // The index keeps a batch's order deterministic even when one
    // millisecond covers every file.
    const items = files.map((file, index) =>
      this.newItem(file, now + index, owner),
    );
    for (const item of items) {
      await this.put(item);
    }
    await this.drain();
  }

  /**
   * Stores one scanner capture and starts draining: the warped scan is
   * the file that becomes the receipt, and the captured photo travels
   * beside it as the untouched `original`. The scan carries its capture
   * moment in its file name, in UTC so one moment names one file in
   * every time zone.
   */
  async enqueueScan(
    photo: File,
    scan: File,
    when: Date = new Date(),
  ): Promise<void> {
    const owner = this.requireOwner();
    const fileName = scanFileName(when);
    const item: UploadItem = {
      id: crypto.randomUUID(),
      userId: owner,
      fileName,
      sizeBytes: scan.size,
      blob: photo,
      // Re-wrapped so the sent part's file name is the item's name: the
      // server echoes the part name back, and the user sees one name.
      scannedBlob: new File([scan], fileName, { type: scan.type }),
      createdAt: Date.now(),
      state: 'pending',
      receiptId: null,
      outcome: null,
      error: null,
    };
    await this.put(item);
    await this.drain();
  }

  /**
   * Every new item is queued for the current owner: without one there is
   * no account to upload into, so enqueueing is refused.
   */
  private requireOwner(): string {
    if (this.owner === null) {
      throw new Error('Photos can only be queued for a signed-in user.');
    }
    return this.owner;
  }

  private newItem(file: File, createdAt: number, userId: string): UploadItem {
    return {
      id: crypto.randomUUID(),
      userId,
      fileName: file.name,
      sizeBytes: file.size,
      blob: file,
      createdAt,
      state: 'pending',
      receiptId: null,
      outcome: null,
      error: null,
    };
  }

  /**
   * Prepares the queue after an app open: an attempt of the current
   * owner that was interrupted is tried again, items blocked on a
   * sign-in that may have returned are given a fresh chance, photos
   * uploaded more than a day ago are pruned, and whatever is pending is
   * sent. A failed item stays until the user clears it: the queue may
   * hold the only copy of its photo. Another user's items wait in the
   * store for their return.
   */
  async resume(now = Date.now()): Promise<void> {
    for (const item of await this.store.list()) {
      if (this.owns(item)) {
        if (item.id === this.sending) continue;
        if (item.state === 'uploading' || item.state === 'needs_signin') {
          await this.put({ ...item, state: 'pending', error: null });
        } else if (
          item.state === 'done' &&
          now - (item.uploadedAt ?? item.createdAt) > PRUNE_UPLOADED_AFTER_MS
        ) {
          await this.store.remove(item.id);
        }
      } else if (
        item.userId === undefined &&
        now - item.createdAt > PRUNE_OWNERLESS_AFTER_MS
      ) {
        // An item queued before the queue knew its owner belongs to
        // nobody we can name, so it is never listed or sent; after a
        // week it is dropped, whatever its state.
        await this.store.remove(item.id);
      }
    }
    this.events.changed?.();
    await this.drain();
  }

  /** Removes the current owner's settled items; pending work is never dropped. */
  async clearSettled(): Promise<void> {
    for (const item of await this.list()) {
      if (isSettled(item)) {
        await this.store.remove(item.id);
        this.unstored.delete(item.id);
      }
    }
    this.events.changed?.();
  }

  /** Sends pending files one by one, FIFO, until the queue is empty or an attempt fails. */
  async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      for (;;) {
        // Every turn re-reads the owner through list(): a sign-out or a
        // user switch mid-drain turns the next item foreign, and the
        // drain stops instead of sending it.
        const item = firstPending(await this.list());
        if (!item) return;
        this.sending = item.id;
        await this.put({ ...item, state: 'uploading', error: null });
        try {
          // A scanned item sends its warped scan as the file, with the
          // captured photo beside it as the untouched original; a plain
          // item sends its one photo, as before. The item names its
          // owner, so the server can refuse an upload that carries
          // another account's session.
          const outcome = await this.sender(item.scannedBlob ?? item.blob, {
            ownerId: item.userId,
            original: item.scannedBlob ? item.blob : undefined,
            onProgress: (uploaded, total) =>
              this.events.progress?.(item.id, uploaded, total),
          });
          if (outcome.error?.code === 'storage_unavailable') {
            // The server could not store the file right now: like a
            // server hiccup, keep it pending for the next retry.
            await this.put({
              ...item,
              state: 'pending',
              error: outcome.error.message,
            });
            return;
          }
          await this.put(this.settled(item, outcome));
        } catch (error) {
          const problem = describeFailure(error);
          if (problem.status === 401) {
            // The session expired: everything pending needs the user back.
            await this.put({
              ...item,
              state: 'needs_signin',
              error: problem.message,
            });
            return;
          }
          if (problem.code === 'owner_mismatch') {
            // Another account holds the session: the photo keeps waiting
            // for its owner to sign in, and so does everything behind
            // it. Marking it failed would drop the only copy's chance.
            await this.put({
              ...item,
              state: 'pending',
              error: problem.message,
            });
            return;
          }
          if (
            problem.status !== undefined &&
            problem.status >= 400 &&
            problem.status < 500
          ) {
            // A 4xx answer is about this file; the rest still get a turn.
            await this.put({
              ...item,
              state: 'failed',
              error: problem.message,
            });
            continue;
          }
          // A network or server hiccup: keep the file pending, retry later.
          await this.put({ ...item, state: 'pending', error: problem.message });
          return;
        }
      }
    } finally {
      this.draining = false;
      this.sending = null;
    }
  }

  private settled(item: UploadItem, outcome: UploadFileOutcome): UploadItem {
    if (outcome.outcome === 'rejected') {
      return {
        ...item,
        state: 'failed',
        error: outcome.error?.message ?? uploadMessages.rejected,
        outcome: null,
      };
    }
    return {
      ...item,
      state: 'done',
      uploadedAt: Date.now(),
      receiptId: outcome.receiptId,
      error: null,
      outcome: outcome.outcome,
    };
  }

  /** Persists a state change, or keeps the item in memory when the store refuses it. */
  private async put(item: UploadItem): Promise<void> {
    if (this.unstored.has(item.id)) {
      // This item lives only in memory, settled ones included: it shows
      // for the rest of the session, then it is gone with the page.
      this.unstored.set(item.id, { ...item });
    } else {
      try {
        await this.store.put(item);
      } catch {
        // A full disk must not block the upload: keep the item in memory,
        // visibly noting that it will not survive a reload.
        this.unstored.set(item.id, {
          ...item,
          error:
            item.state === 'pending' ? uploadMessages.deviceFull : item.error,
        });
      }
    }
    this.events.changed?.();
  }
}

/** The status, the stable code and the text to store for a failed attempt. */
function describeFailure(error: unknown): {
  status?: number;
  code?: string;
  message: string;
} {
  if (error instanceof ApiError) {
    const { status, code, detail, title } = error.problem;
    return { status, code, message: detail ?? title };
  }
  return {
    message:
      (error instanceof Error && error.message) || uploadMessages.notUploaded,
  };
}

function firstPending(items: UploadItem[]): UploadItem | undefined {
  return [...items]
    .filter((item) => item.state === 'pending')
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))[0];
}

/**
 * The scan's file name: the capture moment in UTC, as
 * `scan-<YYYYMMDD>-<HHMMSS>.jpg`. UTC keeps one moment naming one file
 * in every time zone and keeps a day's scans sorted by name.
 */
export function scanFileName(when: Date): string {
  const iso = when.toISOString();
  return `scan-${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 19).replaceAll(':', '')}.jpg`;
}

let queueSingleton: Promise<UploadQueue> | null = null;
let backgroundQueueSingleton: Promise<UploadQueue> | null = null;

/**
 * The queue of this page, one instance per browser realm: IndexedDB when
 * it works, memory when it does not, always the XHR sender for progress.
 */
export function getUploadQueue(): Promise<UploadQueue> {
  queueSingleton ??= openUploadStore()
    .catch(() => new MemoryUploadStore())
    .then((store) => new UploadQueue(store, uploadReceiptFile));
  return queueSingleton;
}

/**
 * The queue of the service worker realm: the same durable store, but the
 * fetch sender — a worker has no XMLHttpRequest, and progress is a
 * page-only concern.
 */
export function getBackgroundUploadQueue(): Promise<UploadQueue> {
  backgroundQueueSingleton ??= openUploadStore()
    .catch(() => new MemoryUploadStore())
    .then((store) => new UploadQueue(store, uploadReceiptFileWithFetch));
  return backgroundQueueSingleton;
}
