import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import type { ReceiptListParams } from '../../api/query-keys';
import { useReceipts, type ReceiptSummary } from '../../api/receipts';
import { useMonthlySpending } from '../../api/reports';
import { useAllStores } from '../../api/stores';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { currentMonthKey } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { MonthStepper } from '../../components/ui/MonthStepper';
import { PhoneSheet } from '../../components/ui/PhoneSheet';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { Switch } from '../../components/ui/Switch';
import { dateLocale } from '../../i18n/i18n';
import { ReceiptThumbnail } from '../upload/ReceiptThumbnail';
import { UploadPage } from '../upload/UploadPage';
import { formatReceiptStatus, type ReceiptStatus } from './flag-reasons';
import './ReceiptsListPage.css';

const STATUS_OPTIONS: readonly { value: ReceiptStatus; label: string }[] = [
  { value: 'queued', label: 'Queued' },
  { value: 'processing', label: 'Processing' },
  { value: 'waiting_quota', label: 'Waiting for quota' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'ready', label: 'Ready' },
  { value: 'failed', label: 'Failed' },
];

const MONTH_PATTERN = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;
const GROUP_LABELS = {
  unallocated: 'Unallocated',
  discounts: 'Discounts',
  uncategorised: 'Uncategorised',
  'no-store': 'No store',
} satisfies Record<NonNullable<ReceiptListParams['group']>, string>;

type GroupKey = keyof typeof GROUP_LABELS;

const SEARCH_DELAY_MS = 250;

/** What the list shows. An empty value means no limit; no month means all dates. */
interface Filters {
  month: string;
  status: ReceiptStatus | '';
  storeId: string;
  categoryId: string;
  group: GroupKey | '';
  q: string;
}

const NO_FILTERS: Filters = {
  month: '',
  status: '',
  storeId: '',
  categoryId: '',
  group: '',
  q: '',
};

const hasLimit = ({ status, storeId, categoryId, group, q }: Filters) =>
  Boolean(status || storeId || categoryId || group || q);

/** The address holds the filters, so Back, a reload and a shared link keep them. */
function readFilters(params: URLSearchParams, currentMonth: string): Filters {
  const filters: Filters = {
    month: '',
    status:
      STATUS_OPTIONS.find(({ value }) => value === params.get('status'))
        ?.value ?? '',
    storeId: params.get('storeId') ?? '',
    categoryId: params.get('categoryId') ?? '',
    group:
      (Object.keys(GROUP_LABELS) as GroupKey[]).find(
        (value) => value === params.get('group'),
      ) ?? '',
    q: params.get('q')?.trim() ?? '',
  };
  // A link that limits the list, such as one from a store, means all dates.
  const month = params.get('month') ?? (hasLimit(filters) ? '' : currentMonth);
  return { ...filters, month: MONTH_PATTERN.test(month) ? month : '' };
}

function writeFilters(filters: Filters, currentMonth: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (!hasLimit(filters)) {
    if (!filters.month) params.set('month', 'all');
    else if (filters.month === currentMonth) params.delete('month');
  }
  return params;
}

interface PagingState {
  filterKey: string;
  cursor?: string;
  accumulated: ReceiptSummary[];
}

function groupByDate(rows: ReceiptSummary[]) {
  const groups = new Map<string | null, ReceiptSummary[]>();
  for (const row of rows) {
    const group = groups.get(row.purchasedOn);
    if (group) group.push(row);
    else groups.set(row.purchasedOn, [row]);
  }
  return [...groups.entries()];
}

function formatDay(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(dateLocale(), {
    ...options,
    timeZone: 'UTC',
  }).format(date);
}

/** Filterable, cursor-paginated receipt list with calendar-day groups. */
export function ReceiptsListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentMonth = currentMonthKey();
  const filters = readFilters(searchParams, currentMonth);
  const { month, status, storeId, categoryId, group, q } = filters;
  const hasExtraFilters = hasLimit(filters);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // The words being typed. They reach the address after a short pause; an
  // address changed by anything else, such as Back, replaces them.
  const [search, setSearch] = useState(q);
  const [sentSearch, setSentSearch] = useState(q);
  const [addressSearch, setAddressSearch] = useState(q);
  if (addressSearch !== q) {
    setAddressSearch(q);
    if (q !== sentSearch) {
      setSearch(q);
      setSentSearch(q);
    }
  }

  function applyFilters(change: Partial<Filters>) {
    const next = { ...filters, q: search.trim(), ...change };
    setSentSearch(next.q);
    if (change.q !== undefined) setSearch(change.q);
    setSearchParams(writeFilters(next, currentMonth), { replace: true });
  }

  useEffect(() => {
    const typed = search.trim();
    if (typed === sentSearch) return;
    const timer = setTimeout(() => {
      setSentSearch(typed);
      setSearchParams(
        (params) =>
          writeFilters(
            { ...readFilters(params, currentMonth), q: typed },
            currentMonth,
          ),
        { replace: true },
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, sentSearch, currentMonth, setSearchParams]);

  const baseParams: ReceiptListParams = {
    month: month || undefined,
    status: status || undefined,
    storeId: storeId || undefined,
    categoryId: categoryId || undefined,
    group: group || undefined,
    q: q || undefined,
  };
  const filterKey = JSON.stringify(baseParams);
  const [paging, setPaging] = useState<PagingState>({
    filterKey,
    accumulated: [],
  });
  const activePage = paging.filterKey === filterKey ? paging : undefined;
  if (!activePage) setPaging({ filterKey, accumulated: [] });

  const receiptsQuery = useReceipts({
    ...baseParams,
    cursor: activePage?.cursor,
  });
  const rows = [...(activePage?.accumulated ?? [])];
  const seen = new Set(rows.map(({ id }) => id));
  for (const row of receiptsQuery.data?.items ?? []) {
    if (!seen.has(row.id)) rows.push(row);
  }
  const nextCursor = receiptsQuery.data?.nextCursor;
  const showMonthlySpending = Boolean(month) && !hasExtraFilters;
  const report = useMonthlySpending(
    { from: month, to: month },
    showMonthlySpending,
  );
  const totals = showMonthlySpending
    ? (report.data?.months[0]?.totals ?? [])
    : [];
  // The report's excludedReceipts covers every month and undated receipts, so
  // this month's note is counted from the receipts listed here.
  const notCounted = showMonthlySpending
    ? rows.filter(
        ({ total, status }) =>
          total === null || (status !== 'ready' && status !== 'needs_review'),
      ).length
    : 0;
  const stores = useAllStores();
  const storeOptions = (stores.data ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const selectedStore = stores.data?.find(({ id }) => id === storeId);
  const activeFilters = (
    [
      {
        key: 'month',
        name: 'month',
        label:
          month &&
          formatDay(new Date(`${month}-01T00:00:00Z`), {
            month: 'long',
            year: 'numeric',
          }),
      },
      {
        key: 'status',
        name: 'status',
        label: status && formatReceiptStatus(status).label,
      },
      {
        key: 'storeId',
        name: 'store',
        label: storeId && (selectedStore?.name ?? 'Selected store'),
      },
      {
        key: 'categoryId',
        name: 'spending category',
        label: categoryId && 'Spending category',
      },
      {
        key: 'group',
        name: 'breakdown group',
        label: group && `Breakdown group · ${GROUP_LABELS[group]}`,
      },
      { key: 'q', name: 'search', label: q && `“${q}”` },
    ] as const
  ).filter(({ label }) => label);

  // A month with no purchases is not necessarily a new receipt library.
  const monthIsEmpty =
    Boolean(month) &&
    !hasExtraFilters &&
    receiptsQuery.isSuccess &&
    rows.length === 0;
  const library = useReceipts({ limit: 1 }, { enabled: monthIsEmpty });
  const isNewLibrary =
    !hasExtraFilters &&
    receiptsQuery.isSuccess &&
    rows.length === 0 &&
    (!month || (library.isSuccess && library.data.items.length === 0));

  const setMonth = (value: string) => applyFilters({ month: value });
  const clearFilters = () => applyFilters(NO_FILTERS);

  const storeFilter = (hideLabel: boolean) => (
    <Select
      label="Store"
      hideLabel={hideLabel}
      placeholder={stores.isPending ? 'Loading stores…' : 'All stores'}
      options={storeOptions}
      value={storeId}
      disabled={!stores.data}
      onChange={(event) => applyFilters({ storeId: event.target.value })}
      className={hideLabel && !storeId ? 'receipts-all-stores' : undefined}
    >
      {storeId && !selectedStore ? (
        <option value={storeId}>Selected store</option>
      ) : null}
    </Select>
  );
  const onlyToCheck = (
    <Switch
      label="Only to check"
      checked={status === 'needs_review'}
      onChange={(event) =>
        applyFilters({ status: event.target.checked ? 'needs_review' : '' })
      }
    />
  );
  const storesError = stores.isError ? (
    <ErrorState
      title="Could not load stores"
      message={getErrorMessage(stores.error)}
      onRetry={() => void stores.refetch()}
    />
  ) : null;

  if (isNewLibrary) return <UploadPage firstReceipt />;

  const exactCount = receiptsQuery.isSuccess && !nextCursor;
  const count = `${rows.length}${exactCount ? '' : '+'} ${hasExtraFilters ? 'matching ' : ''}${rows.length === 1 && exactCount ? 'receipt' : 'receipts'}`;
  const checkingLibrary = monthIsEmpty && library.isPending;
  const libraryError = monthIsEmpty && library.isError;

  return (
    <div className="receipts-page">
      <div className="receipts-month">
        {month ? (
          <MonthStepper
            compact
            value={month}
            onChange={setMonth}
            min="0001-01"
            max="9999-12"
          />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMonth(currentMonth)}
          >
            All dates · Go to this month
          </Button>
        )}
      </div>

      <div className="receipts-summary">
        <div className="min-w-0">
          <h1
            className={
              totals.length
                ? 'receipts-total font-extrabold tracking-headline'
                : 'text-menu font-extrabold tracking-headline'
            }
          >
            {totals.length ? (
              <>
                <span className="sr-only">Monthly spending: </span>
                {totals.map(({ amount, currency }) => (
                  <Money
                    key={currency}
                    value={amount}
                    currency={currency}
                    narrow
                    className="block"
                  />
                ))}
              </>
            ) : hasExtraFilters && (exactCount || rows.length > 0) ? (
              count
            ) : (
              'Receipts'
            )}
          </h1>
          {!hasExtraFilters && rows.length > 0 ? (
            <p className="receipts-count text-quiet">
              {`${count}. `}
              {notCounted > 0
                ? `${exactCount ? '' : 'At least '}${notCounted} ${notCounted === 1 ? 'is' : 'are'} not counted yet.`
                : null}
            </p>
          ) : null}
        </div>
        <div className="receipts-add">
          <Link
            to="/upload"
            className="motion-press flex h-15 items-center justify-center rounded-control bg-accent text-nav font-bold text-on-accent focus-visible:outline-on-accent focus-visible:outline-offset-0"
          >
            Add receipt
          </Link>
        </div>
      </div>

      {showMonthlySpending && report.isError ? (
        <ErrorState
          title="Could not load monthly spending"
          message={getErrorMessage(report.error)}
          onRetry={() => void report.refetch()}
        />
      ) : null}

      <div className="receipts-filters">
        <div className="min-w-0 lg:hidden">
          <Input
            label="Search"
            hideLabel
            placeholder="Search receipts"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="receipts-search"
          />
        </div>
        <div className="hidden min-w-0 lg:block">
          <Input
            label="Search"
            hideLabel
            placeholder="Search store, title or item"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="hidden min-w-0 lg:block">{storeFilter(true)}</div>
        <div className="hidden flex-wrap items-center justify-end gap-x-4 lg:flex">
          {onlyToCheck}
          <Button
            variant="ghost"
            size="sm"
            aria-haspopup="dialog"
            onClick={() => setFiltersOpen(true)}
          >
            Month and status
          </Button>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="receipts-filter-trigger h-12 w-full p-0 lg:hidden"
          aria-label="Filters"
          aria-haspopup="dialog"
          onClick={() => setFiltersOpen(true)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 7h16M8 12h8m-5 5h2" />
          </svg>
        </Button>
      </div>

      {activeFilters.length ? (
        <ul
          aria-label="Active filters"
          className="mb-4 flex flex-wrap gap-x-3 border-t border-line"
        >
          {activeFilters.map(({ key, name, label }) => (
            <li key={key} className="min-w-0 max-w-full">
              <Button
                variant="ghost"
                size="sm"
                className="max-w-full text-left text-quiet"
                onClick={() => applyFilters({ [key]: '' })}
              >
                <span className="sr-only">Remove {name} filter </span>
                <span className="min-w-0 wrap-break-word">{label}</span>
                <span aria-hidden="true" className="shrink-0">
                  ×
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {storesError && !filtersOpen ? (
        <div className="hidden lg:block">{storesError}</div>
      ) : null}

      {(receiptsQuery.isPending && rows.length === 0) || checkingLibrary ? (
        <div className="py-8">
          <Spinner showLabel label="Loading receipts..." />
        </div>
      ) : null}

      {libraryError ? (
        <ErrorState
          title="Could not check your receipt library"
          message={getErrorMessage(library.error)}
          onRetry={() => void library.refetch()}
        />
      ) : null}

      {receiptsQuery.isSuccess &&
      rows.length === 0 &&
      !checkingLibrary &&
      !libraryError ? (
        <EmptyState
          title={
            hasExtraFilters
              ? 'No receipts match these filters'
              : 'No receipts this month'
          }
          description={
            hasExtraFilters
              ? 'Adjust your filters or add a receipt.'
              : 'Choose another month or show all receipts.'
          }
          action={
            <Button
              variant="secondary"
              onClick={hasExtraFilters ? clearFilters : () => setMonth('')}
            >
              {hasExtraFilters ? 'Clear filters' : 'Show all receipts'}
            </Button>
          }
        />
      ) : null}

      <div className="receipts-groups">
        {groupByDate(rows).map(([day, groupRows]) => {
          const date = day ? new Date(`${day}T00:00:00Z`) : null;
          return (
            <section key={day ?? ''} className="receipts-day">
              <h2 className="receipts-day-label">
                {date && day ? (
                  <time dateTime={day}>
                    {month ? (
                      <>
                        <span aria-hidden="true">
                          {formatDay(date, {
                            weekday: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        <span className="sr-only">
                          {formatDay(date, { dateStyle: 'long' })}
                        </span>
                      </>
                    ) : (
                      formatDay(date, { dateStyle: 'long' })
                    )}
                  </time>
                ) : (
                  'No date'
                )}
              </h2>
              <ul className="min-w-0">
                {groupRows.map((row) => {
                  const storeName = row.store?.name ?? 'Unknown store';
                  const title = row.title !== storeName ? row.title : null;
                  const statusLabel =
                    row.status === 'ready' ||
                    (row.status === 'needs_review' && row.openFlagCount > 0)
                      ? null
                      : formatReceiptStatus(row.status).label;
                  const reviewLabel =
                    row.openFlagCount > 0
                      ? `${row.openFlagCount} to check`
                      : null;
                  const canAddTotal =
                    row.status === 'needs_review' ||
                    row.status === 'ready' ||
                    row.status === 'failed';
                  return (
                    <li key={row.id}>
                      <Link
                        to={`/receipts/${row.id}`}
                        state={{ list: searchParams.toString() }}
                        className="receipts-row"
                      >
                        <ReceiptThumbnail blank={!row.store} />
                        <div className="receipts-row-name min-w-0">
                          <p
                            className={`wrap-break-word font-bold lg:text-heading ${row.store ? '' : 'text-quiet'}`}
                          >
                            {storeName}
                          </p>
                          {title ? (
                            <p className="wrap-break-word text-small text-quiet">
                              {title}
                            </p>
                          ) : null}
                        </div>
                        <span className="receipts-row-status flex flex-wrap gap-x-2">
                          {reviewLabel ? (
                            <span className="inline-flex items-center gap-3">
                              <span
                                aria-hidden="true"
                                className="size-2.5 shrink-0 rounded-full bg-accent-text lg:size-3"
                              />
                              {reviewLabel}
                            </span>
                          ) : null}
                          {statusLabel ? (
                            <span
                              className={
                                row.status === 'failed'
                                  ? 'text-error'
                                  : 'text-quiet'
                              }
                            >
                              {statusLabel}
                            </span>
                          ) : !reviewLabel ? (
                            <span className="sr-only">Ready</span>
                          ) : null}
                        </span>
                        <span className="receipts-row-value">
                          {row.total === null ? (
                            canAddTotal ? (
                              'Add total'
                            ) : (
                              <span
                                className="text-quiet"
                                aria-label="No total"
                              >
                                —
                              </span>
                            )
                          ) : (
                            <Money
                              value={row.total}
                              currency={row.currency}
                              narrow
                              className="lg:text-heading"
                            />
                          )}
                        </span>
                        <svg
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          className="hidden size-4 text-quiet lg:block"
                          aria-hidden="true"
                        >
                          <path d="m6 2 6 6-6 6" />
                        </svg>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {receiptsQuery.isError ? (
        <ErrorState
          title={
            rows.length
              ? 'Could not load more receipts'
              : 'Could not load receipts'
          }
          message={getErrorMessage(receiptsQuery.error)}
          onRetry={() => void receiptsQuery.refetch()}
        />
      ) : null}

      {nextCursor ? (
        <div className="py-3">
          <Button
            variant="secondary"
            loading={receiptsQuery.isFetching}
            onClick={() =>
              setPaging({ filterKey, cursor: nextCursor, accumulated: rows })
            }
          >
            Load more
          </Button>
        </div>
      ) : null}

      <PhoneSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter receipts"
        footer={
          <>
            <Button onClick={() => setFiltersOpen(false)}>Done</Button>
            <Button variant="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Month"
            type="month"
            value={month}
            min="0001-01"
            max="9999-12"
            onChange={(event) => {
              const value = event.target.value;
              if (!value || MONTH_PATTERN.test(value)) setMonth(value);
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setMonth('')}
          >
            Show all dates
          </Button>
          {storeFilter(false)}
          <Select
            label="Status"
            placeholder="All statuses"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(event) => {
              applyFilters({
                status:
                  STATUS_OPTIONS.find(
                    ({ value }) => value === event.target.value,
                  )?.value ?? '',
              });
            }}
          />
          {onlyToCheck}
          {storesError}
        </div>
      </PhoneSheet>
    </div>
  );
}
