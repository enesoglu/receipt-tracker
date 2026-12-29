import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { normaliseDecimal, validateDecimal } from '../../components/ui/decimal';
import { localDecimal } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { formatFlaggedFieldLabel } from '../receipts/flag-reasons';
import type { ReviewQuestionProps } from './review-question';
import { ReviewFacts } from './ReviewFacts';
import { ReviewLink } from './ReviewLink';

/** Asks whether a store, date or total was read correctly, or whether a store is new. */
export function HeaderFieldQuestion({
  flag,
  entry: { receipt },
  isSubmitting,
  onSubmit,
}: ReviewQuestionProps<'low_confidence' | 'new_store'>) {
  const isNewStore = flag.kind === 'new_store';
  const field = flag.detail.field;
  const fieldLabel = formatFlaggedFieldLabel(field);
  const storeName = receipt.store?.name ?? '';
  const [initialValue] = useState(() =>
    isNewStore
      ? // The correction starts from the name the receipt printed; when the
        // flag carries none, from the store that was created for it.
        flag.detail.name || storeName
      : field === 'purchased_on'
        ? (receipt.purchasedOn ?? '')
        : field === 'total'
          ? localDecimal(receipt.total)
          : storeName,
  );
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const isEdited = value.trim() !== initialValue;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    if (field === 'total') {
      const problem = validateDecimal(trimmed, 'money');
      setError(problem);
      if (problem) return;
      void onSubmit({ action: 'correct', total: normaliseDecimal(trimmed) });
    } else if (field === 'purchased_on') {
      void onSubmit({ action: 'correct', purchasedOn: trimmed });
    } else {
      void onSubmit({ action: 'correct', storeName: trimmed });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <ReviewFacts
        facts={[
          {
            label: isNewStore ? 'Printed store name' : `${fieldLabel} as read`,
            value:
              field === 'purchased_on' ? (
                <DateText value={receipt.purchasedOn} fallback="Missing" />
              ) : field === 'total' ? (
                <Money
                  value={receipt.total}
                  currency={receipt.currency}
                  fallback="Missing"
                  narrow
                />
              ) : (
                initialValue || 'Unknown store'
              ),
          },
        ]}
      />
      <Input
        label={
          isNewStore
            ? 'Correct store name'
            : `Correct ${fieldLabel.toLowerCase()}`
        }
        required
        type={field === 'purchased_on' ? 'date' : 'text'}
        placeholder={field === 'total' ? localDecimal('0.00') : ''}
        error={error ?? undefined}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
        }}
      />
      <div className="mt-3 flex flex-wrap gap-3">
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:flex-wrap">
          <Button
            variant={isEdited ? 'secondary' : 'primary'}
            className="min-h-15 px-3 text-balance sm:px-4"
            loading={isSubmitting}
            onClick={() => void onSubmit({ action: 'confirm' })}
          >
            {isNewStore ? 'Confirm new store' : 'Confirm as extracted'}
          </Button>
          <Button
            type="submit"
            variant={isEdited ? 'primary' : 'secondary'}
            className="min-h-15 px-3 text-balance sm:px-4"
            loading={isSubmitting}
          >
            Save correction
          </Button>
        </div>
        <ReviewLink to={`/receipts/${receipt.id}`}>Open receipt</ReviewLink>
      </div>
    </form>
  );
}
