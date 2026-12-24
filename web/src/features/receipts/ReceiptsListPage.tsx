import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import type { ReceiptListParams } from '../../api/query-keys';
import { useReceipts, type ReceiptSummary } from '../../api/receipts';
import { useMonthlySpending } from '../../api/reports';
import { useStores } from '../../api/stores';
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
const DAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});
const FULL_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'long',
  timeZone: 'UTC',
});
const GROUP_LABELS = {
  unallocated: 'Unallocated',
  discounts: 'Discounts',
  uncategorised: 'Uncategorised',
  'no-store': 'No store',
} satisfies Record<NonNullable<ReceiptListParams['group']>, string>;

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

function dayLabel(date: Date) {
  return `${DAY_FORMAT.format(date)} ${date.getUTCDate()}`;
}

/** Filterable, cursor-paginated receipt list with calendar-day groups. */
export function ReceiptsListPage() {
  const [searchParams] = useSearchParams();
  const currentMonth = currentMonthKey();
  const [month, setMonth] = useState(() => {
    const hasLinkFilter = [
      'storeId',
      'categoryId',
      'group',
      'status',
      'q',
    ].some((key) => searchParams.has(key));
    const value =
      searchParams.get('month') ?? (hasLinkFilter ? '' : currentMonth);
    return MONTH_PATTERN.test(value) ? value : '';
  });
  const [status, setStatus] = useState<ReceiptStatus | ''>(
    () =>
      STATUS_OPTIONS.find(({ value }) => value === searchParams.get('status'))
        ?.value ?? '',
  );
  const [storeId, setStoreId] = useState(
    () => searchParams.get('storeId') ?? '',
  );
  const [categoryId, setCategoryId] = useState(
    () => searchParams.get('categoryId') ?? '',
  );
  const [group, setGroup] = useState<keyof typeof GROUP_LABELS | ''>(
    () =>
      (Object.keys(GROUP_LABELS) as (keyof typeof GROUP_LABELS)[]).find(
        (value) => value === searchParams.get('group'),
      ) ?? '',
  );
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const hasExtraFilters = Boolean(
    status || storeId || categoryId || group || search.trim(),
  );

  const baseParams: ReceiptListParams = {
    month: month || undefined,
    status: status || undefined,
    storeId: storeId || undefined,
    categoryId: categoryId || undefined,
    group: group || undefined,
    q: search.trim() || undefined,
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
  const stores = useStores({ limit: 100 });
  const storeOptions = (stores.data?.items ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  }));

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

  function clearFilters() {
    setMonth('');
    setStatus('');
    setStoreId('');
    setCategoryId('');
    setGroup('');
    setSearch('');
  }

  const storeFilter = (hideLabel: boolean) => (
    <Select
      label="Store"
      hideLabel={hideLabel}
      placeholder="All stores"
      options={storeOptions}
      value={storeId}
      onChange={(event) => setStoreId(event.target.value)}
      className={hideLabel && !storeId ? 'receipts-all-stores' : undefined}
    />
  );
  const onlyToCheck = (
    <Switch
      label="Only to check"
      checked={status === 'needs_review'}
      onChange={(event) =>
        setStatus(event.target.checked ? 'needs_review' : '')
      }
    />
  );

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
        <div className="hidden lg:block">{storeFilter(true)}</div>
        <div className="ml-auto hidden lg:block">{onlyToCheck}</div>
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

      {categoryId || group ? (
        <div className="flex flex-wrap items-center gap-3 text-small text-quiet">
          <span>
            {group
              ? `Breakdown group: ${GROUP_LABELS[group]}`
              : 'Category filter from spending breakdown'}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setCategoryId('');
              setGroup('');
            }}
          >
            Remove filter
          </Button>
        </div>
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
                        <span aria-hidden="true">{dayLabel(date)}</span>
                        <span className="sr-only">
                          {FULL_DATE_FORMAT.format(date)}
                        </span>
                      </>
                    ) : (
                      FULL_DATE_FORMAT.format(date)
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
                      <Link to={`/receipts/${row.id}`} className="receipts-row">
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

      <div className="flex flex-wrap gap-3 py-3">
        {nextCursor ? (
          <Button
            variant="secondary"
            loading={receiptsQuery.isFetching}
            onClick={() =>
              setPaging({ filterKey, cursor: nextCursor, accumulated: rows })
            }
          >
            Load more
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="hidden lg:inline-flex"
          aria-haspopup="dialog"
          onClick={() => setFiltersOpen(true)}
        >
          More filters
        </Button>
      </div>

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
              setStatus(
                STATUS_OPTIONS.find(({ value }) => value === event.target.value)
                  ?.value ?? '',
              );
            }}
          />
          {onlyToCheck}
          {stores.isError ? (
            <ErrorState
              title="Could not load stores"
              message={getErrorMessage(stores.error)}
              onRetry={() => void stores.refetch()}
            />
          ) : null}
        </div>
      </PhoneSheet>
    </div>
  );
}
