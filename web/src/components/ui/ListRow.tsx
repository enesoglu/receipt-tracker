import type { ReactNode } from 'react';
import { Link } from 'react-router';

export interface ListRowProps {
  to: string;
  title: string;
  detail?: ReactNode;
  thumbnail?: ReactNode;
  status?: ReactNode;
  value?: ReactNode;
}

/** A single link for a list record, with its status and value visible on a phone. */
export function ListRow({
  to,
  title,
  detail,
  thumbnail,
  status,
  value,
}: ListRowProps) {
  return (
    <Link
      to={to}
      className="flex min-h-17 items-center gap-3 border-b border-line py-2 sm:min-h-21 sm:gap-6"
    >
      {thumbnail ? <span className="shrink-0">{thumbnail}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-x-4 sm:flex-row sm:items-center">
        <span className="min-w-0 flex-1">
          <strong className="block wrap-break-word font-bold sm:text-heading">
            {title}
          </strong>
          {detail != null ? (
            <>
              {' '}
              <span className="block text-small text-quiet">{detail}</span>
            </>
          ) : null}
        </span>
        {status != null ? (
          <>
            {' '}
            <span className="text-small sm:w-1/2 sm:text-body">{status}</span>
          </>
        ) : null}
      </span>
      {value != null ? (
        <>
          {' '}
          <span className="shrink-0 text-right font-bold sm:text-heading">
            {value}
          </span>
        </>
      ) : null}
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        className="hidden size-4 text-quiet sm:block"
        aria-hidden="true"
      >
        <path d="m6 2 6 6-6 6" />
      </svg>
    </Link>
  );
}
