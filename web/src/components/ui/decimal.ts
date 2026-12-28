export type DecimalKind = 'money' | 'quantity';

// The forms one decimal input may take, once normaliseDecimal has read it:
// digits with an optional fraction ("351", "351.9", "5."), or a fraction
// alone (".5"). The shapes are sign-agnostic; whether a quantity may
// be negative or zero is a semantic rule the server enforces.
const SHAPES: Record<DecimalKind, RegExp> = {
  money: /^-?(\d{1,10}(\.\d{0,2})?|\.\d{1,2})$/,
  quantity: /^-?(\d{1,9}(\.\d{0,3})?|\.\d{1,3})$/,
};

/**
 * The message shown when a decimal field cannot be sent, in the same
 * wording the API uses in its field errors.
 */
export function decimalMessage(kind: DecimalKind): string {
  return kind === 'money'
    ? 'enter a number with up to two decimal places, using . or , — such as 351.90'
    : 'enter a number with up to three decimal places, using . or , — such as 1.250';
}

// Thousands groups are read only where one reading is possible: the other
// separator follows them ("1.125,50", "1,407.25") or they repeat
// ("1.234.567"). The first group cannot start with a zero.
const GROUPED =
  /^-?[1-9]\d{0,2}(?:(?:\.\d{3})+,\d*|(?:,\d{3})+\.\d*|(?:\.\d{3}){2,}|(?:,\d{3}){2,})$/;

// One separator and three digits is a thousand to one person and a fraction
// to another. An amount has two decimals, so the field asks instead.
const AMBIGUOUS_MONEY = /^-?[1-9]\d{0,2}[.,]\d{3}$/;

/** The message shown when an amount can be read as a thousand or a fraction. */
export function ambiguousAmountMessage(value: string): string {
  const digits = value.trim().replace(/[.,]/, '');
  return `write ${digits}.00 if you mean thousands, or use at most two decimal places`;
}

/** The message shown when a quantity is zero or negative. */
export const positiveQuantityMessage =
  'must be positive with at most three decimal places';

/** Trims, drops thousands separators and turns the decimal comma into a dot; '' when blank. */
export function normaliseDecimal(value: string): string {
  const trimmed = value.trim();
  if (!GROUPED.test(trimmed)) return trimmed.replace(',', '.');
  const thousands = trimmed[trimmed.search(/[.,]/)];
  return trimmed.replaceAll(thousands, '').replace(',', '.');
}

/**
 * Returns why the value cannot be sent, or null when it can. Blank is
 * valid: required fields check for it separately. The quantity variant
 * also rejects zero and negative values, like the server does.
 */
export function validateDecimal(
  value: string,
  kind: DecimalKind,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (kind === 'money' && AMBIGUOUS_MONEY.test(trimmed)) {
    return ambiguousAmountMessage(trimmed);
  }
  const normalised = normaliseDecimal(trimmed);
  if (!SHAPES[kind].test(normalised)) {
    return decimalMessage(kind);
  }
  if (
    kind === 'quantity' &&
    (normalised.startsWith('-') || !/[1-9]/.test(normalised))
  ) {
    return positiveQuantityMessage;
  }
  return null;
}
