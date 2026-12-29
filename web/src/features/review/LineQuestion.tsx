import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { formatQuantity } from '../../components/ui/format';
import { Money } from '../../components/ui/Money';
import { LineEditForm } from './LineEditForm';
import {
  initialLineValues,
  lineFieldErrors,
  toLineItemInput,
} from './review-form-values';
import type { ReviewQuestionProps } from './review-question';
import { ReviewFacts } from './ReviewFacts';
import { ReviewLink } from './ReviewLink';

/** Asks whether a line, or the arithmetic of a line, was read correctly. */
export function LineQuestion({
  flag,
  entry,
  isSubmitting,
  onSubmit,
}: ReviewQuestionProps<'low_confidence' | 'line_math'>) {
  const { t } = useTranslation();
  const { receipt } = entry;
  const [initialValues] = useState(() => initialLineValues(entry));
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isEdited = values !== initialValues;
  const isMath = flag.kind === 'line_math';

  function submitCorrection() {
    const problems = lineFieldErrors(values);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    void onSubmit({ action: 'correct', lineItem: toLineItemInput(values) });
  }

  return (
    <div className="flex flex-col gap-5">
      {isMath ? (
        <ReviewFacts
          facts={[
            {
              label: t('review.line.quantityTimesPrice'),
              value: (
                <>
                  {formatQuantity(flag.detail.quantity)} ×{' '}
                  <Money
                    value={flag.detail.unitPrice}
                    currency={receipt.currency}
                    narrow
                  />
                </>
              ),
            },
            {
              label: t('review.line.calculated'),
              value: (
                <Money
                  value={flag.detail.expectedTotal}
                  currency={receipt.currency}
                  narrow
                />
              ),
            },
            {
              label: t('review.line.printedTotal'),
              value: (
                <Money
                  value={flag.detail.lineTotal}
                  currency={receipt.currency}
                  narrow
                />
              ),
            },
          ]}
        />
      ) : null}
      <div className="flex flex-wrap gap-4">
        <Button
          variant={isEdited ? 'secondary' : 'primary'}
          className="min-h-15"
          loading={isSubmitting}
          onClick={() =>
            void onSubmit({ action: isMath ? 'accept' : 'confirm' })
          }
        >
          {isMath ? t('review.line.acceptTotal') : t('review.confirm')}
        </Button>
        <ReviewLink to={`/receipts/${receipt.id}`}>
          {t('review.openReceipt')}
        </ReviewLink>
      </div>
      <LineEditForm
        values={values}
        fieldErrors={errors}
        isSubmitting={isSubmitting}
        isEdited={isEdited}
        onChange={setValues}
        onSubmit={submitCorrection}
      />
    </div>
  );
}
