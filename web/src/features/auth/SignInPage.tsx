import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

export interface SignInPageProps {
  accessClosed?: boolean;
}

/** Public sign-in screen with the Google entry point and closed-access feedback. */
export function SignInPage({ accessClosed }: SignInPageProps) {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const isClosed =
    accessClosed ??
    (searchParams.get('error') === 'access_closed' ||
      searchParams.get('access') === 'closed');

  return (
    <main className="mx-auto flex min-h-dvh max-w-content flex-col px-5 pb-5">
      <div className="flex flex-1 flex-col justify-center pt-8 pb-23.5">
        <span
          aria-hidden="true"
          className="receipt-mark ml-0.5 block h-30 w-22.5"
        />
        <h1 className="mt-7 text-brand font-extrabold tracking-headline">
          receipt
        </h1>
        <p className="mt-4 max-w-72 text-nav text-quiet">
          {t('shell.signIn.tagline')}
        </p>
        {isClosed ? (
          <div role="alert" className="mt-6 border-y border-line py-4">
            <p className="font-bold text-error">
              {t('shell.signIn.closedTitle')}
            </p>
            <p className="mt-1 text-quiet">
              {t('shell.signIn.closedDescription')}
            </p>
          </div>
        ) : null}
      </div>
      <a
        href="/auth/google/login"
        className="motion-press flex min-h-15 shrink-0 items-center justify-center rounded-control bg-accent px-4 text-nav font-bold text-on-accent focus-visible:outline-offset-0 focus-visible:outline-on-accent"
      >
        {t('shell.signIn.google')}
      </a>
    </main>
  );
}
