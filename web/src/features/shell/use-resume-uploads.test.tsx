import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createAppQueryClient } from '../../api/query-client';
import { queryKeys } from '../../api/query-keys';
import { QueryProvider } from '../../api/QueryProvider';
import {
  MemoryUploadStore,
  UploadQueue,
  type UploadItem,
  type UploadSender,
} from '../../api/upload-queue';
import { useResumeUploads } from './use-resume-uploads';

function waitingItem(id: string, userId: string): UploadItem {
  return {
    id,
    userId,
    fileName: `${id}.jpg`,
    sizeBytes: 3,
    blob: new File([new Uint8Array([1, 2, 3])], `${id}.jpg`),
    createdAt: Date.now(),
    state: 'pending',
    receiptId: null,
    outcome: null,
    error: null,
  };
}

async function setup(sender: UploadSender) {
  const store = new MemoryUploadStore();
  await store.put(waitingItem('photo-a', 'user-a'));
  await store.put(waitingItem('photo-b', 'user-b'));
  const queue = new UploadQueue(store, sender);
  const getQueue = () => Promise.resolve(queue);
  const client = createAppQueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const view = renderHook(({ userId }) => useResumeUploads(userId, getQueue), {
    initialProps: { userId: 'user-a' },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryProvider client={client}>{children}</QueryProvider>
    ),
  });
  const states = async () =>
    Object.fromEntries((await store.list()).map((i) => [i.id, i.state]));
  return { queue, invalidate, states, ...view };
}

const accept: UploadSender = async () => ({
  outcome: 'created',
  receiptId: 'rec-1',
  error: null,
});

describe('useResumeUploads', () => {
  it("sends only the signed-in user's photos and refreshes the receipts", async () => {
    const { invalidate, states, rerender } = await setup(accept);

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.receipts.all,
      }),
    );
    expect(await states()).toEqual({ 'photo-a': 'done', 'photo-b': 'pending' });

    rerender({ userId: 'user-b' });
    await waitFor(async () =>
      expect(await states()).toEqual({ 'photo-a': 'done', 'photo-b': 'done' }),
    );
  });

  it('tries again when the connection returns', async () => {
    const sender = vi
      .fn<UploadSender>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(accept);
    const { invalidate, states } = await setup(sender);
    await waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
    await waitFor(async () =>
      expect(await states()).toMatchObject({ 'photo-a': 'pending' }),
    );
    expect(invalidate).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(async () =>
      expect(await states()).toMatchObject({ 'photo-a': 'done' }),
    );
  });

  it('leaves the queue without an owner after sign-out', async () => {
    const { queue, unmount } = await setup(accept);
    await waitFor(async () => expect(await queue.list()).toHaveLength(1));

    unmount();

    await waitFor(async () => expect(await queue.list()).toEqual([]));
  });
});
