import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useProductPriceHistory } from '../../api/products';
import type { components } from '../../api/schema.gen';
import { useAllStores } from '../../api/stores';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatDateValue, formatQuantity } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type TableColumn } from '../../components/ui/Table';
import { groupPriceHistoryByCurrency } from './price-history-chart';
import { ProductPriceTrend } from './ProductPriceTrend';

export interface ProductPriceHistoryCardProps {
  productId: string;
  lastPurchase?: components['schemas']['LastPurchase'] | null;
  printedAs?: ReactNode;
}

type StoreSummaryRow = components['schemas']['StorePriceSummary'];
type PricePointRow = components['schemas']['PricePoint'];

const storeSummaryColumns: readonly TableColumn<StoreSummaryRow>[] = [
  {
    key: 'store',
    header: 'Store',
    cell: (row) => (
      <span className="font-medium text-ink">
        {row.store?.name ?? 'Unknown store'}
      </span>
    ),
  },
  {
    key: 'min',
    header: 'Min',
    align: 'right',
    cell: (row) => <Money value={row.min} currency={row.currency} />,
  },
  {
    key: 'max',
    header: 'Max',
    align: 'right',
    cell: (row) => <Money value={row.max} currency={row.currency} />,
  },
  {
    key: 'latest',
    header: 'Latest',
    align: 'right',
    cell: (row) => (
      <Money
        value={row.latest}
        currency={row.currency}
        className="font-medium text-ink"
      />
    ),
  },
  {
    key: 'latestOn',
    header: 'Latest purchase',
    cell: (row) => <DateText value={row.latestOn} />,
  },
  {
    key: 'purchases',
    header: 'Purchases',
    align: 'right',
    cell: (row) => (
      <span className="font-mono tabular-nums text-ink">
        {row.purchaseCount}
      </span>
    ),
  },
];

const basePointColumns: readonly TableColumn<PricePointRow>[] = [
  {
    key: 'date',
    header: 'Purchase date',
    cell: (row) => (
      <Link
        to={`/receipts/${row.receiptId}`}
        className="inline-flex min-h-11 items-center text-quiet hover:underline"
      >
        <DateText value={row.purchasedOn} locale="en-GB" />
      </Link>
    ),
  },
  {
    key: 'store',
    header: 'Store',
    cell: (row) => (
      <span className="font-semibold text-ink">
        {row.store?.name ?? 'Unknown store'}
      </span>
    ),
  },
  {
    key: 'quantity',
    header: 'Quantity',
    align: 'right',
    cell: (row) => (
      <span className="tabular-nums text-quiet">
        {formatQuantity(row.quantity, '')}
        {row.quantityUnit ? ` ${row.quantityUnit}` : ''}
      </span>
    ),
  },
  {
    key: 'unitPrice',
    header: 'Unit price',
    align: 'right',
    cell: (row) => (
      <Money
        narrow
        value={row.unitPrice}
        currency={row.currency}
        className="font-bold text-ink"
      />
    ),
  },
];

/** Point columns; a kg or l product also shows its comparable per-unit price. */
function pointColumns(
  basis: components['schemas']['PriceBasis'],
): readonly TableColumn<PricePointRow>[] {
  if (basis === 'item') {
    return basePointColumns;
  }
  return [
    ...basePointColumns,
    {
      key: 'basisPrice',
      header: basis === 'kg' ? 'Per kg' : 'Per litre',
      align: 'right',
      cell: (row) => (
        <Money
          value={row.basisPrice}
          currency={row.currency}
          className="font-medium text-ink"
        />
      ),
    },
  ];
}

/** Cross-store price history card with filters, per-currency line charts, and receipt links. */
export function ProductPriceHistoryCard({
  productId,
  lastPurchase,
  printedAs,
}: ProductPriceHistoryCardProps) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [storeId, setStoreId] = useState('');
  const [showAllPurchases, setShowAllPurchases] = useState(false);
  const [compareStores, setCompareStores] = useState(false);

  const hasFilters = from !== '' || to !== '' || storeId !== '';
  const hasInvalidRange = from !== '' && to !== '' && from > to;

  const storesQuery = useAllStores();
  const historyQuery = useProductPriceHistory(
    hasInvalidRange ? undefined : productId,
    {
      from: from || undefined,
      to: to || undefined,
      storeId: storeId || undefined,
    },
  );

  const storeOptions = (storesQuery.data ?? []).map((store) => ({
    value: store.id,
    label: store.name,
  }));

  function handleClearFilters() {
    setFrom('');
    setTo('');
    setStoreId('');
  }

  const currencyGroups = historyQuery.data
    ? groupPriceHistoryByCurrency(historyQuery.data)
    : [];
  const storeGroups = currencyGroups.filter((group) => group.stores.length > 0);
  const dateFilterLabel = [
    from && `From ${formatDateValue(from)}`,
    to && `Through ${formatDateValue(to)}`,
  ]
    .filter(Boolean)
    .join(' ');
  const storeFilterLabel = storeId
    ? (storeOptions.find((option) => option.value === storeId)?.label ??
      'Selected store')
    : 'All stores';

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <h2 className="sr-only">Price history</h2>
      {currencyGroups.map((group) => (
        <ProductPriceTrend
          key={group.currency}
          group={group}
          lastPurchase={hasFilters ? undefined : lastPurchase}
          compareStores={compareStores}
        />
      ))}
      <div className="grid min-w-0 gap-8 lg:grid-cols-5 lg:gap-16">
        <div className="min-w-0 lg:col-span-3">
          <details className="mb-4 border-y border-line">
            <summary className="min-h-11 cursor-pointer py-3 text-small">
              <span className="font-semibold">Date and store filters</span>
              <span className="ml-2 break-words text-quiet">
                {dateFilterLabel || 'All dates'} · {storeFilterLabel}
                {compareStores ? ' · Comparing stores' : ''}
              </span>
            </summary>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={compareStores}
                onChange={(event) => setCompareStores(event.target.checked)}
              />
              Compare stores on the chart
            </label>
            <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="From"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
              <Input
                label="To"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
              <Select
                label="Store"
                value={storeId}
                placeholder={
                  storesQuery.isPending ? 'Loading stores…' : 'All stores'
                }
                disabled={!storesQuery.data}
                options={storeOptions}
                onChange={(event) => setStoreId(event.target.value)}
              />
              {hasFilters ? (
                <div className="flex items-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleClearFilters}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : null}
            </div>
            {storesQuery.isError ? (
              <ErrorState
                title="Could not load stores"
                message={getErrorMessage(storesQuery.error)}
                onRetry={() => void storesQuery.refetch()}
              />
            ) : null}
          </details>
          <h2 className="sr-only mb-2 text-heading font-bold sm:not-sr-only">
            Purchases
          </h2>
          {hasInvalidRange ? (
            <ErrorState
              title="Invalid date range"
              message="The start date must be on or before the end date."
            />
          ) : historyQuery.isPending ? (
            <Spinner showLabel label="Loading price history…" />
          ) : historyQuery.isError ? (
            <ErrorState
              title="Could not load price history"
              message={getErrorMessage(historyQuery.error)}
              onRetry={() => {
                void historyQuery.refetch();
              }}
            />
          ) : currencyGroups.length === 0 ? (
            <EmptyState
              title="No price history"
              description={
                hasFilters
                  ? 'No purchases matched the selected date range or store.'
                  : 'No verified purchases have been recorded for this product yet.'
              }
              action={
                hasFilters ? (
                  <Button variant="secondary" onClick={handleClearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            currencyGroups.map((group) => (
              <section key={group.currency} className="min-w-0">
                {currencyGroups.length > 1 ? (
                  <h3 className="py-2 font-semibold">{group.currency}</h3>
                ) : null}
                <Table
                  caption={`${group.currency} purchase points`}
                  columns={pointColumns(group.basis)}
                  rows={group.points}
                  rowKey={(row) => row.lineItemId}
                  className={`purchase-points ${showAllPurchases ? '' : 'purchase-preview'}`}
                />
                {group.points.length > 3 ? (
                  <button
                    type="button"
                    className="hidden min-h-11 font-semibold hover:underline sm:inline-block"
                    onClick={() => setShowAllPurchases(!showAllPurchases)}
                  >
                    {showAllPurchases
                      ? 'Show fewer'
                      : `Show ${group.points.length - 3} more`}
                    {currencyGroups.length > 1 ? ` (${group.currency})` : ''}
                  </button>
                ) : null}
              </section>
            ))
          )}
          {storeGroups.length > 0 ? (
            <details className="border-b border-line">
              <summary className="min-h-11 cursor-pointer py-3 text-small font-semibold">
                Min, max and latest prices by store
              </summary>
              {storeGroups.map((group) => (
                <Table
                  key={group.currency}
                  className="product-reference-table"
                  caption={`${group.currency} store summary`}
                  columns={storeSummaryColumns}
                  rows={group.stores}
                  rowKey={(row) =>
                    `${row.currency}-${row.store?.id ?? 'unknown'}`
                  }
                />
              ))}
            </details>
          ) : null}
        </div>
        <div className="min-w-0 lg:col-span-2">{printedAs}</div>
      </div>
    </div>
  );
}
