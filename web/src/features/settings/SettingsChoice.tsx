import { SettingsRow } from './SettingsRow';

interface SettingsChoiceProps<Value extends string> {
  title: string;
  description: string;
  /** Groups the radio buttons, so it is unique on the page. */
  name: string;
  options: readonly { value: Value; label: string; lang?: string }[];
  value: Value;
  onChange: (value: Value) => void;
}

/** A settings row with a few options, of which one is always chosen. */
export function SettingsChoice<Value extends string>({
  title,
  description,
  name,
  options,
  value: chosen,
  onChange,
}: SettingsChoiceProps<Value>) {
  return (
    <SettingsRow title={title} description={description}>
      <fieldset className="flex flex-wrap items-center gap-x-5">
        <legend className="sr-only">{title}</legend>
        {options.map(({ value, label, lang }) => (
          <label
            key={value}
            lang={lang}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control text-nav font-medium text-quiet has-checked:font-bold has-checked:text-ink focus-within:outline-3 focus-within:outline-offset-2"
          >
            <input
              className="peer sr-only"
              type="radio"
              name={name}
              value={value}
              checked={chosen === value}
              onChange={() => onChange(value)}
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
