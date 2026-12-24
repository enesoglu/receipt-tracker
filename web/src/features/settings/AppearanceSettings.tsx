import { useSyncExternalStore } from 'react';
import { SettingsRow } from './SettingsRow';

const options = [
  { value: 'system', label: 'Device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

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
  const theme = useSyncExternalStore(observeTheme, getTheme);

  return (
    <SettingsRow title="Theme" description="Changes only this device">
      <fieldset className="flex flex-wrap items-center gap-x-5">
        <legend className="sr-only">Theme</legend>
        {options.map(({ value, label }) => (
          <label
            key={value}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control text-nav font-medium text-quiet has-checked:font-bold has-checked:text-ink focus-within:outline-3 focus-within:outline-offset-2"
          >
            <input
              className="peer sr-only"
              type="radio"
              name="appearance-theme"
              value={value}
              checked={theme === value}
              onChange={() => {
                document.documentElement.dataset.theme = value;
                try {
                  localStorage.setItem('receipt-tracker-theme', value);
                } catch {
                  // The document choice remains active without storage.
                }
              }}
            />
            <span
              aria-hidden="true"
              className="hidden size-2 rounded-full bg-accent-text peer-checked:inline-block"
            />
            {label}
          </label>
        ))}
      </fieldset>
    </SettingsRow>
  );
}
