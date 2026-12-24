import { useState } from 'react';
import { useLogout, useMe } from '../../api/auth';
import { getErrorMessage } from '../../api/errors';
import {
  useSuggestionsStatus,
  type SuggestionsStatus,
} from '../../api/suggestions';
import {
  useSettings,
  useUpdateSettings,
  useUsage,
  type Usage,
} from '../../api/settings';
import {
  useDisconnectStorage,
  useStorageStatus,
  type StorageStatus,
} from '../../api/storage';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DateText } from '../../components/ui/DateText';
import { Dialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Progress } from '../../components/ui/Progress';
import { Spinner } from '../../components/ui/Spinner';
import { AppearanceSettings } from './AppearanceSettings';
import { LineSuggestionsSettingsForm } from './LineSuggestionsSettingsForm';
import { SettingsDefaultsForm } from './SettingsDefaultsForm';
import { SettingsRow } from './SettingsRow';

function formatReasonCode(code: string): string {
  return code.replaceAll('_', ' ');
}

function getDriveBadge(drive: StorageStatus['drive']): {
  label: string;
  variant: BadgeVariant;
} {
  switch (drive) {
    case 'ok':
      return { label: 'Connected', variant: 'success' };
    case 'not_connected':
      return { label: 'Not connected', variant: 'warning' };
    case 'reconnect_needed':
      return { label: 'Reconnect needed', variant: 'danger' };
    case 'not_required':
      return { label: 'Not required', variant: 'neutral' };
  }
}

function getBackupDestinationLabel(
  destination: StorageStatus['backup']['destination'],
): string {
  switch (destination) {
    case 'drive':
      return 'Google Drive';
    case 'local':
      return 'Local disk';
    case 'none':
      return 'Disabled';
  }
}

function getProviderLabel(provider: Usage['provider']): string {
  return provider === 'azure'
    ? 'Azure Document Intelligence'
    : 'Fake extractor';
}

function getSuggestionsBadge(
  enabled: boolean,
  status: SuggestionsStatus | undefined,
): { label: string; variant: BadgeVariant } | null {
  if (!enabled) return { label: 'Off', variant: 'neutral' };
  if (!status) return null;
  if (!status.available) return { label: 'Off', variant: 'neutral' };
  if (status.offline) return { label: 'LLM offline', variant: 'danger' };
  return { label: 'Online', variant: 'success' };
}

/** Account preferences, OCR extraction quota, Google Drive storage status, and sign out. */
export function SettingsPage() {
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

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  async function handleConfirmDisconnect() {
    setDisconnectError(null);
    try {
      await disconnectStorage.mutateAsync();
      setDisconnectDialogOpen(false);
      setStatusMessage('Google Drive disconnected.');
    } catch (error) {
      setDisconnectError(getErrorMessage(error));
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
    ? new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }).format(nextPeriod)
    : null;

  return (
    <div className="flex flex-col gap-10 lg:gap-11 lg:pt-4">
      <PageHeader display title="Settings" />

      {statusMessage ? (
        <div role="status" className="text-small font-medium text-ink">
          {statusMessage}
        </div>
      ) : null}

      <div className="divide-y divide-line border-y border-line">
        <AppearanceSettings />

        <SettingsRow
          title="New receipts"
          description="Used when the photo does not say it"
        >
          {settingsQuery.isPending ? (
            <div className="flex items-center justify-center py-6">
              <Spinner showLabel label="Loading settings…" />
            </div>
          ) : settingsQuery.isError ? (
            <ErrorState
              title="Could not load settings"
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
              onSaved={(message) => {
                setStatusMessage(message);
              }}
            />
          )}
        </SettingsRow>

        <SettingsRow
          title="Suggestions"
          description="Proposes names and categories for unknown items"
        >
          {settingsQuery.isPending ? (
            <Spinner showLabel label="Loading line suggestions…" />
          ) : settingsQuery.isError ? (
            <ErrorState
              title="Could not load line suggestions"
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
                onSaved={setStatusMessage}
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
          title="Reading allowance"
          description={resetDate ? `Starts again on ${resetDate}` : undefined}
        >
          {usageQuery.isPending ? (
            <div className="flex items-center justify-center py-6">
              <Spinner showLabel label="Loading usage…" />
            </div>
          ) : usageQuery.isError ? (
            <ErrorState
              title="Could not load usage"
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
                  className="rounded-card border border-warning/40 bg-warning-soft px-4 py-3 text-small text-ink"
                >
                  Monthly page quota is exhausted. Newly uploaded receipts stay
                  queued until next month.
                </div>
              ) : null}

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-small">
                  <span className="font-medium text-ink">
                    {usageQuery.data.pagesUsed} of {usageQuery.data.pagesLimit}{' '}
                    pages used
                  </span>
                </div>
                <Progress
                  label="Monthly extraction usage"
                  value={Math.min(
                    usageQuery.data.pagesUsed,
                    usageQuery.data.pagesLimit,
                  )}
                  max={usageQuery.data.pagesLimit}
                  className={usageBarClass}
                />
              </div>

              <details className="text-small text-quiet">
                <summary className="flex min-h-11 cursor-pointer items-center">
                  Allowance details
                </summary>
                <p>
                  {Math.max(
                    0,
                    usageQuery.data.pagesLimit - usageQuery.data.pagesUsed,
                  )}{' '}
                  pages remaining
                </p>
                <dl className="mt-2 grid grid-cols-1 gap-4 text-small sm:grid-cols-2">
                  <div>
                    <dt className="text-caption text-muted">Current period</dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      <DateText value={usageQuery.data.period} format="month" />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption text-muted">
                      Extraction provider
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {getProviderLabel(usageQuery.data.provider)}
                    </dd>
                  </div>
                </dl>
              </details>
            </div>
          )}
        </SettingsRow>

        <SettingsRow
          title="Backup"
          description={
            storageQuery.data?.backup.destination === 'drive'
              ? 'Photos and data go to your Google Drive'
              : 'Receipt image storage and scheduled backups'
          }
        >
          {storageQuery.isPending ? (
            <div className="flex items-center justify-center py-6">
              <Spinner showLabel label="Loading storage status…" />
            </div>
          ) : storageQuery.isError ? (
            <ErrorState
              title="Could not load storage status"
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
                    Google Drive reconnect needed
                  </p>
                  <p className="text-ink">
                    The stored Google Drive authorization no longer works.
                    Images and backups cannot sync until an administrator
                    connects Google Drive again.
                  </p>
                  {storageQuery.data.lastError ? (
                    <p className="text-caption text-danger">
                      Reason: {formatReasonCode(storageQuery.data.lastError)}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {storageQuery.data.drive === 'not_connected' ? (
                <div className="flex flex-col gap-1 text-small">
                  <p className="font-semibold text-warning">
                    Google Drive is not connected
                  </p>
                  <p className="text-ink">
                    Connect Google Drive to enable cloud image storage and
                    remote backups.
                  </p>
                </div>
              ) : null}

              {storageQuery.data.drive === 'not_required' ? (
                <p className="text-small text-muted">
                  Neither receipt images nor database backups currently require
                  Google Drive authorization.
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p>
                  {storageQuery.data.backup.lastSuccessAt ? (
                    <>
                      Backed up{' '}
                      <DateText
                        value={storageQuery.data.backup.lastSuccessAt}
                        format="datetime"
                        locale="en-GB"
                      />
                    </>
                  ) : (
                    'No backup yet'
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
                    Disconnect
                  </Button>
                ) : null}
              </div>
              <details className="text-small text-quiet">
                <summary className="flex min-h-11 cursor-pointer items-center">
                  Storage details
                </summary>
                <dl className="grid grid-cols-1 gap-4 text-small sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt className="text-caption text-muted">Image storage</dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {storageQuery.data.backend === 'drive'
                        ? 'Google Drive'
                        : 'Local storage'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption text-muted">
                      Google Drive status
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {getDriveBadge(storageQuery.data.drive).label}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption text-muted">
                      Backup destination
                    </dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {getBackupDestinationLabel(
                        storageQuery.data.backup.destination,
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
                    Connect Google Drive
                  </a>
                ) : null}
              </details>

              {storageQuery.data.backup.lastError ? (
                <p className="text-small text-danger">
                  Last backup error:{' '}
                  {formatReasonCode(storageQuery.data.backup.lastError)}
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
                      ? 'Reconnect Google Drive'
                      : 'Connect Google Drive'}
                  </a>
                ) : null
              ) : (
                <p className="border-t border-border pt-4 text-small text-muted">
                  Managed by an administrator. Only an administrator can connect
                  or disconnect Google Drive.
                </p>
              )}
            </div>
          )}
        </SettingsRow>

        <SettingsRow title="Account" description={meQuery.data?.email}>
          {meQuery.isPending ? (
            <div className="flex items-center justify-center py-4">
              <Spinner showLabel label="Loading account…" />
            </div>
          ) : meQuery.isError ? (
            <ErrorState
              title="Could not load account"
              message={getErrorMessage(meQuery.error)}
            />
          ) : meQuery.data ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <details className="min-w-0">
                <summary className="flex min-h-11 cursor-pointer items-center text-small text-quiet">
                  Account details
                </summary>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-body font-semibold text-ink">
                    {meQuery.data.name}
                  </p>
                  <Badge variant={meQuery.data.isAdmin ? 'accent' : 'neutral'}>
                    {meQuery.data.isAdmin ? 'Administrator' : 'Member'}
                  </Badge>
                </div>
              </details>
              <Button
                variant="secondary"
                loading={logout.isPending}
                onClick={() => {
                  logout.mutate();
                }}
              >
                Sign out
              </Button>
            </div>
          ) : null}

          {logout.isError ? (
            <div className="mt-4">
              <ErrorState
                title="Could not sign out"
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
        title="Disconnect Google Drive?"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={disconnectStorage.isPending}
              onClick={() => {
                setDisconnectDialogOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={disconnectStorage.isPending}
              onClick={() => {
                void handleConfirmDisconnect();
              }}
            >
              Confirm disconnect
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-small">
          {disconnectError ? (
            <ErrorState
              title="Could not disconnect Google Drive"
              message={disconnectError}
            />
          ) : null}

          <p className="text-ink">
            Disconnecting removes the stored Google Drive token from this
            application. Files and backups already stored in Google Drive remain
            in place.
          </p>
        </div>
      </Dialog>
    </div>
  );
}
