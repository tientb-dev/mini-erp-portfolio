import { describe, expect, it } from 'vitest';
import { decimalFromMinor, issueValueExact, issueValueVnd, previewDocumentLine } from './document-money';

it('rounds the subtotal before tax using DEC-19-07', () => {
  expect(previewDocumentLine('1.25', '0.4000', '50.00', 0)).toEqual({ net: 1n, tax: 1n, total: 2n });
  expect(previewDocumentLine('1', '3.505', '10', 2)).toEqual({ net: 351n, tax: 35n, total: 386n });
  expect(previewDocumentLine('0.0001', '1', '0', 0)).toBeNull();
  expect(previewDocumentLine('1', '1.00001', '0', 0)).toBeNull();
  expect(previewDocumentLine('2', '12', '', 0)).toEqual({ net: 24n, tax: null, total: null });
  expect(decimalFromMinor(386n, 2)).toBe('3.86');
});

describe('issueValueExact (INV5.5 F01, INV-FIN-04)', () => {
  // Same figures as the API test: lot 1 at 100000.5, lot 2 at 187500.75 + 1000/3 (scale of the database division).
  const lot2 = '187834.0833333333333333333333333333333333333333';
  it('sums quantity × unit cost exactly and rounds once', () => {
    const exact = issueValueExact([{ quantity: '1', unitCost: '100000.5' }, { quantity: 2, unitCost: lot2 }]);
    expect(issueValueVnd(exact!)).toBe('475669');
    // Rounding each line first would give 1 + 1 = 2.
    expect(issueValueVnd(issueValueExact([{ quantity: '1', unitCost: '0.5' }, { quantity: '1', unitCost: '0.5' }])!)).toBe('1');
    expect(issueValueVnd(issueValueExact([{ quantity: '0.5', unitCost: '1.01' }])!)).toBe('1');
  });
  it('has no value when a cost or quantity is missing or invalid', () => {
    expect(issueValueExact([{ quantity: '1', unitCost: null }])).toBeNull();
    expect(issueValueExact([{ quantity: '1.234', unitCost: '1' }])).toBeNull();
    expect(issueValueExact([{ quantity: '-1', unitCost: '1' }])).toBeNull();
  });
});
