import { describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n/i18n';
import {
  formatDateValue,
  formatMoney,
  formatPercent,
  formatQuantity,
  localDecimal,
} from './format';

// Audit timestamps render in the viewer's local zone. Pin UTC+3 so the
// midnight rollover is deterministic on any host.
process.env.TZ = 'Etc/GMT-3';

describe('formatDateValue', () => {
  it('renders a timestamp on its local calendar day', () => {
    // 21:30Z on the 19th is 00:30 on the 20th at UTC+3.
    expect(formatDateValue('2026-11-19T21:30:00Z', 'date')).toBe('20 Nov 2026');
    expect(formatDateValue('2026-11-19T21:30:00Z', 'datetime')).toBe(
      '20 Nov 2026, 00:30',
    );
  });

  it('renders a calendar-only date without shifting the day', () => {
    expect(formatDateValue('2026-11-20', 'date')).toBe('20 Nov 2026');
  });
});

describe('formatQuantity', () => {
  it.each([
    ['2.000', '2'],
    ['500.000', '500'],
    ['1.250', '1.25'],
    ['0.500', '0.5'],
    ['0.000', '0'],
    ['7', '7'],
    ['-2.000', '-2'],
  ])('strips redundant trailing zeros from %s', (value, expected) => {
    expect(formatQuantity(value)).toBe(expected);
  });

  it('uses the fallback for absent or malformed values', () => {
    expect(formatQuantity(null)).toBe('—');
    expect(formatQuantity(undefined)).toBe('—');
    expect(formatQuantity('  ')).toBe('—');
    expect(formatQuantity('abc', 'N/A')).toBe('N/A');
  });
});

describe('formatMoney', () => {
  it('renders the two stored decimals for every currency', () => {
    expect(formatMoney('84.50', 'JPY')).toMatch(/84\.50/);
    expect(formatMoney('1234.56', 'KWD')).toMatch(/1,234\.56(?!\d)/);
    expect(formatMoney('1234.56', 'KWD')).not.toMatch(/1,234\.560/);
  });
});

describe('formats by language', () => {
  const written = () => ({
    lira: formatMoney('1125.50', 'TRY', undefined, '—', 'narrowSymbol'),
    euro: formatMoney('-1125.50', 'EUR'),
    unknownCurrency: formatMoney('1125.50', 'not a code'),
    quantity: formatQuantity('1.250'),
    amount: localDecimal('1125.50'),
    percent: formatPercent(12),
    date: formatDateValue('2026-11-20'),
    day: formatDateValue('2026-11-20', 'day'),
    month: formatDateValue('2026-11', 'month'),
  });

  it('writes English the way it always has', () => {
    expect(written()).toEqual({
      lira: '₺1,125.50',
      euro: '-€1,125.50',
      unknownCurrency: '1125.50 not a code',
      quantity: '1.25',
      amount: '1125.50',
      percent: '12%',
      date: '20 Nov 2026',
      day: '20 Nov',
      month: 'Nov 2026',
    });
  });

  it('writes Turkish with a decimal comma, a leading percent sign and Turkish months', () => {
    setLanguage('tr');

    expect(written()).toEqual({
      lira: '₺1.125,50',
      euro: '-€1.125,50',
      unknownCurrency: '1125,50 not a code',
      quantity: '1,25',
      amount: '1125,50',
      percent: '%12',
      date: '20 Kas 2026',
      day: '20 Kas',
      month: 'Kas 2026',
    });
  });

  it('keeps absent amounts blank in an edit field', () => {
    expect(localDecimal(null)).toBe('');
    expect(localDecimal(undefined)).toBe('');
  });
});
