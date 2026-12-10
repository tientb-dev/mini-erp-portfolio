import { expect, it } from 'vitest';
import { previewGrrFinance } from './GrrFinance';

// Same figures as the API acceptance tests (inbound.int.spec.ts I-GRF-03 and the foreign-currency DOMESTIC case).
it('previews IMPORT values per line, null until every input is declared', () => {
  const lines = [{ quantity: '3', unitPrice: '100', importDuty: '0' }, { quantity: '1', unitPrice: '100', importDuty: '125000' }];
  expect(previewGrrFinance('IMPORT', 2, '25100.33333333', '850000', lines)).toEqual({ complete: true,
    lines: [{ importValue: '7530100' }, { importValue: '2635033' }],
    totals: { convertedAmount: '10040133', importDutyTotal: '125000', importValue: '10165133', vatTotal: '850000', totalWithTax: '11015133' } });
  const open = previewGrrFinance('IMPORT', 2, '25100.33333333', '', [lines[0], { ...lines[1], importDuty: '' }]);
  expect([open.complete, open.lines[1].importValue, open.totals.importValue, open.totals.totalWithTax, open.totals.convertedAmount])
    .toEqual([false, null, null, null, '10040133']);
  expect(previewGrrFinance('IMPORT', 2, '', '0', lines).totals.convertedAmount).toBeNull();
});

it('previews DOMESTIC VAT by §1d in the PO currency, then converts it', () => {
  const lines = [{ quantity: '3', unitPrice: '100', taxRate: '10' }, { quantity: '1', unitPrice: '100', taxRate: '8' }];
  expect(previewGrrFinance('DOMESTIC', 2, '25000.5', '', lines).totals)
    .toEqual({ convertedAmount: '10000200', importDutyTotal: null, importValue: '10000200', vatTotal: '950019', totalWithTax: '10950219' });
  const open = previewGrrFinance('DOMESTIC', 2, '25000.5', '', [lines[0], { ...lines[1], taxRate: '' }]);
  expect([open.complete, open.totals.vatTotal, open.totals.totalWithTax]).toEqual([false, null, null]);
});
