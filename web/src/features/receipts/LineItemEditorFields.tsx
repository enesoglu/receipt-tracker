import { useTranslation } from 'react-i18next';
import { Input } from '../../components/ui/Input';
import { normaliseDecimal, validateDecimal } from '../../components/ui/decimal';
import { formatMoney, localDecimal } from '../../components/ui/format';
import { type LineItemFormValues } from './line-item-form-values';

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

interface LineItemEditorFieldsProps {
  values: LineItemFormValues;
  currency: string;
  fieldErrors: Record<string, string>;
  onChange: (change: Partial<LineItemFormValues>) => void;
}

export function LineItemEditorFields({
  values,
  currency,
  fieldErrors,
  onChange,
}: LineItemEditorFieldsProps) {
  const { t } = useTranslation();
  const amount = (value: string) =>
    validateDecimal(value, 'money')
      ? ''
      : formatMoney(
          normaliseDecimal(value),
          currency,
          undefined,
          '',
          'narrowSymbol',
        );
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="col-span-2">
        <Input
          label={t('receipts.lines.name')}
          required
          value={values.name}
          error={pickFieldError(fieldErrors, 'name')}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </div>
      <Input
        label={t('common.quantity')}
        inputMode="decimal"
        placeholder={t('receipts.lines.example', { value: 2 })}
        value={values.quantity}
        error={pickFieldError(fieldErrors, 'quantity')}
        onChange={(event) => onChange({ quantity: event.target.value })}
      />
      <Input
        label={t('common.unit')}
        placeholder={t('receipts.lines.example', { value: 'kg' })}
        list="receipt-line-units"
        value={values.quantityUnit}
        error={pickFieldError(fieldErrors, 'quantityUnit', 'quantity_unit')}
        onChange={(event) => onChange({ quantityUnit: event.target.value })}
      />
      <datalist id="receipt-line-units">
        {['ad', 'kg', 'g', 'l', 'ml'].map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <Input
        label={t('receipts.lines.priceEach')}
        displayValue={amount(values.unitPrice)}
        inputMode="decimal"
        placeholder={t('receipts.lines.example', {
          value: localDecimal('12.50'),
        })}
        value={values.unitPrice}
        error={pickFieldError(fieldErrors, 'unitPrice', 'unit_price')}
        onChange={(event) => onChange({ unitPrice: event.target.value })}
      />
      <Input
        label={t('common.total')}
        displayValue={amount(values.lineTotal)}
        inputMode="decimal"
        required
        placeholder={t('receipts.lines.example', {
          value: localDecimal('25.00'),
        })}
        value={values.lineTotal}
        error={pickFieldError(fieldErrors, 'lineTotal', 'line_total')}
        onChange={(event) => onChange({ lineTotal: event.target.value })}
      />
      <details
        open={
          pickFieldError(fieldErrors, 'productCode', 'product_code')
            ? true
            : undefined
        }
        className="col-span-2 text-small text-quiet"
      >
        <summary className="flex min-h-11 cursor-pointer items-center gap-2">
          {t('receipts.lines.productCode')}{' '}
          {values.productCode ? ` · ${values.productCode}` : ''}
        </summary>
        <Input
          label={t('receipts.lines.productCode')}
          placeholder={t('receipts.lines.productCodeHint')}
          value={values.productCode}
          error={pickFieldError(fieldErrors, 'productCode', 'product_code')}
          onChange={(event) => onChange({ productCode: event.target.value })}
        />
      </details>
    </div>
  );
}
