import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  variant?: 'dialog' | 'confirmation' | 'sheet' | 'fullscreen';
}

const focusableSelector =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

function getFocusables(panel: HTMLElement) {
  return Array.from(
    panel.querySelectorAll<HTMLElement>(focusableSelector),
  ).filter((element) => {
    if (
      element.matches(':disabled') ||
      (element.tabIndex < 0 &&
        (!element.matches('summary') || element.hasAttribute('tabindex')))
    )
      return false;
    const { visibility } = getComputedStyle(element);
    if (visibility === 'hidden' || visibility === 'collapse') return false;
    for (
      let node: HTMLElement | null = element;
      node;
      node = node.parentElement
    ) {
      if (getComputedStyle(node).display === 'none' || node.inert) return false;
      const parent: HTMLElement | null = node.parentElement;
      if (
        parent?.matches('details:not([open])') &&
        parent.querySelector(':scope > summary') !== node
      )
        return false;
    }
    return true;
  });
}

/** Accessible modal dialog with focus restoration, Tab trapping, and Escape dismissal. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className = '',
  variant = 'dialog',
}: DialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const panel = panelRef.current;
    if (panel) {
      const focusables = getFocusables(panel);
      const first =
        focusables.find((item) => item.hasAttribute('data-dialog-focus')) ??
        (variant === 'confirmation' ? null : focusables[0]);
      (first ?? panel).focus();
    }

    return () => {
      previousFocusRef.current?.focus();
    };
  }, [open, variant]);

  if (!open) return null;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key !== 'Tab' || !panelRef.current) return;
    const focusables = getFocusables(panelRef.current);
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!focusables.some((item) => item === document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleBackdropClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  const sheet = variant === 'sheet';
  const confirmation = variant === 'confirmation';
  const fullscreen = variant === 'fullscreen';

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-scrim ${fullscreen ? '' : sheet ? 'items-end sm:items-center sm:p-5' : 'items-center p-5'}`}
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`max-h-full w-full overflow-y-auto bg-paper ${
          fullscreen
            ? 'px-5 py-6 lg:px-16 lg:py-10'
            : sheet
              ? 'max-w-dialog rounded-t-dialog p-5 sm:rounded-dialog sm:p-9'
              : `max-w-dialog rounded-dialog p-5 sm:p-9 ${confirmation ? 'sm:-mt-5 sm:pb-10' : ''}`
        } ${className}`.trim()}
      >
        {sheet ? (
          <div
            aria-hidden="true"
            className="mx-auto mb-6 h-1 w-10 rounded-full bg-line sm:hidden"
          />
        ) : null}
        <div
          className={`flex items-start justify-between gap-4 ${fullscreen ? 'mx-auto max-w-content' : ''}`}
        >
          <div className="min-w-0 space-y-4">
            <h2
              id={titleId}
              className={`${confirmation ? 'text-dialog-title' : 'text-title'} font-extrabold tracking-headline text-ink`}
            >
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="text-body text-quiet">
                {description}
              </p>
            ) : null}
          </div>
          {fullscreen ? (
            <Button variant="secondary" size="sm" onClick={onClose}>
              {t('ui.cancel')}
            </Button>
          ) : !confirmation && !sheet ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('ui.closeDialog')}
              onClick={onClose}
            >
              <svg
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
                className="h-4 w-4"
              >
                <path
                  d="M5 5l10 10M15 5L5 15"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </Button>
          ) : null}
        </div>
        {children ? <div className="mt-4">{children}</div> : null}
        {footer ? (
          <div
            className={`flex flex-wrap items-center gap-4 ${confirmation ? 'mt-18 *:min-w-30' : 'mt-6'}`}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
