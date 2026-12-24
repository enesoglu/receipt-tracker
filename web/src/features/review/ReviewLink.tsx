import type { ReactNode } from 'react';
import { Link } from 'react-router';

interface ReviewLinkProps {
  to: string;
  children: ReactNode;
}

/** An outlined link that stands beside the filled answer of a question. */
export function ReviewLink({ to, children }: ReviewLinkProps) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-15 items-center justify-center rounded-control border-2 border-ink px-6 text-center font-semibold"
    >
      {children}
    </Link>
  );
}
