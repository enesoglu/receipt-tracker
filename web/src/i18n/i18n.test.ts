import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  currentLanguage,
  dateLocale,
  i18n,
  numberLocale,
  savedLanguage,
  setLanguage,
} from './i18n';

describe('language', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    i18n.removeResourceBundle('en', 'fallback-test');
  });

  it('is English on a first visit, whatever the browser prefers', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('tr-TR');

    expect(savedLanguage()).toBe('en');
    expect(currentLanguage()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Receipt tracker');
  });

  it('changes texts, locales and the page language, and is remembered', () => {
    setLanguage('tr');

    expect(i18n.t('ui.cancel')).toBe('Vazgeç');
    expect(numberLocale()).toBe('tr-TR');
    expect(dateLocale()).toBe('tr-TR');
    expect(document.documentElement.lang).toBe('tr');
    expect(document.title).toBe('Fiş takibi');
    expect(savedLanguage()).toBe('tr');
  });

  it('ignores a saved language that is not offered', () => {
    for (const value of ['xx', '', 'toString']) {
      localStorage.setItem('receipt-tracker-language', value);
      expect(savedLanguage()).toBe('en');
    }
  });

  it('still works when the browser refuses storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });

    expect(savedLanguage()).toBe('en');
    setLanguage('tr');
    expect(currentLanguage()).toBe('tr');
  });

  it('falls back to English for a missing key', () => {
    i18n.addResourceBundle('en', 'fallback-test', { only: 'English only' });
    setLanguage('tr');

    expect(
      i18n.getFixedT(null, 'fallback-test' as never)('only' as never),
    ).toBe('English only');
  });
});

describe('translated UI copy', () => {
  it.each([
    ['basisKg', 'kilogram'],
    ['basisLitre', 'litre'],
  ] as const)(
    'explains unusable sizes in the Turkish %s chart copy',
    (key, unit) => {
      expect(i18n.getFixedT('tr')(`products.prices.${key}`)).toBe(
        `Grafik ${unit} fiyatlarını karşılaştırır. Uygun boyut bilgisi olmayan alışverişler gösterilmez.`,
      );
    },
  );

  it.each([
    ['en', 'Used to group spending. A product can have at most one category.'],
    ['tr', 'Harcamaları gruplar. Bir ürünün en fazla bir kategorisi olabilir.'],
  ])('explains the category limit in %s', (language, description) => {
    expect(i18n.getFixedT(language)('categories.description')).toBe(
      description,
    );
  });
});
