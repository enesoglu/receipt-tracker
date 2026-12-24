import { Button } from '../../components/ui/Button';
import { DuplicateReceipt } from './DuplicateReceipt';
import type { ReviewQuestionProps } from './review-question';

/** Compares a receipt with the one it may repeat. */
export function DuplicateQuestion({
  flag,
  entry: { receipt },
  isSubmitting,
  onSubmit,
}: ReviewQuestionProps<'possible_duplicate'>) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button
          className="min-h-15"
          loading={isSubmitting}
          onClick={() => void onSubmit({ action: 'accept' })}
        >
          Keep both receipts
        </Button>
        <p className="min-w-0 text-pretty text-quiet">
          To delete one, open it and choose Delete in its menu.
        </p>
      </div>
      <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 xl:gap-x-16">
        <DuplicateReceipt
          receiptId={receipt.id}
          title="This receipt"
          linkText="Open this receipt"
        />
        <DuplicateReceipt
          receiptId={flag.detail.otherReceiptId}
          title="The other receipt"
          linkText="Open the other receipt"
        />
      </div>
    </div>
  );
}
