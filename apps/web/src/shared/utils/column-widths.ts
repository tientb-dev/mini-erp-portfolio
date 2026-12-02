/**
 * AO3.2 F24/F29: user-resized list column widths, per signed-in account and table, in localStorage.
 * Storage may be blocked (private mode): failures fall back to the default widths.
 */
let account: number | undefined;
/** Set by the shell once /auth/me is known; without an account nothing is stored. */
export const setColumnWidthAccount = (id: number | undefined) => { account = id; };

export type ColumnWidths = Record<string, number>;
const key = (table: string) => account === undefined ? undefined : `mini-erp.grid.${account}.${table}`;

export function readColumnWidths(table: string): ColumnWidths {
  const k = key(table);
  if (!k) return {};
  try {
    const value: unknown = JSON.parse(localStorage.getItem(k) ?? '{}');
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, w]) => typeof w === 'number' && w > 0)) : {};
  } catch { return {}; }
}

export function writeColumnWidths(table: string, widths: ColumnWidths | undefined) {
  const k = key(table);
  if (!k) return;
  try { if (widths) localStorage.setItem(k, JSON.stringify(widths)); else localStorage.removeItem(k); } catch { /* not persisted */ }
}
