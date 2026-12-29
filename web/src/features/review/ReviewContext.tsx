import { useTranslation } from 'react-i18next';
import type { ReviewFlagEntry } from '../../api/review';
import { DateText } from '../../components/ui/DateText';
import { formatQuantity } from '../../components/ui/format';
import { Money } from '../../components/ui/Money';
import { formatReceiptStatus } from '../receipts/flag-reasons';

interface ReviewContextProps {
  entry: ReviewFlagEntry;
}

/** The receipt, and the line when there is one, that the question is about. */
export function ReviewContext({
  entry: { receipt, lineItem },
}: ReviewContextProps) {
  const { t } = useTranslation();
  const storeName = receipt.store?.name ?? t('common.unknownStore');
  const title = receipt.title.trim();
  const { currency } = receipt;
  return (
    <div className="space-y-5 wrap-anywhere">
      <div
        role="group"
        aria-label={t('review.context.receipt')}
        className="flex flex-wrap gap-x-4 text-small text-quiet"
      >
        <span className="font-semibold">{storeName}</span>
        {title && title !== storeName ? <span>{title}</span> : null}
        {receipt.purchasedOn ? (
          <DateText value={receipt.purchasedOn} />
        ) : (
          <span>{t('common.noDate')}</span>
        )}
        {receipt.total ? (
          <Money value={receipt.total} currency={currency} narrow />
        ) : (
          <span>{t('common.noTotal')}</span>
        )}
        <span>{formatReceiptStatus(receipt.status).label}</span>
      </div>
      {lineItem ? (
        <div role="group" aria-label={t('review.context.printed')}>
          <p className="text-small text-quiet">{t('review.context.printed')}</p>
          <div className="flex items-baseline justify-between gap-3 text-heading font-bold">
            <span className="min-w-0 wrap-anywhere">
              {lineItem.rawName || lineItem.name}
            </span>
            <Money value={lineItem.lineTotal} currency={currency} narrow />
          </div>
          <p className="flex flex-wrap gap-x-4 text-small text-quiet">
            {lineItem.quantity ? (
              <span>
                {formatQuantity(lineItem.quantity)} {lineItem.quantityUnit}
                {lineItem.unitPrice ? (
                  <>
                    {' × '}
                    <Money
                      value={lineItem.unitPrice}
                      currency={currency}
                      narrow
                    />
                  </>
                ) : null}
              </span>
            ) : lineItem.unitPrice ? (
              <span>
                {t('review.line.unitPrice')}{' '}
                <Money value={lineItem.unitPrice} currency={currency} narrow />
              </span>
            ) : null}
            {lineItem.productCode ? (
              <span>
                {t('review.context.code', { code: lineItem.productCode })}
              </span>
            ) : null}
            {lineItem.rawName && lineItem.name !== lineItem.rawName ? (
              <span>
                {t('review.context.savedAs', { name: lineItem.name })}
              </span>
            ) : null}
          </p>
        </div>
      ) : null}
    </div>
  );
}
