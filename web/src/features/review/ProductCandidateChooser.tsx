import type { TFunction } from 'i18next';
import { useEffect, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { type ReviewFlagEntry, type ReviewResolution } from '../../api/review';
import type { components } from '../../api/schema.gen';
import { Button } from '../../components/ui/Button';
import { formatPercent, localDecimal } from '../../components/ui/format';
import { Input } from '../../components/ui/Input';
import { Switch } from '../../components/ui/Switch';
import { ReviewLink } from './ReviewLink';

type MatchCandidate = components['schemas']['MatchCandidate'];

type ReviewFlag = components['schemas']['ReviewFlag'];

function formatCandidateSize(candidate: MatchCandidate): string | null {
  if (!candidate.sizeValue && !candidate.sizeUnit) return null;
  if (candidate.sizeValue && candidate.sizeUnit) {
    return `${localDecimal(candidate.sizeValue)} ${candidate.sizeUnit}`;
  }
  return localDecimal(candidate.sizeValue) || candidate.sizeUnit;
}

function buildProductChoicePreview(
  t: TFunction,
  lineName: string,
  chosenCandidate: MatchCandidate | null,
  newProductName: string,
  rememberName: boolean,
  hasCode: boolean,
): string {
  const item = lineName || t('review.product.thisItem');
  if (chosenCandidate) {
    const remembered = rememberName
      ? hasCode
        ? 'nameAndCode'
        : 'name'
      : hasCode
        ? 'code'
        : 'once';
    return t(`review.product.preview.${remembered}`, {
      item,
      product: chosenCandidate.canonicalName,
    });
  }
  return t('review.product.preview.create', {
    item,
    product: newProductName.trim() || item,
  });
}

interface ProductCandidateChooserProps {
  flag: Extract<ReviewFlag, { kind: 'uncertain_match' | 'code_conflict' }>;
  entry: ReviewFlagEntry;
  isSubmitting: boolean;
  onSubmit: (resolution: ReviewResolution) => Promise<void>;
  onRegisterShortcutAction: (fn: (() => void) | null) => void;
}

export function ProductCandidateChooser({
  flag,
  entry,
  isSubmitting,
  onSubmit,
  onRegisterShortcutAction,
}: ProductCandidateChooserProps) {
  const { t } = useTranslation();
  const rawLineName = entry.lineItem?.name ?? t('review.product.thisLine');
  const candidates: Array<{
    key: string;
    roleLabel?: string;
    candidate: MatchCandidate;
  }> =
    flag.kind === 'uncertain_match'
      ? flag.detail.candidates.slice(0, 3).map((candidate) => ({
          key: candidate.productId,
          candidate,
        }))
      : [
          {
            key: `code:${flag.detail.codeProduct.productId}`,
            roleLabel: t('review.product.ownsCode', { code: flag.detail.code }),
            candidate: flag.detail.codeProduct,
          },
          {
            key: `name:${flag.detail.nameProduct.productId}`,
            roleLabel: t('review.product.bestName'),
            candidate: flag.detail.nameProduct,
          },
        ];

  const [selectedKey, setSelectedKey] = useState<string>(
    candidates[0]?.key ?? '__new__',
  );
  const [canonicalName, setCanonicalName] = useState<string>(
    entry.lineItem?.name ?? '',
  );

  const [rememberName, setRememberName] = useState(true);

  const selectedCandidate =
    candidates.find((option) => option.key === selectedKey)?.candidate ?? null;

  const previewText = buildProductChoicePreview(
    t,
    rawLineName,
    selectedCandidate,
    canonicalName,
    rememberName,
    flag.kind === 'code_conflict' || Boolean(entry.lineItem?.productCode),
  );

  function submitCurrentChoice() {
    if (selectedCandidate) {
      void onSubmit({
        action: 'same_product',
        productId: selectedCandidate.productId,
        rememberName,
      });
      return;
    }
    const trimmed = canonicalName.trim();
    void onSubmit(
      trimmed.length > 0
        ? { action: 'different_product', canonicalName: trimmed }
        : { action: 'different_product' },
    );
  }

  useEffect(() => {
    onRegisterShortcutAction(submitCurrentChoice);
    return () => onRegisterShortcutAction(null);
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitCurrentChoice();
  }

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col gap-4">
      {flag.kind === 'code_conflict' ? (
        <p className="text-small text-pretty text-quiet wrap-anywhere">
          <Trans
            i18nKey="review.product.codeConflict"
            values={{ code: flag.detail.code }}
            components={{ strong: <strong /> }}
          />
        </p>
      ) : null}

      <fieldset className="divide-y divide-line border-y border-line">
        <legend className="sr-only">{t('review.product.options')}</legend>

        {candidates.map(({ key, roleLabel, candidate }) => {
          const sizeLabel = formatCandidateSize(candidate);
          const scorePercent = Math.round(candidate.score * 100);
          return (
            <label
              key={key}
              className="flex min-h-20 cursor-pointer items-center gap-4 py-3"
            >
              <input
                type="radio"
                name={`candidate-${flag.id}`}
                value={key}
                checked={selectedKey === key}
                onChange={() => setSelectedKey(key)}
                className="size-6 shrink-0 accent-accent-text"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
                <span className="text-nav font-semibold text-ink">
                  {candidate.canonicalName}
                </span>
                <span className="text-small text-quiet">
                  {roleLabel ? `${roleLabel} · ` : ''}
                  {t('review.product.similar', {
                    percent: formatPercent(scorePercent),
                  })}
                  {sizeLabel
                    ? ` · ${t('review.product.size', { size: sizeLabel })}`
                    : ''}
                </span>
              </div>
            </label>
          );
        })}

        <label className="flex min-h-20 cursor-pointer items-center gap-4 py-3">
          <input
            type="radio"
            name={`candidate-${flag.id}`}
            value="__new__"
            checked={selectedKey === '__new__'}
            onChange={() => setSelectedKey('__new__')}
            className="size-6 shrink-0 accent-accent-text"
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-nav font-semibold text-ink">
              {t('review.product.none')}
            </span>
            <span className="text-small text-quiet">
              {t('review.product.createNew')}
            </span>
          </div>
        </label>
      </fieldset>

      {selectedKey === '__new__' ? (
        <Input
          label={t('review.product.newName')}
          placeholder={rawLineName}
          value={canonicalName}
          onChange={(event) => setCanonicalName(event.target.value)}
        />
      ) : (
        <div>
          <Switch
            label={t('review.product.remember')}
            checked={rememberName}
            onChange={(event) => setRememberName(event.target.checked)}
          />
          <p className="text-small text-quiet">
            {t('review.product.rememberHint')}
          </p>
        </div>
      )}

      <p
        role="status"
        aria-live="polite"
        className="text-small text-pretty text-quiet wrap-anywhere"
      >
        {previewText}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          loading={isSubmitting}
          className="min-h-15 w-full max-w-75"
        >
          {selectedCandidate
            ? t('review.product.use')
            : t('review.product.create')}
        </Button>
        <ReviewLink to={`/receipts/${entry.receipt.id}`}>
          {t('review.openReceipt')}
        </ReviewLink>
      </div>
    </form>
  );
}
