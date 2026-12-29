import type { ReviewFlagEntry } from '../../api/review';
import type { components } from '../../api/schema.gen';
import {
  decimalMessage,
  normaliseDecimal,
  validateDecimal,
} from '../../components/ui/decimal';
import { formatQuantity, localDecimal } from '../../components/ui/format';

type LineItemInput = components['schemas']['LineItemInput'];

export interface LineEditValues {
  name: string;
  quantity: string;
  quantityUnit: string;
  unitPrice: string;
  lineTotal: string;
  productCode: string;
}

function toNullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** A decimal field is sent trimmed, in dot form; blank means null. */
function toNullableAmount(value: string): string | null {
  const normalised = normaliseDecimal(value);
  return normalised.length > 0 ? normalised : null;
}

/** The line as it was read, falling back to the amounts the flag carries. */
export function initialLineValues({
  flag,
  lineItem,
}: ReviewFlagEntry): LineEditValues {
  const detail = flag.kind === 'line_math' ? flag.detail : null;
  return {
    name: lineItem?.name ?? '',
    quantity: formatQuantity(lineItem?.quantity ?? detail?.quantity, ''),
    quantityUnit: lineItem?.quantityUnit ?? '',
    unitPrice: localDecimal(lineItem?.unitPrice ?? detail?.unitPrice),
    lineTotal: localDecimal(lineItem?.lineTotal ?? detail?.lineTotal),
    productCode: lineItem?.productCode ?? '',
  };
}

export function toLineItemInput(values: LineEditValues): LineItemInput {
  return {
    name: values.name.trim(),
    quantity: toNullableAmount(values.quantity),
    quantityUnit: toNullable(values.quantityUnit),
    unitPrice: toNullableAmount(values.unitPrice),
    lineTotal: normaliseDecimal(values.lineTotal),
    productCode: toNullable(values.productCode),
  };
}

/**
 * Returns the problems that stop a line correction from being sent, by
 * field. The line total is required, so blank counts as a problem.
 */
export function lineFieldErrors(
  values: LineEditValues,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const totalProblem = values.lineTotal.trim()
    ? validateDecimal(values.lineTotal, 'money')
    : decimalMessage('money');
  if (totalProblem) {
    errors.lineTotal = totalProblem;
  }
  const quantityProblem = validateDecimal(values.quantity, 'quantity');
  if (quantityProblem) {
    errors.quantity = quantityProblem;
  }
  const unitPriceProblem = validateDecimal(values.unitPrice, 'money');
  if (unitPriceProblem) {
    errors.unitPrice = unitPriceProblem;
  }
  return errors;
}
