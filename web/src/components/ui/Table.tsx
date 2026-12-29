import {
  Fragment,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  cell: (row: T) => ReactNode;
}

export interface TableProps<T> {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  caption?: string;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  getRowLabel?: (row: T) => string;
  renderRowDetails?: (row: T) => ReactElement | null;
  className?: string;
}

/** Accessible data table with horizontal overflow support and optional row activation. */
export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  emptyMessage,
  onRowClick,
  getRowLabel,
  renderRowDetails,
  className = '',
}: TableProps<T>) {
  const { t } = useTranslation();

  function handleRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, row: T) {
    if (!onRowClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick(row);
    }
  }

  return (
    <div
      className={`w-full overflow-x-auto border-y border-line ${className}`.trim()}
    >
      <table className="w-full border-collapse text-left text-small">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className="border-b border-line">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-4 py-3 font-semibold text-muted ${column.align === 'right' ? 'text-right' : 'text-left'}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-4 py-8 text-center text-muted"
              >
                {emptyMessage ?? t('ui.noItems')}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const interactive = Boolean(onRowClick);
              const details = renderRowDetails?.(row);
              return (
                <Fragment key={rowKey(row)}>
                  <tr
                    tabIndex={interactive ? 0 : undefined}
                    aria-label={
                      interactive && getRowLabel ? getRowLabel(row) : undefined
                    }
                    onClick={interactive ? () => onRowClick?.(row) : undefined}
                    onKeyDown={
                      interactive
                        ? (event) => handleRowKeyDown(event, row)
                        : undefined
                    }
                    className={
                      interactive
                        ? 'cursor-pointer hover:bg-surface-subtle focus-visible:bg-accent-soft'
                        : undefined
                    }
                  >
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={`px-4 py-3 text-ink ${column.align === 'right' ? 'text-right' : 'text-left'}`}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                  {details ? (
                    <tr>
                      <td colSpan={columns.length}>{details}</td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
