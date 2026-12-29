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
  });

  it('changes texts, locales and the page language, and is remembered', () => {
    setLanguage('tr');

    expect(i18n.t('ui.cancel')).toBe('Vazgeç');
    expect(numberLocale()).toBe('tr-TR');
    expect(dateLocale()).toBe('tr-TR');
    expect(document.documentElement.lang).toBe('tr');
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
