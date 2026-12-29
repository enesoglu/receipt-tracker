import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useMonthBreakdown, useMonthlySpending } from '../../api/reports';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatDateValue, formatMoney } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { MonthStepper } from '../../components/ui/MonthStepper';
import { Spinner } from '../../components/ui/Spinner';
import { Tabs } from '../../components/ui/Tabs';
import { SpendingTrend } from './SpendingTrend';
import { SpendingTotals } from './SpendingTotals';
import {
  buildBreakdownReceiptsHref,
  formatSharePercentage,
  getDefaultMonthRange,
  groupMonthlySpendingByCurrency,
  toBreakdownChartRows,
  validateMonthRange,
} from './spending-helpers';

type BreakdownGroupBy = 'category' | 'store';

/** Monthly spending trends with receipt drill-down by category or store. */
export function SpendingPage() {
  const { t } = useTranslation();
  const defaultRange = getDefaultMonthRange();
  const [fromMonth, setFromMonth] = useState(defaultRange.from);
  const [toMonth, setToMonth] = useState(defaultRange.to);
  const [userSelectedMonth, setUserSelectedMonth] = useState<string | null>(
    null,
  );
  const [groupBy, setGroupBy] = useState<BreakdownGroupBy>('category');
  const [chartMonths, setChartMonths] = useState(6);

  const rangeError = validateMonthRange(fromMonth, toMonth);
  const isCustomRange =
    fromMonth !== defaultRange.from || toMonth !== defaultRange.to;
  const spendingQuery = useMonthlySpending(
    { from: fromMonth, to: toMonth },
    rangeError === null,
  );
  const months = spendingQuery.data?.months ?? [];
  const activeMonth =
    months.find(({ month }) => month === userSelectedMonth)?.month ??
    months.findLast(({ totals }) => totals.length > 0)?.month ??
    months.at(-1)?.month;
  const breakdownQuery = useMonthBreakdown(
    { month: activeMonth ?? toMonth, groupBy },
    rangeError === null && activeMonth !== undefined,
  );
  const currencyGroups = spendingQuery.data
    ? groupMonthlySpendingByCurrency(spendingQuery.data)
    : [];
  const excludedReceipts = spendingQuery.data?.excludedReceipts ?? 0;
  const exclusionNotice =
    excludedReceipts > 0 ? (
      <p role="status" className="text-small text-quiet md:text-body">
        {t('spending.excluded', { count: excludedReceipts })}
      </p>
    ) : null;
  const monthReceiptsHref = `/receipts?month=${encodeURIComponent(activeMonth ?? toMonth)}`;

  function renderBreakdown() {
    if (!activeMonth) return null;

    if (breakdownQuery.isPending) {
      return <Spinner showLabel label={t('spending.breakdown.loading')} />;
    }
    if (breakdownQuery.isError) {
      return (
        <ErrorState
          title={t('spending.breakdown.failed')}
          message={getErrorMessage(breakdownQuery.error)}
          onRetry={() => {
            void breakdownQuery.refetch();
          }}
        />
      );
    }
    if (breakdownQuery.data.currencies.length === 0) {
      const monthLabel = formatDateValue(activeMonth, 'month');
      return (
        <EmptyState
          title={t('spending.breakdown.emptyTitle', { month: monthLabel })}
          description={t('spending.breakdown.emptyDescription')}
          action={
            <Link
              to={monthReceiptsHref}
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              {t('spending.breakdown.inspect', { month: monthLabel })}
            </Link>
          }
        />
      );
    }

    return breakdownQuery.data.currencies.map((currencyGroup) => {
      const chartRows = toBreakdownChartRows(currencyGroup.groups);
      const largest = Math.max(
        1,
        ...chartRows.map((row) => Math.abs(row.amountNumeric)),
      );
      return (
        <section
          key={currencyGroup.currency}
          aria-label={t(
            groupBy === 'store'
              ? 'spending.breakdown.store'
              : 'spending.breakdown.category',
            { currency: currencyGroup.currency },
          )}
        >
          {breakdownQuery.data.currencies.length > 1 ? (
            <h3 className="py-3 text-heading font-bold">
              <Trans
                i18nKey="spending.breakdown.total"
                values={{ currency: currencyGroup.currency }}
                components={{
                  amount: (
                    <Money
                      narrow
                      value={currencyGroup.total}
                      currency={currencyGroup.currency}
                    />
                  ),
                }}
              />
            </h3>
          ) : null}
          <ul className="divide-y divide-line border-y border-line">
            {currencyGroup.groups.map((group, index) => {
              const amount = chartRows[index].amountNumeric;
              const uncategorized = group.kind === 'uncategorised';
              const name = uncategorized
                ? groupBy === 'store'
                  ? t('common.noStore')
                  : t('common.noCategory')
                : group.kind === 'unallocated' || group.kind === 'discounts'
                  ? t(`receipts.list.groups.${group.kind}`)
                  : group.name;
              // By store the API counts receipts; by category, their lines.
              const countLabel = t(
                groupBy === 'store' ? 'common.receipts' : 'common.items',
                { count: group.itemCount },
              );
              return (
                <li key={`${group.kind}-${group.id ?? group.name}`}>
                  <Link
                    to={buildBreakdownReceiptsHref(activeMonth, group, groupBy)}
                    aria-label={t('spending.breakdown.viewReceipts', {
                      details: `${name}, ${formatMoney(group.amount, currencyGroup.currency)}, ${formatSharePercentage(group.share)}, ${countLabel}`,
                    })}
                    className="group grid min-h-17 grid-cols-2 items-center gap-x-2 gap-y-1 py-3 md:grid-cols-12 md:gap-x-4"
                  >
                    <span
                      className={`min-w-0 break-words font-bold group-hover:underline md:col-span-2 md:text-nav ${uncategorized ? 'text-quiet' : ''}`}
                    >
                      {name}
                      <span className="block text-small font-normal text-quiet">
                        {countLabel}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="col-span-2 row-start-2 h-2 overflow-hidden rounded-pill bg-line md:col-span-7 md:row-start-auto md:h-2.5"
                    >
                      <span
                        className={`block h-full rounded-pill ${uncategorized || amount < 0 ? 'bg-edge' : 'bg-accent-text'}`}
                        style={{
                          width: `${(Math.abs(amount) / largest) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="col-start-2 row-start-1 grid min-w-0 items-center text-right md:col-span-3 md:col-start-auto md:row-start-auto md:grid-cols-3">
                      <span className="min-w-0 break-words font-bold md:order-last md:col-span-2 md:text-nav">
                        <Money
                          narrow
                          value={group.amount}
                          currency={currencyGroup.currency}
                        />
                        <span
                          aria-hidden="true"
                          className="ml-4 hidden text-quiet md:inline"
                        >
                          ›
                        </span>
                      </span>
                      <span className="text-small text-quiet md:text-body">
                        {formatSharePercentage(group.share)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      );
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 md:gap-5">
      <h1 className="sr-only">{t('spending.title')}</h1>
      <details
        className="border-b border-line"
        open={rangeError ? true : undefined}
      >
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">
          <span>{t('spending.range.title')}</span>
          {fromMonth && toMonth ? (
            <span className="ml-2 font-normal text-quiet">
              {formatDateValue(fromMonth, 'month')} –{' '}
              {formatDateValue(toMonth, 'month')}
            </span>
          ) : null}
        </summary>
        <div className="flex flex-wrap items-end gap-4 pb-3">
          <Input
            label={t('spending.range.from')}
            type="month"
            value={fromMonth}
            onChange={(event) => setFromMonth(event.target.value)}
          />
          <Input
            label={t('spending.range.to')}
            type="month"
            value={toMonth}
            onChange={(event) => setToMonth(event.target.value)}
          />
          {isCustomRange ? (
            <Button
              variant="ghost"
              onClick={() => {
                setFromMonth(defaultRange.from);
                setToMonth(defaultRange.to);
                setUserSelectedMonth(null);
              }}
            >
              {t('spending.range.reset')}
            </Button>
          ) : null}
        </div>
      </details>
      {rangeError ? (
        <ErrorState title={t('spending.range.invalid')} message={rangeError} />
      ) : spendingQuery.isPending ? (
        <Spinner showLabel label={t('spending.loading')} />
      ) : spendingQuery.isError ? (
        <ErrorState
          title={t('spending.failed')}
          message={getErrorMessage(spendingQuery.error)}
          onRetry={() => {
            void spendingQuery.refetch();
          }}
        />
      ) : (
        <>
          {activeMonth ? (
            <div className="-mt-2 flex flex-wrap items-center justify-between md:mt-0">
              <MonthStepper
                compact
                value={activeMonth}
                min={months[0]?.month}
                max={months.at(-1)?.month}
                onChange={setUserSelectedMonth}
              />
            </div>
          ) : null}
          {currencyGroups.length === 0 ? (
            <>
              {exclusionNotice}
              <EmptyState
                title={t('spending.emptyTitle')}
                description={t('spending.emptyDescription')}
                action={
                  <Link
                    to="/upload"
                    className="inline-flex min-h-13 items-center rounded-control bg-accent px-6 font-bold text-on-accent"
                  >
                    {t('common.uploadReceipts')}
                  </Link>
                }
              />
            </>
          ) : (
            <>
              {currencyGroups.map((group, index) => (
                <SpendingTrend
                  key={group.currency}
                  group={group}
                  activeMonth={activeMonth}
                  onSelectMonth={setUserSelectedMonth}
                  chartMonths={chartMonths}
                  onChangeChartMonths={index === 0 ? setChartMonths : undefined}
                  receiptsHref={index === 0 ? monthReceiptsHref : undefined}
                  exclusionNotice={index === 0 ? exclusionNotice : undefined}
                />
              ))}
              {activeMonth ? (
                <details className="border-y border-line">
                  <summary className="min-h-11 cursor-pointer py-3 font-semibold">
                    {t('spending.totalsAndCounts')}
                  </summary>
                  <SpendingTotals
                    groups={currencyGroups}
                    activeMonth={activeMonth}
                    onSelectMonth={setUserSelectedMonth}
                  />
                </details>
              ) : null}
              <section
                aria-label={t('spending.breakdown.title', {
                  month: formatDateValue(activeMonth, 'month'),
                })}
              >
                <Tabs
                  flush
                  label={t('spending.breakdown.grouping')}
                  value={groupBy}
                  onChange={(next) =>
                    setGroupBy(next === 'store' ? 'store' : 'category')
                  }
                  items={[
                    {
                      id: 'category',
                      label: t('spending.breakdown.byCategory'),
                      content:
                        groupBy === 'category' ? renderBreakdown() : null,
                    },
                    {
                      id: 'store',
                      label: t('spending.breakdown.byStore'),
                      content: groupBy === 'store' ? renderBreakdown() : null,
                    },
                  ]}
                />
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
