import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
  type Category,
} from '../../api/categories';
import { formatApiError, getErrorMessage } from '../../api/errors';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { i18n } from '../../i18n/i18n';

const CATEGORY_PAGE_LIMIT = 100;
const MAX_CATEGORY_NAME_LENGTH = 100;

function validateCategoryName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return i18n.t('categories.nameRequired');
  }
  if (trimmed.length > MAX_CATEGORY_NAME_LENGTH) {
    return i18n.t('categories.nameTooLong');
  }
  return null;
}

/** Category management screen supporting creation, renaming, and in-use delete warnings. */
export function CategoriesPage() {
  const { t } = useTranslation();
  const [cursorHistory, setCursorHistory] = useState<(string | undefined)[]>([
    undefined,
  ]);
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const categoriesQuery = useCategories({
    limit: CATEGORY_PAGE_LIMIT,
    cursor: currentCursor,
  });
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();

  const [newName, setNewName] = useState('');
  const [createFieldError, setCreateFieldError] = useState<string | null>(null);
  const [createSubmitError, setCreateSubmitError] = useState<string | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<Category | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameFieldError, setRenameFieldError] = useState<string | null>(null);
  const [renameSubmitError, setRenameSubmitError] = useState<string | null>(
    null,
  );

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const categories = categoriesQuery.data?.items ?? [];
  const nextCursor = categoriesQuery.data?.nextCursor ?? null;

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setCreateSubmitError(null);

    const validationError = validateCategoryName(newName);
    if (validationError) {
      setCreateFieldError(validationError);
      return;
    }

    const trimmed = newName.trim();
    setCreateFieldError(null);

    try {
      const created = await createCategory.mutateAsync({ name: trimmed });
      setNewName('');
      setCursorHistory([undefined]);
      setStatusMessage(t('categories.created', { name: created.name }));
    } catch (error) {
      const formatted = formatApiError(error);
      if (formatted.fieldErrors.name) {
        setCreateFieldError(formatted.fieldErrors.name);
      }
      setCreateSubmitError(formatted.message);
    }
  }

  function openRename(category: Category) {
    setRenameTarget(category);
    setRenameValue(category.name);
    setRenameFieldError(null);
    setRenameSubmitError(null);
  }

  async function submitRename() {
    if (!renameTarget) return;

    setRenameSubmitError(null);
    const validationError = validateCategoryName(renameValue);
    if (validationError) {
      setRenameFieldError(validationError);
      return;
    }

    const trimmed = renameValue.trim();
    setRenameFieldError(null);

    try {
      const updated = await updateCategory.mutateAsync({
        categoryId: renameTarget.id,
        body: { name: trimmed },
      });
      setRenameTarget(null);
      setStatusMessage(t('categories.renamed', { name: updated.name }));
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

  function openDeleteDialog(category: Category) {
    setDeleteTarget(category);
    setDeleteError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    const removedName = deleteTarget.name;

    try {
      await deleteCategory.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      setStatusMessage(t('categories.deleted', { name: removedName }));
    } catch (error) {
      setDeleteError(getErrorMessage(error));
    }
  }

  return (
    <div className="flex flex-col gap-7 lg:pt-4">
      <PageHeader
        display
        title={t('categories.title')}
        description={t('categories.description')}
      />

      {statusMessage ? (
        <div role="status" className="text-small font-medium text-ink">
          {statusMessage}
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          void handleCreateSubmit(event);
        }}
        noValidate
        className="flex max-w-139 flex-col gap-4"
      >
        {createSubmitError ? (
          <ErrorState
            title={t('categories.createFailed')}
            message={createSubmitError}
          />
        ) : null}

        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <Input
              label={t('categories.name')}
              hideLabel
              placeholder={t('categories.namePlaceholder')}
              hint={t('categories.nameHint')}
              maxLength={MAX_CATEGORY_NAME_LENGTH}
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
            loading={createCategory.isPending}
            className="sm:w-25"
          >
            {t('categories.add')}
          </Button>
        </div>
      </form>
      {categoriesQuery.isPending ? (
        <div className="flex items-center justify-center py-10">
          <Spinner showLabel label={t('categories.loading')} />
        </div>
      ) : categoriesQuery.isError ? (
        <ErrorState
          title={t('categories.failed')}
          message={getErrorMessage(categoriesQuery.error)}
          onRetry={() => {
            void categoriesQuery.refetch();
          }}
        />
      ) : categories.length === 0 ? (
        <EmptyState
          title={t('categories.emptyTitle')}
          description={t('categories.emptyDescription')}
        />
      ) : (
        <section
          aria-label={t('categories.list')}
          className="flex flex-col gap-4"
        >
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {categories.map((category) => (
              <li key={category.id} className="min-h-17 py-2">
                {renameTarget?.id === category.id ? (
                  <form
                    aria-label={t('categories.renameLabel', {
                      name: category.name,
                    })}
                    noValidate
                    onSubmit={handleRenameSubmit}
                    className="flex flex-wrap items-start gap-3 lg:gap-x-4"
                  >
                    <div className="min-w-0 basis-full sm:basis-100">
                      <Input
                        autoFocus
                        label={t('categories.newName')}
                        hideLabel
                        maxLength={MAX_CATEGORY_NAME_LENGTH}
                        value={renameValue}
                        error={renameFieldError ?? undefined}
                        onChange={(event) => {
                          setRenameValue(event.target.value);
                          setRenameFieldError(null);
                          setRenameSubmitError(null);
                        }}
                      />
                    </div>
                    <Button type="submit" loading={updateCategory.isPending}>
                      {t('common.save')}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={updateCategory.isPending}
                      onClick={() => setRenameTarget(null)}
                    >
                      {t('ui.cancel')}
                    </Button>
                    {renameSubmitError ? (
                      <ErrorState
                        title={t('categories.renameFailed')}
                        message={renameSubmitError}
                      />
                    ) : null}
                  </form>
                ) : (
                  <div className="grid min-h-12 grid-cols-2 items-center gap-x-4 lg:grid-cols-7">
                    <span className="col-span-2 break-words text-nav font-bold sm:col-span-1 lg:col-span-3">
                      {category.name}
                    </span>
                    <span className="text-quiet lg:col-span-2">
                      {t('common.products', { count: category.productCount })}
                    </span>
                    <div className="flex flex-wrap justify-end gap-x-4 lg:col-span-2 lg:gap-x-12">
                      <button
                        type="button"
                        className="min-h-11 font-semibold hover:underline"
                        aria-label={t('categories.renameLabel', {
                          name: category.name,
                        })}
                        onClick={() => openRename(category)}
                      >
                        {t('common.rename')}
                      </button>
                      <button
                        type="button"
                        className="min-h-11 font-semibold text-error hover:underline"
                        aria-label={t('categories.deleteLabel', {
                          name: category.name,
                        })}
                        onClick={() => openDeleteDialog(category)}
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>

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
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteCategory.isPending) {
            setDeleteTarget(null);
          }
        }}
        title={
          deleteTarget
            ? t('categories.deleteTitle', { name: deleteTarget.name })
            : t('categories.delete')
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleteCategory.isPending}
              onClick={() => {
                setDeleteTarget(null);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={deleteCategory.isPending}
              onClick={() => {
                void handleConfirmDelete();
              }}
            >
              {t('categories.delete')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {deleteError ? (
            <ErrorState
              title={t('categories.deleteFailed')}
              message={deleteError}
            />
          ) : null}

          {deleteTarget && deleteTarget.productCount > 0 ? (
            <div
              role="alert"
              className="flex flex-col gap-1.5 border-y border-line py-3"
            >
              <p className="font-semibold text-ink">
                {t('categories.inUse', { count: deleteTarget.productCount })}
              </p>
              <p className="text-ink">
                {t('categories.inUseWarning', {
                  count: deleteTarget.productCount,
                  name: deleteTarget.name,
                })}
              </p>
            </div>
          ) : (
            <p className="text-muted">
              {t('categories.unusedWarning', {
                name: deleteTarget?.name ?? '',
              })}
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
