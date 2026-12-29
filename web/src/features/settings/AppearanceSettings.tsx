import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsChoice } from './SettingsChoice';

const themes = ['system', 'light', 'dark'] as const;

function getTheme() {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function observeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => observer.disconnect();
}

/** Reads the same theme choice that controls the page and is changed by the header dot. */
export function AppearanceSettings() {
  const { t } = useTranslation();
  const theme = useSyncExternalStore(observeTheme, getTheme);

  return (
    <SettingsChoice
      title={t('settings.theme')}
      description={t('settings.thisDevice')}
      name="appearance-theme"
      options={themes.map((value) => ({
        value,
        label: t(`settings.themes.${value}`),
      }))}
      value={theme}
      onChange={(value) => {
        document.documentElement.dataset.theme = value;
        try {
          localStorage.setItem('receipt-tracker-theme', value);
        } catch {
          // The document choice remains active without storage.
        }
      }}
    />
  );
}
