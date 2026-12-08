import { expect, it } from 'vitest';
import { quantityHundredths, quantityIssue } from './quantity';

it('QTY-001: positive, ≤ 2 decimals, ≤ 9 integer digits (BA02); serial-tracked whole only; nothing rounded', () => {
  for (const ok of ['1', '0.01', '0.25', '1.5', '2.75', '10.25', '0.5', '999999999.99', '999999999']) expect(quantityIssue(ok)).toBeUndefined();
  for (const bad of ['', '0', '0.00', '-1', '10.255', '1.001', '.5', '1e2', 'abc', '1000000000', '999999999.999', '0.001', '2.999']) expect(quantityIssue(bad)).toBe('badQuantity');
  expect(quantityIssue('2', true)).toBeUndefined();
  expect(quantityIssue('2.00', true)).toBeUndefined();
  for (const bound of ['1', '999999999']) expect(quantityIssue(bound, true)).toBeUndefined();
  expect(quantityIssue('1000000000', true)).toBe('badQuantity');
  for (const fraction of ['2.5', '0.25']) expect(quantityIssue(fraction, true)).toBe('serialWhole');
  for (const fraction of ['2.5', '2.75']) expect(quantityIssue(fraction, false)).toBeUndefined();
  expect(quantityHundredths(0.1) + quantityHundredths(0.2)).toBe(quantityHundredths('0.3'));
});

it('I-QT-04: 10.50 displays as 10,5 (vi) / 10.5 (en); whole and canonical texts read the same', async () => {
  const { displayDocumentNumber } = await import('../components/DocumentNumericInput');
  expect(displayDocumentNumber('10.50', 'vi', 2, true)).toBe('10,5');
  expect(displayDocumentNumber('10.50', 'en', 2, true)).toBe('10.5');
  for (const same of ['2', '2.00']) expect(displayDocumentNumber(same, 'vi', 2, true)).toBe('2');
  expect(displayDocumentNumber('999999999.99', 'vi', 2, true)).toBe('999.999.999,99');
  const { formatQuantity } = await import('./quantity');
  expect([formatQuantity('10.50', 'vi'), formatQuantity(2.55 - 0.3, 'vi'), formatQuantity('10.25', 'en'), formatQuantity(5, 'vi')]).toEqual(['10,5', '2,25', '10.25', '5']);
});
