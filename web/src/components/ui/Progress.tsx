export interface ProgressProps {
  label: string;
  value?: number;
  max?: number;
}

/** Native progress keeps its value and label available to assistive technology. */
export function Progress({ label, value, max = 100 }: ProgressProps) {
  return (
    <progress
      className="brand-progress block h-2 w-full rounded-full"
      aria-label={label}
      max={max}
      value={value}
    />
  );
}
