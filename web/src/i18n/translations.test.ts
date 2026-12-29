import { describe, expect, it } from 'vitest';
import { translations } from './i18n';
import { DEFAULT_LANGUAGE, isLanguage, languages } from './languages';

const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatten(texts: object, prefix = ''): Map<string, string> {
  return new Map(
    Object.entries(texts).flatMap(([key, value]) =>
      typeof value === 'string'
        ? [[`${prefix}${key}`, value] as const]
        : [...flatten(value as object, `${prefix}${key}.`)],
    ),
  );
}

/** Lists the variables and tags a text needs, such as {{count}} and <link>. */
function placeholders(text: string | undefined) {
  return (text?.match(/\{\{\w+\}\}|<\/?\w+ ?\/?>/g) ?? []).sort();
}

const english = flatten(translations[DEFAULT_LANGUAGE]);
const others = Object.keys(languages)
  .filter(isLanguage)
  .filter((language) => language !== DEFAULT_LANGUAGE);

describe.each(others)('%s translations', (language) => {
  const texts = flatten(translations[language]);
  const categories = new Intl.PluralRules(language).resolvedOptions()
    .pluralCategories;

  // English plurals have "one" and "other"; another language needs every
  // form of its own.
  const expected = new Set(
    [...english.keys()].flatMap((key) =>
      PLURAL.test(key)
        ? categories.map((category) => key.replace(PLURAL, `_${category}`))
        : [key],
    ),
  );

  it('has every English key', () => {
    expect([...expected].filter((key) => !texts.get(key)?.trim())).toEqual([]);
  });

  it('has no key that English lacks', () => {
    expect([...texts.keys()].filter((key) => !expected.has(key))).toEqual([]);
  });

  it('keeps the variables and tags of the English text', () => {
    const changed = [...texts].filter(([key, text]) => {
      const source =
        english.get(key) ?? english.get(key.replace(PLURAL, '_other'));
      return placeholders(text).join() !== placeholders(source).join();
    });
    expect(changed).toEqual([]);
  });
});
