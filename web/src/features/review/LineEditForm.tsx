import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { type LineEditValues } from './review-form-values';

interface LineEditFormProps {
  values: LineEditValues;
  fieldErrors: Record<string, string>;
  isSubmitting: boolean;
  isEdited: boolean;
  onChange: (next: LineEditValues) => void;
  onSubmit: () => void;
}

function pickFieldError(
  fieldErrors: Record<string, string>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    if (fieldErrors[key]) {
      return fieldErrors[key];
    }
  }
  return undefined;
}

export function LineEditForm({
  values,
  fieldErrors,
  isSubmitting,
  isEdited,
  onChange,
  onSubmit,
}: LineEditFormProps) {
  const { t } = useTranslation();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      aria-label={t('review.line.correct')}
      className="flex flex-col gap-4"
    >
      <h2 className="font-semibold">{t('review.line.correct')}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Input
            label={t('review.line.itemName')}
            required
            value={values.name}
            error={pickFieldError(fieldErrors, 'name')}
            onChange={(event) =>
              onChange({ ...values, name: event.target.value })
            }
          />
        </div>
        <Input
          label={t('common.quantity')}
          value={values.quantity}
          error={pickFieldError(fieldErrors, 'quantity')}
          onChange={(event) =>
            onChange({ ...values, quantity: event.target.value })
          }
        />
        <Input
          label={t('common.unit')}
          value={values.quantityUnit}
          error={pickFieldError(fieldErrors, 'quantityUnit')}
          onChange={(event) =>
            onChange({ ...values, quantityUnit: event.target.value })
          }
        />
        <Input
          label={t('review.line.unitPrice')}
          value={values.unitPrice}
          error={pickFieldError(fieldErrors, 'unitPrice')}
          onChange={(event) =>
            onChange({ ...values, unitPrice: event.target.value })
          }
        />
        <Input
          label={t('review.line.lineTotal')}
          required
          value={values.lineTotal}
          error={pickFieldError(fieldErrors, 'lineTotal')}
          onChange={(event) =>
            onChange({ ...values, lineTotal: event.target.value })
          }
        />
        <div className="sm:col-span-2">
          <Input
            label={t('receipts.lines.productCode')}
            value={values.productCode}
            error={pickFieldError(fieldErrors, 'productCode')}
            onChange={(event) =>
              onChange({ ...values, productCode: event.target.value })
            }
          />
        </div>
      </div>
      <div>
        <Button
          type="submit"
          variant={isEdited ? 'primary' : 'secondary'}
          className="min-h-15"
          loading={isSubmitting}
        >
          {t('review.line.save')}
        </Button>
      </div>
    </form>
  );
}
