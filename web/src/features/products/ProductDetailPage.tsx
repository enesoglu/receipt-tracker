import type { TFunction } from 'i18next';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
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
import { ProductEditForm } from './ProductEditForm';
import { ProductPriceHistoryCard } from './ProductPriceHistoryCard';
import './product-detail.css';

type ProductCodeRow = components['schemas']['ProductCode'];

const codeColumns = (t: TFunction): readonly TableColumn<ProductCodeRow>[] => [
  {
    key: 'code',
    header: t('products.codes.code'),
    cell: (row) => <span className="font-mono text-ink">{row.code}</span>,
  },
  {
    key: 'kind',
    header: t('products.codes.kind'),
    cell: (row) =>
      row.kind === 'gtin' ? 'GTIN' : t('products.codes.storeCode'),
  },
  {
    key: 'store',
    header: t('common.store'),
    cell: (row) => (
      <span className="text-ink">
        {row.store?.name ?? t('common.allStores')}
      </span>
    ),
  },
  {
    key: 'seen',
    header: t('products.codes.seen'),
    align: 'right',
    cell: (row) => (
      <span className="font-mono tabular-nums text-ink">{row.seenCount}</span>
    ),
  },
];

/** Product catalog detail view with editing, merge/split workflows, and cross-store price history. */
export function ProductDetailPage() {
  const { t } = useTranslation();
  const { productId } = useParams<{ productId: string }>();

  const productQuery = useProduct(productId);
  const categoriesQuery = useCategories({ limit: 100 });
  const mergeMutation = useMergeProducts(productId ?? '');
  const splitMutation = useSplitProduct(productId ?? '');
  const [editOpen, setEditOpen] = useState(false);

  const [statusMessage, setStatusMessage] = useState<{
    productId: string;
    text?: string;
    split?: { aliasCount: number; id: string; canonicalName: string };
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
        <PageHeader
          eyebrow={t('products.product')}
          title={t('products.detail.loadingTitle')}
        />
        <Card>
          <div className="flex justify-center py-8">
            <Spinner showLabel label={t('products.detail.loading')} />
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
          <PageHeader
            eyebrow={t('products.product')}
            title={t('products.detail.notFoundTitle')}
          />
          <EmptyState
            title={t('products.detail.notFoundTitle')}
            description={t('products.detail.notFoundDescription')}
            action={
              <Link
                to="/products"
                className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 py-2 text-small font-medium text-on-accent hover:bg-accent-hover"
              >
                {t('products.detail.back')}
              </Link>
            }
          />
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow={t('products.product')}
          title={t('products.detail.title')}
        />
        <ErrorState
          title={t('products.detail.failed')}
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
      sourceProductQuery.data?.canonicalName ??
      t('products.merge.selectedProduct');
    try {
      const merged = await mergeMutation.mutateAsync({
        sourceProductId: selectedSourceId,
      });
      setMergeDialogOpen(false);
      setSelectedSourceId('');
      setMergeSearch('');
      setStatusMessage({
        productId: product.id,
        text: t('products.merge.done', {
          source: sourceName,
          target: product.canonicalName,
        }),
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
        text: t('products.aliases.removed', { name: aliasToRemove.rawName }),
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
        split: {
          aliasCount: selectedAliases.length,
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
          {t('products.title')}
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="break-words text-title font-extrabold tracking-headline lg:text-brand">
              {product.canonicalName}
            </h1>
            <p className="mt-2 text-quiet lg:text-nav">
              {descriptionSummary ? `${descriptionSummary}. ` : ''}
              {t('products.detail.bought', { count: product.purchaseCount })}
            </p>
            {product.lastPurchase ? (
              <p className="mt-1 text-small text-quiet">
                {product.lastPurchase.store ? (
                  <Trans
                    i18nKey="products.detail.lastBoughtAt"
                    values={{ store: product.lastPurchase.store.name }}
                    components={{
                      date: (
                        <DateText value={product.lastPurchase.purchasedOn} />
                      ),
                    }}
                  />
                ) : (
                  <Trans
                    i18nKey="products.detail.lastBought"
                    components={{
                      date: (
                        <DateText value={product.lastPurchase.purchasedOn} />
                      ),
                    }}
                  />
                )}
              </p>
            ) : null}
          </div>
          <div className="product-detail-actions flex shrink-0 items-center gap-4">
            <Button
              variant="secondary"
              className="product-edit-action"
              onClick={() => setEditOpen(true)}
            >
              {t('common.edit')}
            </Button>
            <Button
              variant="secondary"
              className="product-merge-action sm:w-34.5"
              onClick={handleOpenMergeDialog}
            >
              {t('products.detail.merge')}
            </Button>
          </div>
        </div>
      </header>

      {activeStatus ? (
        <div role="status" className="border-y border-line py-3 text-small">
          <span>{activeStatus.text}</span>
          {activeStatus.split ? (
            <Trans
              i18nKey="products.split.done"
              count={activeStatus.split.aliasCount}
              values={{ name: activeStatus.split.canonicalName }}
              components={{
                product: (
                  <Link
                    to={`/products/${activeStatus.split.id}`}
                    className="font-semibold underline"
                  />
                ),
              }}
            />
          ) : null}
          {activeStatus.mixedSizes ? (
            <div
              role="alert"
              className="mt-2 border-t border-line pt-2 text-quiet"
            >
              {t(
                activeStatus.mixedSizes.basis === 'kg'
                  ? 'products.detail.mixedSizesKg'
                  : 'products.detail.mixedSizesLitre',
                {
                  sizes: activeStatus.mixedSizes.sizes.join(', '),
                  basis: activeStatus.mixedSizes.basis,
                },
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={t('products.edit.title')}
        footer={
          <Button
            variant="secondary"
            className="product-mobile-merge"
            onClick={() => {
              setEditOpen(false);
              handleOpenMergeDialog();
            }}
          >
            {t('products.merge.title')}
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
            <h2 className="mb-2 text-heading font-bold">
              {t('products.aliases.title')}
            </h2>
            {product.aliases.length === 0 ? (
              <p className="text-small text-muted">
                {t('products.aliases.empty')}
              </p>
            ) : (
              <>
                <p className="mb-2 text-small text-quiet">
                  {t('products.aliases.hint')}
                </p>
                <ul className="divide-y divide-line border-y border-line">
                  {product.aliases.map((alias) => (
                    <li
                      key={alias.id}
                      className="flex min-h-19 items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0 break-words">
                        <Checkbox
                          label={alias.rawName}
                          checked={aliasIdsSet.has(alias.id)}
                          onChange={(event) => {
                            toggleAliasSelection(
                              alias.id,
                              event.target.checked,
                            );
                          }}
                        />
                        <p className="pl-9 text-small text-quiet">
                          {alias.store?.name ?? t('products.aliases.anyStore')},{' '}
                          {t('products.aliases.seen', {
                            count: alias.seenCount,
                          })}
                        </p>
                        <p className="pl-9 text-small text-quiet">
                          <Trans
                            i18nKey="products.aliases.lastSeen"
                            components={{
                              date: <DateText value={alias.lastSeenAt} />,
                            }}
                          />
                        </p>
                        <p className="pl-9 text-small text-quiet">
                          {t('products.aliases.normalised', {
                            name: alias.normalizedName,
                          })}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t('products.aliases.removeLabel', {
                          name: alias.rawName,
                        })}
                        onClick={() => {
                          setRemoveAliasError(null);
                          setAliasToRemove(alias);
                        }}
                      >
                        {t('products.aliases.remove')}
                      </Button>
                    </li>
                  ))}
                </ul>

                {selectedAliases.length > 0 ? (
                  <div className="flex flex-wrap items-end gap-3 py-3">
                    <div className="flex-1">
                      <Input
                        label={t('products.split.name')}
                        placeholder={t('products.split.nameHint')}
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
                      {t('products.split.open')}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
            <details>
              <summary className="min-h-13 cursor-pointer py-3">
                <span>
                  {t('products.codes.title', { total: product.codes.length })}
                </span>
                <span className="ml-2 break-all text-quiet">
                  {product.codes[0]?.code ?? t('products.codes.none')}
                </span>
              </summary>
              {product.codes.length === 0 ? (
                <p className="text-small text-quiet">
                  {t('products.codes.empty')}
                </p>
              ) : (
                <Table
                  className="product-reference-table"
                  caption={t('products.codes.caption')}
                  columns={codeColumns(t)}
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
        title={t('products.merge.title')}
        description={t('products.merge.description', {
          product: product.canonicalName,
        })}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={mergeMutation.isPending}
              onClick={() => {
                setMergeDialogOpen(false);
              }}
            >
              {t('ui.cancel')}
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
              {t('products.merge.confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {mergeError ? (
            <ErrorState
              title={t('products.merge.failed')}
              message={mergeError}
            />
          ) : null}

          <Input
            label={t('products.merge.filter')}
            placeholder={t('products.merge.filterHint')}
            value={mergeSearch}
            onChange={(event) => {
              setMergeSearch(event.target.value);
            }}
          />

          <Select
            label={t('products.merge.select')}
            value={selectedSourceId}
            placeholder={t('products.merge.selectHint')}
            options={mergeCandidateOptions}
            onChange={(event) => {
              setSelectedSourceId(event.target.value);
              setMergeError(null);
            }}
          />

          {selectedSourceId ? (
            sourceProductQuery.isPending ? (
              <div className="border-y border-line py-3">
                <Spinner showLabel label={t('products.merge.summaryLoading')} />
              </div>
            ) : sourceProductQuery.isError ? (
              <ErrorState
                title={t('products.merge.summaryFailed')}
                message={getErrorMessage(sourceProductQuery.error)}
              />
            ) : (
              <div className="flex flex-col gap-2 border-y border-line py-3 text-small">
                <p className="font-semibold text-ink">
                  {t('products.merge.summary', {
                    product: sourceProductQuery.data.canonicalName,
                  })}
                </p>
                <ul className="list-disc pl-5 text-muted">
                  <li>
                    {t('products.merge.aliases', {
                      count: sourceProductQuery.data.aliases.length,
                    })}{' '}
                    {sourceProductQuery.data.aliases.length > 0
                      ? `(${sourceProductQuery.data.aliases
                          .map((alias) => alias.rawName)
                          .join(', ')})`
                      : ''}
                  </li>
                  <li>
                    {t('products.merge.codes', {
                      count: sourceProductQuery.data.codes.length,
                    })}
                  </li>
                  <li>
                    {t('products.merge.purchases', {
                      count: sourceProductQuery.data.purchaseCount,
                    })}
                  </li>
                </ul>
                <p className="text-caption text-danger">
                  {t('products.merge.warning', {
                    source: sourceProductQuery.data.canonicalName,
                    target: product.canonicalName,
                  })}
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
        title={t('products.aliases.removeTitle')}
        description={t('products.aliases.removeDescription', {
          alias: aliasToRemove?.rawName ?? t('products.aliases.thisName'),
          product: product.canonicalName,
        })}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={removeAliasMutation.isPending}
              onClick={() => {
                setAliasToRemove(null);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={removeAliasMutation.isPending}
              onClick={() => {
                void handleConfirmRemoveAlias();
              }}
            >
              {t('products.aliases.removeTitle')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {removeAliasError ? (
            <ErrorState
              title={t('products.aliases.removeFailed')}
              message={removeAliasError}
            />
          ) : null}
          <p className="text-muted">{t('products.aliases.linkedStay')}</p>
          {product.aliases.length === 1 ? (
            <p className="text-warning">{t('products.aliases.last')}</p>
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
        title={t('products.split.title')}
        description={t('products.split.description', {
          name: splitName.trim(),
          product: product.canonicalName,
        })}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={splitMutation.isPending}
              onClick={() => {
                setSplitDialogOpen(false);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={splitMutation.isPending}
              onClick={() => {
                void handleConfirmSplit();
              }}
            >
              {t('products.split.title')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {splitError ? (
            <ErrorState
              title={t('products.split.failed')}
              message={splitError}
            />
          ) : null}

          <div className="flex flex-col gap-2 border-y border-line py-3">
            <p className="font-semibold text-ink">
              {t('products.split.newProduct', { name: splitName.trim() })}
            </p>
            <p className="text-muted">
              {t('products.split.moves', {
                count: selectedAliases.length,
                observations: t('products.split.observations', {
                  count: selectedAliasSeenTotal,
                }),
                product: product.canonicalName,
              })}
            </p>
            <ul className="list-disc pl-5 text-ink">
              {selectedAliases.map((alias) => (
                <li key={alias.id}>
                  {t('products.split.alias', {
                    name: alias.rawName,
                    store: alias.store?.name ?? t('products.aliases.anyStore'),
                    times: alias.seenCount,
                  })}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
