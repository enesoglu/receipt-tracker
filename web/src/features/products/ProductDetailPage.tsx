import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useCategories } from '../../api/categories';
import { ApiError } from '../../api/client';
import { getErrorMessage } from '../../api/errors';
import {
  useMergeProducts,
  useProduct,
  useProducts,
  useDeleteProductAlias,
  useSplitProduct,
} from '../../api/products';
import type { components } from '../../api/schema.gen';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/Checkbox';
import { DateText } from '../../components/ui/DateText';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatQuantity } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useOutsidePress } from '../../components/ui/useOutsidePress';
import { ProductEditForm } from './ProductEditForm';
import { ProductPriceHistoryCard } from './ProductPriceHistoryCard';
import './product-detail.css';

type ProductCodeRow = components['schemas']['ProductCode'];

const codeColumns: readonly TableColumn<ProductCodeRow>[] = [
  {
    key: 'code',
    header: 'Code',
    cell: (row) => <span className="font-mono text-ink">{row.code}</span>,
  },
  {
    key: 'kind',
    header: 'Kind',
    cell: (row) => (
      <Badge variant={row.kind === 'gtin' ? 'accent' : 'neutral'}>
        {row.kind === 'gtin' ? 'GTIN' : 'Store code'}
      </Badge>
    ),
  },
  {
    key: 'store',
    header: 'Store',
    cell: (row) => (
      <span className="text-ink">{row.store?.name ?? 'All stores'}</span>
    ),
  },
  {
    key: 'seen',
    header: 'Seen',
    align: 'right',
    cell: (row) => (
      <span className="font-mono tabular-nums text-ink">{row.seenCount}</span>
    ),
  },
];

/** Product catalog detail view with editing, merge/split workflows, and cross-store price history. */
export function ProductDetailPage() {
  const { productId } = useParams<{ productId: string }>();

  const productQuery = useProduct(productId);
  const categoriesQuery = useCategories({ limit: 100 });
  const mergeMutation = useMergeProducts(productId ?? '');
  const splitMutation = useSplitProduct(productId ?? '');
  const [editOpen, setEditOpen] = useState(false);
  useOutsidePress((pressed) => {
    for (const menu of document.querySelectorAll<HTMLDetailsElement>(
      '.alias-menu[open]',
    ))
      if (!menu.contains(pressed)) menu.open = false;
  });

  const [statusMessage, setStatusMessage] = useState<{
    productId: string;
    text: string;
    createdProduct?: { id: string; canonicalName: string };
    mixedSizes?: components['schemas']['MixedSizes'];
  } | null>(null);

  // Split selection & dialog state.
  const [selectedAliasIds, setSelectedAliasIds] = useState<string[]>([]);
  const [splitName, setSplitName] = useState('');
  const [splitDialogOpen, setSplitDialogOpen] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);

  // Alias removal dialog state.
  const removeAliasMutation = useDeleteProductAlias(productId ?? '');
  const [aliasToRemove, setAliasToRemove] = useState<
    components['schemas']['ProductAlias'] | null
  >(null);
  const [removeAliasError, setRemoveAliasError] = useState<string | null>(null);

  // Merge picker & dialog state.
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [mergeError, setMergeError] = useState<string | null>(null);

  const mergeCandidatesQuery = useProducts({
    q: mergeSearch.trim() || undefined,
    limit: 100,
  });
  const sourceProductQuery = useProduct(
    mergeDialogOpen && selectedSourceId ? selectedSourceId : undefined,
  );

  if (productQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Product" title="Loading product" />
        <Card>
          <div className="flex justify-center py-8">
            <Spinner showLabel label="Loading product…" />
          </div>
        </Card>
      </div>
    );
  }

  if (productQuery.isError) {
    if (
      productQuery.error instanceof ApiError &&
      productQuery.error.status === 404
    ) {
      return (
        <div className="flex flex-col gap-6">
          <PageHeader eyebrow="Product" title="Product not found" />
          <EmptyState
            title="Product not found"
            description="This product does not exist or may have been merged into another catalog item."
            action={
              <Link
                to="/products"
                className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 py-2 text-small font-medium text-on-accent hover:bg-accent-hover"
              >
                Back to products
              </Link>
            }
          />
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Product" title="Product details" />
        <ErrorState
          title="Could not load product"
          message={getErrorMessage(productQuery.error)}
          onRetry={() => {
            void productQuery.refetch();
          }}
        />
      </div>
    );
  }

  const product = productQuery.data;
  const activeStatus =
    statusMessage && statusMessage.productId === product.id
      ? statusMessage
      : null;

  const categoryOptions = (categoriesQuery.data?.items ?? []).map((cat) => ({
    value: cat.id,
    label: cat.name,
  }));

  const aliasIdsSet = new Set(selectedAliasIds);
  const selectedAliases = product.aliases.filter((alias) =>
    aliasIdsSet.has(alias.id),
  );
  const selectedAliasSeenTotal = selectedAliases.reduce(
    (sum, alias) => sum + alias.seenCount,
    0,
  );

  const mergeCandidateOptions = (mergeCandidatesQuery.data?.items ?? [])
    .filter((candidate) => candidate.id !== product.id)
    .map((candidate) => ({
      value: candidate.id,
      label: candidate.category
        ? `${candidate.canonicalName} (${candidate.category.name})`
        : candidate.canonicalName,
    }));

  const descriptionSummary = [
    product.sizeValue &&
      `${formatQuantity(product.sizeValue)} ${product.sizeUnit ?? ''}`.trim(),
    product.category?.name,
  ]
    .filter(Boolean)
    .join(', ');

  function toggleAliasSelection(aliasId: string, checked: boolean) {
    setSelectedAliasIds((prev) =>
      checked
        ? prev.includes(aliasId)
          ? prev
          : [...prev, aliasId]
        : prev.filter((id) => id !== aliasId),
    );
  }

  function handleOpenMergeDialog() {
    setMergeSearch('');
    setSelectedSourceId('');
    setMergeError(null);
    setMergeDialogOpen(true);
  }

  async function handleConfirmMerge() {
    if (!selectedSourceId) return;
    setMergeError(null);
    const sourceName =
      sourceProductQuery.data?.canonicalName ?? 'selected product';
    try {
      const merged = await mergeMutation.mutateAsync({
        sourceProductId: selectedSourceId,
      });
      setMergeDialogOpen(false);
      setSelectedSourceId('');
      setMergeSearch('');
      setStatusMessage({
        productId: product.id,
        text: `Merged ${sourceName} into ${product.canonicalName}.`,
        mixedSizes: merged.mixedSizes ?? undefined,
      });
    } catch (error) {
      setMergeError(getErrorMessage(error));
    }
  }

  async function handleConfirmRemoveAlias() {
    if (!aliasToRemove) return;
    setRemoveAliasError(null);
    try {
      await removeAliasMutation.mutateAsync(aliasToRemove.id);
      toggleAliasSelection(aliasToRemove.id, false);
      setAliasToRemove(null);
      setStatusMessage({
        productId: product.id,
        text: `Removed the alias ${aliasToRemove.rawName}.`,
      });
    } catch (error) {
      setRemoveAliasError(getErrorMessage(error));
    }
  }

  function handleOpenSplitDialog() {
    setSplitError(null);
    setSplitDialogOpen(true);
  }

  async function handleConfirmSplit() {
    const trimmedSplitName = splitName.trim();
    if (selectedAliases.length === 0 || !trimmedSplitName) return;
    setSplitError(null);
    try {
      const created = await splitMutation.mutateAsync({
        aliasIds: selectedAliases.map((alias) => alias.id),
        canonicalName: trimmedSplitName,
      });
      setSplitDialogOpen(false);
      setSelectedAliasIds([]);
      setSplitName('');
      setStatusMessage({
        productId: product.id,
        text: `Moved ${selectedAliases.length} ${selectedAliases.length === 1 ? 'alias' : 'aliases'} to new product`,
        createdProduct: {
          id: created.id,
          canonicalName: created.canonicalName,
        },
      });
    } catch (error) {
      setSplitError(getErrorMessage(error));
    }
  }

  return (
    <div className="product-detail flex min-w-0 flex-col gap-6">
      <header className="relative">
        <Link
          to="/products"
          className="inline-flex min-h-11 items-center gap-2 font-medium text-quiet hover:underline"
        >
          <span aria-hidden="true" className="text-heading">
            ‹
          </span>{' '}
          Products
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="break-words text-title font-extrabold tracking-headline lg:text-brand">
              {product.canonicalName}
            </h1>
            <p className="mt-2 text-quiet lg:text-nav">
              {descriptionSummary ? `${descriptionSummary}. ` : ''}
              <span className="hidden sm:inline">
                Bought {product.purchaseCount}{' '}
                {product.purchaseCount === 1 ? 'time' : 'times'}.
              </span>
            </p>
          </div>
          <div className="product-detail-actions flex shrink-0 items-center gap-4">
            <Button
              variant="secondary"
              className="product-edit-action"
              onClick={() => setEditOpen(true)}
            >
              Edit
            </Button>
            <Button
              variant="secondary"
              className="product-merge-action sm:w-34.5"
              onClick={handleOpenMergeDialog}
            >
              Merge
            </Button>
          </div>
        </div>
      </header>

      {activeStatus ? (
        <div
          role="status"
          className="rounded-card border border-success/30 bg-success-soft px-4 py-3 text-small text-ink"
        >
          <span>{activeStatus.text}</span>
          {activeStatus.createdProduct ? (
            <>
              {' '}
              <Link
                to={`/products/${activeStatus.createdProduct.id}`}
                className="font-semibold text-accent hover:underline"
              >
                {activeStatus.createdProduct.canonicalName}
              </Link>
              <span>.</span>
            </>
          ) : null}
          {activeStatus.mixedSizes ? (
            <div
              role="alert"
              className="mt-2 rounded-control border border-warning bg-warning-soft px-3 py-2 text-small text-warning"
            >
              The product now prints different sizes (
              {activeStatus.mixedSizes.sizes.join(', ')}). Consider price basis{' '}
              {activeStatus.mixedSizes.basis} to compare prices per{' '}
              {activeStatus.mixedSizes.basis === 'kg' ? 'kilogram' : 'litre'}.
            </div>
          ) : null}
        </div>
      ) : null}

      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit product"
        footer={
          <Button
            variant="secondary"
            className="product-mobile-merge"
            onClick={() => {
              setEditOpen(false);
              handleOpenMergeDialog();
            }}
          >
            Merge another product
          </Button>
        }
      >
        <ProductEditForm
          key={`${product.id}:${product.updatedAt}`}
          product={product}
          categoryOptions={categoryOptions}
          onSaveNotice={(text) => {
            setStatusMessage({ productId: product.id, text });
            setEditOpen(false);
          }}
        />
      </Dialog>

      <ProductPriceHistoryCard
        productId={product.id}
        lastPurchase={product.lastPurchase}
        printedAs={
          <section className="min-w-0">
            <h2 className="mb-2 text-heading font-bold">Printed as</h2>
            {product.aliases.length === 0 ? (
              <p className="text-small text-muted">
                No receipt aliases remain on this product.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line border-y border-line">
                  {product.aliases.map((alias) => {
                    const checked = aliasIdsSet.has(alias.id);
                    return (
                      <li
                        key={alias.id}
                        className="flex min-h-19 items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0 break-words">
                          <p className="font-semibold">{alias.rawName}</p>
                          <p className="text-small text-quiet">
                            {alias.store?.name ?? 'Any store'},{' '}
                            {alias.seenCount === 1
                              ? 'once'
                              : `${alias.seenCount} times`}
                          </p>
                        </div>
                        <details
                          className="alias-menu relative"
                          onBlur={(event) => {
                            if (
                              event.relatedTarget &&
                              !event.currentTarget.contains(event.relatedTarget)
                            ) {
                              event.currentTarget.open = false;
                            }
                          }}
                          onKeyDown={(event) => {
                            if (
                              event.key === 'Escape' &&
                              event.currentTarget.open
                            ) {
                              event.preventDefault();
                              event.currentTarget.open = false;
                              event.currentTarget
                                .querySelector('summary')
                                ?.focus();
                            }
                          }}
                        >
                          <summary
                            aria-label={`Actions for ${alias.rawName}`}
                            className="grid min-h-11 min-w-11 cursor-pointer list-none place-items-center text-heading text-quiet"
                          >
                            …
                          </summary>
                          <div className="absolute right-0 z-10 flex w-64 flex-col gap-2 rounded-control border-2 border-ink bg-paper p-3">
                            <Checkbox
                              label={`Select ${alias.rawName} for split`}
                              description={`Normalised: ${alias.normalizedName}`}
                              checked={checked}
                              onChange={(event) => {
                                toggleAliasSelection(
                                  alias.id,
                                  event.target.checked,
                                );
                              }}
                            />
                            <p className="text-small text-quiet">
                              Last seen <DateText value={alias.lastSeenAt} />
                            </p>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove alias ${alias.rawName}`}
                              onClick={(event) => {
                                const menu =
                                  event.currentTarget.closest('details');
                                if (menu) {
                                  menu.querySelector('summary')?.focus();
                                  menu.open = false;
                                }
                                setRemoveAliasError(null);
                                setAliasToRemove(alias);
                              }}
                            >
                              Remove
                            </Button>
                          </div>
                        </details>
                      </li>
                    );
                  })}
                </ul>

                {selectedAliases.length > 0 ? (
                  <div className="flex flex-wrap items-end gap-3 py-3">
                    <div className="flex-1">
                      <Input
                        label="New product name"
                        placeholder="Name for the split product"
                        maxLength={200}
                        value={splitName}
                        onChange={(event) => {
                          setSplitName(event.target.value);
                        }}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      disabled={
                        selectedAliases.length === 0 || splitName.trim() === ''
                      }
                      onClick={handleOpenSplitDialog}
                    >
                      Split selected aliases…
                    </Button>
                  </div>
                ) : null}
              </>
            )}
            <details>
              <summary className="flex min-h-13 cursor-pointer list-none flex-wrap items-center justify-between gap-2 py-2">
                <span>Codes</span>
                <span className="min-w-0 break-all text-quiet">
                  {product.codes[0]?.code ?? 'None'}
                </span>
              </summary>
              {product.codes.length === 0 ? (
                <p className="text-small text-quiet">
                  No product codes recorded for this product yet.
                </p>
              ) : (
                <Table
                  className="product-reference-table"
                  caption="Linked product codes"
                  columns={codeColumns}
                  rows={product.codes}
                  rowKey={(row) => row.id}
                />
              )}
            </details>
          </section>
        }
      />

      <Dialog
        open={mergeDialogOpen}
        onClose={() => {
          if (!mergeMutation.isPending) {
            setMergeDialogOpen(false);
          }
        }}
        title="Merge another product"
        description={`Select a duplicate product to merge into ${product.canonicalName}. Its aliases, codes, and purchase links will move here.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={mergeMutation.isPending}
              onClick={() => {
                setMergeDialogOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={
                !selectedSourceId ||
                sourceProductQuery.isPending ||
                sourceProductQuery.isError
              }
              loading={mergeMutation.isPending}
              onClick={() => {
                void handleConfirmMerge();
              }}
            >
              Confirm merge
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {mergeError ? (
            <ErrorState title="Could not merge products" message={mergeError} />
          ) : null}

          <Input
            label="Filter products"
            placeholder="Search by product name or alias"
            value={mergeSearch}
            onChange={(event) => {
              setMergeSearch(event.target.value);
            }}
          />

          <Select
            label="Product to merge"
            value={selectedSourceId}
            placeholder="Select a product…"
            options={mergeCandidateOptions}
            onChange={(event) => {
              setSelectedSourceId(event.target.value);
              setMergeError(null);
            }}
          />

          {selectedSourceId ? (
            sourceProductQuery.isPending ? (
              <div className="rounded-card border border-border bg-surface-subtle p-4">
                <Spinner showLabel label="Loading selected product summary…" />
              </div>
            ) : sourceProductQuery.isError ? (
              <ErrorState
                title="Could not load selected product"
                message={getErrorMessage(sourceProductQuery.error)}
              />
            ) : (
              <div className="flex flex-col gap-2 rounded-card border border-border bg-surface-subtle p-4 text-small">
                <p className="font-semibold text-ink">
                  Summary of items moving from{' '}
                  {sourceProductQuery.data.canonicalName}
                </p>
                <ul className="list-disc pl-5 text-muted">
                  <li>
                    {sourceProductQuery.data.aliases.length}{' '}
                    {sourceProductQuery.data.aliases.length === 1
                      ? 'alias'
                      : 'aliases'}{' '}
                    {sourceProductQuery.data.aliases.length > 0
                      ? `(${sourceProductQuery.data.aliases
                          .map((alias) => alias.rawName)
                          .join(', ')})`
                      : ''}
                  </li>
                  <li>
                    {sourceProductQuery.data.codes.length}{' '}
                    {sourceProductQuery.data.codes.length === 1
                      ? 'product code'
                      : 'product codes'}
                  </li>
                  <li>
                    {sourceProductQuery.data.purchaseCount}{' '}
                    {sourceProductQuery.data.purchaseCount === 1
                      ? 'purchase'
                      : 'purchases'}
                  </li>
                </ul>
                <p className="text-caption text-danger">
                  {sourceProductQuery.data.canonicalName} will be deleted after
                  merging into {product.canonicalName}.
                </p>
              </div>
            )
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={aliasToRemove !== null}
        onClose={() => {
          if (!removeAliasMutation.isPending) {
            setAliasToRemove(null);
          }
        }}
        title="Remove alias"
        description={`Receipts that print ${aliasToRemove?.rawName ?? 'this name'} will no longer link to ${product.canonicalName} by that name.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={removeAliasMutation.isPending}
              onClick={() => {
                setAliasToRemove(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={removeAliasMutation.isPending}
              onClick={() => {
                void handleConfirmRemoveAlias();
              }}
            >
              Remove alias
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {removeAliasError ? (
            <ErrorState
              title="Could not remove alias"
              message={removeAliasError}
            />
          ) : null}
          <p className="text-muted">Purchases already linked stay linked.</p>
          {product.aliases.length === 1 ? (
            <p className="text-warning">
              This is the last alias. New receipts will find this product only
              by its product codes.
            </p>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={splitDialogOpen}
        onClose={() => {
          if (!splitMutation.isPending) {
            setSplitDialogOpen(false);
          }
        }}
        title="Confirm split"
        description={`Create a new product named ${splitName.trim()} using the selected aliases from ${product.canonicalName}.`}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={splitMutation.isPending}
              onClick={() => {
                setSplitDialogOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={splitMutation.isPending}
              onClick={() => {
                void handleConfirmSplit();
              }}
            >
              Confirm split
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {splitError ? (
            <ErrorState title="Could not split product" message={splitError} />
          ) : null}

          <div className="flex flex-col gap-2 rounded-card border border-border bg-surface-subtle p-4">
            <p className="font-semibold text-ink">
              New product: {splitName.trim()}
            </p>
            <p className="text-muted">
              {selectedAliases.length}{' '}
              {selectedAliases.length === 1 ? 'alias' : 'aliases'} ({' '}
              {selectedAliasSeenTotal}{' '}
              {selectedAliasSeenTotal === 1 ? 'observation' : 'observations'})
              will move off {product.canonicalName}:
            </p>
            <ul className="list-disc pl-5 text-ink">
              {selectedAliases.map((alias) => (
                <li key={alias.id}>
                  {alias.rawName} ({alias.store?.name ?? 'Any store'} · Seen{' '}
                  {alias.seenCount})
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
