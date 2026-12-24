import { useId, type InputHTMLAttributes, type Ref } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hideLabel?: boolean;
  error?: string;
  hint?: string;
  displayValue?: string;
  ref?: Ref<HTMLInputElement>;
}

/** Labelled text/number/date input with hint, error, and focus styling. */
export function Input({
  label,
  hideLabel,
  error,
  hint,
  displayValue,
  id,
  className = '',
  disabled = false,
  ref,
  ...rest
}: InputProps) {
  const formattedValue = error ? undefined : displayValue;
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className={hideLabel ? 'sr-only' : 'text-small font-medium text-ink'}
      >
        {label}
      </label>
      <div className={formattedValue ? 'relative' : 'contents'}>
        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`peer min-h-13 w-full rounded-control border-2 bg-paper px-4 py-2 text-body text-ink caret-accent-text placeholder:text-quiet hover:border-ink focus-visible:border-ink focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-50 ${formattedValue ? 'text-transparent! focus:text-ink!' : ''} ${error ? 'border-error' : 'border-edge'} ${className}`.trim()}
          {...rest}
        />
        {formattedValue ? (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-4 my-auto h-fit truncate peer-focus:hidden peer-disabled:opacity-50 ${rest.type === 'date' || rest.type === 'time' ? 'right-10' : 'right-4'}`}
          >
            {formattedValue}
          </span>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="text-small text-quiet">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
