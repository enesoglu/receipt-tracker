import { useId, useState } from 'react';
import { getErrorMessage } from '../../api/errors';
import { useSuggestionsStatus } from '../../api/suggestions';
import type { useUpdateSettings, Settings } from '../../api/settings';
import { Switch } from '../../components/ui/Switch';
import { ErrorState } from '../../components/ui/ErrorState';

interface LineSuggestionsSettingsFormProps {
  settings: Settings;
  updateSettings: ReturnType<typeof useUpdateSettings>;
  statusQuery: ReturnType<typeof useSuggestionsStatus>;
  onSaved: (message: string) => void;
}

/** The per-user switch for model suggestions, with the endpoint's state. */
export function LineSuggestionsSettingsForm({
  settings,
  updateSettings,
  statusQuery,
  onSaved,
}: LineSuggestionsSettingsFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const approvalNoteId = useId();

  async function handleToggle() {
    setSubmitError(null);
    try {
      const updated = await updateSettings.mutateAsync({
        ...settings,
        llmSuggestionsEnabled: !settings.llmSuggestionsEnabled,
      });
      onSaved(
        updated.llmSuggestionsEnabled
          ? 'Line suggestions turned on.'
          : 'Line suggestions turned off.',
      );
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    }
  }

  const status = statusQuery.data;
  const statusNote = !settings.llmSuggestionsEnabled ? (
    <p className="text-small text-muted">
      Nothing about your receipts is sent for suggestions.
    </p>
  ) : statusQuery.isError ? (
    <p className="text-small text-danger">
      Could not check whether suggestions are working.
    </p>
  ) : !status ? null : !status.available ? (
    <p className="text-small text-muted">
      Suggestions are not set up on this server yet, so nothing is sent. Your
      choice is kept and starts to count once they are.
    </p>
  ) : status.offline ? (
    <p className="text-small text-warning">
      The last try did not get an answer. Suggestions start again by themselves.
    </p>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      {submitError ? (
        <ErrorState title="Could not save settings" message={submitError} />
      ) : null}

      <Switch
        label="Suggest names and categories"
        aria-describedby={approvalNoteId}
        checked={settings.llmSuggestionsEnabled}
        disabled={updateSettings.isPending}
        onChange={() => {
          void handleToggle();
        }}
      />
      <p id={approvalNoteId} className="text-small text-quiet">
        Suggestions are applied only after you accept them.
      </p>

      {statusNote}
    </div>
  );
}
