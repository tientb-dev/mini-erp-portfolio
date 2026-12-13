// en-GB gives dd/MM/yyyy and 24h in every UI language; only its ", " separator differs from the standard.
const gb = (v: string, options: Intl.DateTimeFormatOptions) => new Date(v).toLocaleString('en-GB', options).replace(', ', ' ');
/** Common DateTime display: `dd/MM/yyyy HH:mm` in every language. */
export const fmtDate = (v: string) => gb(v, { dateStyle: 'short', timeStyle: 'short' });
/** `fmtDate` pinned to a time zone (inventory and trace show business time). */
export const fmtDateIn = (v: string, timeZone: string) => gb(v, { dateStyle: 'short', timeStyle: 'short', timeZone });
export const num = (v: string | number) => Number(v);
/** Removes trailing fractional zeros without changing the precision of the remaining digits. */
export const trimDecimal = (value: string) => value.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
/** `dd/MM/yyyy` in every language (the list shows the day; the full time goes in a tooltip). */
export const fmtDay = (v: string) => new Date(v).toLocaleDateString('en-GB');
/** `dd/MM/yyyy HH:mm:ss` (security history needs seconds). */
export const fmtDateTime = (v: string) => gb(v, { dateStyle: 'short', timeStyle: 'medium' });
