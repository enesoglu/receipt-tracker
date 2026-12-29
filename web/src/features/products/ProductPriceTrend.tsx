import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid,
  Line,
  LineChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { components } from '../../api/schema.gen';
import { formatMoney } from '../../components/ui/format';
import { Money } from '../../components/ui/Money';
import type { CurrencyPriceHistoryGroup } from './price-history-chart';
import { dateLocale } from '../../i18n/i18n';
import { PriceAxisTick } from './PriceAxisTick';

/** A price timeline with its latest comparable value; purchase rows provide the exact data. */
export function ProductPriceTrend({
  group,
  lastPurchase,
  compareStores,
}: {
  group: CurrencyPriceHistoryGroup;
  lastPurchase?: components['schemas']['LastPurchase'] | null;
  compareStores: boolean;
}) {
  const { t } = useTranslation();
  const { currency, basis, points, chartRows, series } = group;
  const [compact, setCompact] = useState(false);
  const latestComparable =
    basis === 'item'
      ? lastPurchase?.currency === currency
        ? lastPurchase.unitPrice
        : points[0]?.unitPrice
      : points.find((point) => point.basisPrice !== null)?.basisPrice;
  const dayLabel = new Intl.DateTimeFormat(dateLocale(), {
    day: 'numeric',
    timeZone: 'UTC',
  });
  const monthLabel = new Intl.DateTimeFormat(dateLocale(), {
    month: 'short',
    timeZone: 'UTC',
  });
  const data = chartRows
    .map((row) => {
      const date = new Date(`${row.purchasedOn}T00:00:00Z`);
      return {
        ...row,
        dateLabel: `${dayLabel.format(date)} ${monthLabel.format(date)}`,
        price: series
          .map(({ dataKey }) => row[dataKey])
          .find((price) => typeof price === 'number'),
      };
    })
    .filter(({ price }) => price !== undefined);

  return (
    <section
      aria-label={t('products.prices.label', { currency })}
      className="min-w-0 lg:pt-5"
    >
      <h2 className="sr-only">
        {t('products.prices.unitPrices', { currency })}
      </h2>
      <p className="break-words text-figure font-extrabold tracking-headline lg:text-menu">
        <Money narrow value={latestComparable} currency={currency} />
        {basis !== 'item' && latestComparable != null ? (
          <span className="ml-2 text-body font-medium tracking-normal">
            {basis === 'kg'
              ? t('products.prices.perKg')
              : t('products.prices.perLitre')}
          </span>
        ) : null}
      </p>
      {basis !== 'item' ? (
        <p className="mt-2 text-small text-quiet">
          {basis === 'kg'
            ? t('products.prices.basisKg')
            : t('products.prices.basisLitre')}
        </p>
      ) : null}
      {data.length > 0 ? (
        <div className="mt-6 h-40 min-w-0 sm:mt-10 sm:h-80" aria-hidden="true">
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={0}
            initialDimension={{ width: 960, height: 320 }}
            onResize={(width) => setCompact(width < 600)}
          >
            <LineChart
              data={data}
              margin={{ top: 16, right: 4, bottom: 4, left: 4 }}
              accessibilityLayer={false}
            >
              {compact ? null : (
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
              )}
              <XAxis
                dataKey="dateLabel"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--color-quiet)', fontSize: 14 }}
                padding={{ left: compact ? 4 : 32, right: compact ? 4 : 32 }}
                interval="preserveStartEnd"
                minTickGap={12}
              />
              <YAxis
                hide={compact}
                width={62}
                axisLine={false}
                tickLine={false}
                tick={({ x, y, payload }) => (
                  <PriceAxisTick
                    x={x}
                    y={y}
                    value={payload.value}
                    currency={currency}
                  />
                )}
                domain={['auto', 'auto']}
                padding={{ top: compact ? 8 : 26, bottom: 20 }}
              />
              <Tooltip
                isAnimationActive={false}
                formatter={(value) =>
                  formatMoney(
                    String(value),
                    currency,
                    undefined,
                    '—',
                    'narrowSymbol',
                  )
                }
                contentStyle={{
                  backgroundColor: 'var(--color-paper)',
                  borderColor: 'var(--color-line)',
                  color: 'var(--color-ink)',
                }}
              />
              {compareStores ? <Legend /> : null}
              {compareStores ? (
                series.map(({ dataKey, label, color }, index) => (
                  <Line
                    key={dataKey}
                    type="stepAfter"
                    dataKey={dataKey}
                    name={label}
                    stroke={color}
                    strokeDasharray={index ? `${index + 2} 3` : undefined}
                    strokeWidth={3}
                    connectNulls
                    isAnimationActive={false}
                  />
                ))
              ) : (
                <Line
                  type="stepAfter"
                  dataKey="price"
                  name={t('products.prices.price')}
                  stroke="var(--color-accent-text)"
                  strokeWidth={4}
                  dot={{ r: 5, fill: 'var(--color-paper)' }}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : null}
    </section>
  );
}
