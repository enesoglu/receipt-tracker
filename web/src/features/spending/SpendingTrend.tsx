import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Money } from '../../components/ui/Money';
import { formatMoney } from '../../components/ui/format';
import { dateLocale } from '../../i18n/i18n';
import type { CurrencyMonthlySpendingGroup } from './spending-helpers';

/** The bars are month-selection buttons; exact totals and receipt counts are available below. */
export function SpendingTrend({
  group,
  activeMonth,
  onSelectMonth,
  chartMonths,
  onChangeChartMonths,
  receiptsHref,
  exclusionNotice,
}: {
  group: CurrencyMonthlySpendingGroup;
  activeMonth: string | undefined;
  onSelectMonth: (month: string) => void;
  chartMonths: number;
  onChangeChartMonths?: (months: number) => void;
  receiptsHref?: string;
  exclusionNotice?: ReactNode;
}) {
  const { t } = useTranslation();
  const shortMonth = new Intl.DateTimeFormat(dateLocale(), {
    month: 'short',
    timeZone: 'UTC',
  });
  const selectedIndex = group.rows.findIndex(
    ({ month }) => month === activeMonth,
  );
  const receiptCount = group.rows[selectedIndex]?.receiptCount ?? 0;
  const start = Math.max(
    0,
    Math.min(selectedIndex, group.rows.length - chartMonths),
  );
  const plotted = group.rows.slice(start, start + chartMonths);
  const maximum = Math.max(
    0,
    ...plotted.map(({ amountNumeric }) => amountNumeric),
  );
  const minimum = Math.min(
    0,
    ...plotted.map(({ amountNumeric }) => amountNumeric),
  );
  const span = maximum - minimum || 1;

  return (
    <section
      aria-label={t('spending.monthly', { currency: group.currency })}
      className="-mt-3 min-w-0 md:-mt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="min-w-0 break-words text-figure font-extrabold tracking-headline lg:text-total">
          <Money
            narrow
            value={group.rows[selectedIndex]?.amount}
            currency={group.currency}
          />
        </h2>
        {receiptsHref ? (
          <Link
            to={receiptsHref}
            className="inline-flex min-h-11 items-center rounded-control border-2 border-ink px-3 font-semibold md:min-h-13 md:px-5"
          >
            {t('common.showReceipts')}
          </Link>
        ) : null}
      </div>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 md:py-2">
        <div className="text-small text-quiet md:text-body">
          <p>
            {t('spending.receiptsIn', {
              count: receiptCount,
              month: group.rows[selectedIndex]?.monthLabel ?? '',
            })}
          </p>
          {exclusionNotice}
        </div>
        {onChangeChartMonths ? (
          <div
            role="group"
            aria-label={t('spending.chartPeriod')}
            className="flex gap-6"
          >
            {[6, 12].map((months) => (
              <button
                key={months}
                type="button"
                aria-pressed={chartMonths === months}
                onClick={() => onChangeChartMonths(months)}
                className={`inline-flex min-h-11 items-center gap-2 px-1 ${chartMonths === months ? 'font-bold before:size-2 before:rounded-full before:bg-accent-text' : 'text-quiet'}`}
              >
                {months === 6 ? t('spending.sixMonths') : t('spending.year')}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div
        className={`grid gap-x-2 gap-y-3 pt-6 lg:gap-x-5 ${chartMonths === 6 ? 'grid-cols-6' : 'grid-cols-6 md:grid-cols-12'}`}
      >
        {plotted.map((row) => {
          const selected = row.month === activeMonth;
          const exactAmount = formatMoney(
            row.amount,
            group.currency,
            undefined,
            '—',
            'narrowSymbol',
          );
          const chartAmount = formatMoney(
            row.amount,
            group.currency,
            undefined,
            '—',
            'narrowSymbol',
            0,
          );
          const barHeight = (Math.abs(row.amountNumeric) / span) * 100;
          const baseline = (-minimum / span) * 100;
          return (
            <button
              key={row.month}
              type="button"
              aria-label={`${row.monthLabel}: ${exactAmount}`}
              title={`${exactAmount}, ${t('common.receipts', { count: row.receiptCount })}`}
              aria-pressed={selected}
              onClick={() => onSelectMonth(row.month)}
              className="group flex min-w-0 flex-col justify-end pb-1"
            >
              <span
                aria-hidden="true"
                className={`relative w-full ${chartMonths === 12 ? 'h-24 md:h-54' : 'h-36 lg:h-56'}`}
              >
                <span
                  className={`absolute inset-x-0 rounded-check ${selected ? 'bg-accent-text' : 'bg-chart-neutral group-hover:bg-quiet'}`}
                  style={{
                    height: `${barHeight}%`,
                    bottom: `${row.amountNumeric < 0 ? baseline - barHeight : baseline}%`,
                  }}
                />
                {chartMonths === 6 ? (
                  <span
                    className={`absolute inset-x-0 mb-1.5 hidden text-small ${selected ? 'font-bold' : 'text-quiet'} lg:block`}
                    style={{
                      bottom: `${row.amountNumeric < 0 ? baseline : baseline + barHeight}%`,
                    }}
                  >
                    {chartAmount}
                  </span>
                ) : null}
              </span>
              <span
                className={`w-full py-2 text-center text-small ${selected ? 'font-bold' : 'text-quiet'}`}
              >
                {shortMonth.format(new Date(`${row.month}-01T00:00:00Z`))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
