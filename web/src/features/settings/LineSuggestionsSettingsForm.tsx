import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getErrorMessage } from '../../api/errors';
import { useSuggestionsStatus } from '../../api/suggestions';
import type { useUpdateSettings, Settings } from '../../api/settings';
import { Switch } from '../../components/ui/Switch';
import { ErrorState } from '../../components/ui/ErrorState';

interface LineSuggestionsSettingsFormProps {
  settings: Settings;
  updateSettings: ReturnType<typeof useUpdateSettings>;
  statusQuery: ReturnType<typeof useSuggestionsStatus>;
  onSaved: (enabled: boolean) => void;
}

/** The per-user switch for model suggestions, with the endpoint's state. */
export function LineSuggestionsSettingsForm({
  settings,
  updateSettings,
  statusQuery,
  onSaved,
}: LineSuggestionsSettingsFormProps) {
  const { t } = useTranslation();
  const [submitError, setSubmitError] = useState<{ error: unknown } | null>(
    null,
  );
  const approvalNoteId = useId();

  async function handleToggle() {
    setSubmitError(null);
    try {
      const updated = await updateSettings.mutateAsync({
        ...settings,
        llmSuggestionsEnabled: !settings.llmSuggestionsEnabled,
      });
      onSaved(updated.llmSuggestionsEnabled);
    } catch (error) {
      setSubmitError({ error });
    }
  }

  const status = statusQuery.data;
  const statusNote = !settings.llmSuggestionsEnabled ? (
    <p className="text-small text-muted">
      {t('settings.suggestions.nothingSent')}
    </p>
  ) : statusQuery.isError ? (
    <p className="text-small text-danger">
      {t('settings.suggestions.checkFailed')}
    </p>
  ) : !status ? null : !status.available ? (
    <p className="text-small text-muted">
      {t('settings.suggestions.notSetUp')}
    </p>
  ) : status.offline ? (
    <p className="text-small text-warning">
      {t('settings.suggestions.noAnswer')}
    </p>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      {submitError ? (
        <ErrorState
          title={t('settings.saveFailed')}
          message={getErrorMessage(submitError.error)}
        />
      ) : null}

      <Switch
        label={t('settings.suggestions.switch')}
        aria-describedby={approvalNoteId}
        checked={settings.llmSuggestionsEnabled}
        disabled={updateSettings.isPending}
        onChange={() => {
          void handleToggle();
        }}
      />
      <p id={approvalNoteId} className="text-small text-quiet">
        {t('settings.suggestions.approval')}
      </p>

      {statusNote}
    </div>
  );
}
