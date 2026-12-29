import { describe, expect, it } from 'vitest';
import {
  ambiguousAmountMessage,
  decimalMessage,
  normaliseDecimal,
  positiveQuantityMessage,
  validateDecimal,
} from './decimal';
import { formatQuantity, localDecimal } from './format';
import { setLanguage } from '../../i18n/i18n';

describe('normaliseDecimal', () => {
  it('trims, turns the decimal comma into a dot and blanks empty input', () => {
    expect(normaliseDecimal(' 351,9 ')).toBe('351.9');
    expect(normaliseDecimal('.5')).toBe('.5');
    expect(normaliseDecimal('5,')).toBe('5.');
    expect(normaliseDecimal('   ')).toBe('');
    expect(normaliseDecimal('')).toBe('');
  });

  it('reads thousands separators where only one reading is possible', () => {
    for (const [value, expected] of [
      ['1.125,50', '1125.50'],
      ['1,407.25', '1407.25'],
      ['12.345.678,9', '12345678.9'],
      ['12,345,678.9', '12345678.9'],
      ['1.234.567', '1234567'],
      ['1,234,567', '1234567'],
      ['-1.125,50', '-1125.50'],
      ['1.125,', '1125.'],
    ]) {
      expect(normaliseDecimal(value)).toBe(expected);
      expect(validateDecimal(value, 'money')).toBeNull();
    }
  });
});

describe('validateDecimal', () => {
  it('accepts every flexible money form without a message', () => {
    for (const value of [
      '351.9',
      '351,9',
      ' 351.9 ',
      '351',
      '351.90',
      '.5',
      ',5',
      '5.',
      '5,',
      '351,',
      '-12,5',
      '0',
      '9999999999.99',
    ]) {
      expect(validateDecimal(value, 'money')).toBeNull();
    }
  });

  it('accepts every flexible quantity form, but only positive ones', () => {
    for (const value of [
      '1,25',
      '1.25',
      '0,114',
      '351.999',
      '.5',
      '351,',
      '999999999.999',
    ]) {
      expect(validateDecimal(value, 'quantity')).toBeNull();
    }
    for (const value of ['0', '0,0', '-2', '-0.5', ',0']) {
      expect(validateDecimal(value, 'quantity')).toBe(
        positiveQuantityMessage(),
      );
    }
  });

  it('rejects wrong bounds, broken thousands groups and malformed text', () => {
    for (const [value, kind] of [
      ['0,114', 'money'],
      ['1.2504', 'money'],
      ['12.34,56', 'money'],
      ['1.2345,6', 'money'],
      ['1.234,567', 'money'],
      ['1,234.567.890', 'money'],
      ['1.234,567.89', 'money'],
      ['0.125,50', 'money'],
      ['1234.567,89', 'money'],
      ['10000000000.00', 'money'],
      ['abc', 'money'],
      ['3 51.9', 'money'],
      ['+12.5', 'money'],
      ['.', 'money'],
      [',', 'money'],
      ['1.2504', 'quantity'],
      ['1000000000', 'quantity'],
      ['12.34,56', 'quantity'],
      ['two', 'quantity'],
    ] as const) {
      expect(validateDecimal(value, kind)).toBe(decimalMessage(kind));
    }
  });

  it('asks which amount is meant when one separator has three digits after it', () => {
    for (const value of ['1.125', '1,125', '351.999', ' 12,500 ', '-1.125']) {
      expect(validateDecimal(value, 'money')).toBe(
        ambiguousAmountMessage(value),
      );
    }
    expect(ambiguousAmountMessage('1.125')).toContain('write 1125.00');
    // A quantity has three decimals, so the same text is a plain fraction.
    expect(validateDecimal('1.125', 'quantity')).toBeNull();
    expect(normaliseDecimal('1,125')).toBe('1.125');
  });

  it('treats blank input as valid; required fields check for it separately', () => {
    expect(validateDecimal('', 'money')).toBeNull();
    expect(validateDecimal('   ', 'quantity')).toBeNull();
  });
});

describe.each(['en', 'tr'] as const)('amounts typed in %s', (language) => {
  it.each(['1.125,50', '1,125.50', '1125.50', '1125,50'])(
    'reads %s as the same amount',
    (value) => {
      setLanguage(language);

      expect(validateDecimal(value, 'money')).toBeNull();
      expect(normaliseDecimal(value)).toBe('1125.50');
    },
  );

  it('reads back the start value of an edit field', () => {
    setLanguage(language);

    expect(normaliseDecimal(localDecimal('1125.50'))).toBe('1125.50');
    expect(normaliseDecimal(formatQuantity('1.250'))).toBe('1.25');
  });
});

it('explains an ambiguous amount with the decimal mark of the language', () => {
  setLanguage('tr');

  expect(validateDecimal('1.125', 'money')).toContain('1125,00');
});
