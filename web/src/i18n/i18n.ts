import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  languages,
  type Language,
} from './languages';
import { en } from './locales/en';
import { tr } from './locales/tr';
import type { Translations } from './translations';

const STORAGE_KEY = 'receipt-tracker-language';

/** The texts of every offered language. English is complete by definition. */
export const translations: Record<Language, Translations> = { en, tr };

/** Returns the language saved in this browser, or English on a first visit. */
export function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isLanguage(saved) ? saved : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/** The one holder of the current language and its texts. */
export const i18n = createInstance();

i18n.on('languageChanged', (language) => {
  // Build tooling tests run without a page.
  if (typeof document === 'undefined') return;
  document.documentElement.lang = language;
  document.title = i18n.t('shell.documentTitle');
});

void i18n.use(initReactI18next).init({
  lng: savedLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: Object.keys(languages),
  resources: Object.fromEntries(
    Object.entries(translations).map(([language, translation]) => [
      language,
      { translation },
    ]),
  ),
  // The texts are bundled, so the first render already has them.
  initAsync: false,
  react: { useSuspense: false },
  // React escapes what it renders.
  interpolation: { escapeValue: false },
});

/** Returns the language the interface is shown in. */
export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;
}

/** Switches the interface language and remembers it in this browser. */
export function setLanguage(language: Language) {
  void i18n.changeLanguage(language);
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // The language still changes when storage is unavailable.
  }
}

/** The Intl locale that amounts, quantities and shares are written in. */
export function numberLocale(): string {
  return languages[currentLanguage()].numbers;
}

/** The Intl locale that dates are written in. */
export function dateLocale(): string {
  return languages[currentLanguage()].dates;
}
