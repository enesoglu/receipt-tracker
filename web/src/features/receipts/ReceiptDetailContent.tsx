import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import {
  useDeleteReceipt,
  useReprocessReceipt,
  type Receipt,
} from '../../api/receipts';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { formatDateValue, formatMoney } from '../../components/ui/format';
import { useOutsidePress } from '../../components/ui/useOutsidePress';
import { dateLocale } from '../../i18n/i18n';
import { EArchivePanel } from './EArchivePanel';
import {
  formatReceiptStatus,
  formatReviewFlagSummary,
  getOpenFlagsForField,
  type ReviewFlag,
} from './flag-reasons';
import { ReceiptDetailsForm } from './ReceiptDetailsForm';
import { ReceiptLineItemsCard } from './ReceiptLineItemsCard';
import { ReceiptPhoto } from './ReceiptPhoto';
import './receipt-layout.css';

interface ReceiptDetailContentProps {
  receipt: Receipt;
  editing: boolean;
  saved: boolean;
  isRefreshing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  onRefresh: () => void;
}

export function ReceiptDetailContent({
  receipt,
  editing,
  saved,
  isRefreshing,
  onEdit,
  onCancel,
  onSave,
  onRefresh,
}: ReceiptDetailContentProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // The list hands over its filters, so the way back shows the same list.
  const { state } = useLocation() as { state: { list?: string } | null };
  const listAddress = { pathname: '/receipts', search: state?.list ?? '' };
  const reprocessReceipt = useReprocessReceipt(receipt.id);
  const deleteReceipt = useDeleteReceipt();
  const menu = useRef<HTMLDetailsElement>(null);
  const [confirmAction, setConfirmAction] = useState<
    'reprocess' | 'delete' | null
  >(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [reprocessNotice, setReprocessNotice] = useState(false);
  const openFlags = receipt.flags.filter((flag) => flag.resolvedAt === null);
  const duplicateFlags = openFlags.filter(
    (flag): flag is Extract<ReviewFlag, { kind: 'possible_duplicate' }> =>
      flag.kind === 'possible_duplicate',
  );
  const waiting = ['queued', 'processing', 'waiting_quota'].includes(
    receipt.status,
  );
  const statusLabel = formatReceiptStatus(receipt.status).label;
  const title = receipt.title.trim() || t('receipts.defaultTitle');
  const store = receipt.store?.name ?? t('common.unknownStore');
  const date = receipt.purchasedOn
    ? new Date(`${receipt.purchasedOn}T00:00:00Z`)
    : null;
  const time = receipt.purchasedTime?.slice(0, 5);
  const displayTotal = formatMoney(
    receipt.total,
    receipt.currency,
    undefined,
    '—',
    'narrowSymbol',
  );
  const dayMonth = date?.toLocaleDateString(dateLocale(), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const checkLabel = t('receipts.detail.check', { count: openFlags.length });
  const triggers =
    'flex min-h-11 items-center gap-2 cursor-pointer list-none font-semibold';

  useOutsidePress((pressed) => {
    if (menu.current && !menu.current.contains(pressed))
      menu.current.open = false;
  });

  function closeMenu() {
    if (!menu.current?.open) return;
    menu.current.open = false;
    menu.current.querySelector('summary')?.focus();
  }

  function confirm(action: 'reprocess' | 'delete') {
    closeMenu();
    setDialogError(null);
    setConfirmAction(action);
  }

  async function handleConfirmReprocess() {
    setDialogError(null);
    try {
      await reprocessReceipt.mutateAsync();
      setConfirmAction(null);
      setReprocessNotice(true);
    } catch (error) {
      setDialogError(getErrorMessage(error));
    }
  }

  async function handleConfirmDelete() {
    setDialogError(null);
    try {
      await deleteReceipt.mutateAsync(receipt.id);
      setConfirmAction(null);
      void navigate(listAddress, { replace: true });
    } catch (error) {
      setDialogError(getErrorMessage(error));
    }
  }

  const refresh = waiting ? (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-2 text-small">
      <span>
        {receipt.status === 'waiting_quota'
          ? t('receipts.detail.waitingQuota')
          : t('receipts.detail.waiting')}
      </span>
      <Button
        variant="secondary"
        size="sm"
        loading={isRefreshing}
        onClick={onRefresh}
      >
        {t('receipts.detail.refresh')}
      </Button>
    </div>
  ) : null;

  if (editing) {
    return (
      <div className="receipt-edit-layout grid gap-6 pt-5 pb-12 lg:items-start lg:gap-16 lg:pt-3">
        <div>
          <ReceiptPhoto receipt={receipt} mode="edit" />
        </div>
        <div className="min-w-0">
          <ReceiptDetailsForm
            receipt={receipt}
            onSave={onSave}
            onCancel={onCancel}
          >
            {refresh}
          </ReceiptDetailsForm>
        </div>
      </div>
    );
  }

  const location = (short: boolean) =>
    [
      store,
      date
        ?.toLocaleDateString(dateLocale(), {
          weekday: short ? 'short' : 'long',
          day: 'numeric',
          month: short ? 'short' : 'long',
          year: short ? undefined : 'numeric',
          timeZone: 'UTC',
        })
        .replace(',', ''),
      time,
    ]
      .filter(Boolean)
      .join(', ');

  const fields = [
    ['store', !receipt.store && t('receipts.detail.storeMissing')],
    ['purchased_on', !date && t('receipts.detail.dateMissing')],
    ['total', receipt.total === null && t('receipts.detail.totalIsMissing')],
  ] as const;
  const detailNotices = waiting
    ? []
    : fields.flatMap(([field, missing]) => {
        const flags = getOpenFlagsForField(openFlags, field);
        const notices = flags.map((flag) => ({
          id: flag.id,
          text: formatReviewFlagSummary(flag).reason,
        }));
        if (missing && !flags.some((flag) => flag.kind === 'missing_field')) {
          notices.unshift({ id: field, text: missing });
        }
        return notices;
      });

  return (
    <>
      <div
        className={`receipt-detail-layout grid gap-y-3 pt-5 pb-6 lg:gap-x-10 lg:gap-y-8 lg:pt-3 xl:gap-x-16 ${openFlags.length ? 'pb-27 lg:pb-6' : ''} ${confirmAction === 'delete' ? 'opacity-0' : ''}`}
      >
        <div className="relative min-w-0 lg:col-start-2 lg:row-start-1">
          <div className="flex items-center justify-between gap-2">
            <Link
              to={listAddress}
              className="inline-flex min-h-11 items-center gap-3.5 lg:-mt-2 lg:gap-2 lg:text-quiet lg:hover:text-ink"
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
              {t('receipts.title')}
            </Link>
          </div>
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 lg:mt-0">
            <h1 className="receipt-screen-total min-w-0 wrap-anywhere">
              {displayTotal === '—'
                ? t('receipts.detail.totalMissing')
                : displayTotal}
            </h1>
            <div className="absolute top-0 right-0 flex items-center gap-4 lg:static">
              <div className="hidden lg:block">
                <Button
                  variant="secondary"
                  onClick={onEdit}
                  className="min-w-37.5"
                >
                  {t('receipts.form.title')}
                </Button>
              </div>
              <details
                ref={menu}
                className="relative"
                onBlur={(event) => {
                  if (
                    event.relatedTarget &&
                    !event.currentTarget.contains(event.relatedTarget)
                  )
                    closeMenu();
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') closeMenu();
                }}
              >
                <summary
                  aria-label={t('receipts.detail.moreActions')}
                  className={`${triggers} min-w-11 justify-center rounded-control lg:min-h-13 lg:min-w-26 lg:border-2 lg:border-ink lg:px-4`}
                >
                  <span className="lg:hidden" aria-hidden="true">
                    •••
                  </span>
                  <span className="hidden lg:inline">
                    {t('receipts.detail.more')}
                  </span>
                  <svg
                    viewBox="0 0 12 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    aria-hidden="true"
                    className="hidden size-3 lg:block"
                  >
                    <path d="m2 4 4 4 4-4" />
                  </svg>
                </summary>
                <div className="absolute right-0 z-10 grid w-48 gap-1 rounded-control border border-line bg-paper p-2">
                  <div className="lg:hidden">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onEdit}
                      className="w-full"
                    >
                      {t('receipts.form.title')}
                    </Button>
                  </div>
                  {openFlags.length > 0 ? (
                    <Link
                      to={`/review?flag=${encodeURIComponent(openFlags[0].id)}`}
                      className="flex min-h-11 items-center justify-center text-small font-semibold hover:underline"
                    >
                      {t('receipts.detail.review')}
                    </Link>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => confirm('reprocess')}
                  >
                    {t('receipts.detail.reprocess')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => confirm('delete')}
                    className="text-error!"
                  >
                    {t('receipts.detail.delete')}
                  </Button>
                </div>
              </details>
            </div>
          </div>
          <p className="mt-2 mb-1 lg:mb-0 lg:text-nav">
            <span className="lg:hidden">{location(true)}</span>
            <span className="hidden lg:inline">{location(false)}</span>
          </p>
          {receipt.status !== 'ready' ? (
            <p className="mt-1 text-small text-quiet">{statusLabel}</p>
          ) : null}
          {detailNotices.length > 0 ? (
            <section
              aria-label={t('receipts.detail.toCheck')}
              className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-y border-line py-2 text-small text-quiet"
            >
              <ul>
                {detailNotices.map(({ id, text }) => (
                  <li key={id}>{text}</li>
                ))}
              </ul>
              <div className="lg:hidden">
                <Button variant="secondary" size="sm" onClick={onEdit}>
                  {t('receipts.form.title')}
                </Button>
              </div>
            </section>
          ) : null}
        </div>
        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <ReceiptPhoto receipt={receipt} mode="detail" />
        </div>
        <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-2">
          {receipt.failureReason ? (
            <p role="alert" className="text-error">
              <strong>{t('receipts.detail.extractionFailed')}</strong>{' '}
              {receipt.failureReason}
            </p>
          ) : null}
          {reprocessNotice ? (
            <p role="status">{t('receipts.detail.reprocessQueued')}</p>
          ) : null}
          {saved ? <p role="status">{t('receipts.detail.saved')}</p> : null}
          {refresh}
          {duplicateFlags.map((flag) => (
            <div key={flag.id} className="border-y border-line py-3 text-small">
              <strong>{t('receipts.flags.possibleDuplicate')}</strong> ·{' '}
              {formatReviewFlagSummary(flag).reason}{' '}
              <Link
                to={`/receipts/${flag.detail.otherReceiptId}`}
                className="inline-flex min-h-11 items-center underline"
              >
                {t('receipts.detail.viewOther')}
              </Link>
            </div>
          ))}
          <ReceiptLineItemsCard receipt={receipt} />
          <details className="border-t border-line">
            <summary className={`${triggers} group min-h-15 flex-wrap`}>
              <span className="text-nav font-bold">
                {t('receipts.detail.invoiceDetails')}
              </span>
              <span className="ml-6 hidden font-normal text-quiet sm:inline">
                {t('receipts.detail.invoiceDetailsHint')}
              </span>
              <span
                aria-hidden="true"
                className="ml-auto text-heading group-open:hidden"
              >
                +
              </span>
              <span
                aria-hidden="true"
                className="ml-auto hidden text-heading group-open:inline"
              >
                −
              </span>
            </summary>
            <dl className="grid gap-3 pb-5 text-small sm:grid-cols-2">
              {[
                [t('receipts.form.invoiceNumber'), receipt.invoiceNumber],
                [t('receipts.form.ettn'), receipt.ettn],
                [t('receipts.form.sellerTaxNumber'), receipt.sellerTaxNumber],
                [t('receipts.form.branch'), receipt.branchName],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-quiet">{label}</dt>
                  <dd className="wrap-anywhere">{value ?? '—'}</dd>
                </div>
              ))}
            </dl>
            <EArchivePanel chain={receipt.chain} />
          </details>
          {openFlags.length > 0 ? (
            <div
              className={`fixed inset-x-0 bottom-0 z-10 mb-0! bg-paper px-5 pt-7 pb-5 sm:static sm:p-0 ${openFlags.every((flag) => flag.lineItemId && (flag.kind === 'uncertain_match' || flag.kind === 'code_conflict')) ? 'lg:hidden' : ''}`}
            >
              <Link
                to={`/review?flag=${encodeURIComponent(openFlags[0].id)}`}
                className="motion-press flex min-h-15 items-center justify-center rounded-control bg-accent px-4 font-bold text-on-accent focus-visible:outline-on-accent focus-visible:outline-offset-0"
              >
                {checkLabel}
              </Link>
            </div>
          ) : null}
          <details className="border-t border-line text-small text-quiet">
            <summary className={`${triggers} justify-between`}>
              <span>{t('receipts.detail.information')}</span>
              <span className="ml-auto min-w-0 text-right font-normal wrap-anywhere">
                {title}
              </span>
              <span aria-hidden="true">+</span>
            </summary>
            <p className="pb-4">
              {receipt.status === 'ready' ? `${statusLabel} · ` : ''}
              {t(`receipts.detail.source.${receipt.source}`)} ·{' '}
              {t('receipts.detail.created', {
                date: formatDateValue(receipt.createdAt),
              })}
            </p>
          </details>
        </div>
      </div>

      <Dialog
        open={confirmAction === 'reprocess'}
        onClose={() => setConfirmAction(null)}
        title={t('receipts.detail.reprocessTitle')}
        description={t('receipts.detail.reprocessDescription')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmAction(null)}>
              {t('ui.cancel')}
            </Button>
            <Button
              loading={reprocessReceipt.isPending}
              onClick={() => void handleConfirmReprocess()}
            >
              {t('receipts.detail.reprocessConfirm')}
            </Button>
          </>
        }
      >
        <p className="text-small text-quiet">
          {t('receipts.detail.reprocessWarning')}
        </p>
        {dialogError ? (
          <p role="alert" className="mt-3 text-small text-error">
            {dialogError}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        open={confirmAction === 'delete'}
        onClose={() => {
          if (!deleteReceipt.isPending) setConfirmAction(null);
        }}
        variant="confirmation"
        title={t('receipts.detail.deleteTitle')}
        description={t(
          receipt.images.length > 0
            ? 'receipts.detail.deleteWithPhoto'
            : 'receipts.detail.deleteWithoutPhoto',
          {
            count: receipt.lineItems.length,
            receipt: [
              store,
              dayMonth,
              receipt.total === null ? null : displayTotal,
            ]
              .filter(Boolean)
              .join(', '),
          },
        )}
        footer={
          <>
            <Button
              variant="danger"
              loading={deleteReceipt.isPending}
              onClick={() => void handleConfirmDelete()}
            >
              {t('common.delete')}
            </Button>
            <Button
              variant="secondary"
              data-dialog-focus
              disabled={deleteReceipt.isPending}
              onClick={() => setConfirmAction(null)}
            >
              {t('receipts.detail.keep')}
            </Button>
          </>
        }
      >
        {confirmAction === 'delete' && dialogError ? (
          <p role="alert" className="text-small text-error">
            {dialogError}
          </p>
        ) : null}
      </Dialog>
    </>
  );
}
