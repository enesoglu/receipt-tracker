import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { useReceipt } from '../../api/receipts';
import {
  useResolveReviewFlag,
  type ReviewFlagEntry,
  type ReviewResolution,
} from '../../api/review';
import { useReceiptSuggestions } from '../../api/suggestions';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { Progress } from '../../components/ui/Progress';
import { Spinner } from '../../components/ui/Spinner';
import { LineSuggestionBlock } from '../receipts/LineSuggestionBlock';
import { ReceiptPhoto } from '../receipts/ReceiptPhoto';
import '../receipts/receipt-layout.css';
import { DuplicateQuestion } from './DuplicateQuestion';
import { HeaderFieldQuestion } from './HeaderFieldQuestion';
import { LineQuestion } from './LineQuestion';
import { MissingFieldQuestion } from './MissingFieldQuestion';
import { ProductCandidateChooser } from './ProductCandidateChooser';
import { describeQuestion } from './review-question';
import { ReviewContext } from './ReviewContext';
import { SumMismatchQuestion } from './SumMismatchQuestion';

const CONFIRM_HINTS = {
  low_confidence: 'review.keys.confirm',
  new_store: 'review.keys.confirm',
  uncertain_match: 'review.keys.confirm',
  code_conflict: 'review.keys.confirm',
  line_math: 'review.keys.acceptTotal',
  sum_mismatch: 'review.keys.acceptDifference',
  possible_duplicate: 'review.keys.keepBoth',
  missing_field: null,
} as const;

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
  const { t } = useTranslation();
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
  const shortcutConfirmRef = useRef<(() => void) | null>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const actionBarRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const layout = layoutRef.current;
    const bar = actionBarRef.current;
    if (!layout || !bar) return;

    const reserveBarSpace = () => {
      layout.style.setProperty(
        '--receipt-review-bar-height',
        `${bar.getBoundingClientRect().height}px`,
      );
    };

    reserveBarSpace();
    const observer = new ResizeObserver(reserveBarSpace);
    observer.observe(bar, { box: 'border-box' });
    return () => observer.disconnect();
  }, []);

  function keepFocusAboveBar(event: FocusEvent<HTMLDivElement>) {
    const bar = actionBarRef.current;
    const { target, currentTarget } = event;
    if (
      bar &&
      target instanceof HTMLElement &&
      currentTarget.contains(target) &&
      !bar.contains(target) &&
      getComputedStyle(bar).position === 'fixed'
    ) {
      target.scrollIntoView({ block: 'nearest' });
    }
  }

  const { heading, reason } = describeQuestion(flag);
  const isDuplicate = flag.kind === 'possible_duplicate';
  const receiptDetail = receiptDetailQuery.data;
  // The queue entry carries only a summary, so the printed identity comes
  // from the same detail fetch that supplies the image preview.
  const identityFacts = [
    {
      label: t('receipts.form.invoiceNumber'),
      value: receiptDetail?.invoiceNumber,
    },
    { label: t('receipts.form.ettn'), value: receiptDetail?.ettn },
    {
      label: t('receipts.form.sellerTaxNumber'),
      value: receiptDetail?.sellerTaxNumber,
    },
  ].filter((fact): fact is typeof fact & { value: string } =>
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

  function renderQuestion() {
    const common = {
      entry,
      isSubmitting: resolveMutation.isPending,
      onSubmit: submitResolution,
    };
    switch (flag.kind) {
      case 'low_confidence':
        return flag.detail.field === 'line_item' ? (
          <LineQuestion flag={flag} {...common} />
        ) : (
          <HeaderFieldQuestion flag={flag} {...common} />
        );
      case 'new_store':
        return <HeaderFieldQuestion flag={flag} {...common} />;
      case 'missing_field':
        return (
          <MissingFieldQuestion
            flag={flag}
            actionBarRef={actionBarRef}
            {...common}
          />
        );
      case 'line_math':
        return <LineQuestion flag={flag} {...common} />;
      case 'sum_mismatch':
        return <SumMismatchQuestion flag={flag} {...common} />;
      case 'uncertain_match':
      case 'code_conflict':
        return (
          <ProductCandidateChooser
            flag={flag}
            {...common}
            onRegisterShortcutAction={(fn) => {
              shortcutConfirmRef.current = fn;
            }}
          />
        );
      case 'possible_duplicate':
        return <DuplicateQuestion flag={flag} {...common} />;
    }
  }

  const confirmHint = CONFIRM_HINTS[flag.kind];
  const keyHints = [
    confirmHint ? t(confirmHint) : null,
    hasOthers ? t('review.keys.next') : null,
    hasOthers ? t('review.keys.previous') : null,
  ].filter(Boolean);

  return (
    <div
      ref={layoutRef}
      onFocusCapture={keepFocusAboveBar}
      className="receipt-review-layout grid items-start gap-y-5 pt-5 pb-6 lg:gap-x-10 lg:gap-y-8 lg:pt-3 xl:gap-x-16"
    >
      <div
        className={`min-w-0 lg:row-start-1 ${isDuplicate ? 'lg:col-span-2' : 'lg:col-start-2'}`}
      >
        <div className="flex items-center gap-1 lg:-mt-3">
          <button
            type="button"
            aria-label={t('review.previous')}
            disabled={!hasOthers}
            className="-ml-4 grid size-11 place-items-center disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onPrevious}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 12 20"
              fill="none"
              className="h-5 w-3"
            >
              <path
                d="m9 3-7 7 7 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <span className="text-quiet">
            {t('review.position', { index: index + 1, total: totalOpen })}
            {totalOpen > totalInPage
              ? ` ${t('review.shown', { count: totalInPage })}`
              : ''}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasOthers}
            onClick={onNext}
            className="-mr-3 ml-auto"
          >
            {t('review.skip')}
          </Button>
          {/* Phones have no app header here, so the page needs its own way out. */}
          <Link
            to="/receipts"
            aria-label={t('receipts.detail.back')}
            className="-mr-4 grid size-11 place-items-center sm:hidden"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="size-5"
            >
              <path
                d="m4 4 12 12M16 4 4 16"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </Link>
        </div>
        <Progress
          label={t('review.progress')}
          value={index + 1}
          max={totalOpen}
        />
        <h1 className="receipt-review-heading mt-4 text-balance lg:mt-6">
          {heading}
        </h1>
        {reason ? (
          <p className="mt-2 text-pretty text-quiet wrap-anywhere">{reason}</p>
        ) : null}
      </div>

      {isDuplicate ? null : (
        <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {receiptDetail ? (
            <ReceiptPhoto receipt={receiptDetail} mode="review" />
          ) : receiptDetailQuery.isError ? (
            <ErrorState
              title={t('review.photoFailed')}
              message={getErrorMessage(receiptDetailQuery.error)}
              onRetry={() => void receiptDetailQuery.refetch()}
            />
          ) : (
            <Spinner label={t('review.loadingPhoto')} showLabel />
          )}
        </div>
      )}
      <div
        className={`min-w-0 space-y-5 lg:row-start-2 ${isDuplicate ? 'lg:col-span-2' : 'lg:col-start-2'}`}
      >
        {isDuplicate ? null : <ReviewContext entry={entry} />}
        {lineSuggestion ? (
          <LineSuggestionBlock suggestion={lineSuggestion} />
        ) : null}
        {errorText ? (
          <p role="alert" className="text-small text-error">
            {errorText}
          </p>
        ) : null}
        {renderQuestion()}
        {keyHints.length > 0 ? (
          <p className="hidden text-small text-quiet lg:block">
            {t('review.keys.press', { keys: keyHints.join(', ') })}
          </p>
        ) : null}
        {identityFacts.length > 0 && !isDuplicate ? (
          <details className="border-t border-line text-small text-quiet">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between font-semibold">
              {t('review.identity')} <span aria-hidden="true">+</span>
            </summary>
            {identityFacts.map((fact) => (
              <p key={fact.label} className="mt-2 wrap-anywhere">
                {fact.label}:{' '}
                <span className="font-medium text-ink">{fact.value}</span>
              </p>
            ))}
          </details>
        ) : null}
      </div>
    </div>
  );
}
