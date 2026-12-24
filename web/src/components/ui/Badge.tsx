import type { ReactNode } from 'react';

export type BadgeVariant =
  'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'text-quiet',
  accent: 'text-ink before:size-2.5 before:rounded-full before:bg-accent-text',
  success: 'text-ink',
  warning: 'text-ink before:size-2.5 before:rounded-full before:bg-accent-text',
  danger: 'text-error',
};

/** Inline status label with a dot for work that needs attention. */
export function Badge({
  variant = 'neutral',
  children,
  className = '',
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-2 text-small font-medium ${variantClasses[variant]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
