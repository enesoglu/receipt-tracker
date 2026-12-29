import { useTranslation } from 'react-i18next';
import { currentLanguage, setLanguage } from '../../i18n/i18n';
import { languages, type Language } from '../../i18n/languages';
import { SettingsChoice } from './SettingsChoice';

// Each language is named in itself, so its speakers find it from any other.
const options = (Object.keys(languages) as Language[]).map((language) => ({
  value: language,
  label: languages[language].label,
  lang: language,
}));

/** Chooses the interface language and remembers it in this browser. */
export function LanguageSettings() {
  const { t } = useTranslation();

  return (
    <SettingsChoice
      title={t('settings.language')}
      description={t('settings.thisDevice')}
      name="interface-language"
      options={options}
      value={currentLanguage()}
      onChange={setLanguage}
    />
  );
}
