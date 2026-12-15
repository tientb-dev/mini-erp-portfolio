export interface DocumentAmounts { net: bigint; tax: bigint | null; total: bigint | null }
const power = (scale: number) => BigInt(10) ** BigInt(scale);
function parse(value: string, places: number) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match || (match[2]?.length ?? 0) > places) return null;
  return BigInt(match[1] + (match[2] ?? '').padEnd(places, '0'));
}
const round = (value: bigint, divisor: bigint) => (value + divisor / BigInt(2)) / divisor;

export function previewDocumentLine(quantity: string, price: string, taxRate: string, scale: number): DocumentAmounts | null {
  const qty = parse(quantity, 3), unit = parse(price, 4), rate = parse(taxRate, 2);
  if (qty === null || unit === null) return null;
  const net = scale <= 7 ? round(qty * unit, power(7 - scale)) : qty * unit * power(scale - 7);
  const tax = rate === null ? null : round(net * rate, power(4));
  return { net, tax, total: tax === null ? null : net + tax };
}

export function decimalFromMinor(value: bigint, scale: number) {
  const digits = value.toString().padStart(scale + 1, '0');
  return scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits;
}

export function formatDocumentAmount(value: unknown, scale: number, locale: string) {
  if (value == null) return '—';
  const [whole, fraction = ''] = String(value).split('.');
  const fmt = new Intl.NumberFormat(locale);
  const separator = fmt.formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.';
  return fmt.format(BigInt(whole)) + (scale ? separator + fraction.padEnd(scale, '0') : '');
}

/** GRR-FIN-05: ROUND(quantity × unit price × exchange rate, VND) with no early rounding; null when an input is invalid. */
export function previewConvertedVnd(quantity: string, price: string, exchangeRate: string): bigint | null {
  const qty = parse(quantity, 3), unit = parse(price, 4), rate = parse(exchangeRate, 8);
  return qty === null || unit === null || rate === null ? null : round(qty * unit * rate, power(15));
}

/** GRR-FIN-05 DOMESTIC (BA G1): VND VAT = ROUND(quantity × unit price × exchange rate × tax rate / 100, VND), no intermediate rounding. */
export function previewConvertedVat(quantity: string, price: string, exchangeRate: string, taxRate: string): bigint | null {
  const qty = parse(quantity, 3), unit = parse(price, 4), rate = parse(exchangeRate, 8), tax = parse(taxRate, 2);
  return qty === null || unit === null || rate === null || tax === null ? null : round(qty * unit * rate * tax, power(19));
}

/** A whole VND amount typed by the user ('' or invalid = null, chưa khai báo). */
export const parseVnd = (value: string) => parse(value, 0);

// INV-FIN-01 lot unit costs keep the database scale (≈40 places after a duty apportionment); 64 covers it with room.
const COST_PLACES = 64;
/**
 * INV-FIN-04 preview (INV5.5 F01): exact Σ quantity × lot unit cost at scale 2 + COST_PLACES, the backend formula without
 * intermediate rounding. Null when a quantity or a cost is missing or not a plain decimal.
 */
export function issueValueExact(parts: { quantity: string | number; unitCost?: string | null }[]): bigint | null {
  let sum = BigInt(0);
  for (const part of parts) {
    const quantity = parse(String(part.quantity), 2), cost = part.unitCost == null ? null : parse(part.unitCost, COST_PLACES);
    if (quantity === null || cost === null) return null;
    sum += quantity * cost;
  }
  return sum;
}
/** Rounds an `issueValueExact` result (or a sum of them) to whole VND once, half up, as the API does. */
export const issueValueVnd = (exact: bigint) => round(exact, power(2 + COST_PLACES)).toString();
