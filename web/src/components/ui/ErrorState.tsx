import { useTranslation } from 'react-i18next';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/** Accessible alert box for API or screen errors with optional retry button. */
export function ErrorState({
  title,
  message,
  onRetry,
  retryLabel,
  className = '',
}: ErrorStateProps) {
  const { t } = useTranslation();

  return (
    <div
      role="alert"
      className={`flex flex-col items-start justify-between gap-4 border-y border-line py-4 sm:flex-row sm:items-center ${className}`.trim()}
    >
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center gap-2 text-body font-bold text-error">
          <svg
            className="size-4"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M8 2 15 14H1L8 2Zm0 4v4m0 1v1" strokeLinejoin="round" />
          </svg>
          {title ?? t('ui.somethingWentWrong')}
        </h2>
        <p className="text-small text-ink">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel ?? t('ui.tryAgain')}
        </Button>
      ) : null}
    </div>
  );
}
