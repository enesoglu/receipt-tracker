import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { formatApiError } from '../../api/errors';
import {
  useCreateLineItem,
  useDeleteLineItem,
  useUpdateLineItem,
  type LineItem,
  type LineItemInput,
  type Receipt,
} from '../../api/receipts';
import { useReceiptSuggestions } from '../../api/suggestions';
import { useResolveReviewFlag } from '../../api/review';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { PhoneSheet } from '../../components/ui/PhoneSheet';
import {
  decimalMessage,
  normaliseDecimal,
  validateDecimal,
} from '../../components/ui/decimal';
import {
  formatMoney,
  formatQuantity,
  localDecimal,
} from '../../components/ui/format';
import {
  formatReviewFlagSummary,
  getOpenFlagsForLineItem,
} from './flag-reasons';
import { type LineItemFormValues } from './line-item-form-values';
import { LineItemEditorFields } from './LineItemEditorFields';
import { LineSuggestionBlock } from './LineSuggestionBlock';
import './receipt-layout.css';

const EMPTY_FORM: LineItemFormValues = {
  name: '',
  quantity: '',
  quantityUnit: '',
  unitPrice: '',
  lineTotal: '',
  productCode: '',
};

function toFormValues(item: LineItem): LineItemFormValues {
  return {
    name: item.name,
    quantity: formatQuantity(item.quantity, ''),
    quantityUnit: item.quantityUnit ?? '',
    unitPrice: localDecimal(item.unitPrice),
    lineTotal: localDecimal(item.lineTotal),
    productCode: item.productCode ?? '',
  };
}

function toNullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** A decimal field is sent trimmed, in dot form; blank means null. */
function toNullableAmount(value: string): string | null {
  const normalised = normaliseDecimal(value);
  return normalised.length > 0 ? normalised : null;
}

function toLineItemInput(values: LineItemFormValues): LineItemInput {
  return {
    name: values.name.trim(),
    quantity: toNullableAmount(values.quantity),
    quantityUnit: toNullable(values.quantityUnit),
    unitPrice: toNullableAmount(values.unitPrice),
    lineTotal: normaliseDecimal(values.lineTotal),
    productCode: toNullable(values.productCode),
  };
}

/**
 * Returns the problems that stop a line from being sent, by field. The
 * line total is required, so blank counts as a problem.
 */
function lineFieldErrors(values: LineItemFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  const totalProblem = values.lineTotal.trim()
    ? validateDecimal(values.lineTotal, 'money')
    : decimalMessage('money');
  if (totalProblem) {
    errors.lineTotal = totalProblem;
  }
  const quantityProblem = validateDecimal(values.quantity, 'quantity');
  if (quantityProblem) {
    errors.quantity = quantityProblem;
  }
  const unitPriceProblem = validateDecimal(values.unitPrice, 'money');
  if (unitPriceProblem) {
    errors.unitPrice = unitPriceProblem;
  }
  return errors;
}

export interface ReceiptLineItemsCardProps {
  receipt: Receipt;
}

/** Receipt lines and their on-demand editor. */
export function ReceiptLineItemsCard({ receipt }: ReceiptLineItemsCardProps) {
  const { t } = useTranslation();
  const createLineItem = useCreateLineItem(receipt.id);
  const updateLineItem = useUpdateLineItem(receipt.id);
  const deleteLineItem = useDeleteLineItem(receipt.id);
  const suggestionsQuery = useReceiptSuggestions(receipt.id);
  const resolveFlag = useResolveReviewFlag();

  const [params, setParams] = useSearchParams();
  const requestedId = params.get('line');
  const requestedItem = receipt.lineItems.find(
    (item) => item.id === requestedId,
  );
  const [editingId, setEditingId] = useState(requestedItem?.id ?? null);
  const [editDraft, setEditDraft] = useState<Partial<LineItemFormValues>>({});
  const [editError, setEditError] = useState<ReturnType<
    typeof formatApiError
  > | null>(null);

  const [adding, setAdding] = useState(false);
  const [addValues, setAddValues] = useState<LineItemFormValues>(EMPTY_FORM);
  const [addError, setAddError] = useState<ReturnType<
    typeof formatApiError
  > | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);
  // The address asks once; a reload or going back shows the receipt itself.
  useEffect(() => {
    if (requestedId) setParams({}, { replace: true });
  }, [requestedId, setParams]);

  const editingItem = receipt.lineItems.find((item) => item.id === editingId);
  const editValues = {
    ...(editingItem ? toFormValues(editingItem) : EMPTY_FORM),
    ...editDraft,
  };
  const money = (value: string | null) =>
    formatMoney(value, receipt.currency, undefined, '—', 'narrowSymbol');

  function startEdit(item: LineItem) {
    setAdding(false);
    setAddError(null);
    setDeleteError(null);
    setDeletingId(null);
    setEditingId(item.id);
    setEditDraft({});
    setEditError(null);
  }

  function startAdd() {
    setEditingId(null);
    setEditError(null);
    setDeleteError(null);
    setAdding(true);
    setAddValues(EMPTY_FORM);
    setAddError(null);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    setEditError(null);
    const errors = lineFieldErrors(editValues);
    if (Object.keys(errors).length > 0) {
      setEditError({
        title: 'Bad Request',
        message: t('common.checkFields'),
        fieldErrors: errors,
      });
      return;
    }
    try {
      await updateLineItem.mutateAsync({
        lineItemId: id,
        body: toLineItemInput(editValues),
      });
      setEditingId(null);
    } catch (error) {
      setEditError(formatApiError(error));
    }
  }

  async function handleAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddError(null);
    const errors = lineFieldErrors(addValues);
    if (Object.keys(errors).length > 0) {
      setAddError({
        title: 'Bad Request',
        message: t('common.checkFields'),
        fieldErrors: errors,
      });
      return;
    }
    try {
      await createLineItem.mutateAsync(toLineItemInput(addValues));
      setAddValues(EMPTY_FORM);
      setAdding(false);
    } catch (error) {
      setAddError(formatApiError(error));
    }
  }

  async function handleDelete(item: LineItem) {
    setDeleteError(null);
    try {
      await deleteLineItem.mutateAsync(item.id);
      setEditingId(null);
      setDeletingId(null);
    } catch (error) {
      setDeleteError(formatApiError(error).message);
    }
  }

  function closeEditor() {
    if (updateLineItem.isPending || deleteLineItem.isPending) return;
    setEditingId(null);
    setDeletingId(null);
    setDeleteError(null);
    setEditError(null);
  }

  return (
    <section aria-label={t('receipts.lines.title')}>
      {receipt.lineItems.length === 0 && !adding ? (
        <EmptyState
          title={t('receipts.lines.emptyTitle')}
          description={t('receipts.lines.emptyDescription')}
        />
      ) : null}
      {receipt.lineItems.length > 0 ? (
        <>
          <div
            aria-hidden="true"
            className="receipt-line-grid hidden gap-3 border-b border-line pb-2 text-small text-quiet lg:grid"
          >
            <span>{t('receipts.lines.item')}</span>
            <span>{t('common.quantity')}</span>
            <span>{t('receipts.lines.priceEach')}</span>
            <span>{t('common.total')}</span>
          </div>
          <ul>
            {receipt.lineItems.map((item) => {
              const flags = getOpenFlagsForLineItem(receipt.flags, item.id);
              const match = flags.find(
                (flag) =>
                  flag.kind === 'uncertain_match' ||
                  flag.kind === 'code_conflict',
              );
              const candidate =
                match?.kind === 'uncertain_match' &&
                match.detail.reason === 'similar_name'
                  ? match.detail.candidates[0]
                  : undefined;
              const suggestion = suggestionsQuery.data?.items.find(
                (entry) =>
                  entry.lineItemId === item.id && entry.status === 'pending',
              );
              const quantity = formatQuantity(item.quantity, '');
              const unit = item.quantityUnit;
              const mobileQuantity =
                unit && unit !== 'ad'
                  ? `${quantity} ${unit}${item.unitPrice ? ` × ${money(item.unitPrice)}` : ''}`
                  : t('receipts.lines.pieces', {
                      count: quantity === '1' ? 1 : 2,
                      quantity,
                    });
              const productName = item.product?.canonicalName;
              const matchLabel = productName
                ? productName === item.name
                  ? t('receipts.lines.matched')
                  : t('receipts.lines.product', { name: productName })
                : t('receipts.lines.unmatched');
              const detailsId = `receipt-line-${item.id}-details`;
              return (
                <li key={item.id} className="border-b border-line">
                  <button
                    type="button"
                    aria-label={t('receipts.lines.editItem', {
                      name: item.name,
                    })}
                    aria-describedby={detailsId}
                    onClick={() => startEdit(item)}
                    className={`receipt-line-grid group grid min-h-17.75 w-full cursor-pointer items-center gap-x-3 py-3 text-left ${match ? 'lg:min-h-11 lg:pt-4 lg:pb-0' : 'lg:min-h-15'}`}
                  >
                    <span className="min-w-0 wrap-anywhere">
                      <span className="block font-semibold group-hover:underline lg:text-nav">
                        {item.name}
                      </span>
                      <span className="block text-small text-quiet lg:hidden">
                        {match ? (
                          <span className="inline-flex items-center gap-2.5 text-ink before:size-2.5 before:rounded-full before:bg-accent-text">
                            {candidate
                              ? t('receipts.lines.sameShort')
                              : formatReviewFlagSummary(match).reason}
                            {candidate && candidate.canonicalName !== item.name
                              ? ` ${t('receipts.lines.suggestedProduct', { name: candidate.canonicalName })}`
                              : null}
                          </span>
                        ) : quantity ? (
                          mobileQuantity
                        ) : null}
                      </span>
                      <span
                        id={detailsId}
                        className="flex flex-wrap gap-x-3 text-small text-quiet"
                      >
                        <span>{matchLabel}</span>
                        {item.productCode ? (
                          <span>
                            {t('receipts.lines.code', {
                              code: item.productCode,
                            })}
                          </span>
                        ) : null}
                        {item.rawName && item.rawName !== item.name ? (
                          <span className={match ? 'lg:sr-only' : undefined}>
                            {t('receipts.lines.printedAs', {
                              name: item.rawName,
                            })}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="hidden text-quiet lg:block">
                      {[quantity, unit === 'ad' ? null : unit]
                        .filter(Boolean)
                        .join(' ')}
                    </span>
                    <span className="hidden text-quiet lg:block">
                      {item.unitPrice ? money(item.unitPrice) : ''}
                    </span>
                    <span>
                      <span className="block font-bold lg:text-nav">
                        {money(item.lineTotal)}
                      </span>
                      <span
                        aria-hidden="true"
                        className="hidden text-small text-quiet underline lg:block"
                      >
                        {t('common.edit')}
                      </span>
                    </span>
                  </button>
                  {match ? (
                    <div className="hidden flex-wrap items-center justify-between gap-2 pb-4 text-small lg:flex">
                      <span className="inline-flex items-baseline gap-3 before:size-2.5 before:shrink-0 before:rounded-full before:bg-accent-text">
                        <span>
                          {t('receipts.lines.printedAs', {
                            name: item.rawName || item.name,
                          })}
                          .{' '}
                          {candidate
                            ? t('receipts.lines.same')
                            : formatReviewFlagSummary(match).reason}
                          {candidate && candidate.canonicalName !== item.name
                            ? ` ${t('receipts.lines.suggestedProduct', { name: candidate.canonicalName })}`
                            : null}
                        </span>
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        {candidate ? (
                          <Button
                            size="sm"
                            className="min-w-30"
                            aria-label={t('receipts.lines.yesLabel', {
                              name: candidate.canonicalName,
                            })}
                            loading={
                              resolveFlag.isPending &&
                              resolveFlag.variables?.flagId === match.id
                            }
                            disabled={resolveFlag.isPending}
                            onClick={() => {
                              setMatchError(null);
                              resolveFlag.mutate(
                                {
                                  flagId: match.id,
                                  body: {
                                    action: 'same_product',
                                    productId: candidate.productId,
                                    rememberName: true,
                                  },
                                },
                                {
                                  onError: (error) =>
                                    setMatchError(
                                      formatApiError(error).message,
                                    ),
                                },
                              );
                            }}
                          >
                            {t('receipts.lines.yes')}
                          </Button>
                        ) : null}
                        <Link
                          to={`/review?flag=${encodeURIComponent(match.id)}`}
                          className="inline-flex min-h-11 items-center rounded-control border-2 border-ink px-4 font-semibold"
                        >
                          {candidate
                            ? t('receipts.lines.chooseAnother')
                            : t('receipts.lines.chooseProduct')}
                        </Link>
                      </div>
                    </div>
                  ) : null}
                  {flags
                    .filter((flag) => flag !== match)
                    .map((flag) => (
                      <p key={flag.id} className="pb-3 text-small text-quiet">
                        {formatReviewFlagSummary(flag).reason}
                      </p>
                    ))}
                  {suggestion ? (
                    <LineSuggestionBlock suggestion={suggestion} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {matchError ? (
        <p role="alert" className="text-small text-error">
          {matchError}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-quiet">
        {receipt.subtotal !== null || receipt.taxTotal !== null ? (
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-small">
            <div className="flex flex-wrap gap-x-2">
              <dt>{t('receipts.form.subtotal')}</dt>
              <dd>{money(receipt.subtotal)}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt>{t('receipts.form.tax')}</dt>
              <dd>{money(receipt.taxTotal)}</dd>
            </div>
          </dl>
        ) : null}
        {!adding ? (
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto min-w-28.5"
            onClick={startAdd}
          >
            {t('receipts.lines.addLine')}
          </Button>
        ) : null}
      </div>

      <PhoneSheet
        open={Boolean(editingItem)}
        onClose={closeEditor}
        title={t('receipts.lines.editTitle')}
        className="receipt-item-sheet"
      >
        {editingItem ? (
          <form
            onSubmit={(event) => void handleSaveEdit(event, editingItem.id)}
            className="grid gap-5"
          >
            <div className="flex items-center justify-between gap-3 rounded-card bg-line/40 p-4 font-semibold">
              <span className="min-w-0 wrap-anywhere">
                {editingItem.rawName || editingItem.name}
              </span>
              <span>{money(editingItem.lineTotal)}</span>
            </div>
            {deletingId === editingItem.id ? (
              <>
                <p role="status">{t('receipts.lines.markedForDeletion')}</p>
                {deleteError ? (
                  <p role="alert" className="text-small text-error">
                    {deleteError}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    data-dialog-focus
                    autoFocus
                    disabled={deleteLineItem.isPending}
                    onClick={() => {
                      setDeleteError(null);
                      setDeletingId(null);
                    }}
                  >
                    {t('receipts.lines.undo')}
                  </Button>
                  <Button
                    variant="danger"
                    loading={deleteLineItem.isPending}
                    onClick={() => void handleDelete(editingItem)}
                  >
                    {t('receipts.lines.deletePermanently')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <LineItemEditorFields
                  values={editValues}
                  currency={receipt.currency}
                  fieldErrors={editError?.fieldErrors ?? {}}
                  onChange={(change) =>
                    setEditDraft((previous) => ({ ...previous, ...change }))
                  }
                />
                {editingItem.product ? (
                  <p className="text-small text-quiet">
                    {t('receipts.lines.product', {
                      name: editingItem.product.canonicalName,
                    })}
                  </p>
                ) : null}
                {editError ? (
                  <p role="alert" className="text-small text-error">
                    {editError.message}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="ghost"
                    className="px-0! text-error!"
                    disabled={updateLineItem.isPending}
                    onClick={() => {
                      setDeleteError(null);
                      setDeletingId(editingItem.id);
                    }}
                  >
                    {t('receipts.lines.delete')}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={updateLineItem.isPending}
                    onClick={closeEditor}
                  >
                    {t('ui.cancel')}
                  </Button>
                </div>
                <Button
                  type="submit"
                  loading={updateLineItem.isPending}
                  className="mt-7 min-h-15 w-full"
                >
                  {t('common.save')}
                </Button>
              </>
            )}
          </form>
        ) : null}
      </PhoneSheet>

      {adding ? (
        <form
          onSubmit={(event) => void handleAddSubmit(event)}
          className="flex flex-col gap-4 rounded-control border border-border bg-surface-subtle p-4"
        >
          <h3 className="text-small font-semibold text-ink">
            {t('receipts.lines.newTitle')}
          </h3>
          <LineItemEditorFields
            values={addValues}
            currency={receipt.currency}
            fieldErrors={addError?.fieldErrors ?? {}}
            onChange={(change) =>
              setAddValues((previous) => ({ ...previous, ...change }))
            }
          />
          {addError ? (
            <p role="alert" className="text-small text-danger">
              {addError.message}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={createLineItem.isPending}>
              {t('receipts.lines.add')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setAdding(false);
                setAddError(null);
              }}
            >
              {t('ui.cancel')}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
