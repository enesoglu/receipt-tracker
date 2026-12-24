import { Input } from '../../components/ui/Input';
import { normaliseDecimal, validateDecimal } from '../../components/ui/decimal';
import { formatMoney } from '../../components/ui/format';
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
  onChange: (next: LineItemFormValues) => void;
}

export function LineItemEditorFields({
  values,
  currency,
  fieldErrors,
  onChange,
}: LineItemEditorFieldsProps) {
  const amount = (value: string) =>
    validateDecimal(value, 'money')
      ? ''
      : formatMoney(
          normaliseDecimal(value),
          currency,
          'en-US',
          '',
          'narrowSymbol',
        );
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="col-span-2">
        <Input
          label="Name"
          required
          value={values.name}
          error={pickFieldError(fieldErrors, 'name')}
          onChange={(event) =>
            onChange({ ...values, name: event.target.value })
          }
        />
      </div>
      <Input
        label="Quantity"
        inputMode="decimal"
        placeholder="e.g. 2"
        value={values.quantity}
        error={pickFieldError(fieldErrors, 'quantity')}
        onChange={(event) =>
          onChange({ ...values, quantity: event.target.value })
        }
      />
      <Input
        label="Unit"
        placeholder="e.g. kg"
        list="receipt-line-units"
        value={values.quantityUnit}
        error={pickFieldError(fieldErrors, 'quantityUnit', 'quantity_unit')}
        onChange={(event) =>
          onChange({ ...values, quantityUnit: event.target.value })
        }
      />
      <datalist id="receipt-line-units">
        {['ad', 'kg', 'g', 'l', 'ml'].map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <Input
        label="Price each"
        displayValue={amount(values.unitPrice)}
        inputMode="decimal"
        placeholder="e.g. 12.50"
        value={values.unitPrice}
        error={pickFieldError(fieldErrors, 'unitPrice', 'unit_price')}
        onChange={(event) =>
          onChange({ ...values, unitPrice: event.target.value })
        }
      />
      <Input
        label="Total"
        displayValue={amount(values.lineTotal)}
        inputMode="decimal"
        required
        placeholder="e.g. 25.00"
        value={values.lineTotal}
        error={pickFieldError(fieldErrors, 'lineTotal', 'line_total')}
        onChange={(event) =>
          onChange({ ...values, lineTotal: event.target.value })
        }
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
          Product code {values.productCode ? ` · ${values.productCode}` : ''}
        </summary>
        <Input
          label="Product code"
          placeholder="Optional barcode or PLU"
          value={values.productCode}
          error={pickFieldError(fieldErrors, 'productCode', 'product_code')}
          onChange={(event) =>
            onChange({ ...values, productCode: event.target.value })
          }
        />
      </details>
    </div>
  );
}
