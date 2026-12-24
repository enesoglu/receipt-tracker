import { useState } from 'react';
import { Link } from 'react-router';
import { useCategories } from '../../api/categories';
import { getErrorMessage } from '../../api/errors';
import { useProducts, type ProductSummary } from '../../api/products';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatQuantity } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import './products-list.css';

interface PaginationState {
  filterKey: string;
  cursor: string | undefined;
  priorItems: ProductSummary[];
}

function formatPackageSize(
  sizeValue: string | null,
  sizeUnit: string | null,
): string | null {
  if (!sizeValue && !sizeUnit) return null;
  if (sizeValue && sizeUnit) return `${formatQuantity(sizeValue)} ${sizeUnit}`;
  return sizeValue ? formatQuantity(sizeValue) : sizeUnit;
}

const productColumns = 'product-columns grid grid-cols-2 items-center gap-x-4';

/** Filterable, cursor-paginated catalog of canonical products. */
export function ProductsListPage() {
  const [searchText, setSearchText] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({
    filterKey: '\0',
    cursor: undefined,
    priorItems: [],
  });

  const trimmedQuery = searchText.trim();
  const filterKey = `${trimmedQuery}\0${categoryId}`;
  const hasActiveFilters = trimmedQuery !== '' || categoryId !== '';
  const activeCursor =
    pagination.filterKey === filterKey ? pagination.cursor : undefined;
  const priorItems =
    pagination.filterKey === filterKey ? pagination.priorItems : [];

  const categoriesQuery = useCategories({ limit: 100 });
  const productsQuery = useProducts({
    q: trimmedQuery || undefined,
    categoryId: categoryId || undefined,
    cursor: activeCursor,
  });

  const items = activeCursor
    ? [...priorItems, ...(productsQuery.data?.items ?? [])]
    : (productsQuery.data?.items ?? []);
  const nextCursor = productsQuery.data?.nextCursor ?? null;

  const categoryOptions = (categoriesQuery.data?.items ?? []).map((cat) => ({
    value: cat.id,
    label: cat.name,
  }));

  function handleClearFilters() {
    setSearchText('');
    setCategoryId('');
    setPagination({ filterKey: '\0', cursor: undefined, priorItems: [] });
  }

  function handleLoadMore() {
    if (!nextCursor) return;
    setPagination({
      filterKey,
      cursor: nextCursor,
      priorItems: items,
    });
  }

  return (
    <div className="flex flex-col gap-6 lg:pt-4">
      <PageHeader display title="Products" />

      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap lg:mt-4">
        <div className="sm:w-70 lg:w-110">
          <Input
            label="Search"
            hideLabel
            placeholder="Product name or alias"
            value={searchText}
            onChange={(event) => {
              setSearchText(event.target.value);
            }}
          />
        </div>
        <div className="sm:w-60 lg:w-65">
          <Select
            label="Category"
            hideLabel
            value={categoryId}
            placeholder="All categories"
            options={categoryOptions}
            onChange={(event) => {
              setCategoryId(event.target.value);
            }}
          />
        </div>
        {hasActiveFilters ? (
          <div className="flex items-end">
            <Button variant="ghost" size="sm" onClick={handleClearFilters}>
              Clear filters
            </Button>
          </div>
        ) : null}
      </div>

      {productsQuery.isPending && items.length === 0 ? (
        <div className="flex justify-center py-8">
          <Spinner showLabel label="Loading products…" />
        </div>
      ) : productsQuery.isError && items.length === 0 ? (
        <ErrorState
          title="Could not load products"
          message={getErrorMessage(productsQuery.error)}
          onRetry={() => {
            void productsQuery.refetch();
          }}
        />
      ) : items.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            title="No matching products"
            description="No products matched the current search or category filter."
            action={
              <Button variant="secondary" onClick={handleClearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No products yet"
            description="Products appear automatically once receipts are extracted and matched."
            action={
              <Link
                to="/upload"
                className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 py-2 text-small font-medium text-on-accent hover:bg-accent-hover"
              >
                Upload receipts
              </Link>
            }
          />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <div
              aria-hidden="true"
              className={`${productColumns} hidden pb-3 text-small text-quiet lg:grid`}
            >
              <span>Product</span>
              <span>Category</span>
              <span>Bought</span>
              <span>Last price</span>
            </div>
            <ul
              aria-label="Products"
              className="divide-y divide-line border-y border-line"
            >
              {items.map((row) => {
                const size = formatPackageSize(row.sizeValue, row.sizeUnit);
                const title =
                  size &&
                  !row.canonicalName.toLowerCase().includes(size.toLowerCase())
                    ? `${row.canonicalName}, ${size}`
                    : row.canonicalName;
                return (
                  <li key={row.id}>
                    <Link
                      aria-labelledby={`product-${row.id}`}
                      to={`/products/${row.id}`}
                      className={`${productColumns} group min-h-20 gap-y-1 py-3`}
                    >
                      <span
                        id={`product-${row.id}`}
                        className="break-words text-nav font-bold group-hover:underline"
                      >
                        {title}
                      </span>
                      <span
                        className={`row-start-2 break-words lg:row-start-auto ${row.category ? '' : 'text-quiet'}`}
                      >
                        {row.category?.name ?? 'No category'}
                      </span>
                      <span className="text-small text-quiet lg:text-body lg:text-ink">
                        {row.purchaseCount}{' '}
                        {row.purchaseCount === 1 ? 'time' : 'times'}
                      </span>
                      <span className="col-start-2 row-start-1 flex min-w-0 flex-col text-right lg:col-start-auto lg:row-start-auto lg:flex-row lg:items-center lg:justify-between lg:text-left">
                        <span className="min-w-0">
                          {row.lastPurchase ? (
                            <>
                              <Money
                                narrow
                                value={row.lastPurchase.unitPrice}
                                currency={row.lastPurchase.currency}
                                className="text-nav font-bold"
                              />
                              <span className="block break-words text-small text-quiet">
                                {row.lastPurchase.store
                                  ? `${row.lastPurchase.store.name}, `
                                  : ''}
                                <DateText
                                  value={row.lastPurchase.purchasedOn}
                                  locale="en-GB"
                                  format="day"
                                />
                              </span>
                            </>
                          ) : (
                            <span className="text-quiet">No purchases yet</span>
                          )}
                        </span>
                        <span
                          aria-hidden="true"
                          className="hidden px-2 text-heading text-quiet lg:inline"
                        >
                          ›
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {productsQuery.isError ? (
            <ErrorState
              title="Could not load more products"
              message={getErrorMessage(productsQuery.error)}
              onRetry={() => {
                void productsQuery.refetch();
              }}
            />
          ) : null}

          {nextCursor ? (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                loading={productsQuery.isFetching}
                onClick={handleLoadMore}
              >
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
