import type { InputHTMLAttributes } from 'react';

export interface SwitchProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'role'
> {
  label: string;
}

/** A native checkbox presented as an on/off switch. */
export function Switch({ label, className = '', ...props }: SwitchProps) {
  return (
    <label
      className={`inline-flex min-h-11 items-center gap-4 has-disabled:cursor-not-allowed has-disabled:text-quiet ${className}`.trim()}
    >
      <input
        {...props}
        type="checkbox"
        role="switch"
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="flex h-8 w-14 shrink-0 items-center rounded-full border-2 border-edge px-1 before:size-4 before:rounded-full before:bg-edge peer-checked:justify-end peer-checked:border-accent peer-checked:bg-accent peer-checked:px-0.5 peer-checked:before:size-6 peer-checked:before:bg-on-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink peer-disabled:opacity-50"
      />
      <span>{label}</span>
    </label>
  );
}
