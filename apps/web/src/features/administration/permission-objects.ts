import type { CatalogPermission } from './api';
import { sortModules } from './scope-order';

/**
 * OA5.2 D10: the business object of a permission is the prefix of its code (`PR.APPROVE` → `PR`), labelled through i18n
 * (`roles.objects.<PREFIX>`, falling back to the prefix). Display only: the catalog, codes and API stay as they are.
 */
export const OBJECT_ORDER = [
  'SALES_CONTRACT', 'PR', 'PO', 'GRR', 'GR', 'GIR', 'GI', 'INVENTORY',
  'PRODUCT', 'PROCUREMENT_CATALOG', 'UOM', 'BRANCH', 'WAREHOUSE_GROUP', 'WAREHOUSE', 'CUSTOMER', 'SUPPLIER',
  'DOSSIER_TYPE', 'DOSSIER_CONFIG', 'ORGANIZATION', 'USER', 'ROLE',
] as const;

/** Actions in the order the business performs them: read, create/edit, document steps, decisions, administration. */
export const ACTION_ORDER = [
  'VIEW', 'VIEW_PRICE', 'CREATE', 'UPDATE', 'UPDATE_INFO', 'ASSIGN_PM', 'DECLARE_DETAILS', 'DOSSIER_MANAGE',
  'REVIEW', 'APPROVE', 'RECEIVE', 'COMPLETE', 'REASSIGN', 'MANAGE', 'CONFIGURE',
] as const;

export const objectOf = (code: string) => code.slice(0, code.lastIndexOf('.'));
export const actionOf = (code: string) => code.slice(code.lastIndexOf('.') + 1);
/** The VIEW permission of the same object (D03). */
export const viewOf = (code: string) => objectOf(code) + '.VIEW';
// Mirrors API PRICE_DEPENDENCIES (ADR-0020): creating/editing PR/PO needs the price view.
export const PRICE_DEPENDENCIES: Record<string, string> = { 'PR.CREATE': 'PR.VIEW_PRICE', 'PO.CREATE': 'PO.VIEW_PRICE' };
export const requiredOf = (code: string) => [viewOf(code), PRICE_DEPENDENCIES[code]].filter((d): d is string => Boolean(d) && d !== code);

// Unknown values go last, alphabetically: a new permission is always listed, never dropped.
const rank = (order: readonly string[], key: string) => { const i = order.indexOf(key); return i < 0 ? order.length : i; };

export const comparePermissions = (a: string, b: string) =>
  rank(OBJECT_ORDER, objectOf(a)) - rank(OBJECT_ORDER, objectOf(b)) || objectOf(a).localeCompare(objectOf(b))
  || rank(ACTION_ORDER, actionOf(a)) - rank(ACTION_ORDER, actionOf(b)) || a.localeCompare(b);

export interface ModuleGroup { module: string; objects: { object: string; permissions: CatalogPermission[] }[] }

/** Catalog → modules (shared order) → objects → actions. Every catalog entry appears exactly once. */
export function groupCatalog(catalog: CatalogPermission[]): ModuleGroup[] {
  return sortModules([...new Set(catalog.map(p => p.module))]).map(module => {
    const permissions = catalog.filter(p => p.module === module).sort((a, b) => comparePermissions(a.code, b.code));
    const objects: ModuleGroup['objects'] = [];
    for (const permission of permissions) {
      const object = objectOf(permission.code);
      const last = objects.at(-1);
      if (last?.object === object) last.permissions.push(permission); else objects.push({ object, permissions: [permission] });
    }
    return { module, objects };
  });
}

/** Codes in display order (used to walk the permissions missing a scope). */
export const displayOrder = (catalog: CatalogPermission[]) =>
  groupCatalog(catalog).flatMap(group => group.objects.flatMap(object => object.permissions.map(p => p.code)));
