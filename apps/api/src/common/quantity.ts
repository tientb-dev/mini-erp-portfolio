import { ValidateBy } from 'class-validator';
import type { EntityManager } from 'typeorm';
import { BusinessError } from '../modules/workflow/workflow';

/**
 * QTY-001 (03 §1e): a document quantity is positive with at most 2 decimals; serial-tracked products take whole numbers.
 * Integer part ≤ 9 digits (BA02: max 999999999.99). Columns are unconstrained `numeric` with CHECKs (M7), so the database
 * rejects a third decimal instead of rounding it (BA01).
 */
const QUANTITY = /^(?!0+(?:\.0+)?$)\d{1,9}(?:\.\d{1,2})?$/;

export const isQuantity = (value: unknown) =>
  (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) && QUANTITY.test(String(value));

/** class-validator decorator for request DTOs. */
export const IsQuantity = () => ValidateBy({
  name: 'isQuantity',
  validator: { validate: isQuantity, defaultMessage: () => '$property must be from 0.01 to 999999999.99 with at most 2 decimal places' },
});

/** Exact integer hundredths of a validated quantity, for sums and comparisons in JS without float drift (0.1 + 0.2). */
export const quantityHundredths = (value: number | string) => {
  const hundredths = Math.round(Number(value) * 100);
  // A line is ≤ 1e11 hundredths, so sums stay far below 2^53; refuse rather than compute on a value that lost precision.
  if (!Number.isSafeInteger(hundredths)) throw new Error(`Quantity ${value} is outside exact integer arithmetic`);
  return hundredths;
};

/** Exact hundredths total of several quantities; refuses a total outside exact integer arithmetic instead of comparing it. */
export const sumHundredths = (values: (number | string)[]) => {
  const total = values.reduce<number>((sum, v) => sum + quantityHundredths(v), 0);
  if (!Number.isSafeInteger(total)) throw new Error('Quantity total is outside exact integer arithmetic');
  return total;
};

/**
 * Rejects serial-tracked lines with a fractional quantity. `from` is a trusted FROM … WHERE fragment aliasing the
 * line as `l` (with `l.quantity`) and its effective product as `p`; the SN flag is always read from `products`.
 */
export async function assertSerialQuantities(m: EntityManager, from: string, params: unknown[]) {
  const [bad]: { partNumber: string; quantity: string }[] = await m.query(
    `SELECT p.part_number AS "partNumber", l.quantity ${from} AND p.is_serial_tracked AND l.quantity <> trunc(l.quantity) LIMIT 1`, params);
  if (bad) {
    throw new BusinessError('SERIAL_QUANTITY_NOT_INTEGER',
      `${bad.partNumber} is serial tracked: quantity ${Number(bad.quantity)} must be a positive whole number`);
  }
}
