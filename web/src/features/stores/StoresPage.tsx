import { useState, type FormEvent } from 'react';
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

const STORE_PAGE_LIMIT = 100;
const MAX_STORE_NAME_LENGTH = 200;

function formatReceiptCount(count: number): string {
  return `${count} ${count === 1 ? 'receipt' : 'receipts'}`;
}

function validateStoreName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return 'Store name is required.';
  }
  if (trimmed.length > MAX_STORE_NAME_LENGTH) {
    return 'Store name must be 200 characters or fewer.';
  }
  return null;
}

/** Store management screen supporting creation, rename, merge, and delete of unused stores. */
export function StoresPage() {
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
    label: `${store.name} (${formatReceiptCount(store.receiptCount)})`,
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
      setStatusMessage(`Store "${created.name}" created.`);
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
      setStatusMessage(`Store renamed to "${updated.name}".`);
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
      setStatusMessage(`Merged ${mergeSource.name} into ${merged.name}.`);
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
      setStatusMessage(`Store "${removedName}" deleted.`);
    } catch (error) {
      setDeleteError(getErrorMessage(error));
    }
  }

  const columns: readonly TableColumn<Store>[] = [
    {
      key: 'name',
      header: 'Store',
      cell: (row) => (
        <>
          <span className="block break-words text-nav font-bold">
            {row.name}
          </span>
          {row.receiptCount === 0 ? (
            <span className="text-small text-quiet">
              Not used in a receipt yet
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: 'receiptCount',
      header: 'Receipts',
      cell: (row) => (
        <>
          <span aria-hidden="true" className="tabular-nums">
            {row.receiptCount}
          </span>
          <span className="sr-only">
            {formatReceiptCount(row.receiptCount)}
          </span>
        </>
      ),
    },
    {
      key: 'vkn',
      header: 'Tax number',
      cell: (row) => (
        <span className="break-all tabular-nums text-quiet">
          {row.vkn ?? 'Unknown'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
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
            aria-label={`Actions for ${row.name}`}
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
                aria-label={`Rename ${row.name}`}
                onClick={() => {
                  setActionsStoreId(null);
                  openRenameDialog(row);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="min-h-11 px-3 text-left hover:underline"
                aria-label={`Merge into ${row.name}`}
                onClick={() => {
                  setActionsStoreId(null);
                  openMergeDialog(row);
                }}
              >
                Merge into this store
              </button>
              <Link
                className="flex min-h-11 items-center px-3 hover:underline"
                to={`/receipts?${new URLSearchParams({ storeId: row.id })}`}
              >
                Show receipts
              </Link>
              <Button
                variant="ghost"
                className="justify-start font-normal"
                size="sm"
                aria-expanded={expandedStoreId === row.id}
                aria-label={`${expandedStoreId === row.id ? 'Hide names and branches' : 'Names and branches'} for ${row.name}`}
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
                  ? 'Hide names and branches'
                  : 'Names and branches'}
              </Button>
              <button
                type="button"
                className="min-h-11 px-3 text-left text-error hover:underline disabled:opacity-50"
                aria-label={`Delete ${row.name}`}
                disabled={row.receiptCount > 0}
                onClick={() => {
                  setActionsStoreId(null);
                  openDeleteDialog(row);
                }}
              >
                Delete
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
        title="Stores"
        description="Each chain has one store. Branches stay on receipts."
        actions={
          <Button
            variant="secondary"
            className="lg:w-37.5"
            onClick={() => setCreateOpen(true)}
          >
            Add store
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
        title="Add store"
        description="Store names are unique (case-insensitive) and up to 200 characters. The seller tax number is machine-assigned."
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
              title="Could not create store"
              message={createSubmitError}
            />
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Input
                label="Store name"
                placeholder="e.g. Migros"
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
              Create store
            </Button>
          </div>
        </form>
      </Dialog>

      {storesQuery.isPending ? (
        <div className="flex items-center justify-center py-10">
          <Spinner showLabel label="Loading stores…" />
        </div>
      ) : storesQuery.isError ? (
        <ErrorState
          title="Could not load stores"
          message={getErrorMessage(storesQuery.error)}
          onRetry={() => {
            void storesQuery.refetch();
          }}
        />
      ) : stores.length === 0 ? (
        <EmptyState
          title="No stores yet"
          description="Stores appear here as receipts name them. Create one ahead of your next upload, or let a receipt introduce its store."
        />
      ) : (
        <section aria-label="Store list" className="flex flex-col gap-4">
          <Table
            className="overflow-x-visible border-t-0 [&_td]:h-20 [&_td]:px-1 [&_th]:px-1 sm:[&_td]:text-body sm:[&_td]:px-0 sm:[&_th]:px-0"
            caption="Stores ordered by name"
            columns={columns}
            rows={stores}
            rowKey={(row) => row.id}
            renderRowDetails={(row) =>
              expandedStore?.id === row.id ? (
                <section
                  aria-label={`Store details for ${row.name}`}
                  className="py-4"
                >
                  {detailQuery.isPending ? (
                    <div className="flex justify-center py-6">
                      <Spinner showLabel label="Loading store details…" />
                    </div>
                  ) : detailQuery.isError ? (
                    <ErrorState
                      title="Could not load store details"
                      message={getErrorMessage(detailQuery.error)}
                      onRetry={() => {
                        void detailQuery.refetch();
                      }}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      <section
                        aria-label="Names seen"
                        className="flex flex-col gap-3"
                      >
                        <h3 className="text-small font-semibold text-ink">
                          Names seen
                        </h3>
                        {detailQuery.data.aliases.length === 0 ? (
                          <p className="text-small text-muted">
                            No raw names recorded yet.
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
                                  {alias.seenCount}{' '}
                                  {alias.seenCount === 1 ? 'time' : 'times'} ·
                                  last seen{' '}
                                  <DateText value={alias.lastSeenAt} />
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                      <section
                        aria-label="Branches seen"
                        className="flex flex-col gap-3"
                      >
                        <h3 className="text-small font-semibold text-ink">
                          Branches seen
                        </h3>
                        {detailQuery.data.branches.length === 0 ? (
                          <p className="text-small text-muted">
                            No branches recorded yet.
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
                                  {formatReceiptCount(branch.receiptCount)}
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
                  Previous page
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
                  Next page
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
        title={renameTarget ? `Rename "${renameTarget.name}"` : 'Rename store'}
        description="Receipts keep pointing at this store under the new name; remembered raw names stay untouched."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={updateStore.isPending}
              onClick={() => {
                setRenameTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={updateStore.isPending}
              onClick={() => {
                void submitRename();
              }}
            >
              Save name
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
              title="Could not rename store"
              message={renameSubmitError}
            />
          ) : null}

          <Input
            label="New name"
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
        title="Merge another store"
        description={
          mergeTarget
            ? `Select the duplicate store to merge into ${mergeTarget.name}. Its receipts, remembered names, and branch records will move here.`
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
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!mergeSource}
              loading={mergeStore.isPending}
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
            <ErrorState title="Could not merge stores" message={mergeError} />
          ) : null}
          {mergeStoresQuery.isError ? (
            <ErrorState
              title="Could not load stores to merge"
              message={getErrorMessage(mergeStoresQuery.error)}
              onRetry={() => void mergeStoresQuery.refetch()}
            />
          ) : null}

          <Select
            label="Store to merge"
            value={mergeSource?.id ?? ''}
            placeholder={
              mergeStoresQuery.isPending ? 'Loading stores…' : 'Select a store…'
            }
            disabled={!mergeStoresQuery.data || mergeStore.isPending}
            options={mergeOptions}
            onChange={(event) => {
              setMergeSourceId(event.target.value);
              setMergeError(null);
            }}
          />

          <p className="flex flex-col gap-1 text-small">
            <span>{mergeTarget?.name} stays.</span>
            <span className="font-semibold text-error">
              {mergeSource
                ? `${mergeSource.name} will be deleted.`
                : 'The store you select will be deleted.'}
            </span>
            <span className="text-quiet">This cannot be undone.</span>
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
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete store'}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleteStore.isPending}
              onClick={() => {
                setDeleteTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteStore.isPending}
              onClick={() => {
                void handleConfirmDelete();
              }}
            >
              Delete store
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {deleteError ? (
            <ErrorState title="Could not delete store" message={deleteError} />
          ) : null}

          <p className="text-muted">
            &ldquo;{deleteTarget?.name}&rdquo; has no receipts. Deleting it also
            forgets the raw names seen under it. This cannot be undone.
          </p>
        </div>
      </Dialog>
    </div>
  );
}
