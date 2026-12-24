import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useReceipt } from '../../api/receipts';
import {
  useResolveReviewFlag,
  type ReviewFlagEntry,
  type ReviewResolution,
} from '../../api/review';
import type { components } from '../../api/schema.gen';
import { useReceiptSuggestions } from '../../api/suggestions';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatDateValue, formatMoney } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { Progress } from '../../components/ui/Progress';
import { Spinner } from '../../components/ui/Spinner';
import {
  decimalMessage,
  normaliseDecimal,
  validateDecimal,
} from '../../components/ui/decimal';
import {
  formatFlaggedFieldLabel,
  formatReceiptStatus,
  formatReviewFlagSummary,
} from '../receipts/flag-reasons';
import { LineSuggestionBlock } from '../receipts/LineSuggestionBlock';
import { ReceiptPhoto } from '../receipts/ReceiptPhoto';
import '../receipts/receipt-layout.css';
import { LineEditForm } from './LineEditForm';
import { ProductCandidateChooser } from './ProductCandidateChooser';
import { type LineEditValues } from './review-form-values';

type LineItemInput = components['schemas']['LineItemInput'];

function localDate(daysAgo: number) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toLocaleDateString('sv-SE');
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

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function initialLineValues(entry: ReviewFlagEntry): LineEditValues {
  const item = entry.lineItem;
  if (entry.flag.kind === 'line_math') {
    return {
      name: item?.name ?? '',
      quantity: item?.quantity ?? entry.flag.detail.quantity,
      quantityUnit: item?.quantityUnit ?? '',
      unitPrice: item?.unitPrice ?? entry.flag.detail.unitPrice,
      lineTotal: item?.lineTotal ?? entry.flag.detail.lineTotal,
      productCode: item?.productCode ?? '',
    };
  }
  return {
    name: item?.name ?? '',
    quantity: item?.quantity ?? '',
    quantityUnit: item?.quantityUnit ?? '',
    unitPrice: item?.unitPrice ?? '',
    lineTotal: item?.lineTotal ?? '',
    productCode: item?.productCode ?? '',
  };
}

function toLineItemInput(values: LineEditValues): LineItemInput {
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
 * Returns the problems that stop a line correction from being sent, by
 * field. The line total is required, so blank counts as a problem.
 */
function lineFieldErrors(values: LineEditValues): Record<string, string> {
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

interface FlagResolutionCardProps {
  entry: ReviewFlagEntry;
  index: number;
  totalInPage: number;
  totalOpen: number;
  hasOthers: boolean;
  onPrevious: () => void;
  onNext: () => void;
}

export function FlagResolutionCard({
  entry,
  index,
  totalInPage,
  totalOpen,
  hasOthers,
  onPrevious,
  onNext,
}: FlagResolutionCardProps) {
  const { flag, receipt, lineItem } = entry;
  const resolveMutation = useResolveReviewFlag();
  const receiptDetailQuery = useReceipt(receipt.id);
  const suggestionsQuery = useReceiptSuggestions(receipt.id, {
    enabled: lineItem != null,
  });
  const lineSuggestion =
    lineItem != null
      ? (suggestionsQuery.data?.items.find(
          (suggestion) =>
            suggestion.lineItemId === lineItem.id &&
            suggestion.status === 'pending',
        ) ?? null)
      : null;

  const [errorText, setErrorText] = useState<string | null>(null);
  const [headerFieldError, setHeaderFieldError] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const [headerFieldValue, setHeaderFieldValue] = useState<string>(() => {
    if (flag.kind === 'new_store') {
      // The correction starts from the name the receipt printed; when
      // the flag carries none, it starts from the store resolution
      // created for it.
      return flag.detail.name.length > 0
        ? flag.detail.name
        : (receipt.store?.name ?? '');
    }
    if (flag.kind === 'low_confidence') {
      if (flag.detail.field === 'store') return receipt.store?.name ?? '';
      if (flag.detail.field === 'purchased_on')
        return receipt.purchasedOn ?? '';
      if (flag.detail.field === 'total') return receipt.total ?? '';
    }
    return '';
  });
  const [lineValues, setLineValues] = useState<LineEditValues>(() =>
    initialLineValues(entry),
  );
  const shortcutConfirmRef = useRef<(() => void) | null>(null);

  const summary = formatReviewFlagSummary(flag);
  const isMatch =
    flag.kind === 'uncertain_match' || flag.kind === 'code_conflict';
  const isMissingDate =
    flag.kind === 'missing_field' && flag.detail.field === 'purchased_on';
  const heading = isMatch
    ? 'Same product as before?'
    : isMissingDate
      ? 'When was this?'
      : summary.label;
  const statusMeta = formatReceiptStatus(receipt.status);
  const receiptDetail = receiptDetailQuery.data;
  // The queue entry carries only a summary, so the printed identity comes
  // from the same detail fetch that supplies the image preview.
  const identityFacts = [
    { label: 'Invoice number', value: receiptDetail?.invoiceNumber },
    { label: 'ETTN', value: receiptDetail?.ettn },
    { label: 'Seller tax number', value: receiptDetail?.sellerTaxNumber },
  ].filter((fact): fact is { label: string; value: string } =>
    Boolean(fact.value),
  );

  async function submitResolution(resolution: ReviewResolution) {
    setErrorText(null);
    try {
      await resolveMutation.mutateAsync({
        flagId: flag.id,
        body: resolution,
      });
    } catch (error) {
      setErrorText(getErrorMessage(error));
    }
  }

  /** A line correction is validated before it is sent, then normalised. */
  function submitLineCorrection() {
    const errors = lineFieldErrors(lineValues);
    if (Object.keys(errors).length > 0) {
      setLineErrors(errors);
      return;
    }
    setLineErrors({});
    void submitResolution({
      action: 'correct',
      lineItem: toLineItemInput(lineValues),
    });
  }

  /** A header correction is validated when it is a total, then normalised. */
  function submitHeaderCorrection(field: 'store' | 'purchased_on' | 'total') {
    const trimmed = headerFieldValue.trim();
    if (!trimmed) return;
    if (field === 'total') {
      const problem = validateDecimal(trimmed, 'money');
      if (problem) {
        setHeaderFieldError(problem);
        return;
      }
    }
    setHeaderFieldError(null);
    if (field === 'store') {
      void submitResolution({ action: 'correct', storeName: trimmed });
    } else if (field === 'purchased_on') {
      void submitResolution({ action: 'correct', purchasedOn: trimmed });
    } else {
      void submitResolution({
        action: 'correct',
        total: normaliseDecimal(trimmed),
      });
    }
  }

  function getPrimaryConfirmAction(): (() => void) | null {
    if (flag.kind === 'low_confidence' || flag.kind === 'new_store') {
      return () => void submitResolution({ action: 'confirm' });
    }
    if (
      flag.kind === 'line_math' ||
      flag.kind === 'sum_mismatch' ||
      flag.kind === 'possible_duplicate'
    ) {
      return () => void submitResolution({ action: 'accept' });
    }
    if (flag.kind === 'uncertain_match' || flag.kind === 'code_conflict') {
      return shortcutConfirmRef.current;
    }
    return null;
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (isEditableTarget(event.target)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (resolveMutation.isPending) return;

      const key = event.key.toLowerCase();
      if (key === 'c') {
        const confirmAction = getPrimaryConfirmAction();
        if (confirmAction) {
          event.preventDefault();
          confirmAction();
        }
      } else if (key === 'n' && hasOthers) {
        event.preventDefault();
        onNext();
      } else if (key === 'p' && hasOthers) {
        event.preventDefault();
        onPrevious();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  function renderFlagControls() {
    switch (flag.kind) {
      case 'low_confidence': {
        const field = flag.detail.field;
        const fieldLabel = formatFlaggedFieldLabel(field);
        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface-subtle p-3">
              <div>
                <div className="text-caption font-medium text-muted">
                  Extracted {fieldLabel.toLowerCase()}
                </div>
                <div className="text-body font-medium text-ink">
                  {field === 'store'
                    ? (receipt.store?.name ?? 'Unknown store')
                    : field === 'purchased_on'
                      ? (receipt.purchasedOn ?? 'Missing')
                      : field === 'total'
                        ? (receipt.total ?? 'Missing')
                        : (lineItem?.name ?? 'Line item')}
                </div>
              </div>
              <Button
                loading={resolveMutation.isPending}
                onClick={() => void submitResolution({ action: 'confirm' })}
              >
                Confirm as extracted
              </Button>
            </div>

            {field === 'line_item' ? (
              <LineEditForm
                values={lineValues}
                fieldErrors={lineErrors}
                isSubmitting={resolveMutation.isPending}
                submitLabel="Save corrected line"
                onChange={setLineValues}
                onSubmit={submitLineCorrection}
              />
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  submitHeaderCorrection(field);
                }}
                className="flex flex-col gap-3 rounded-control border border-border bg-surface-subtle p-4"
              >
                <Input
                  label={`Correct ${fieldLabel.toLowerCase()}`}
                  required
                  type={field === 'purchased_on' ? 'date' : 'text'}
                  placeholder={field === 'total' ? '0.00' : ''}
                  error={headerFieldError ?? undefined}
                  value={headerFieldValue}
                  onChange={(event) => {
                    setHeaderFieldValue(event.target.value);
                    setHeaderFieldError(null);
                  }}
                />
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="secondary"
                    loading={resolveMutation.isPending}
                  >
                    Save correction
                  </Button>
                </div>
              </form>
            )}

            <p className="text-caption text-muted">
              Shortcut: press <kbd className="font-mono font-semibold">C</kbd>{' '}
              to confirm as extracted.
            </p>
          </div>
        );
      }

      case 'new_store': {
        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface-subtle p-3">
              <div>
                <div className="text-caption font-medium text-muted">
                  Printed store name
                </div>
                <div className="text-body font-medium text-ink">
                  {flag.detail.name}
                </div>
              </div>
              <Button
                loading={resolveMutation.isPending}
                onClick={() => void submitResolution({ action: 'confirm' })}
              >
                Confirm new store
              </Button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                submitHeaderCorrection('store');
              }}
              className="flex flex-col gap-3"
            >
              <Input
                label="Correct store name"
                required
                type="text"
                error={headerFieldError ?? undefined}
                value={headerFieldValue}
                onChange={(event) => {
                  setHeaderFieldValue(event.target.value);
                  setHeaderFieldError(null);
                }}
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="secondary"
                  loading={resolveMutation.isPending}
                >
                  Save correction
                </Button>
              </div>
            </form>

            <p className="text-caption text-muted">
              Shortcut: press <kbd className="font-mono font-semibold">C</kbd>{' '}
              to confirm the new store.
            </p>
          </div>
        );
      }

      case 'missing_field': {
        const field = flag.detail.field;
        const fieldLabel = formatFlaggedFieldLabel(field);
        return (
          <div className="flex flex-col gap-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = headerFieldValue.trim();
                if (!trimmed) return;
                if (field === 'total') {
                  const problem = validateDecimal(trimmed, 'money');
                  if (problem) {
                    setHeaderFieldError(problem);
                    return;
                  }
                }
                setHeaderFieldError(null);
                void submitResolution(
                  field === 'purchased_on'
                    ? { action: 'correct', purchasedOn: trimmed }
                    : {
                        action: 'correct',
                        total: normaliseDecimal(trimmed),
                      },
                );
              }}
              className="flex flex-col gap-4"
            >
              <Input
                label={
                  isMissingDate ? 'Date' : `Enter ${fieldLabel.toLowerCase()}`
                }
                required
                type={field === 'purchased_on' ? 'date' : 'text'}
                placeholder={field === 'purchased_on' ? '' : '0.00'}
                displayValue={
                  isMissingDate
                    ? formatDateValue(
                        headerFieldValue,
                        'long-date',
                        'en-GB',
                        '',
                      )
                    : undefined
                }
                error={headerFieldError ?? undefined}
                value={headerFieldValue}
                onChange={(event) => {
                  setHeaderFieldValue(event.target.value);
                  setHeaderFieldError(null);
                }}
              />
              {isMissingDate ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setHeaderFieldValue(localDate(0))}
                  >
                    Today
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setHeaderFieldValue(localDate(1))}
                  >
                    Yesterday
                  </Button>
                </div>
              ) : null}
              <div
                className={
                  isMissingDate
                    ? 'fixed inset-x-0 bottom-0 z-10 grid gap-3 bg-paper px-5 pt-4 pb-5 sm:static sm:mt-8 sm:p-0 lg:flex'
                    : 'flex flex-wrap justify-end gap-2'
                }
              >
                <Button
                  type="button"
                  variant="ghost"
                  loading={resolveMutation.isPending}
                  onClick={() => void submitResolution({ action: 'accept' })}
                >
                  Leave it empty
                </Button>
                <Button
                  type="submit"
                  loading={resolveMutation.isPending}
                  className="min-h-15"
                >
                  {isMissingDate ? 'Save date' : 'Save field'}
                </Button>
              </div>
            </form>
          </div>
        );
      }

      case 'line_math': {
        return (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 rounded-control border border-border bg-surface-subtle p-3 sm:grid-cols-4">
              <div>
                <div className="text-caption text-muted">Quantity</div>
                <div className="text-body font-medium text-ink">
                  {flag.detail.quantity}
                </div>
              </div>
              <div>
                <div className="text-caption text-muted">Unit price</div>
                <div className="text-body font-medium text-ink">
                  <Money
                    value={flag.detail.unitPrice}
                    currency={receipt.currency}
                  />
                </div>
              </div>
              <div>
                <div className="text-caption text-muted">Calculated</div>
                <div className="text-body font-medium text-ink">
                  <Money
                    value={flag.detail.expectedTotal}
                    currency={receipt.currency}
                  />
                </div>
              </div>
              <div>
                <div className="text-caption text-muted">Printed total</div>
                <div className="text-body font-semibold text-ink">
                  <Money
                    value={flag.detail.lineTotal}
                    currency={receipt.currency}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-caption text-muted">
                Shortcut: press <kbd className="font-mono font-semibold">C</kbd>{' '}
                to accept printed total
              </span>
              <Button
                loading={resolveMutation.isPending}
                onClick={() => void submitResolution({ action: 'accept' })}
              >
                Accept printed total
              </Button>
            </div>

            <LineEditForm
              values={lineValues}
              fieldErrors={lineErrors}
              isSubmitting={resolveMutation.isPending}
              submitLabel="Save corrected line"
              onChange={setLineValues}
              onSubmit={submitLineCorrection}
            />
          </div>
        );
      }

      case 'sum_mismatch': {
        return (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 rounded-control border border-border bg-surface-subtle p-3 sm:grid-cols-3">
              <div>
                <div className="text-caption text-muted">Line sum</div>
                <div className="text-body font-medium text-ink">
                  <Money
                    value={flag.detail.lineSum}
                    currency={receipt.currency}
                  />
                </div>
              </div>
              <div>
                <div className="text-caption text-muted">Receipt total</div>
                <div className="text-body font-medium text-ink">
                  <Money
                    value={flag.detail.total}
                    currency={receipt.currency}
                  />
                </div>
              </div>
              <div>
                <div className="text-caption text-muted">Difference</div>
                <div className="text-body font-semibold text-warning">
                  <Money
                    value={flag.detail.difference}
                    currency={receipt.currency}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                to={`/receipts/${receipt.id}`}
                className="inline-flex min-h-11 items-center text-small font-medium text-accent underline underline-offset-2"
              >
                Open receipt to edit lines or total
              </Link>
              <Button
                loading={resolveMutation.isPending}
                onClick={() => void submitResolution({ action: 'accept' })}
              >
                Accept difference
              </Button>
            </div>

            <p className="text-caption text-muted">
              Shortcut: press <kbd className="font-mono font-semibold">C</kbd>{' '}
              to accept difference.
            </p>
          </div>
        );
      }

      case 'uncertain_match':
      case 'code_conflict': {
        return (
          <ProductCandidateChooser
            flag={flag}
            entry={entry}
            isSubmitting={resolveMutation.isPending}
            onSubmit={submitResolution}
            onRegisterShortcutAction={(fn) => {
              shortcutConfirmRef.current = fn;
            }}
          />
        );
      }

      case 'possible_duplicate': {
        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-4 rounded-control border border-warning bg-warning-soft p-4 text-small text-ink">
              <Link
                to={`/receipts/${flag.detail.otherReceiptId}`}
                className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-2"
              >
                Inspect matching receipt
              </Link>
              <Link
                to={`/receipts/${receipt.id}`}
                className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-2"
              >
                Open this receipt
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-caption text-muted">
                Shortcut: press <kbd className="font-mono font-semibold">C</kbd>{' '}
                to keep both
              </span>
              <Button
                loading={resolveMutation.isPending}
                onClick={() => void submitResolution({ action: 'accept' })}
              >
                Keep both receipts
              </Button>
            </div>
          </div>
        );
      }
    }
  }

  const backArrow = (
    <svg aria-hidden="true" viewBox="0 0 12 20" fill="none" className="h-5 w-3">
      <path
        d="m9 3-7 7 7 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
  const backClass =
    '-mr-1 -ml-3 flex min-h-11 min-w-11 items-center pl-3 text-heading lg:sr-only lg:focus:not-sr-only';

  return (
    <div
      className={`receipt-review-layout grid items-start gap-y-5 pt-5 pb-6 lg:gap-x-10 lg:gap-y-8 lg:pt-3 xl:gap-x-16 ${isMissingDate ? 'pb-38 sm:pb-6' : ''}`}
    >
      <div className="min-w-0 lg:col-start-2 lg:row-start-1">
        <div className="flex items-center justify-between gap-3 lg:-mt-3">
          <div className="flex items-center">
            {index === 0 ? (
              <Link
                to="/receipts"
                aria-label="Back to receipts"
                className={backClass}
              >
                {backArrow}
              </Link>
            ) : (
              <button
                type="button"
                aria-label="Previous flag (P)"
                className={backClass}
                onClick={onPrevious}
              >
                {backArrow}
              </button>
            )}
            <span className="text-quiet">
              {index + 1} of {totalOpen}
              {totalOpen > totalInPage ? ` (${totalInPage} shown)` : ''}
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasOthers}
            onClick={onNext}
            className="-mr-3"
          >
            Skip
          </Button>
        </div>
        <Progress label="Review progress" value={index + 1} max={totalOpen} />
        <h1 className="receipt-review-heading mt-4 lg:mt-6">{heading}</h1>
        {isMatch ? null : (
          <p className="mt-2 text-quiet">
            {isMissingDate
              ? 'The date could not be read from the photo.'
              : summary.reason}
          </p>
        )}
      </div>

      <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        {receiptDetail ? (
          <ReceiptPhoto receipt={receiptDetail} mode="review" />
        ) : receiptDetailQuery.isError ? (
          <ErrorState
            title="Could not load receipt photo"
            message={getErrorMessage(receiptDetailQuery.error)}
            onRetry={() => void receiptDetailQuery.refetch()}
          />
        ) : (
          <Spinner label="Loading photo..." showLabel />
        )}
      </div>
      <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-2">
        {lineItem ? (
          <div>
            <p className="text-small text-quiet">Printed on the receipt</p>
            <div className="flex items-baseline justify-between gap-3 text-heading font-bold">
              <span className="min-w-0 wrap-anywhere">
                {lineItem.rawName || lineItem.name}
              </span>
              <span>
                {formatMoney(
                  lineItem.lineTotal,
                  receipt.currency,
                  'en-GB',
                  '—',
                  'narrowSymbol',
                )}
              </span>
            </div>
          </div>
        ) : null}
        {lineSuggestion ? (
          <LineSuggestionBlock suggestion={lineSuggestion} />
        ) : null}
        {errorText ? (
          <p role="alert" className="text-small text-error">
            {errorText}
          </p>
        ) : null}
        {renderFlagControls()}
        {!isMatch ? (
          <Link
            to={`/receipts/${receipt.id}`}
            className="inline-flex min-h-11 items-center underline"
          >
            Open receipt
          </Link>
        ) : null}
        <details className="border-t border-line text-small text-quiet">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between font-semibold">
            Receipt context <span aria-hidden="true">+</span>
          </summary>
          {isMatch ? <p className="mb-2">{summary.reason}</p> : null}
          <p>
            {[receipt.store?.name, receipt.title, statusMeta.label]
              .filter(Boolean)
              .join(' · ')}{' '}
            · <DateText value={receipt.purchasedOn} /> ·{' '}
            <Money value={receipt.total} currency={receipt.currency} />
          </p>
          {lineItem ? (
            <p className="mt-2">
              {lineItem.name} · Qty: {lineItem.quantity ?? '—'}{' '}
              {lineItem.quantityUnit} · Unit price:{' '}
              <Money value={lineItem.unitPrice} currency={receipt.currency} />
              {lineItem.productCode ? ` · Code: ${lineItem.productCode}` : ''}
            </p>
          ) : null}
          {identityFacts.map((fact) => (
            <p key={fact.label} className="mt-2 wrap-anywhere">
              {fact.label}:{' '}
              <span className="font-medium text-ink">{fact.value}</span>
            </p>
          ))}
          <Link
            to="/receipts"
            className="inline-flex min-h-11 items-center underline sm:hidden"
          >
            Browse receipts
          </Link>
        </details>
      </div>
    </div>
  );
}
