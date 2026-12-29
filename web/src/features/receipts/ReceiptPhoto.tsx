import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { receiptImageUrl, type Receipt } from '../../api/receipts';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { i18n } from '../../i18n/i18n';

interface ReceiptPhotoProps {
  receipt: Pick<Receipt, 'id' | 'title' | 'images'>;
  mode: 'detail' | 'edit' | 'review' | 'compare';
}

function imageCaption({
  position,
  contentType,
}: Receipt['images'][number]): string {
  return i18n.t('receipts.photo.caption', {
    page: position + 1,
    type: contentType,
  });
}

/** Shows the stored receipt and opens its full-size view without changing the file. */
export function ReceiptPhoto({ receipt, mode }: ReceiptPhotoProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState(0);
  const [unavailable, setUnavailable] = useState<Record<string, boolean>>({});
  const first = receipt.images[0];
  if (!first) {
    return (
      <EmptyState
        title={t('receipts.photo.noneTitle')}
        description={t('receipts.photo.noneDescription')}
      />
    );
  }

  function renderImages(large: boolean) {
    return receipt.images.map((image, index) => {
      const url = receiptImageUrl(receipt.id, image.id);
      return (
        <figure key={image.id} className="flex min-w-0 flex-col gap-2">
          <figcaption className="text-caption text-quiet">
            {imageCaption(image)}
          </figcaption>
          {unavailable[image.id] ? (
            <p className="text-small text-error">
              {t('receipts.photo.failed')}.
            </p>
          ) : (
            <img
              src={url}
              alt={t('receipts.photo.alt', {
                title: receipt.title.trim() || t('receipts.photo.receipt'),
                page: index + 1,
              })}
              onError={() =>
                setUnavailable((previous) => ({
                  ...previous,
                  [image.id]: true,
                }))
              }
              className={`${large ? 'mx-auto max-h-dvh max-w-none' : 'min-h-0 w-full flex-1 object-contain'} ${['rotate-0', 'rotate-90 scale-50', 'rotate-180', '-rotate-90 scale-50'][turns]}`}
            />
          )}
        </figure>
      );
    });
  }

  const isPlain = mode === 'review' || mode === 'compare';
  const rotate = (
    <Button
      variant="secondary"
      size="sm"
      className="min-h-12 min-w-25.5"
      onClick={() => setTurns((previous) => (previous + 1) % 4)}
    >
      {t('receipts.photo.rotate')}
    </Button>
  );
  const downloads = (
    <>
      {receipt.images.map((image) => (
        <a
          key={image.id}
          href={receiptImageUrl(
            receipt.id,
            image.id,
            image.original ? 'original' : undefined,
          )}
          download
          className="inline-flex min-h-12 min-w-31.5 items-center justify-center rounded-control border-2 border-ink px-6 text-small font-semibold"
        >
          {image.original
            ? t('receipts.photo.downloadOriginal')
            : t('receipts.photo.download')}
        </a>
      ))}
    </>
  );

  return (
    <section aria-label={t('receipts.photo.section')} className="min-w-0">
      {!isPlain ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-24 w-full items-center gap-4 rounded-control bg-line/40 p-5 text-left lg:hidden"
        >
          {unavailable[first.id] ? null : (
            <img
              src={receiptImageUrl(receipt.id, first.id)}
              alt=""
              onError={() =>
                setUnavailable((previous) => ({
                  ...previous,
                  [first.id]: true,
                }))
              }
              className="h-13 w-10 rounded-check bg-document object-contain"
            />
          )}
          <span className="flex-1">
            <strong className="block">{t('receipts.photo.photo')}</strong>
            <span className="block text-caption text-quiet">
              {receipt.images.length === 1
                ? imageCaption(first)
                : t('receipts.photo.pages', { count: receipt.images.length })}
            </span>
            <span className="text-small text-quiet">
              {unavailable[first.id]
                ? t('receipts.photo.failed')
                : t('receipts.photo.compare')}
            </span>
          </span>
          <span aria-hidden="true" className="text-heading text-quiet">
            ›
          </span>
        </button>
      ) : null}
      <div
        className={`relative overflow-hidden rounded-dialog bg-line/40 ${mode === 'detail' ? 'hidden lg:block lg:p-15' : mode === 'edit' ? 'hidden p-4 lg:block lg:px-17.5' : 'p-4 lg:px-17.5'}`}
      >
        <div
          className={`grid gap-4 *:min-h-0 ${mode === 'detail' ? 'h-170' : mode === 'compare' ? 'h-67 lg:h-120' : mode === 'review' ? 'receipt-review-photo-images h-67 lg:h-192' : 'h-72 lg:h-192'}`}
        >
          {renderImages(false)}
        </div>
        {isPlain ? (
          <button
            type="button"
            className="absolute right-1 bottom-1 grid size-11 place-items-center text-ink"
            aria-label={t('receipts.photo.zoom')}
            onClick={() => setOpen(true)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              className="size-6"
            >
              <path
                d="M12 3v18M3 12h18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        ) : null}
      </div>
      {mode === 'detail' ? (
        <div className="mt-5 hidden flex-wrap gap-2.5 lg:flex">
          {rotate}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setOpen(true)}
            className="min-h-12 min-w-27.5"
          >
            {t('receipts.photo.zoom')}
          </Button>
          {downloads}
        </div>
      ) : null}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('receipts.photo.title')}
        className="max-w-content"
        footer={
          <>
            {rotate}
            {downloads}
          </>
        }
      >
        <div className="flex max-h-144 flex-col gap-4 overflow-auto rounded-control bg-line/40 p-4">
          {renderImages(true)}
        </div>
      </Dialog>
    </section>
  );
}
