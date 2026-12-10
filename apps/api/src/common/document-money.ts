/** DEC-19-07 limits for new document values; quantities follow QTY-001 (common/quantity). */
export const DOCUMENT_MONEY_PRECISION = { unitPrice: 4, exchangeRate: 8, taxRate: 2 } as const;

export function nonNegativeDecimal(value: unknown, decimalPlaces: number): value is string {
  return typeof value === 'string' && value.length <= 1000
    && new RegExp(decimalPlaces ? `^\\d+(?:\\.\\d{1,${decimalPlaces}})?$` : '^\\d+$').test(value);
}

/**
 * SQL for trusted column expressions. PostgreSQL round(numeric, int) implements HALF_UP
 * on exact decimals. Tax is computed from the rounded subtotal.
 */
export function documentLineMoneySql(columns: { quantity: string; unitPrice: string; taxRate: string; decimalPlaces: string }) {
  const { quantity, unitPrice, taxRate, decimalPlaces } = columns;
  return `
    CROSS JOIN LATERAL (SELECT round(${quantity} * ${unitPrice}, ${decimalPlaces}) AS net) subtotal
    CROSS JOIN LATERAL (SELECT subtotal.net,
      round(subtotal.net * ${taxRate} * 0.01, ${decimalPlaces}) AS tax) money
  `;
}

/** PRICE-AUTH-04 keys of PR/PO read models (ADR-0020 §3): removed server-side when the reader lacks the document's VIEW_PRICE. */
const PRICE_KEYS = ['unitPrice', 'approvedUnitPrice', 'taxRateId', 'taxRate', 'subtotal', 'taxAmount', 'taxTotal', 'total',
  'exchangeRate', 'exchangeRateSource', 'currencyId', 'currencyCode', 'currencyDecimalPlaces']; // BA01: currency is price data
export function hidePrice<T extends object>(rows: T[], canView: boolean): T[] {
  if (!canView) for (const row of rows) for (const key of PRICE_KEYS) delete (row as Record<string, unknown>)[key];
  return rows;
}
