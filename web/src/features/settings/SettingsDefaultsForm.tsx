import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatApiError, getErrorMessage } from '../../api/errors';
import type { useUpdateSettings, Settings } from '../../api/settings';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';

const MAX_DEFAULT_TITLE_LENGTH = 200;
const currencyCodes = Intl.supportedValuesOf('currency');

/** A rule this form checks itself, or the sentence the server sent. */
type FieldError = 'invalid' | { message: string };

interface SettingsDefaultsFormProps {
  settings: Settings;
  updateSettings: ReturnType<typeof useUpdateSettings>;
  onSaved: () => void;
}

export function SettingsDefaultsForm({
  settings,
  updateSettings,
  onSaved,
}: SettingsDefaultsFormProps) {
  const { t } = useTranslation();
  const currencyListId = useId();
  const [defaultCurrency, setDefaultCurrency] = useState(
    settings.defaultCurrency,
  );
  const [defaultReceiptTitle, setDefaultReceiptTitle] = useState(
    settings.defaultReceiptTitle,
  );
  const [currencyError, setCurrencyError] = useState<FieldError | null>(null);
  const [titleError, setTitleError] = useState<FieldError | null>(null);
  const [submitError, setSubmitError] = useState<{ error: unknown } | null>(
    null,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (updateSettings.isPending) return;
    setSubmitError(null);

    const normalizedCurrency = defaultCurrency.trim().toUpperCase();
    const trimmedTitle = defaultReceiptTitle.trim();

    let hasClientError = false;
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      setCurrencyError('invalid');
      hasClientError = true;
    } else {
      setCurrencyError(null);
    }

    if (
      trimmedTitle.length === 0 ||
      trimmedTitle.length > MAX_DEFAULT_TITLE_LENGTH
    ) {
      setTitleError('invalid');
      hasClientError = true;
    } else {
      setTitleError(null);
    }

    if (hasClientError) {
      return;
    }

    try {
      await updateSettings.mutateAsync({
        defaultCurrency: normalizedCurrency,
        defaultReceiptTitle: trimmedTitle,
        llmSuggestionsEnabled: settings.llmSuggestionsEnabled,
      });
      setDefaultCurrency(normalizedCurrency);
      setDefaultReceiptTitle(trimmedTitle);
      onSaved();
    } catch (error) {
      const formatted = formatApiError(error);
      if (formatted.fieldErrors.defaultCurrency) {
        setCurrencyError({ message: formatted.fieldErrors.defaultCurrency });
      }
      if (formatted.fieldErrors.defaultReceiptTitle) {
        setTitleError({ message: formatted.fieldErrors.defaultReceiptTitle });
      }
      setSubmitError({ error });
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      {submitError ? (
        <ErrorState
          title={t('settings.saveFailed')}
          message={getErrorMessage(submitError.error)}
        />
      ) : null}

      <div className="grid max-w-120 grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <Input
            label={t('settings.defaults.currency')}
            maxLength={3}
            list={currencyListId}
            value={defaultCurrency}
            error={
              currencyError === 'invalid'
                ? t('settings.defaults.currencyInvalid')
                : currencyError?.message
            }
            onChange={(event) => {
              setDefaultCurrency(event.target.value);
              setCurrencyError(null);
              setSubmitError(null);
            }}
          />
          <datalist id={currencyListId}>
            {currencyCodes.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>
        </div>
        <div className="sm:col-span-2">
          <Input
            label={t('settings.defaults.note')}
            maxLength={MAX_DEFAULT_TITLE_LENGTH}
            value={defaultReceiptTitle}
            error={
              titleError === 'invalid'
                ? t('settings.defaults.noteInvalid')
                : titleError?.message
            }
            onChange={(event) => {
              setDefaultReceiptTitle(event.target.value);
              setTitleError(null);
              setSubmitError(null);
            }}
          />
        </div>
      </div>

      {defaultCurrency !== settings.defaultCurrency ||
      defaultReceiptTitle !== settings.defaultReceiptTitle ? (
        <div className="flex">
          <Button type="submit" loading={updateSettings.isPending}>
            {t('settings.defaults.submit')}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
