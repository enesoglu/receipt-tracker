import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { getErrorMessage } from '../../api/errors';
import {
  useAcceptReceiptSuggestion,
  useIgnoreReceiptSuggestion,
  type LineSuggestion,
} from '../../api/suggestions';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';

interface LineSuggestionBlockProps {
  suggestion: LineSuggestion;
}

/** Shows one pending model suggestion for a line with accept and ignore controls. */
export function LineSuggestionBlock({ suggestion }: LineSuggestionBlockProps) {
  const { t } = useTranslation();
  const acceptSuggestion = useAcceptReceiptSuggestion();
  const ignoreSuggestion = useIgnoreReceiptSuggestion();
  const [error, setError] = useState<string | null>(null);

  const isDeciding = acceptSuggestion.isPending || ignoreSuggestion.isPending;

  async function handleAccept() {
    setError(null);
    try {
      await acceptSuggestion.mutateAsync({
        receiptId: suggestion.receiptId,
        suggestionId: suggestion.id,
      });
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  }

  async function handleIgnore() {
    setError(null);
    try {
      await ignoreSuggestion.mutateAsync({
        receiptId: suggestion.receiptId,
        suggestionId: suggestion.id,
      });
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  }

  return (
    <div className="border-y border-line py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-caption font-medium text-quiet">
            {t('receipts.suggestion.title', { name: suggestion.rawName })}
          </span>
          <span className="text-body font-medium text-ink">
            {suggestion.suggestedName}
          </span>
          <span className="text-small text-quiet">
            {suggestion.category
              ? t('receipts.suggestion.category', {
                  name: suggestion.category.name,
                })
              : t('receipts.suggestion.noCategory')}
          </span>
          <span className="text-caption text-quiet">
            <Trans
              i18nKey="receipts.suggestion.origin"
              values={{ model: suggestion.model }}
              components={{
                date: (
                  <DateText value={suggestion.createdAt} format="datetime" />
                ),
              }}
            />
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={isDeciding}
            aria-label={t('receipts.suggestion.acceptLabel', {
              name: suggestion.rawName,
            })}
            onClick={() => {
              void handleAccept();
            }}
          >
            {t('receipts.suggestion.accept')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            loading={isDeciding}
            aria-label={t('receipts.suggestion.ignoreLabel', {
              name: suggestion.rawName,
            })}
            onClick={() => {
              void handleIgnore();
            }}
          >
            {t('receipts.suggestion.ignore')}
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-small text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
