import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../api/query-keys';
import { getUploadQueue, type UploadQueue } from '../../api/upload-queue';
import { requestUploadSync } from '../../sw/upload-sync';

/**
 * Sends the signed-in user's waiting photos when the app opens and when
 * the connection returns, whichever page is open. After a sign-out the
 * queue has no owner, so it sends nothing under the next session.
 */
export function useResumeUploads(
  userId: string,
  getQueue: () => Promise<UploadQueue> = getUploadQueue,
): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;

    async function resume() {
      const queue = await getQueue();
      if (!active) return;
      queue.setOwner(userId);
      const startedAt = Date.now();
      await queue.resume(startedAt);
      if (!active) return;
      const items = await queue.list();
      if (items.some((item) => (item.uploadedAt ?? 0) >= startedAt)) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.receipts.all,
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.pipeline.all,
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.settings.usage,
        });
      }
      if (items.some((item) => item.state === 'pending')) {
        // The drain could not finish: the service worker keeps trying.
        requestUploadSync();
      }
    }

    const handleOnline = () => void resume();
    window.addEventListener('online', handleOnline);
    void resume();
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      void getQueue().then((queue) => queue.setOwner(null));
    };
  }, [userId, getQueue, queryClient]);
}
