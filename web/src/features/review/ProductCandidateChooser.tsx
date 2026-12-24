import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { type ReviewFlagEntry, type ReviewResolution } from '../../api/review';
import type { components } from '../../api/schema.gen';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Switch } from '../../components/ui/Switch';

type MatchCandidate = components['schemas']['MatchCandidate'];

type ReviewFlag = components['schemas']['ReviewFlag'];

function formatCandidateSize(candidate: MatchCandidate): string | null {
  if (!candidate.sizeValue && !candidate.sizeUnit) return null;
  if (candidate.sizeValue && candidate.sizeUnit) {
    return `${candidate.sizeValue} ${candidate.sizeUnit}`;
  }
  return candidate.sizeValue ?? candidate.sizeUnit;
}

function buildProductChoicePreview(
  lineName: string,
  chosenCandidate: MatchCandidate | null,
  newProductName: string,
  rememberName: boolean,
  hasCode: boolean,
): string {
  const itemLabel = lineName || 'this item';
  if (chosenCandidate) {
    const link = `Links "${itemLabel}" to existing product "${chosenCandidate.canonicalName}"`;
    const remembered = [
      rememberName ? 'name' : null,
      hasCode ? 'code' : null,
    ].filter(Boolean);
    return remembered.length > 0
      ? `${link} and remembers this store item ${remembered.join(' and ')} for future receipts.`
      : `${link} for this receipt only.`;
  }
  const targetName = newProductName.trim() || itemLabel;
  return `Creates a new product named "${targetName}" for "${itemLabel}" and excludes the suggested matches for this line name.`;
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
  const rawLineName = entry.lineItem?.name ?? 'this line item';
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
            roleLabel: `Owns code ${flag.detail.code}`,
            candidate: flag.detail.codeProduct,
          },
          {
            key: `name:${flag.detail.nameProduct.productId}`,
            roleLabel: 'Best name match',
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
        <p className="text-small text-muted">
          Code <strong>{flag.detail.code}</strong> belongs to one product while
          the printed item name matches another. Choose which product this line
          represents.
        </p>
      ) : null}

      <fieldset className="divide-y divide-line border-y border-line">
        <legend className="sr-only">Product options</legend>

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
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="text-nav font-semibold text-ink">
                    {candidate.canonicalName}
                  </span>
                  <span className="text-small text-muted">
                    {roleLabel ? `${roleLabel} · ` : ''}
                    {scorePercent}% similar
                    {sizeLabel ? ` · Size ${sizeLabel}` : ''}
                  </span>
                </div>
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
              None of these
            </span>
            <span className="text-small text-muted">Create a new product</span>
          </div>
        </label>
      </fieldset>

      {selectedKey === '__new__' ? (
        <Input
          label="New product name"
          placeholder={rawLineName}
          value={canonicalName}
          onChange={(event) => setCanonicalName(event.target.value)}
        />
      ) : (
        <Switch
          label="Use this answer for the same text next time"
          checked={rememberName}
          onChange={(event) => setRememberName(event.target.checked)}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          loading={isSubmitting}
          className="min-h-15 w-full max-w-75"
        >
          {selectedCandidate ? 'Use this product' : 'Create product'}
        </Button>
        <Link
          to={`/receipts/${entry.receipt.id}`}
          className="inline-flex min-h-15 items-center justify-center rounded-control border-2 border-ink px-6 font-semibold"
        >
          Open receipt
        </Link>
      </div>
      <p className="hidden text-small text-quiet lg:block">
        Press C to confirm, N for the next one, P for the previous one.
      </p>
      <details className="text-small text-quiet">
        <summary className="inline-flex min-h-11 cursor-pointer items-center">
          What this changes
        </summary>
        <p role="status" aria-live="polite">
          {previewText}
        </p>
      </details>
    </form>
  );
}
