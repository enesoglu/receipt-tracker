import { useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  useAllStores,
  useCreateStore,
  useDeleteStore,
  useMergeStore,
  useStore,
  useStores,
  useUpdateStore,
  type Store,
} from '../../api/stores';
import { formatApiError, getErrorMessage } from '../../api/errors';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { Select, type SelectOption } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type TableColumn } from '../../components/ui/Table';
import { useOutsidePress } from '../../components/ui/useOutsidePress';
import { i18n } from '../../i18n/i18n';

const STORE_PAGE_LIMIT = 100;
const MAX_STORE_NAME_LENGTH = 200;

function validateStoreName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return i18n.t('stores.nameRequired');
  }
  if (trimmed.length > MAX_STORE_NAME_LENGTH) {
    return i18n.t('stores.nameTooLong');
  }
  return null;
}

/** Store management screen supporting creation, rename, merge, and delete of unused stores. */
export function StoresPage() {
  const { t } = useTranslation();
  const [cursorHistory, setCursorHistory] = useState<(string | undefined)[]>([
    undefined,
  ]);
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const storesQuery = useStores({
    limit: STORE_PAGE_LIMIT,
    cursor: currentCursor,
  });
  const createStore = useCreateStore();
  const updateStore = useUpdateStore();
  const mergeStore = useMergeStore();
  const deleteStore = useDeleteStore();

  const [newName, setNewName] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [actionsStoreId, setActionsStoreId] = useState<string | null>(null);
  useOutsidePress((pressed) => {
    // Another row's button switches the menu itself.
    if (!pressed.parentElement?.closest('[data-store-menu]'))
      setActionsStoreId(null);
  });
  const [createFieldError, setCreateFieldError] = useState<string | null>(null);
  const [createSubmitError, setCreateSubmitError] = useState<string | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<Store | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameFieldError, setRenameFieldError] = useState<string | null>(null);
  const [renameSubmitError, setRenameSubmitError] = useState<string | null>(
    null,
  );

  const [mergeTarget, setMergeTarget] = useState<Store | null>(null);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeError, setMergeError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Store | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [expandedStoreId, setExpandedStoreId] = useState<string | null>(null);

  const stores = storesQuery.data?.items ?? [];
  const nextCursor = storesQuery.data?.nextCursor ?? null;
  const expandedStore =
    stores.find((store) => store.id === expandedStoreId) ?? null;
  const detailQuery = useStore(expandedStore?.id);

  const mergeStoresQuery = useAllStores(mergeTarget !== null);
  const mergeStores = (mergeStoresQuery.data ?? []).filter(
    (store) => store.id !== mergeTarget?.id,
  );
  const mergeSource = mergeStores.find((store) => store.id === mergeSourceId);
  const mergeOptions: readonly SelectOption[] = mergeStores.map((store) => ({
    value: store.id,
    label: `${store.name} (${t('common.receipts', { count: store.receiptCount })})`,
  }));

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setCreateSubmitError(null);

    const validationError = validateStoreName(newName);
    if (validationError) {
      setCreateFieldError(validationError);
      return;
    }

    const trimmed = newName.trim();
    setCreateFieldError(null);

    try {
      const created = await createStore.mutateAsync({ name: trimmed });
      setNewName('');
      setCreateOpen(false);
      setCursorHistory([undefined]);
      setStatusMessage(t('stores.created', { name: created.name }));
    } catch (error) {
      const formatted = formatApiError(error);
      if (formatted.fieldErrors.name) {
        setCreateFieldError(formatted.fieldErrors.name);
      }
      setCreateSubmitError(formatted.message);
    }
  }

  function openRenameDialog(store: Store) {
    setRenameTarget(store);
    setRenameValue(store.name);
    setRenameFieldError(null);
    setRenameSubmitError(null);
  }

  async function submitRename() {
    if (!renameTarget) return;

    setRenameSubmitError(null);
    const validationError = validateStoreName(renameValue);
    if (validationError) {
      setRenameFieldError(validationError);
      return;
    }

    const trimmed = renameValue.trim();
    setRenameFieldError(null);

    try {
      const updated = await updateStore.mutateAsync({
        storeId: renameTarget.id,
        body: { name: trimmed },
      });
      setRenameTarget(null);
      setStatusMessage(t('stores.renamed', { name: updated.name }));
    } catch (error) {
      const formatted = formatApiError(error);
      if (formatted.fieldErrors.name) {
        setRenameFieldError(formatted.fieldErrors.name);
      }
      setRenameSubmitError(formatted.message);
    }
  }

  function handleRenameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitRename();
  }

  function openMergeDialog(store: Store) {
    setMergeTarget(store);
    setMergeSourceId('');
    setMergeError(null);
  }

  async function handleConfirmMerge() {
    if (!mergeTarget || !mergeSource) return;
    setMergeError(null);

    try {
      const merged = await mergeStore.mutateAsync({
        storeId: mergeTarget.id,
        body: { sourceId: mergeSource.id },
      });
      setMergeTarget(null);
      setStatusMessage(
        t('stores.merged', { source: mergeSource.name, target: merged.name }),
      );
    } catch (error) {
      setMergeError(getErrorMessage(error));
    }
  }

  function openDeleteDialog(store: Store) {
    setDeleteTarget(store);
    setDeleteError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    const removedName = deleteTarget.name;

    try {
      await deleteStore.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      if (expandedStoreId === deleteTarget.id) {
        setExpandedStoreId(null);
      }
      setStatusMessage(t('stores.deleted', { name: removedName }));
    } catch (error) {
      setDeleteError(getErrorMessage(error));
    }
  }

  const columns: readonly TableColumn<Store>[] = [
    {
      key: 'name',
      header: t('common.store'),
      cell: (row) => (
        <>
          <span className="block break-words text-nav font-bold">
            {row.name}
          </span>
          {row.receiptCount === 0 ? (
            <span className="text-small text-quiet">
              {t('stores.list.unused')}
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: 'receiptCount',
      header: t('stores.list.receipts'),
      cell: (row) => (
        <>
          <span aria-hidden="true" className="tabular-nums">
            {row.receiptCount}
          </span>
          <span className="sr-only">
            {t('common.receipts', { count: row.receiptCount })}
          </span>
        </>
      ),
    },
    {
      key: 'vkn',
      header: t('stores.list.taxNumber'),
      cell: (row) => (
        <span className="break-all tabular-nums text-quiet">
          {row.vkn ?? t('stores.list.unknown')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('stores.list.actions'),
      align: 'right',
      cell: (row) => (
        <div
          className="relative"
          data-store-menu
          onBlur={(event) => {
            if (
              event.relatedTarget &&
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              setActionsStoreId((id) => (id === row.id ? null : id));
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && actionsStoreId === row.id) {
              event.preventDefault();
              setActionsStoreId(null);
              event.currentTarget.querySelector('button')?.focus();
            }
          }}
        >
          <button
            type="button"
            aria-label={t('stores.list.actionsFor', { name: row.name })}
            aria-expanded={actionsStoreId === row.id}
            className="min-h-11 min-w-11 text-heading font-bold"
            onClick={(event) => {
              event.currentTarget.focus();
              setActionsStoreId(actionsStoreId === row.id ? null : row.id);
            }}
          >
            …
          </button>
          {actionsStoreId === row.id ? (
            <div className="absolute right-0 z-10 flex w-60 flex-col rounded-control border-2 border-ink bg-paper p-2 text-left text-body">
              <button
                type="button"
                className="min-h-11 px-3 text-left hover:underline"
                aria-label={t('stores.list.renameLabel', { name: row.name })}
                onClick={() => {
                  setActionsStoreId(null);
                  openRenameDialog(row);
                }}
              >
                {t('common.rename')}
              </button>
              <button
                type="button"
                className="min-h-11 px-3 text-left hover:underline"
                aria-label={t('stores.list.mergeIntoLabel', { name: row.name })}
                onClick={() => {
                  setActionsStoreId(null);
                  openMergeDialog(row);
                }}
              >
                {t('stores.list.mergeInto')}
              </button>
              <Link
                className="flex min-h-11 items-center px-3 hover:underline"
                to={`/receipts?${new URLSearchParams({ storeId: row.id })}`}
              >
                {t('common.showReceipts')}
              </Link>
              <Button
                variant="ghost"
                className="justify-start font-normal"
                size="sm"
                aria-expanded={expandedStoreId === row.id}
                aria-label={t(
                  expandedStoreId === row.id
                    ? 'stores.list.hideLabel'
                    : 'stores.list.showLabel',
                  { name: row.name },
                )}
                onClick={(event) => {
                  event.currentTarget
                    .closest('[data-store-menu]')
                    ?.querySelector('button')
                    ?.focus();
                  setExpandedStoreId((prev) =>
                    prev === row.id ? null : row.id,
                  );
                  setActionsStoreId(null);
                }}
              >
                {expandedStoreId === row.id
                  ? t('stores.list.hide')
                  : t('stores.list.show')}
              </Button>
              <button
                type="button"
                className="min-h-11 px-3 text-left text-error hover:underline disabled:opacity-50"
                aria-label={t('stores.list.deleteLabel', { name: row.name })}
                disabled={row.receiptCount > 0}
                onClick={() => {
                  setActionsStoreId(null);
                  openDeleteDialog(row);
                }}
              >
                {t('common.delete')}
              </button>
            </div>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-8 lg:pt-4">
      <PageHeader
        display
        title={t('stores.title')}
        description={t('stores.description')}
        actions={
          <Button
            variant="secondary"
            className="lg:w-37.5"
            onClick={() => setCreateOpen(true)}
          >
            {t('stores.add')}
          </Button>
        }
      />

      {statusMessage ? (
        <div role="status" className="text-small font-medium text-ink">
          {statusMessage}
        </div>
      ) : null}

      <Dialog
        open={createOpen}
        onClose={() => {
          if (!createStore.isPending) setCreateOpen(false);
        }}
        title={t('stores.add')}
        description={t('stores.addDescription')}
      >
        <form
          onSubmit={(event) => {
            void handleCreateSubmit(event);
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          {createSubmitError ? (
            <ErrorState
              title={t('stores.createFailed')}
              message={createSubmitError}
            />
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Input
                label={t('stores.name')}
                placeholder={t('stores.nameHint')}
                maxLength={MAX_STORE_NAME_LENGTH}
                value={newName}
                error={createFieldError ?? undefined}
                onChange={(event) => {
                  setNewName(event.target.value);
                  setCreateFieldError(null);
                  setCreateSubmitError(null);
                }}
              />
            </div>
            <Button
              type="submit"
              loading={createStore.isPending}
              className="sm:mb-0.5"
            >
              {t('stores.create')}
            </Button>
          </div>
        </form>
      </Dialog>

      {storesQuery.isPending ? (
        <div className="flex items-center justify-center py-10">
          <Spinner showLabel label={t('common.loadingStores')} />
        </div>
      ) : storesQuery.isError ? (
        <ErrorState
          title={t('common.storesFailed')}
          message={getErrorMessage(storesQuery.error)}
          onRetry={() => {
            void storesQuery.refetch();
          }}
        />
      ) : stores.length === 0 ? (
        <EmptyState
          title={t('stores.emptyTitle')}
          description={t('stores.emptyDescription')}
        />
      ) : (
        <section
          aria-label={t('stores.list.label')}
          className="flex flex-col gap-4"
        >
          <Table
            className="overflow-x-visible border-t-0 [&_td]:h-20 [&_td]:px-1 [&_th]:px-1 sm:[&_td]:text-body sm:[&_td]:px-0 sm:[&_th]:px-0"
            caption={t('stores.list.caption')}
            columns={columns}
            rows={stores}
            rowKey={(row) => row.id}
            renderRowDetails={(row) =>
              expandedStore?.id === row.id ? (
                <section
                  aria-label={t('stores.detail.label', { name: row.name })}
                  className="py-4"
                >
                  {detailQuery.isPending ? (
                    <div className="flex justify-center py-6">
                      <Spinner showLabel label={t('stores.detail.loading')} />
                    </div>
                  ) : detailQuery.isError ? (
                    <ErrorState
                      title={t('stores.detail.failed')}
                      message={getErrorMessage(detailQuery.error)}
                      onRetry={() => {
                        void detailQuery.refetch();
                      }}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      <section
                        aria-label={t('stores.detail.names')}
                        className="flex flex-col gap-3"
                      >
                        <h3 className="text-small font-semibold text-ink">
                          {t('stores.detail.names')}
                        </h3>
                        {detailQuery.data.aliases.length === 0 ? (
                          <p className="text-small text-muted">
                            {t('stores.detail.noNames')}
                          </p>
                        ) : (
                          <ul className="flex flex-col gap-2">
                            {detailQuery.data.aliases.map((alias) => (
                              <li
                                key={alias.rawName}
                                className="flex flex-wrap items-baseline justify-between gap-2 text-small"
                              >
                                <span className="font-medium text-ink">
                                  {alias.rawName}
                                </span>
                                <span className="text-muted">
                                  <Trans
                                    i18nKey="stores.detail.seen"
                                    count={alias.seenCount}
                                    components={{
                                      date: (
                                        <DateText value={alias.lastSeenAt} />
                                      ),
                                    }}
                                  />
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                      <section
                        aria-label={t('stores.detail.branches')}
                        className="flex flex-col gap-3"
                      >
                        <h3 className="text-small font-semibold text-ink">
                          {t('stores.detail.branches')}
                        </h3>
                        {detailQuery.data.branches.length === 0 ? (
                          <p className="text-small text-muted">
                            {t('stores.detail.noBranches')}
                          </p>
                        ) : (
                          <ul className="flex flex-col gap-2">
                            {detailQuery.data.branches.map((branch) => (
                              <li
                                key={branch.name}
                                className="flex flex-wrap items-baseline justify-between gap-2 text-small"
                              >
                                <span className="font-medium text-ink">
                                  {branch.name}
                                </span>
                                <span className="text-muted">
                                  {t('common.receipts', {
                                    count: branch.receiptCount,
                                  })}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                    </div>
                  )}
                </section>
              ) : null
            }
          />

          {cursorHistory.length > 1 || nextCursor !== null ? (
            <div className="flex items-center justify-end gap-2">
              {cursorHistory.length > 1 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCursorHistory((prev) =>
                      prev.length > 1 ? prev.slice(0, -1) : prev,
                    );
                  }}
                >
                  {t('common.previousPage')}
                </Button>
              ) : null}
              {nextCursor !== null ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCursorHistory((prev) => [...prev, nextCursor]);
                  }}
                >
                  {t('common.nextPage')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </section>
      )}

      <Dialog
        open={renameTarget !== null}
        onClose={() => {
          if (!updateStore.isPending) {
            setRenameTarget(null);
          }
        }}
        title={
          renameTarget
            ? t('stores.rename.title', { name: renameTarget.name })
            : t('stores.rename.fallbackTitle')
        }
        description={t('stores.rename.description')}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={updateStore.isPending}
              onClick={() => {
                setRenameTarget(null);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={updateStore.isPending}
              onClick={() => {
                void submitRename();
              }}
            >
              {t('stores.rename.submit')}
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleRenameSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          {renameSubmitError ? (
            <ErrorState
              title={t('stores.rename.failed')}
              message={renameSubmitError}
            />
          ) : null}

          <Input
            label={t('stores.rename.newName')}
            maxLength={MAX_STORE_NAME_LENGTH}
            value={renameValue}
            error={renameFieldError ?? undefined}
            onChange={(event) => {
              setRenameValue(event.target.value);
              setRenameFieldError(null);
              setRenameSubmitError(null);
            }}
          />
        </form>
      </Dialog>

      <Dialog
        open={mergeTarget !== null}
        onClose={() => {
          if (!mergeStore.isPending) {
            setMergeTarget(null);
          }
        }}
        title={t('stores.merge.title')}
        description={
          mergeTarget
            ? t('stores.merge.description', { name: mergeTarget.name })
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={mergeStore.isPending}
              onClick={() => {
                setMergeTarget(null);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={!mergeSource}
              loading={mergeStore.isPending}
              onClick={() => {
                void handleConfirmMerge();
              }}
            >
              {t('stores.merge.confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {mergeError ? (
            <ErrorState title={t('stores.merge.failed')} message={mergeError} />
          ) : null}
          {mergeStoresQuery.isError ? (
            <ErrorState
              title={t('stores.merge.loadFailed')}
              message={getErrorMessage(mergeStoresQuery.error)}
              onRetry={() => void mergeStoresQuery.refetch()}
            />
          ) : null}

          <Select
            label={t('stores.merge.select')}
            value={mergeSource?.id ?? ''}
            placeholder={
              mergeStoresQuery.isPending
                ? t('common.loadingStores')
                : t('stores.merge.selectHint')
            }
            disabled={!mergeStoresQuery.data || mergeStore.isPending}
            options={mergeOptions}
            onChange={(event) => {
              setMergeSourceId(event.target.value);
              setMergeError(null);
            }}
          />

          <p className="flex flex-col gap-1 text-small">
            <span>
              {t('stores.merge.stays', { name: mergeTarget?.name ?? '' })}
            </span>
            <span className="font-semibold text-error">
              {mergeSource
                ? t('stores.merge.willBeDeleted', { name: mergeSource.name })
                : t('stores.merge.selectedWillBeDeleted')}
            </span>
            <span className="text-quiet">{t('common.irreversible')}</span>
          </p>
        </div>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteStore.isPending) {
            setDeleteTarget(null);
          }
        }}
        title={
          deleteTarget
            ? t('stores.delete.title', { name: deleteTarget.name })
            : t('stores.delete.fallbackTitle')
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleteStore.isPending}
              onClick={() => {
                setDeleteTarget(null);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={deleteStore.isPending}
              onClick={() => {
                void handleConfirmDelete();
              }}
            >
              {t('stores.delete.fallbackTitle')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {deleteError ? (
            <ErrorState
              title={t('stores.delete.failed')}
              message={deleteError}
            />
          ) : null}

          <p className="text-muted">
            {t('stores.delete.warning', { name: deleteTarget?.name ?? '' })}
          </p>
        </div>
      </Dialog>
    </div>
  );
}
