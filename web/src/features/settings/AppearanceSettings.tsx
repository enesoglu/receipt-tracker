import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Select } from '../../components/ui/Select';

const themeOptions = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Changes the appearance for this browser as soon as a theme is selected. */
export function AppearanceSettings() {
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme ?? 'system',
  );

  return (
    <Card title="Appearance">
      <div className="max-w-dialog">
        <Select
          label="Theme"
          value={theme}
          options={themeOptions}
          hint="System follows your device’s appearance."
          onChange={(event) => {
            const choice = event.currentTarget.value;
            document.documentElement.dataset.theme = choice;
            setTheme(choice);

            try {
              localStorage.setItem('receipt-tracker-theme', choice);
            } catch {
              // The selected theme still applies for the current page.
            }
          }}
        />
      </div>
    </Card>
  );
}
