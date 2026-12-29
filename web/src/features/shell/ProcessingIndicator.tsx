import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePipeline, type PipelinePage } from '../../api/pipeline';
import { queryKeys } from '../../api/query-keys';

const POLL_INTERVAL_MS = 2000;

/**
 * Counts the receipts still working through the pipeline: without ids the
 * pipeline endpoint returns exactly the signed-in user's unsettled ones.
 */
function unsettledCount(page: PipelinePage | undefined): number {
  return page?.items.length ?? 0;
}

/**
 * Shell-wide processing activity: shows how many receipts are queued,
 * extracting, matching or waiting for quota, and links to the upload
 * screen. It polls every 2 seconds while any are unsettled and stops at
 * zero. Nothing renders at zero or on error — a passive indicator never
 * interrupts a screen — and nothing animates: the only thing that changes
 * between renders is the count.
 */
export function ProcessingIndicator() {
  const { t } = useTranslation();
  const pipelineQuery = usePipeline(undefined, {
    refetchInterval: (data, isError) =>
      isError || unsettledCount(data) === 0 ? false : POLL_INTERVAL_MS,
  });
  const count = unsettledCount(pipelineQuery.data);

  // A receipt that settles changes the list, the totals and the review queue
  // on whatever screen is open.
  const queryClient = useQueryClient();
  const previousCount = useRef(count);
  useEffect(() => {
    if (count < previousCount.current) {
      for (const queryKey of [
        queryKeys.receipts.all,
        queryKeys.reports.all,
        queryKeys.reviewFlags.all,
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    }
    previousCount.current = count;
  }, [count, queryClient]);

  if (count === 0) return null;

  return (
    <Link
      to="/upload"
      className="inline-flex min-h-11 items-center gap-2 text-small font-medium text-ink hover:underline"
    >
      <span className="size-3 rounded-full bg-accent-text" aria-hidden="true" />
      <span>{t('shell.processing', { count })}</span>
    </Link>
  );
}
