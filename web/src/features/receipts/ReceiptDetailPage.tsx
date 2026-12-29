import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useReceipt } from '../../api/receipts';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Spinner } from '../../components/ui/Spinner';
import { ReceiptDetailContent } from './ReceiptDetailContent';

/** Displays a receipt's images, editable metadata, line items, and review flag context. */
export function ReceiptDetailPage() {
  const { t } = useTranslation();
  const { receiptId } = useParams();
  const receiptQuery = useReceipt(receiptId);
  const [params, setParams] = useSearchParams();
  const opensDetails = params.get('edit') === 'details';
  const [editingReceipt, setEditingReceipt] = useState<string | null>(
    opensDetails && receiptId ? receiptId : null,
  );
  const [savedReceipt, setSavedReceipt] = useState<string | null>(null);

  // The address asks once; a reload or going back shows the receipt itself.
  useEffect(() => {
    if (opensDetails) setParams({}, { replace: true });
  }, [opensDetails, setParams]);

  if (!receiptId) {
    return (
      <ErrorState
        title={t('receipts.detail.notFoundTitle')}
        message={t('receipts.detail.missingId')}
      />
    );
  }

  if (receiptQuery.isPending) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" showLabel label={t('receipts.detail.loading')} />
      </div>
    );
  }

  if (receiptQuery.isError) {
    return (
      <ErrorState
        title={t('receipts.detail.failed')}
        message={getErrorMessage(receiptQuery.error)}
        onRetry={() => {
          void receiptQuery.refetch();
        }}
      />
    );
  }

  if (!receiptQuery.data) {
    return (
      <EmptyState
        title={t('receipts.detail.notFoundTitle')}
        description={t('receipts.detail.notFoundDescription')}
        action={
          <Link
            to="/receipts"
            className="inline-flex min-h-11 items-center text-small font-medium text-accent underline underline-offset-2"
          >
            {t('receipts.detail.back')}
          </Link>
        }
      />
    );
  }

  return (
    <ReceiptDetailContent
      key={receiptQuery.data.id}
      receipt={receiptQuery.data}
      editing={editingReceipt === receiptId}
      saved={savedReceipt === receiptId}
      onEdit={() => {
        setSavedReceipt(null);
        setEditingReceipt(receiptId);
      }}
      onCancel={() => setEditingReceipt(null)}
      onSave={() => {
        setSavedReceipt(receiptId);
        setEditingReceipt(null);
      }}
      isRefreshing={receiptQuery.isFetching}
      onRefresh={() => {
        void receiptQuery.refetch();
      }}
    />
  );
}
