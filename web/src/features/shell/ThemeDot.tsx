import { useTranslation } from 'react-i18next';
import { changeThemeFromDot } from '../../styles/theme-motion';

/** The header theme toggle remembers an explicit choice on this device. */
export function ThemeDot() {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      aria-label={t('shell.toggleTheme')}
      title={t('shell.toggleTheme')}
      className="grid size-11 shrink-0 place-items-center cursor-pointer"
      onClick={(event) => {
        const root = document.documentElement;
        const dark =
          root.dataset.theme === 'dark' ||
          (root.dataset.theme !== 'light' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches);
        const choice = dark ? 'light' : 'dark';

        changeThemeFromDot(event.currentTarget, () => {
          root.dataset.theme = choice;
          try {
            localStorage.setItem('receipt-tracker-theme', choice);
          } catch {
            // The new theme still applies when storage is unavailable.
          }
        });
      }}
    >
      <span className="size-4 rounded-full bg-ink" aria-hidden="true" />
    </button>
  );
}
