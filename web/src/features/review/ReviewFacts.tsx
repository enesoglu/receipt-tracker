import type { ReactNode } from 'react';

interface ReviewFactsProps {
  facts: Array<{ label: string; value: ReactNode }>;
}

/** The facts a question is about, as rows between lines. */
export function ReviewFacts({ facts }: ReviewFactsProps) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {facts.map(({ label, value }) => (
        <div
          key={label}
          className="flex min-h-13 items-center justify-between gap-4 py-3"
        >
          <dt className="text-quiet">{label}</dt>
          <dd className="min-w-0 text-right font-semibold wrap-anywhere">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
