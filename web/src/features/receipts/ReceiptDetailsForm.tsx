import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { formatApiError } from '../../api/errors';
import {
  useUpdateReceipt,
  type Receipt,
  type ReceiptUpdate,
} from '../../api/receipts';
import { Button } from '../../components/ui/Button';
import { normaliseDecimal, validateDecimal } from '../../components/ui/decimal';
import {
  formatDateValue,
  formatMoney,
  localDecimal,
} from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { FieldFlagNotice } from './FieldFlagNotice';
import { getOpenFlagsForField } from './flag-reasons';

function toFormValues(receipt: Receipt) {
  return {
    title: receipt.title.trim() || 'Home shopping',
    storeName: receipt.store?.name ?? '',
    branchName: receipt.branchName ?? '',
    purchasedOn: receipt.purchasedOn ?? '',
    purchasedTime: receipt.purchasedTime ?? '',
    currency: receipt.currency,
    subtotal: localDecimal(receipt.subtotal),
    taxTotal: localDecimal(receipt.taxTotal),
    total: localDecimal(receipt.total),
    invoiceNumber: receipt.invoiceNumber ?? '',
    ettn: receipt.ettn ?? '',
    sellerTaxNumber: receipt.sellerTaxNumber ?? '',
  };
}

type FormValues = ReturnType<typeof toFormValues>;
const amounts = ['subtotal', 'taxTotal', 'total'] as const;

function toReceiptUpdate(values: FormValues): ReceiptUpdate {
  return {
    title: values.title.trim(),
    storeName: values.storeName.trim() || null,
    branchName: values.branchName.trim() || null,
    purchasedOn: values.purchasedOn.trim() || null,
    purchasedTime: values.purchasedTime.trim() || null,
    currency: values.currency.trim().toUpperCase(),
    subtotal: normaliseDecimal(values.subtotal) || null,
    taxTotal: normaliseDecimal(values.taxTotal) || null,
    total: normaliseDecimal(values.total) || null,
    invoiceNumber: values.invoiceNumber.trim() || null,
    ettn: values.ettn.trim() || null,
    sellerTaxNumber: values.sellerTaxNumber.trim() || null,
  };
}

interface ReceiptDetailsFormProps {
  receipt: Receipt;
  onSave: () => void;
  onCancel: () => void;
  children?: ReactNode;
}

export function ReceiptDetailsForm({
  receipt,
  onSave,
  onCancel,
  children,
}: ReceiptDetailsFormProps) {
  const updateReceipt = useUpdateReceipt(receipt.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const currencyDetails = useRef<HTMLDetailsElement>(null);
  const [draft, setDraft] = useState<Partial<FormValues>>({});
  const values = { ...toFormValues(receipt), ...draft };
  const [error, setError] = useState<ReturnType<typeof formatApiError> | null>(
    null,
  );

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    if (error?.fieldErrors.currency && currencyDetails.current) {
      currencyDetails.current.open = true;
    }
  }, [error]);

  function field(name: keyof FormValues, ...keys: string[]) {
    return {
      value: values[name],
      error: [name, ...keys]
        .map((key) => error?.fieldErrors[key])
        .find(Boolean),
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        const value = event.target.value;
        setDraft((previous) => ({ ...previous, [name]: value }));
      },
    };
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const fieldErrors: Record<string, string> = {};
    if (!values.title.trim()) fieldErrors.title = 'Enter a receipt note.';
    if (!/^[a-z]{3}$/i.test(values.currency.trim())) {
      fieldErrors.currency = 'Enter a three-letter currency code, such as TRY.';
    }
    for (const name of amounts) {
      const problem = validateDecimal(values[name], 'money');
      if (problem) fieldErrors[name] = problem;
    }
    if (Object.keys(fieldErrors).length) {
      setError({
        title: 'Bad Request',
        message: 'Check the highlighted fields.',
        fieldErrors,
      });
      return;
    }
    try {
      await updateReceipt.mutateAsync(toReceiptUpdate(values));
      onSave();
    } catch (problem) {
      setError(formatApiError(problem));
    }
  }

  const currency = field('currency');
  const amount = (name: (typeof amounts)[number]) =>
    validateDecimal(values[name], 'money')
      ? ''
      : formatMoney(
          normaliseDecimal(values[name]),
          values.currency,
          undefined,
          '',
          'narrowSymbol',
        );

  return (
    <form
      noValidate
      onSubmit={(event) => void save(event)}
      className="grid gap-5"
    >
      <div>
        <h1 className="receipt-screen-heading" tabIndex={-1} ref={heading}>
          Edit details
        </h1>
        <p className="mt-2 text-quiet">
          These are the values read from the photo.
        </p>
      </div>
      {children}
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <Input
            label="Store"
            placeholder="Store name"
            {...field('storeName', 'store_name', 'store')}
          />
          <FieldFlagNotice
            flags={getOpenFlagsForField(receipt.flags, 'store')}
          />
        </div>
        <Input label="Branch" {...field('branchName', 'branch_name')} />
        <div className="min-w-0">
          <Input
            label="Date"
            type="date"
            displayValue={formatDateValue(
              values.purchasedOn,
              'date',
              undefined,
              '',
            )}
            {...field('purchasedOn', 'purchased_on')}
          />
          <FieldFlagNotice
            flags={getOpenFlagsForField(receipt.flags, 'purchased_on')}
          />
        </div>
        <Input
          label="Time"
          type="time"
          displayValue={values.purchasedTime.slice(0, 5)}
          {...field('purchasedTime', 'purchased_time')}
        />
      </div>
      <Input
        label="Note"
        required
        placeholder="Home shopping"
        {...field('title')}
      />
      <div className="grid grid-cols-3 gap-4">
        <Input
          label="Subtotal"
          placeholder={localDecimal('0.00')}
          inputMode="decimal"
          displayValue={amount('subtotal')}
          {...field('subtotal')}
        />
        <Input
          label="Tax"
          placeholder={localDecimal('0.00')}
          inputMode="decimal"
          displayValue={amount('taxTotal')}
          {...field('taxTotal', 'tax_total')}
        />
        <Input
          label="Total"
          placeholder={localDecimal('0.00')}
          inputMode="decimal"
          displayValue={amount('total')}
          {...field('total')}
        />
      </div>
      <FieldFlagNotice flags={getOpenFlagsForField(receipt.flags, 'total')} />
      <div className="grid grid-cols-2 gap-4">
        <Input label="Invoice number" {...field('invoiceNumber')} />
        <Input
          label="Seller tax number"
          placeholder="10 digits"
          hint="Printed as VKN"
          inputMode="numeric"
          {...field('sellerTaxNumber')}
        />
      </div>
      <Input
        label="ETTN"
        placeholder="Long code under the invoice number"
        hint="Needed only to open the e-archive copy"
        {...field('ettn')}
      />
      {error ? (
        <p role="alert" className="text-small text-error">
          {error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-4">
        <Button
          type="submit"
          loading={updateReceipt.isPending}
          className="min-h-15 min-w-45"
        >
          Save
        </Button>
        <Button
          variant="secondary"
          disabled={updateReceipt.isPending}
          onClick={onCancel}
          className="min-h-15 min-w-32"
        >
          Cancel
        </Button>
        <details
          ref={currencyDetails}
          className="text-small text-quiet sm:ml-auto"
        >
          <summary className="flex min-h-11 cursor-pointer items-center gap-2">
            Currency <span>{values.currency}</span>
          </summary>
          <Input label="Currency" required placeholder="TRY" {...currency} />
        </details>
      </div>
    </form>
  );
}
