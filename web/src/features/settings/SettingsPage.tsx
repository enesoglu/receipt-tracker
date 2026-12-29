import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLogout, useMe } from '../../api/auth';
import { getErrorMessage } from '../../api/errors';
import {
  useSuggestionsStatus,
  type SuggestionsStatus,
} from '../../api/suggestions';
import { useSettings, useUpdateSettings, useUsage } from '../../api/settings';
import { useDisconnectStorage, useStorageStatus } from '../../api/storage';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { Dialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Progress } from '../../components/ui/Progress';
import { Spinner } from '../../components/ui/Spinner';
import { dateLocale, i18n } from '../../i18n/i18n';
import { AppearanceSettings } from './AppearanceSettings';
import { LanguageSettings } from './LanguageSettings';
import { LineSuggestionsSettingsForm } from './LineSuggestionsSettingsForm';
import { SettingsDefaultsForm } from './SettingsDefaultsForm';
import { SettingsRow } from './SettingsRow';

function formatReasonCode(code: string): string {
  return code.replaceAll('_', ' ');
}

function getSuggestionsBadge(
  enabled: boolean,
  status: SuggestionsStatus | undefined,
): { label: string; variant: BadgeVariant } | null {
  if (!enabled)
    return { label: i18n.t('settings.suggestions.off'), variant: 'neutral' };
  if (!status) return null;
  if (!status.available)
    return {
      label: i18n.t('settings.suggestions.unavailable'),
      variant: 'neutral',
    };
  if (status.offline)
    return {
      label: i18n.t('settings.suggestions.unreachable'),
      variant: 'danger',
    };
  return { label: i18n.t('settings.suggestions.online'), variant: 'success' };
}

/** Account preferences, OCR extraction quota, Google Drive storage status, and sign out. */
export function SettingsPage() {
  const { t } = useTranslation();
  const meQuery = useMe();
  const settingsQuery = useSettings();
  const updateSettings = useUpdateSettings();
  const usageQuery = useUsage();
  const storageQuery = useStorageStatus();
  const disconnectStorage = useDisconnectStorage();
  const logout = useLogout();
  const suggestionsEnabled = settingsQuery.data?.llmSuggestionsEnabled ?? false;
  const suggestionsStatusQuery = useSuggestionsStatus(suggestionsEnabled);
  const suggestionsBadge = settingsQuery.data
    ? getSuggestionsBadge(
        settingsQuery.data.llmSuggestionsEnabled,
        suggestionsStatusQuery.data,
      )
    : null;

  // A key, so that the sentence follows a language switch on this page.
  const [notice, setNotice] = useState<
    | 'defaults.saved'
    | 'suggestions.turnedOn'
    | 'suggestions.turnedOff'
    | 'backup.disconnected'
    | null
  >(null);
  const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false);
  const [disconnectError, setDisconnectError] = useState<{
    error: unknown;
  } | null>(null);

  async function handleConfirmDisconnect() {
    setDisconnectError(null);
    try {
      await disconnectStorage.mutateAsync();
      setDisconnectDialogOpen(false);
      setNotice('backup.disconnected');
    } catch (error) {
      setDisconnectError({ error });
    }
  }

  const usagePercent = usageQuery.data
    ? Math.min(
        100,
        Math.round(
          (usageQuery.data.pagesUsed /
            Math.max(1, usageQuery.data.pagesLimit)) *
            100,
        ),
      )
    : 0;
  const usageBarClass =
    usagePercent >= 100
      ? 'text-danger'
      : usagePercent >= 80
        ? 'text-warning'
        : '';
  const nextPeriod = usageQuery.data
    ? new Date(`${usageQuery.data.period}-01T00:00:00Z`)
    : null;
  nextPeriod?.setUTCMonth(nextPeriod.getUTCMonth() + 1);
  const resetDate = nextPeriod
    ? new Intl.DateTimeFormat(dateLocale(), {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }).format(nextPeriod)
    : null;

  return (
    <div className="flex flex-col gap-10 lg:gap-11 lg:pt-4">
      <PageHeader display title={t('settings.title')} />

      {notice ? (
        <div role="status" className="text-small font-medium text-ink">
          {t(`settings.${notice}`)}
        </div>
      ) : null}

      <div className="divide-y divide-line border-y border-line">
        <LanguageSettings />
        <AppearanceSettings />

        <SettingsRow
          title={t('settings.defaults.title')}
          description={t('settings.defaults.description')}
        >
          {settingsQuery.isPending ? (
            <div className="flex items-center justify-center py-6">
              <Spinner showLabel label={t('settings.defaults.loading')} />
            </div>
          ) : settingsQuery.isError ? (
            <ErrorState
              title={t('settings.defaults.failed')}
              message={getErrorMessage(settingsQuery.error)}
              onRetry={() => {
                void settingsQuery.refetch();
              }}
            />
          ) : (
            <SettingsDefaultsForm
              key={`${settingsQuery.data.defaultCurrency}-${settingsQuery.data.defaultReceiptTitle}`}
              settings={settingsQuery.data}
              updateSettings={updateSettings}
              onSaved={() => setNotice('defaults.saved')}
            />
          )}
        </SettingsRow>

        <SettingsRow
          title={t('settings.suggestions.title')}
          description={t('settings.suggestions.description')}
        >
          {settingsQuery.isPending ? (
            <Spinner showLabel label={t('settings.suggestions.loading')} />
          ) : settingsQuery.isError ? (
            <ErrorState
              title={t('settings.suggestions.failed')}
              message={getErrorMessage(settingsQuery.error)}
              onRetry={() => {
                void settingsQuery.refetch();
              }}
            />
          ) : (
            <>
              <LineSuggestionsSettingsForm
                settings={settingsQuery.data}
                updateSettings={updateSettings}
                statusQuery={suggestionsStatusQuery}
                onSaved={(enabled) =>
                  setNotice(
                    enabled ? 'suggestions.turnedOn' : 'suggestions.turnedOff',
                  )
                }
              />
              {suggestionsBadge ? (
                <span
                  className={`text-small ${suggestionsBadge.variant === 'danger' ? 'text-error' : 'text-quiet'}`}
                >
                  {suggestionsBadge.label}
                </span>
              ) : null}
            </>
          )}
        </SettingsRow>

        <SettingsRow
          title={t('settings.usage.title')}
          description={
            resetDate
              ? t('settings.usage.resets', { date: resetDate })
              : undefined
          }
        >
          {usageQuery.isPending ? (
            <div className="flex items-center justify-center py-6">
              <Spinner showLabel label={t('settings.usage.loading')} />
            </div>
          ) : usageQuery.isError ? (
            <ErrorState
              title={t('settings.usage.failed')}
              message={getErrorMessage(usageQuery.error)}
              onRetry={() => {
                void usageQuery.refetch();
              }}
            />
          ) : (
            <div className="flex max-w-120 flex-col gap-3">
              {usageQuery.data.pagesUsed >= usageQuery.data.pagesLimit ? (
                <div
                  role="alert"
                  className="border-y border-line py-3 text-small text-ink"
                >
                  {t('settings.usage.exhausted')}
                </div>
              ) : null}

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-small">
                  <span className="font-medium text-ink">
                    {t('settings.usage.used', {
                      used: usageQuery.data.pagesUsed,
                      limit: usageQuery.data.pagesLimit,
                    })}
                  </span>
                </div>
                <Progress
                  label={t('settings.usage.progress')}
                  value={Math.min(
                    usageQuery.data.pagesUsed,
                    usageQuery.data.pagesLimit,
                  )}
                  max={usageQuery.data.pagesLimit}
                  className={usageBarClass}
                />
              </div>

              <details className="text-small text-quiet">
                <summary className="min-h-11 cursor-pointer py-3">
                  <span className="mr-2">{t('settings.usage.details')}</span>
                  <span>
                    {t('settings.usage.remaining', {
                      count: Math.max(
                        0,
                        usageQuery.data.pagesLimit - usageQuery.data.pagesUsed,
                      ),
                    })}
                  </span>
                </summary>
                <dl className="mt-2 grid grid-cols-1 gap-4 text-small sm:grid-cols-2">
                  <div>
                    <dt className="text-caption text-muted">
                      {t('settings.usage.period')}
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      <DateText value={usageQuery.data.period} format="month" />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption text-muted">
                      {t('settings.usage.provider')}
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {t(`settings.usage.${usageQuery.data.provider}`)}
                    </dd>
                  </div>
                </dl>
              </details>
            </div>
          )}
        </SettingsRow>

        <SettingsRow
          title={t('settings.backup.title')}
          description={
            storageQuery.data?.backup.destination === 'drive'
              ? t('settings.backup.toDrive')
              : t('settings.backup.description')
          }
        >
          {storageQuery.isPending ? (
            <div className="flex items-center justify-center py-6">
              <Spinner showLabel label={t('settings.backup.loading')} />
            </div>
          ) : storageQuery.isError ? (
            <ErrorState
              title={t('settings.backup.failed')}
              message={getErrorMessage(storageQuery.error)}
              onRetry={() => {
                void storageQuery.refetch();
              }}
            />
          ) : (
            <div className="flex flex-col gap-3">
              {storageQuery.data.drive === 'reconnect_needed' ? (
                <div role="alert" className="flex flex-col gap-1.5 text-small">
                  <p className="font-semibold text-danger">
                    {t('settings.backup.reconnectTitle')}
                  </p>
                  <p className="text-ink">
                    {t('settings.backup.reconnectDescription')}
                  </p>
                  {storageQuery.data.lastError ? (
                    <p className="text-caption text-danger">
                      {t('settings.backup.reason', {
                        reason: formatReasonCode(storageQuery.data.lastError),
                      })}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {storageQuery.data.drive === 'not_connected' ? (
                <div className="flex flex-col gap-1 text-small">
                  <p className="font-semibold text-warning">
                    {t('settings.backup.notConnectedTitle')}
                  </p>
                  <p className="text-ink">
                    {t('settings.backup.notConnectedDescription')}
                  </p>
                </div>
              ) : null}

              {storageQuery.data.drive === 'not_required' ? (
                <p className="text-small text-muted">
                  {t('settings.backup.notRequired')}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p>
                  {storageQuery.data.backup.lastSuccessAt ? (
                    <Trans
                      i18nKey="settings.backup.lastBackup"
                      components={{
                        date: (
                          <DateText
                            value={storageQuery.data.backup.lastSuccessAt}
                            format="datetime"
                          />
                        ),
                      }}
                    />
                  ) : (
                    t('settings.backup.none')
                  )}
                </p>
                {storageQuery.data.canManage &&
                (storageQuery.data.drive === 'ok' ||
                  storageQuery.data.drive === 'reconnect_needed') ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDisconnectError(null);
                      setDisconnectDialogOpen(true);
                    }}
                  >
                    {t('settings.backup.disconnect')}
                  </Button>
                ) : null}
              </div>
              <details className="text-small text-quiet">
                <summary className="min-h-11 cursor-pointer py-3">
                  <span className="mr-2">{t('settings.backup.details')}</span>
                  <span>
                    {storageQuery.data.backend === 'drive'
                      ? t('settings.backup.googleDrive')
                      : t('settings.backup.localStorage')}{' '}
                    ·{' '}
                    <span>
                      {t(`settings.backup.drive.${storageQuery.data.drive}`)}
                    </span>
                  </span>
                </summary>
                <dl>
                  <div>
                    <dt className="text-caption text-muted">
                      {t('settings.backup.destination')}
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {t(
                        `settings.backup.destinations.${storageQuery.data.backup.destination}`,
                      )}
                    </dd>
                  </div>
                </dl>
                {storageQuery.data.canManage &&
                storageQuery.data.drive === 'ok' ? (
                  <a
                    href="/api/v1/storage/drive/connect"
                    className="inline-flex min-h-11 items-center font-semibold underline"
                  >
                    {t('settings.backup.connect')}
                  </a>
                ) : null}
              </details>

              {storageQuery.data.backup.lastError ? (
                <p className="text-small text-danger">
                  {t('settings.backup.lastError', {
                    reason: formatReasonCode(
                      storageQuery.data.backup.lastError,
                    ),
                  })}
                </p>
              ) : null}

              {storageQuery.data.canManage ? (
                storageQuery.data.drive === 'not_connected' ||
                storageQuery.data.drive === 'reconnect_needed' ? (
                  <a
                    href="/api/v1/storage/drive/connect"
                    className="inline-flex min-h-13 items-center self-start rounded-control bg-accent px-6 font-bold text-on-accent"
                  >
                    {storageQuery.data.drive === 'reconnect_needed'
                      ? t('settings.backup.reconnect')
                      : t('settings.backup.connect')}
                  </a>
                ) : null
              ) : (
                <p className="border-t border-border pt-4 text-small text-muted">
                  {t('settings.backup.managed')}
                </p>
              )}
            </div>
          )}
        </SettingsRow>

        <SettingsRow
          title={t('settings.account.title')}
          description={meQuery.data?.email}
        >
          {meQuery.isPending ? (
            <div className="flex items-center justify-center py-4">
              <Spinner showLabel label={t('settings.account.loading')} />
            </div>
          ) : meQuery.isError ? (
            <ErrorState
              title={t('settings.account.failed')}
              message={getErrorMessage(meQuery.error)}
            />
          ) : meQuery.data ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <details className="min-w-0">
                <summary className="min-h-11 cursor-pointer py-3 text-small text-quiet">
                  <span className="mr-2">{t('settings.account.details')}</span>
                  <span className="font-semibold text-ink">
                    {meQuery.data.name}
                  </span>
                </summary>
                <Badge variant={meQuery.data.isAdmin ? 'accent' : 'neutral'}>
                  {meQuery.data.isAdmin
                    ? t('settings.account.administrator')
                    : t('settings.account.member')}
                </Badge>
              </details>
              <Button
                variant="secondary"
                loading={logout.isPending}
                onClick={() => {
                  logout.mutate();
                }}
              >
                {t('shell.signOut')}
              </Button>
            </div>
          ) : null}

          {logout.isError ? (
            <div className="mt-4">
              <ErrorState
                title={t('settings.account.signOutFailed')}
                message={getErrorMessage(logout.error)}
              />
            </div>
          ) : null}
        </SettingsRow>
      </div>

      <Dialog
        open={disconnectDialogOpen}
        onClose={() => {
          if (!disconnectStorage.isPending) {
            setDisconnectDialogOpen(false);
          }
        }}
        title={t('settings.backup.disconnectTitle')}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={disconnectStorage.isPending}
              onClick={() => {
                setDisconnectDialogOpen(false);
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={disconnectStorage.isPending}
              onClick={() => {
                void handleConfirmDisconnect();
              }}
            >
              {t('settings.backup.disconnectConfirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {disconnectError ? (
            <ErrorState
              title={t('settings.backup.disconnectFailed')}
              message={getErrorMessage(disconnectError.error)}
            />
          ) : null}

          <p className="text-ink">
            {t('settings.backup.disconnectDescription')}
          </p>
        </div>
      </Dialog>
    </div>
  );
}
