import { getErrorMessage } from '../../api/errors';
import { useReceipt } from '../../api/receipts';
import { DateText } from '../../components/ui/DateText';
import { ErrorState } from '../../components/ui/ErrorState';
import { Money } from '../../components/ui/Money';
import { Spinner } from '../../components/ui/Spinner';
import { ReceiptPhoto } from '../receipts/ReceiptPhoto';
import { ReviewFacts } from './ReviewFacts';
import { ReviewLink } from './ReviewLink';

interface DuplicateReceiptProps {
  receiptId: string;
  title: string;
  linkText: string;
}

/** One of the two receipts in a duplicate comparison. */
export function DuplicateReceipt({
  receiptId,
  title,
  linkText,
}: DuplicateReceiptProps) {
  const receiptQuery = useReceipt(receiptId);
  const receipt = receiptQuery.data;
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-4">
      <h2 className="text-heading font-bold">{title}</h2>
      {receipt ? (
        <>
          <ReviewFacts
            facts={[
              { label: 'Store', value: receipt.store?.name ?? 'Unknown store' },
              {
                label: 'Date',
                value: (
                  <DateText value={receipt.purchasedOn} fallback="No date" />
                ),
              },
              {
                label: 'Total',
                value: (
                  <Money
                    value={receipt.total}
                    currency={receipt.currency}
                    fallback="No total"
                    narrow
                  />
                ),
              },
              { label: 'Items', value: receipt.lineItems.length },
              {
                label: 'Added',
                value: <DateText value={receipt.createdAt} format="datetime" />,
              },
            ]}
          />
          <ReceiptPhoto receipt={receipt} mode="compare" />
        </>
      ) : receiptQuery.isError ? (
        <ErrorState
          title="Could not load this receipt"
          message={getErrorMessage(receiptQuery.error)}
          onRetry={() => void receiptQuery.refetch()}
        />
      ) : (
        <Spinner label="Loading receipt..." showLabel />
      )}
      <div>
        <ReviewLink to={`/receipts/${receiptId}`}>{linkText}</ReviewLink>
      </div>
    </section>
  );
}
