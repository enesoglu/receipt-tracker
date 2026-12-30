import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import {
  MemoryUploadStore,
  UploadQueue,
  isSettled,
  scanFileName,
  type UploadItem,
  type UploadSender,
  type UploadStore,
} from './upload-queue';

type ScriptStep =
  | { kind: 'ok'; outcome: 'created' | 'duplicate'; receiptId: string }
  | {
      kind: 'rejected';
      message: string;
      code?: 'too_large' | 'storage_unavailable';
    }
  | { kind: 'error'; status: number };

/** One recorded sender call: the file, and the original beside it. */
interface SentCall {
  file: File;
  original: File | undefined;
}

/** A sender that answers scripted steps, recording the calls it saw. */
function scriptedSender(script: readonly ScriptStep[]): {
  sender: UploadSender;
  sent: SentCall[];
} {
  let calls = 0;
  const sent: SentCall[] = [];
  const sender: UploadSender = async (file, options) => {
    sent.push({ file, original: options.original });
    const step = script[Math.min(calls, script.length - 1)];
    calls += 1;
    if (step.kind === 'ok') {
      return {
        outcome: step.outcome,
        receiptId: step.receiptId,
        error: null,
      };
    }
    if (step.kind === 'rejected') {
      return {
        outcome: 'rejected',
        receiptId: null,
        error: { code: step.code ?? 'too_large', message: step.message },
      };
    }
    throw new ApiError({
      type: 'about:blank',
      title: `Scripted failure ${step.status}.`,
      status: step.status,
    });
  };
  return { sender, sent };
}

const photo = (name: string) =>
  new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' });

/** The user the seeded fixtures belong to. */
const USER_A = 'user-a';

function seededItem(item: Partial<UploadItem>): UploadItem {
  return {
    id: item.id ?? crypto.randomUUID(),
    userId: item.userId ?? USER_A,
    fileName: item.fileName ?? 'receipt.jpg',
    sizeBytes: item.sizeBytes ?? 3,
    blob: item.blob ?? photo(item.fileName ?? 'receipt.jpg'),
    scannedBlob: item.scannedBlob,
    createdAt: item.createdAt ?? 0,
    state: item.state ?? 'pending',
    receiptId: item.receiptId ?? null,
    outcome: item.outcome ?? null,
    error: item.error ?? null,
  };
}

describe('upload queue', () => {
  it('stores each file as pending before sending, then completes it', async () => {
    const backing = new MemoryUploadStore();
    const putStates: string[] = [];
    const store: UploadStore = {
      list: () => backing.list(),
      put: async (item: UploadItem) => {
        putStates.push(item.state);
        await backing.put(item);
      },
      remove: (id: string) => backing.remove(id),
    };
    const { sender } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg')]);

    // The pending write precedes every send; uploading and done follow.
    expect(putStates).toEqual(['pending', 'uploading', 'done']);
    const items = await queue.list();
    expect(items[0]).toMatchObject({
      state: 'done',
      receiptId: 'rec-1',
      outcome: 'created',
      error: null,
    });
  });

  it('sends files one per request in selection order', async () => {
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-2' },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-3' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);

    expect(sent.map((call) => call.file.name)).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
    ]);
  });

  it('sends a scanned item as the file with its photo as the original', async () => {
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);
    const capture = photo('capture.jpg');
    const scan = new File([new Uint8Array([9, 9, 9])], 'warped.jpg', {
      type: 'image/jpeg',
    });

    await queue.enqueueScan(
      capture,
      scan,
      new Date('2026-11-20T14:30:05.000Z'),
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]?.file.name).toBe('scan-20261120-143005.jpg');
    expect(sent[0]?.original).toBe(capture);
    const items = await queue.list();
    expect(items[0]).toMatchObject({
      fileName: 'scan-20261120-143005.jpg',
      sizeBytes: 3,
      scannedBlob: expect.any(File),
      state: 'done',
      receiptId: 'rec-1',
      outcome: 'created',
      error: null,
    });
    expect(items[0]?.scannedBlob?.name).toBe('scan-20261120-143005.jpg');
  });

  it('sends a plain item with no original part', async () => {
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg')]);

    expect(sent[0]?.file.name).toBe('a.jpg');
    expect(sent[0]?.original).toBeUndefined();
  });

  it('retries a scanned item with both its parts', async () => {
    const store = new MemoryUploadStore();
    await store.put(
      seededItem({
        id: 'scanned',
        state: 'uploading',
        fileName: 'scan-20261120-143005.jpg',
        blob: photo('capture.jpg'),
        scannedBlob: new File(
          [new Uint8Array([9, 9, 9])],
          'scan-20261120-143005.jpg',
          {
            type: 'image/jpeg',
          },
        ),
      }),
    );
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);

    await queue.resume();

    expect(sent).toHaveLength(1);
    expect(sent[0]?.file.name).toBe('scan-20261120-143005.jpg');
    expect(sent[0]?.original).toBeInstanceOf(File);
    expect(sent[0]?.original?.name).toBe('capture.jpg');
  });

  it('names a scan for its capture moment in UTC', () => {
    expect(scanFileName(new Date('2026-11-20T14:30:05.000Z'))).toBe(
      'scan-20261120-143005.jpg',
    );
  });

  it('completes a duplicate response with the existing receipt id', async () => {
    const { sender } = scriptedSender([
      { kind: 'ok', outcome: 'duplicate', receiptId: 'rec-existing' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg')]);

    const items = await queue.list();
    expect(items[0]).toMatchObject({
      state: 'done',
      receiptId: 'rec-existing',
      outcome: 'duplicate',
      error: null,
    });
  });

  it('marks a rejected file failed without touching the rest', async () => {
    const { sender } = scriptedSender([
      { kind: 'rejected', message: 'The file is larger than 15 MB.' },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-2' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('large.jpg'), photo('fine.jpg')]);

    const items = await queue.list();
    expect(items).toMatchObject([
      {
        fileName: 'large.jpg',
        state: 'failed',
        error: 'The file is larger than 15 MB.',
      },
      { fileName: 'fine.jpg', state: 'done', receiptId: 'rec-2' },
    ]);
  });

  it('keeps a file pending when storage is unavailable and sends it again later', async () => {
    const { sender, sent } = scriptedSender([
      {
        kind: 'rejected',
        code: 'storage_unavailable',
        message: 'Image storage is unavailable; try again later.',
      },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-2' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg'), photo('b.jpg')]);

    let items = await queue.list();
    expect(items).toMatchObject([
      {
        fileName: 'a.jpg',
        state: 'pending',
        error: 'Image storage is unavailable; try again later.',
      },
      { fileName: 'b.jpg', state: 'pending', error: null },
    ]);
    // The drain stopped: the second file was never attempted.
    expect(sent).toHaveLength(1);

    // The retry that a later open, an online event or a sync would run.
    await queue.drain();

    items = await queue.list();
    expect(items).toMatchObject([
      { fileName: 'a.jpg', state: 'done', receiptId: 'rec-1', error: null },
      { fileName: 'b.jpg', state: 'done', receiptId: 'rec-2' },
    ]);
    expect(sent.map((call) => call.file.name)).toEqual([
      'a.jpg',
      'a.jpg',
      'b.jpg',
    ]);
  });

  it('stops the whole drain when the session expired', async () => {
    const { sender, sent } = scriptedSender([{ kind: 'error', status: 401 }]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg'), photo('b.jpg')]);

    const items = await queue.list();
    expect(items[0]).toMatchObject({ state: 'needs_signin' });
    expect(items[1]).toMatchObject({ state: 'pending' });
    // The second file was never attempted.
    expect(sent).toHaveLength(1);
  });

  it('marks one file failed on a 4xx answer and still sends the next', async () => {
    const { sender, sent } = scriptedSender([
      { kind: 'error', status: 413 },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-2' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg'), photo('b.jpg')]);

    const items = await queue.list();
    expect(items[0]).toMatchObject({ state: 'failed' });
    expect(items[1]).toMatchObject({ state: 'done', receiptId: 'rec-2' });
    expect(sent).toHaveLength(2);
  });

  it('keeps a network failure pending with its message and finishes it later', async () => {
    const { sender, sent } = scriptedSender([
      { kind: 'error', status: 0 },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg')]);

    let items = await queue.list();
    expect(items[0]).toMatchObject({
      state: 'pending',
      error: 'Scripted failure 0.',
    });

    // The retry that a later open, an online event or a sync would run.
    await queue.drain();

    items = await queue.list();
    expect(items[0]).toMatchObject({ state: 'done', receiptId: 'rec-1' });
    expect(sent).toHaveLength(2);
  });

  it('sends a file even when the store refuses to keep it', async () => {
    const refusing: UploadStore = {
      list: () => Promise.resolve([]),
      put: () =>
        Promise.reject(
          new DOMException('Quota exceeded', 'QuotaExceededError'),
        ),
      remove: () => Promise.resolve(),
    };
    const { sender } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(refusing, sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg')]);

    const items = await queue.list();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ state: 'done', receiptId: 'rec-1' });
  });

  it('clearSettled keeps pending work and drops the rest', async () => {
    const store = new MemoryUploadStore();
    await store.put(
      seededItem({ id: 'done-1', state: 'done', receiptId: 'rec-1' }),
    );
    await store.put(
      seededItem({ id: 'failed-1', state: 'failed', error: 'no' }),
    );
    await store.put(seededItem({ id: 'pending-1', state: 'pending' }));
    const queue = new UploadQueue(store, () =>
      Promise.reject(new Error('never called')),
    );
    queue.setOwner(USER_A);

    await queue.clearSettled();

    const items = await queue.list();
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe('pending-1');
  });

  it('resume leaves the photo that is being sent alone', async () => {
    let finish = () => {};
    const sender = vi.fn<UploadSender>(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ outcome: 'created', receiptId: 'rec-1', error: null });
        }),
    );
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);
    const sent = queue.enqueue([photo('a.jpg')]);
    await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));

    await queue.resume();

    expect((await queue.list())[0]?.state).toBe('uploading');
    finish();
    await sent;
    expect((await queue.list())[0]?.state).toBe('done');
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it('resume retries an interrupted upload and prunes day-old uploaded items', async () => {
    const day = 24 * 60 * 60 * 1000;
    const now = 1_000_000_000_000;
    const store = new MemoryUploadStore();
    await store.put(
      seededItem({ id: 'stuck', state: 'uploading', createdAt: now - 2000 }),
    );
    await store.put(
      seededItem({
        id: 'blocked',
        state: 'needs_signin',
        createdAt: now - 1000,
      }),
    );
    await store.put(
      seededItem({
        id: 'ancient',
        state: 'done',
        receiptId: 'rec-old',
        createdAt: now - day - 1,
      }),
    );
    await store.put(
      seededItem({
        id: 'fresh',
        state: 'done',
        receiptId: 'rec-new',
        createdAt: now - day + 1,
      }),
    );
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-stuck' },
      { kind: 'error', status: 401 },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);

    await queue.resume(now);

    const items = await queue.list();
    expect(items).toHaveLength(3);
    expect(items.find((item) => item.id === 'stuck')).toMatchObject({
      state: 'done',
      receiptId: 'rec-stuck',
    });
    // Still signed out: the blocked item gets its probe and lands back.
    expect(items.find((item) => item.id === 'blocked')).toMatchObject({
      state: 'needs_signin',
    });
    expect(items.find((item) => item.id === 'fresh')).toMatchObject({
      state: 'done',
    });
    expect(sent).toHaveLength(2);
  });

  it('keeps a failed photo until the user clears it', async () => {
    const now = 1_000_000_000_000;
    const year = 365 * 24 * 60 * 60 * 1000;
    const store = new MemoryUploadStore();
    await store.put(
      seededItem({ id: 'failed', state: 'failed', createdAt: now - year }),
    );
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);

    await queue.resume(now);

    expect(await queue.list()).toMatchObject([
      { id: 'failed', state: 'failed' },
    ]);
    expect(sent).toHaveLength(0);

    await queue.clearSettled();

    expect(await store.list()).toEqual([]);
  });

  it('counts the day from the upload, not from when the photo was queued', async () => {
    const day = 24 * 60 * 60 * 1000;
    const store = new MemoryUploadStore();
    // Queued three days ago, for example offline, and sent only now.
    await store.put(
      seededItem({ id: 'late', createdAt: Date.now() - 3 * day }),
    );
    const { sender } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);
    await queue.resume();

    await queue.resume();
    expect(await queue.list()).toMatchObject([{ id: 'late', state: 'done' }]);

    await queue.resume(Date.now() + day + 1);
    expect(await store.list()).toEqual([]);
  });

  it('sends another user nothing and resumes their items when they return', async () => {
    const store = new MemoryUploadStore();
    const { sender, sent } = scriptedSender([
      { kind: 'error', status: 0 },
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);

    // The send fails as a network hiccup: A's photo stays pending.
    await queue.enqueue([photo('a.jpg')]);
    expect(sent).toHaveLength(1);

    queue.setOwner('user-b');
    await queue.resume();

    // B sees nothing, and A's photo waits untouched in the store.
    expect(await queue.list()).toEqual([]);
    const stored = await store.list();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ userId: USER_A, state: 'pending' });

    queue.setOwner(USER_A);
    await queue.resume();

    expect(sent).toHaveLength(2);
    expect(await queue.list()).toMatchObject([
      { userId: USER_A, state: 'done', receiptId: 'rec-1' },
    ]);
  });

  it('keeps a photo queued while another account holds the session, and sends it when its owner returns', async () => {
    // Two sessions share one browser: the queue still believes in its
    // cached owner while the session cookie belongs to someone else.
    // The sender plays the server: it names the queue's owner in the
    // request and refuses the photo unless the session matches it.
    const sentOwners: Array<string | undefined> = [];
    let session = 'user-b';
    const sender: UploadSender = async (_file, options) => {
      sentOwners.push(options.ownerId);
      if (options.ownerId !== session) {
        throw new ApiError({
          type: 'about:blank',
          title: 'Conflict',
          status: 409,
          code: 'owner_mismatch',
          detail: 'The photo belongs to another account.',
        });
      }
      return { outcome: 'created', receiptId: 'rec-1', error: null };
    };
    const queue = new UploadQueue(new MemoryUploadStore(), sender);
    queue.setOwner(USER_A);

    await queue.enqueue([photo('a.jpg'), photo('b.jpg')]);

    // No receipt was created: the first photo was refused for its owner,
    // and the drain stopped before the second one.
    expect(sentOwners).toEqual([USER_A]);
    expect(await queue.list()).toMatchObject([
      {
        fileName: 'a.jpg',
        state: 'pending',
        error: 'The photo belongs to another account.',
      },
      { fileName: 'b.jpg', state: 'pending', error: null },
    ]);

    // The owner signs back in: the same drain finishes both photos.
    session = USER_A;
    await queue.drain();

    expect(await queue.list()).toMatchObject([
      { fileName: 'a.jpg', state: 'done', receiptId: 'rec-1' },
      { fileName: 'b.jpg', state: 'done', receiptId: 'rec-1' },
    ]);
    expect(sentOwners).toEqual([USER_A, USER_A, USER_A]);
  });

  it('never lists or sends a legacy item, and prunes it after a week', async () => {
    const week = 7 * 24 * 60 * 60 * 1000;
    const now = 1_000_000_000_000;
    const store = new MemoryUploadStore();
    // Items stored before the queue knew its owner have no userId.
    await store.put({
      ...seededItem({ id: 'young-legacy', createdAt: now - 1000 }),
      userId: undefined,
    });
    await store.put({
      ...seededItem({ id: 'old-legacy', createdAt: now - week - 1 }),
      userId: undefined,
    });
    await store.put(seededItem({ id: 'mine', createdAt: now - 500 }));
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);
    queue.setOwner(USER_A);

    expect((await queue.list()).map((item) => item.id)).toEqual(['mine']);

    await queue.resume(now);

    // The owner's item is sent; the young legacy item is neither listed
    // nor sent, and the week-old one is dropped.
    expect(sent.map((call) => call.file.name)).toEqual(['receipt.jpg']);
    const stored = await store.list();
    expect(stored.map((item) => item.id)).toEqual(['young-legacy', 'mine']);
  });

  it('refuses to enqueue and sends nothing while nobody is signed in', async () => {
    const store = new MemoryUploadStore();
    await store.put(seededItem({ id: 'a', fileName: 'a.jpg' }));
    const { sender, sent } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(store, sender);

    await expect(queue.enqueue([photo('new.jpg')])).rejects.toThrow(
      /signed-in user/,
    );
    await expect(
      queue.enqueueScan(photo('p.jpg'), photo('s.jpg')),
    ).rejects.toThrow(/signed-in user/);

    await queue.resume();

    expect(sent).toEqual([]);
    expect(await queue.list()).toEqual([]);
    // The signed-out user's item stays in the store, untouched.
    expect(await store.list()).toMatchObject([{ id: 'a', state: 'pending' }]);
  });

  it('tells its subscriber about changes and progress', async () => {
    const changed = vi.fn();
    const progress = vi.fn();
    const { sender } = scriptedSender([
      { kind: 'ok', outcome: 'created', receiptId: 'rec-1' },
    ]);
    const queue = new UploadQueue(
      new MemoryUploadStore(),
      async (file, options) => {
        options.onProgress?.(2, 3);
        return sender(file, options);
      },
    );
    queue.setOwner(USER_A);
    queue.subscribe({ changed, progress });

    await queue.enqueue([photo('a.jpg')]);

    expect(changed).toHaveBeenCalled();
    expect(progress).toHaveBeenCalledWith(expect.any(String), 2, 3);
  });

  it('recognizes settled items', () => {
    expect(isSettled(seededItem({ state: 'done' }))).toBe(true);
    expect(isSettled(seededItem({ state: 'failed' }))).toBe(true);
    expect(isSettled(seededItem({ state: 'pending' }))).toBe(false);
    expect(isSettled(seededItem({ state: 'needs_signin' }))).toBe(false);
  });
});
