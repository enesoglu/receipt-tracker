/**
 * Every language the interface offers. `label` is the language's own name,
 * `numbers` and `dates` are the Intl locales its values are written in.
 */
export const languages = {
  en: { label: 'English', numbers: 'en-US', dates: 'en-GB' },
  tr: { label: 'Türkçe', numbers: 'tr-TR', dates: 'tr-TR' },
} as const satisfies Record<
  string,
  { label: string; numbers: string; dates: string }
>;

export type Language = keyof typeof languages;

export const DEFAULT_LANGUAGE: Language = 'en';

/** Tells whether a stored or reported value names an offered language. */
export function isLanguage(
  value: string | null | undefined,
): value is Language {
  return value != null && Object.hasOwn(languages, value);
}
