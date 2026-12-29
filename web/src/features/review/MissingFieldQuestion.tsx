import { useState, type FormEvent, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { normaliseDecimal, validateDecimal } from '../../components/ui/decimal';
import { formatDateValue, localDecimal } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import type { ReviewQuestionProps } from './review-question';
import { ReviewLink } from './ReviewLink';

function localDate(daysAgo: number) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toLocaleDateString('sv-SE');
}

/** Asks for a date or total that could not be read. */
export function MissingFieldQuestion({
  flag,
  entry: { receipt },
  isSubmitting,
  onSubmit,
  actionBarRef,
}: ReviewQuestionProps<'missing_field'> & {
  actionBarRef: Ref<HTMLDivElement>;
}) {
  const { t } = useTranslation();
  const isDate = flag.detail.field === 'purchased_on';
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    if (isDate) {
      void onSubmit({ action: 'correct', purchasedOn: trimmed });
      return;
    }
    const problem = validateDecimal(trimmed, 'money');
    setError(problem);
    if (problem) return;
    void onSubmit({ action: 'correct', total: normaliseDecimal(trimmed) });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        label={isDate ? t('common.date') : t('common.total')}
        required
        type={isDate ? 'date' : 'text'}
        inputMode={isDate ? undefined : 'decimal'}
        placeholder={isDate ? '' : localDecimal('0.00')}
        displayValue={
          isDate ? formatDateValue(value, 'date', undefined, '') : undefined
        }
        error={error ?? undefined}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
        }}
      />
      {isDate ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setValue(localDate(0))}
          >
            {t('review.missing.today')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setValue(localDate(1))}
          >
            {t('review.missing.yesterday')}
          </Button>
        </div>
      ) : null}
      <div
        ref={actionBarRef}
        className="receipt-review-actions fixed inset-x-0 bottom-0 z-10 grid gap-2 border-t border-line bg-paper px-5 pt-2 pb-5 sm:static sm:mt-4 sm:flex sm:flex-row-reverse sm:flex-wrap sm:justify-end sm:gap-4 sm:border-0 sm:p-0"
      >
        <Button
          variant="ghost"
          loading={isSubmitting}
          onClick={() => void onSubmit({ action: 'accept' })}
        >
          {t('review.missing.leaveEmpty')}
        </Button>
        <Button type="submit" loading={isSubmitting} className="min-h-15">
          {isDate
            ? t('review.missing.saveDate')
            : t('review.missing.saveTotal')}
        </Button>
      </div>
      <div>
        <ReviewLink to={`/receipts/${receipt.id}`}>
          {t('review.openReceipt')}
        </ReviewLink>
      </div>
    </form>
  );
}
