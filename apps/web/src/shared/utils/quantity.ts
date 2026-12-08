import { displayDocumentNumber } from '../components/DocumentNumericInput';
/**
 * QTY-001 (03 §1e), same rule as the API (common/quantity.ts): positive, at most 2 decimals, integer part ≤ 9 digits (BA02);
 * serial-tracked products take whole numbers. `value` is the canonical text of DocumentNumericInput ('.' decimal); never rounded.
 */
export const QUANTITY_PRECISION = 2;
const QUANTITY = /^(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,2})?$/;

export function quantityIssue(value: string, serialTracked?: boolean): 'badQuantity' | 'serialWhole' | undefined {
  if (!QUANTITY.test(value)) return 'badQuantity';
  if (serialTracked && !/^\d+(?:\.0+)?$/.test(value)) return 'serialWhole';
  return undefined;
}

/** Exact hundredths of a valid quantity, so sums compare without float drift (0.1 + 0.2 = 0.3). */
export const quantityHundredths = (value: string | number) => Math.round(Number(value) * 100);

/** A quantity for text (hints, limits) in the UI locale: 10.5 → "10,5" (vi), "10.5" (en); exact to the hundredth (I-QT-04). */
export const formatQuantity = (value: string | number, locale: string) =>
  displayDocumentNumber((quantityHundredths(value) / 100).toFixed(QUANTITY_PRECISION), locale, QUANTITY_PRECISION, true);
