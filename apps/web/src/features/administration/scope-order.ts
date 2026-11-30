/**
 * OA5 D02 / F31: one display order for data scopes and permission modules across the Role editor, Effective access and
 * the change confirmation. Display only: it never implies that one scope contains another, and it never changes the
 * stored `supportedScopes` or the canonical `ALL` grant.
 */
export const SCOPE_ORDER = ['CREATOR', 'ASSIGNED', 'RESPONSIBLE', 'WAREHOUSE', 'ORG_UNIT', 'ORG_UNIT_TREE', 'ALL'] as const;

/** Business modules in sidebar order (sales → purchasing → warehouse → master data → dossier → administration). */
export const MODULE_ORDER = ['SALES_CONTRACT', 'PR', 'PO', 'INBOUND', 'OUTBOUND', 'INVENTORY', 'MASTER_DATA', 'DOSSIER', 'ADMINISTRATION'] as const;

// Unknown keys (a new catalog value before its label ships) go last, alphabetically, so nothing is ever hidden.
const rank = (order: readonly string[], key: string) => { const i = order.indexOf(key); return i < 0 ? order.length : i; };
const byOrder = (order: readonly string[]) => (a: string, b: string) => rank(order, a) - rank(order, b) || a.localeCompare(b);

/** A sorted copy; the input array (e.g. a permission's supportedScopes) is left untouched. */
export const sortScopes = (scopes: readonly string[]) => [...scopes].sort(byOrder(SCOPE_ORDER));
export const sortModules = (modules: readonly string[]) => [...modules].sort(byOrder(MODULE_ORDER));
