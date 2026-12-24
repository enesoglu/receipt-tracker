export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  showLabel?: boolean;
  className?: string;
  inButton?: boolean;
}

const sizeClasses: Record<NonNullable<SpinnerProps['size']>, string> = {
  sm: 'size-2',
  md: 'size-3',
  lg: 'size-4',
};

/** Static loading indicator (motion-free per UI policy). */
export function Spinner({
  size = 'md',
  label = 'Loading',
  showLabel = false,
  className = '',
  inButton = false,
}: SpinnerProps) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        className={`shrink-0 rounded-full ${sizeClasses[size]} ${inButton ? 'motion-wait bg-current' : 'bg-accent-text'}`}
      />
      <span
        className={showLabel ? 'text-small font-medium text-muted' : 'sr-only'}
      >
        {label}
      </span>
    </span>
  );
}
