import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useReviewFlags } from '../../api/review';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { FlagResolutionCard } from './FlagResolutionCard';

/** Interactive queue to review and resolve open extraction and matching flags. */
export function ReviewQueuePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  // The largest page, so a link to one flag finds it in a long queue too.
  const flagsQuery = useReviewFlags({ limit: 100 });
  const [selected, setSelected] = useState(() => ({
    id: params.get('flag'),
    index: 0,
  }));

  const entries = flagsQuery.data?.items ?? [];
  const totalOpen = flagsQuery.data?.totalOpen ?? entries.length;
  const found = entries.findIndex(({ flag }) => flag.id === selected.id);
  // A resolved flag leaves the list; the one after it then takes its place.
  const safeIndex =
    found >= 0 ? found : entries.length ? selected.index % entries.length : 0;
  const currentEntry = entries[safeIndex];
  if (
    currentEntry &&
    (currentEntry.flag.id !== selected.id || safeIndex !== selected.index)
  ) {
    setSelected({ id: currentEntry.flag.id, index: safeIndex });
  }

  function select(index: number) {
    setSelected({ id: entries[index].flag.id, index });
  }

  function handleNext() {
    select((safeIndex + 1) % entries.length);
  }

  function handlePrevious() {
    select((safeIndex - 1 + entries.length) % entries.length);
  }

  return (
    <div className="flex flex-col gap-6">
      {!currentEntry ? <PageHeader title={t('review.title')} /> : null}

      {flagsQuery.isPending ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" showLabel label={t('review.loading')} />
        </div>
      ) : flagsQuery.isError ? (
        <ErrorState
          title={t('review.failed')}
          message={getErrorMessage(flagsQuery.error)}
          onRetry={() => {
            void flagsQuery.refetch();
          }}
        />
      ) : !currentEntry ? (
        <EmptyState
          title={t('review.emptyTitle')}
          description={t('review.emptyDescription')}
          action={
            <Link
              to="/receipts"
              className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 py-2 text-small font-medium text-on-accent hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t('review.browse')}
            </Link>
          }
        />
      ) : (
        <FlagResolutionCard
          key={currentEntry.flag.id}
          entry={currentEntry}
          index={safeIndex}
          totalInPage={entries.length}
          totalOpen={totalOpen}
          hasOthers={entries.length > 1}
          onPrevious={handlePrevious}
          onNext={handleNext}
        />
      )}
    </div>
  );
}
