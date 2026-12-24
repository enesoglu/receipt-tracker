import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
  display?: boolean;
}

/** Top-of-page heading block with optional eyebrow, subtitle, and actions. */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className = '',
  display = false,
}: PageHeaderProps) {
  return (
    <header
      className={`flex flex-col gap-4 sm:flex-row sm:justify-between ${display ? 'sm:items-center' : 'border-b border-border pb-6 sm:items-end'} ${className}`.trim()}
    >
      <div className={`min-w-0 flex flex-col ${display ? 'gap-4' : 'gap-1.5'}`}>
        {eyebrow ? (
          <p className="text-small font-medium text-quiet">{eyebrow}</p>
        ) : null}
        <h1
          className={`break-words font-extrabold tracking-headline text-ink ${display ? 'text-menu sm:text-brand lg:text-page' : 'text-title'}`}
        >
          {title}
        </h1>
        {description ? (
          <p className="text-body text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
