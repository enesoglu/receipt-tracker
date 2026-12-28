import { describe, expect, it } from 'vitest';
import { queryMockReviewFlags } from '../../mocks/data';
import { initialLineValues, toLineItemInput } from './review-form-values';

describe('initialLineValues', () => {
  it('shows a quantity without its stored zeros and reads grouped amounts back', () => {
    const entry = queryMockReviewFlags().items.find(({ lineItem }) => lineItem);
    if (!entry?.lineItem) throw new Error('No line flag in the mock data');
    const values = initialLineValues({
      ...entry,
      lineItem: { ...entry.lineItem, quantity: '3.000' },
    });

    expect(values.quantity).toBe('3');
    expect(
      toLineItemInput({
        ...values,
        unitPrice: '1.125,50',
        lineTotal: '3,376.50',
      }),
    ).toMatchObject({
      quantity: '3',
      unitPrice: '1125.50',
      lineTotal: '3376.50',
    });
  });
});
