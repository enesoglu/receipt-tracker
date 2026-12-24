import { useId, type InputHTMLAttributes, type Ref } from 'react';

export interface CheckboxProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
> {
  label: string;
  description?: string;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

/** Labelled checkbox control styled with the accent token. */
export function Checkbox({
  label,
  description,
  error,
  id,
  className = '',
  disabled = false,
  ref,
  ...rest
}: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;
  const descriptionId = description ? `${checkboxId}-description` : undefined;
  const errorId = error ? `${checkboxId}-error` : undefined;
  const describedBy =
    [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={checkboxId}
        className={`flex min-h-11 items-center gap-3 ${disabled ? 'cursor-not-allowed text-quiet' : 'cursor-pointer text-ink'}`}
      >
        <input
          ref={ref}
          id={checkboxId}
          type="checkbox"
          disabled={disabled}
          aria-labelledby={`${checkboxId}-label`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`size-6 shrink-0 rounded-check accent-accent disabled:opacity-50 ${className}`.trim()}
          {...rest}
        />
        <div className="flex flex-col gap-0.5">
          <span id={`${checkboxId}-label`}>{label}</span>
          {description ? (
            <p id={descriptionId} className="text-caption text-muted">
              {description}
            </p>
          ) : null}
        </div>
      </label>
      {error ? (
        <p id={errorId} className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
