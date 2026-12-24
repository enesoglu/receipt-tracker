import type { ButtonHTMLAttributes, Ref } from 'react';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'border-transparent bg-accent font-bold text-on-accent focus-visible:outline-on-accent focus-visible:outline-offset-0',
  secondary: 'border-ink bg-paper font-semibold text-ink',
  ghost: 'border-transparent font-semibold text-ink hover:underline',
  danger: 'border-error bg-paper font-semibold text-error',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-small',
  md: 'min-h-13 px-6 text-body',
};

/** Accessible button with variant, size, disabled, and static loading states. */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  children,
  ref,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`motion-press inline-flex items-center justify-center gap-2 rounded-control border-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`.trim()}
      {...rest}
    >
      {loading ? <Spinner size="sm" inButton label="Loading" /> : null}
      {children}
    </button>
  );
}
