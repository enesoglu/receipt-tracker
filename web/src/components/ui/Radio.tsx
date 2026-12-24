import type { InputHTMLAttributes } from 'react';

export interface RadioProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
> {
  label: string;
}

/** A native radio with a full-size label target; name groups the choices. */
export function Radio({ label, className = '', ...props }: RadioProps) {
  return (
    <label className="inline-flex min-h-11 items-center gap-3 has-disabled:cursor-not-allowed has-disabled:text-quiet">
      <input
        {...props}
        type="radio"
        className={`size-6 shrink-0 accent-accent-text disabled:opacity-50 ${className}`.trim()}
      />
      <span>{label}</span>
    </label>
  );
}
