import { Button } from './Button';

export interface ToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

/** Announces a completed action and gives the caller an undo affordance. */
export function Toast({ message, onUndo, onDismiss }: ToastProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-control border-2 border-ink bg-paper px-4 py-2 text-ink">
      <p role="status" className="min-w-0 flex-1">
        {message}
      </p>
      <Button variant="ghost" size="sm" onClick={onUndo}>
        Undo
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label="Dismiss notification"
        onClick={onDismiss}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className="size-4"
          aria-hidden="true"
        >
          <path d="m3 3 10 10M13 3 3 13" />
        </svg>
      </Button>
    </div>
  );
}
