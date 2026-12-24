import { formatMoney } from './format';

export interface MoneyProps {
  value: string | null | undefined;
  currency: string;
  locale?: string;
  fallback?: string;
  className?: string;
  narrow?: boolean;
}

/** Formats a decimal money string with its ISO 4217 currency via Intl.NumberFormat. */
export function Money({
  value,
  currency,
  locale = 'en-US',
  fallback = '—',
  className = '',
  narrow = false,
}: MoneyProps) {
  const formatted = formatMoney(
    value,
    currency,
    locale,
    fallback,
    narrow ? 'narrowSymbol' : 'symbol',
  );
  const isEmpty = formatted === fallback;
  const liraSymbol = narrow && formatted.startsWith('₺');

  return (
    <span
      className={`${narrow ? '' : 'tabular-nums'} ${isEmpty ? 'text-muted' : ''} ${className}`.trim()}
    >
      {liraSymbol ? (
        <>
          <span className="font-normal">₺</span>
          {formatted.slice(1)}
        </>
      ) : (
        formatted
      )}
    </span>
  );
}
