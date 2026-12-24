import type { ReactNode } from 'react';

/** A labelled settings row that stacks its controls on narrow screens. */
export function SettingsRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid min-h-26 items-center gap-x-6 gap-y-2 py-5 md:grid-cols-7">
      <div className="min-w-0 md:col-span-3">
        <h2 className="text-nav font-bold">{title}</h2>
        {description ? (
          <p className="break-words text-small text-quiet">{description}</p>
        ) : null}
      </div>
      <div className="min-w-0 md:col-span-4">{children}</div>
    </section>
  );
}
