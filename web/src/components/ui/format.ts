import { dateLocale, numberLocale } from '../../i18n/i18n';

export type DateDisplayFormat = 'date' | 'day' | 'datetime' | 'month';

/** Returns the current month in local calendar time as YYYY-MM. */
export function currentMonthKey() {
  return new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
}

/** formatMoney renders a decimal string with its two stored decimals and ISO 4217 currency. */
export function formatMoney(
  value: string | null | undefined,
  currency: string,
  locale = numberLocale(),
  fallback = '—',
  currencyDisplay: 'symbol' | 'narrowSymbol' = 'symbol',
  fractionDigits = 2,
): string {
  if (value == null) return fallback;
  const trimmed = value.trim();
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return fallback;
  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric)) return fallback;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay:
        currency.toUpperCase() === 'TRY' ? currencyDisplay : 'symbol',
      // By default the API's two decimals: a currency's own minor unit must
      // not drop (JPY) or add (KWD) digits to what was actually recorded.
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(numeric);
  } catch {
    return `${localDecimal(trimmed)} ${currency}`;
  }
}

/**
 * Writes a stored decimal string with the decimal mark of the current
 * language and changes nothing else: for sentences that name no currency and
 * for the start value of an edit field, which reads both marks back.
 */
export function localDecimal(value: string | null | undefined): string {
  if (!value?.includes('.')) return value ?? '';
  const mark = new Intl.NumberFormat(numberLocale())
    .formatToParts(0.5)
    .find(({ type }) => type === 'decimal')?.value;
  return value.replace('.', mark ?? '.');
}

/** Writes a whole number of percent, such as 12% or %12. */
export function formatPercent(percent: number): string {
  return new Intl.NumberFormat(numberLocale(), { style: 'percent' }).format(
    percent / 100,
  );
}

/** Strips redundant trailing zeros from a decimal quantity string, keeping only significant decimals. */
export function formatQuantity(
  value: string | null | undefined,
  fallback = '—',
): string {
  if (value == null) return fallback;
  const trimmed = value.trim();
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return fallback;
  if (!trimmed.includes('.')) return trimmed;
  return localDecimal(trimmed.replace(/\.?0+$/, ''));
}

/** Formats YYYY-MM-DD dates and YYYY-MM months as calendar values and RFC 3339 timestamps in local time. */
export function formatDateValue(
  value: string | null | undefined,
  format: DateDisplayFormat = 'date',
  locale = dateLocale(),
  fallback = '—',
): string {
  if (value == null) return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;

  if (format === 'month') {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(trimmed);
    if (!match) return fallback;
    const year = Number(match[1]);
    const month = Number(match[2]);
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  }

  if (format === 'date' || format === 'day') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const utcDate = new Date(Date.UTC(year, month - 1, day));
      if (
        utcDate.getUTCFullYear() !== year ||
        utcDate.getUTCMonth() !== month - 1 ||
        utcDate.getUTCDate() !== day
      ) {
        return fallback;
      }
      return new Intl.DateTimeFormat(locale, {
        year: format === 'day' ? undefined : 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(utcDate);
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return fallback;

  if (format === 'datetime') {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(parsed);
  }

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}
