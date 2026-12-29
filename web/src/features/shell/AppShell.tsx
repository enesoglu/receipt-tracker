import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useLogout, type User } from '../../api/auth';
import { useReceipts } from '../../api/receipts';
import { useReviewFlags } from '../../api/review';
import { Button } from '../../components/ui/Button';
import { currentMonthKey } from '../../components/ui/format';
import { useOutsidePress } from '../../components/ui/useOutsidePress';
import { primaryNavItems, secondaryNavItems } from './navigation';
import { ProcessingIndicator } from './ProcessingIndicator';
import { ThemeDot } from './ThemeDot';
import { useResumeUploads } from './use-resume-uploads';

export interface AppShellProps {
  user: User;
  children?: ReactNode;
}

/** Authenticated header, navigation, and page frame. */
export function AppShell({ user, children }: AppShellProps) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const menuButton = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLDetailsElement>(null);
  const reviewQuery = useReviewFlags({ limit: 1 });
  const month = currentMonthKey();
  const receipts = useReceipts(
    { month, limit: 100 },
    { enabled: menuOpen },
  ).data;
  const logout = useLogout();
  useResumeUploads(user.id);

  const openReviewCount = reviewQuery.data?.totalOpen ?? 0;
  const moreIsCurrent = secondaryNavItems.some(
    ({ to }) =>
      location.pathname === to || location.pathname.startsWith(`${to}/`),
  );

  function closeMobileMenu() {
    setMenuOpen(false);
    menuButton.current?.focus();
  }

  function closeMore() {
    if (more.current) more.current.open = false;
  }

  useOutsidePress((pressed) => {
    if (!more.current?.contains(pressed)) closeMore();
  });

  const account = (
    <div className="flex flex-col gap-5 border-t border-line pt-5">
      <div className="min-w-0">
        <p className="break-words text-small font-semibold text-ink">
          {user.name}
        </p>
        <p className="truncate text-small text-quiet">{user.email}</p>
      </div>
      <Button
        variant="secondary"
        className="h-15"
        loading={logout.isPending}
        onClick={() => logout.mutate()}
      >
        {t('shell.signOut')}
      </Button>
    </div>
  );

  return (
    <div className="mx-auto min-h-dvh max-w-shell bg-paper px-5 lg:px-16">
      <header
        className="flex h-20 items-center pt-0.5 lg:h-28"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) closeMobileMenu();
        }}
      >
        <Link
          to="/receipts"
          aria-label={t('shell.nav.home')}
          onClick={() => setMenuOpen(false)}
          className="flex h-11 shrink-0 items-center"
        >
          <span aria-hidden="true" className="receipt-mark block h-8.5 w-7" />
        </Link>
        <button
          ref={menuButton}
          type="button"
          className="ml-3 grid size-12 place-items-center lg:hidden"
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          aria-label={menuOpen ? t('shell.nav.close') : t('shell.nav.menu')}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d={menuOpen ? 'm5 5 14 14M19 5 5 19' : 'M3 7h18M3 17h18'} />
          </svg>
        </button>
        {!menuOpen && openReviewCount > 0 ? (
          <Link
            to="/review"
            className="flex min-h-11 items-center text-small text-quiet hover:underline lg:hidden"
          >
            {t('shell.toReview', { count: openReviewCount })}
          </Link>
        ) : null}
        <nav
          aria-label={t('shell.nav.primary')}
          className="ml-9 hidden items-center gap-10 text-nav lg:flex"
        >
          {primaryNavItems.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              onClick={closeMore}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-2 ${isActive ? 'font-bold text-ink before:size-2.25 before:rounded-full before:bg-accent-text' : 'font-medium text-quiet hover:text-ink'}`
              }
            >
              <span>
                {t(label)}
                {to === '/review' && openReviewCount > 0
                  ? ` ${openReviewCount}`
                  : ''}
              </span>
            </NavLink>
          ))}
          <details
            ref={more}
            className="relative"
            onBlur={(event) => {
              if (
                event.relatedTarget &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                closeMore();
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !more.current?.open) return;
              closeMore();
              more.current.querySelector('summary')?.focus();
            }}
          >
            <summary
              className={`flex min-h-11 list-none items-center gap-2 cursor-pointer ${moreIsCurrent ? 'font-bold text-ink before:size-2.25 before:rounded-full before:bg-accent-text' : 'font-medium text-quiet hover:text-ink'}`}
            >
              {t('shell.nav.more')}
              <svg
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
                className="size-3"
              >
                <path d="m2 4 4 4 4-4" />
              </svg>
            </summary>
            <div className="absolute top-full left-0 z-20 w-60 rounded-control border border-line bg-paper p-4 text-body">
              {secondaryNavItems.map(({ to, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={closeMore}
                  className="flex min-h-11 items-center hover:underline aria-current:font-bold"
                >
                  {t(label)}
                </NavLink>
              ))}
              <NavLink
                to="/upload"
                onClick={closeMore}
                className="flex min-h-11 items-center hover:underline"
              >
                {t('shell.nav.upload')}
              </NavLink>
              {account}
            </div>
          </details>
        </nav>
        <div className="ml-auto flex items-center gap-3.5">
          <ThemeDot />
          <a
            href="https://enesoglu.com"
            className="flex min-h-11 items-center text-heading font-extrabold tracking-headline"
          >
            enesoglu
          </a>
        </div>
      </header>

      {menuOpen ? (
        <div
          id="mobile-navigation"
          className="flex min-h-mobile-menu flex-col justify-between gap-8 pt-2.5 pb-5 lg:hidden"
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeMobileMenu();
          }}
        >
          <nav aria-label={t('shell.nav.mobile')} className="flex flex-col">
            {[
              ...primaryNavItems,
              { to: '/upload', label: 'shell.nav.upload' } as const,
              ...secondaryNavItems,
            ].map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                onClick={closeMobileMenu}
                className="flex min-h-19 items-center justify-between gap-2"
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex items-center gap-4 text-menu font-extrabold tracking-headline ${isActive ? 'after:size-3.5 after:translate-y-2 after:rounded-full after:bg-accent-text' : ''}`}
                    >
                      {t(label)}
                    </span>
                    {to === '/review' && openReviewCount > 0 ? (
                      <span className="text-small text-quiet">
                        {t('shell.waiting', { count: openReviewCount })}
                      </span>
                    ) : null}
                    {to === '/receipts' && receipts ? (
                      <span className="text-small text-quiet">
                        {t('shell.thisMonth', {
                          amount: `${receipts.items.length}${receipts.nextCursor ? '+' : ''}`,
                        })}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          {account}
        </div>
      ) : null}

      <main className={menuOpen ? 'hidden lg:block' : undefined}>
        <ProcessingIndicator />
        {children ?? <Outlet />}
      </main>
    </div>
  );
}
