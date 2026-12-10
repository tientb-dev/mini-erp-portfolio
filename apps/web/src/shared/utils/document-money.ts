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

/** An amount in minor units of `scale` converted to VND at `exchangeRate`, rounded (GRR-FIN-05). */
export function convertMinorToVnd(minor: bigint, scale: number, exchangeRate: string): bigint | null {
  const rate = parse(exchangeRate, 8);
  return rate === null ? null : round(minor * rate, power(scale + 8));
}

/** A whole VND amount typed by the user ('' or invalid = null, chưa khai báo). */
export const parseVnd = (value: string) => parse(value, 0);
