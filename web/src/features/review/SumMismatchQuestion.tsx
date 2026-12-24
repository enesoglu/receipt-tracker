import { Link } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useReceipt } from '../../api/receipts';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { Money } from '../../components/ui/Money';
import { Spinner } from '../../components/ui/Spinner';
import type { ReviewQuestionProps } from './review-question';
import { ReviewFacts } from './ReviewFacts';
import { ReviewLink } from './ReviewLink';

/** Shows the lines beside the total they do not add up to, so the wrong one can be found. */
export function SumMismatchQuestion({
  flag,
  entry: { receipt },
  isSubmitting,
  onSubmit,
}: ReviewQuestionProps<'sum_mismatch'>) {
  const receiptQuery = useReceipt(receipt.id);
  const { currency } = receipt;

  return (
    <div className="flex flex-col gap-5">
      <ReviewFacts
        facts={[
          {
            label: 'Lines together',
            value: (
              <Money value={flag.detail.lineSum} currency={currency} narrow />
            ),
          },
          {
            label: 'Receipt total',
            value: (
              <Money value={flag.detail.total} currency={currency} narrow />
            ),
          },
          {
            label: 'Difference',
            value: (
              <Money
                value={flag.detail.difference}
                currency={currency}
                narrow
              />
            ),
          },
        ]}
      />
      <div className="flex flex-wrap gap-4">
        <Button
          className="min-h-15"
          loading={isSubmitting}
          onClick={() => void onSubmit({ action: 'accept' })}
        >
          Accept difference
        </Button>
        <ReviewLink to={`/receipts/${receipt.id}?edit=details`}>
          Correct the total
        </ReviewLink>
      </div>
      <div>
        <h2 className="font-semibold">Choose a line to correct it</h2>
        {receiptQuery.data ? (
          <ul
            aria-label="Lines"
            className="mt-2 divide-y divide-line border-y border-line"
          >
            {receiptQuery.data.lineItems.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/receipts/${receipt.id}?line=${item.id}`}
                  className="flex min-h-13 items-center justify-between gap-4 py-2 hover:underline"
                >
                  <span className="min-w-0 wrap-anywhere">{item.name}</span>
                  <span className="flex items-center gap-3">
                    <Money value={item.lineTotal} currency={currency} narrow />
                    <span aria-hidden="true" className="text-quiet">
                      ›
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : receiptQuery.isError ? (
          <ErrorState
            title="Could not load the lines"
            message={getErrorMessage(receiptQuery.error)}
            onRetry={() => void receiptQuery.refetch()}
          />
        ) : (
          <Spinner label="Loading lines..." showLabel />
        )}
      </div>
    </div>
  );
}
