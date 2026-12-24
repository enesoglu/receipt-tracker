export interface MonthStepperProps {
  /** The selected calendar month in YYYY-MM format. */
  value: string;
  onChange: (month: string) => void;
  min?: string;
  max?: string;
}

const monthLabel = new Intl.DateTimeFormat('en', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Moves a calendar month at a time without applying a local time offset. */
export function MonthStepper({ value, onChange, min, max }: MonthStepperProps) {
  const date = new Date(`${value}-01T00:00:00Z`);

  function step(offset: number) {
    const target = new Date(date);
    target.setUTCMonth(target.getUTCMonth() + offset);
    onChange(target.toISOString().slice(0, 7));
  }

  return (
    <div
      role="group"
      aria-label="Month"
      className="inline-flex items-center text-quiet"
    >
      <button
        type="button"
        aria-label="Previous month"
        disabled={min !== undefined && value <= min}
        onClick={() => step(-1)}
        className="grid size-11 shrink-0 place-items-center disabled:opacity-50"
      >
        <svg
          viewBox="0 0 16 16"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          aria-hidden="true"
        >
          <path d="m10 2-6 6 6 6" />
        </svg>
      </button>
      <span aria-live="polite" className="font-medium">
        {monthLabel.format(date)}
      </span>
      <button
        type="button"
        aria-label="Next month"
        disabled={max !== undefined && value >= max}
        onClick={() => step(1)}
        className="grid size-11 shrink-0 place-items-center disabled:opacity-50"
      >
        <svg
          viewBox="0 0 16 16"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          aria-hidden="true"
        >
          <path d="m6 2 6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}
