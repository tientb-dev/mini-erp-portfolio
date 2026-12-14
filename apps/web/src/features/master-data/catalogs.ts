import type { TFunction } from 'i18next';

export interface Entry {
  id: number;
  code?: string;
  partNumber?: string;
  name: string;
  description?: string | null;
  isActive?: boolean;
  isSerialTracked?: boolean;
  isUsed?: boolean;
  isStockUsed?: boolean;
  unitOfMeasureId?: number;
  brandId?: number;
  exchangeRate?: string;
  decimalPlaces?: number;
  rate?: string;
  address?: string | null;
  branchId?: number | null;
  /** Warehouse list (INV2.1): its branch, read with the warehouse; `branchLocked` once it is used on a warehouse document. */
  branchCode?: string | null;
  branchName?: string | null;
  branchActive?: boolean | null;
  branchLocked?: boolean;
  /** Warehouse list (INV5.1a): its warehouse group, locked by the same "used" rule as the branch (`branchLocked`, WH-GROUP-003). */
  warehouseGroupId?: number | null;
  warehouseGroupCode?: string | null;
  warehouseGroupName?: string | null;
  warehouseGroupActive?: boolean | null;
  inProjectGroup?: boolean;
  /** Warehouse group list: the single project warehouse group (WH-GROUP-002). */
  isProject?: boolean;
  /** Warehouse group (INV5.1a BA): code fixed once inbound/outbound documents relate to it; name and description stay editable. */
  codeLocked?: boolean;
  /** Storage location list (STORAGE-LOC-001): its warehouse; `warehouseLocked` once it is used on a GR detail. */
  warehouseId?: number | null;
  warehouseCode?: string | null;
  warehouseName?: string | null;
  warehouseActive?: boolean | null;
  warehouseLocked?: boolean;
  /** Branch list: codes of its active warehouses, which block deactivation (BRANCH-002). */
  activeWarehouses?: string[];
}

export type FieldKey = Exclude<keyof Entry, 'id' | 'isUsed' | 'isStockUsed' | 'branchCode' | 'branchName' | 'branchActive' | 'branchLocked' | 'warehouseGroupCode' | 'warehouseGroupName' | 'warehouseGroupActive' | 'inProjectGroup' | 'isProject' | 'activeWarehouses' | 'warehouseCode' | 'warehouseName' | 'warehouseActive' | 'warehouseLocked'>;
export interface Catalog {
  key: string;
  path: string;
  create: string;
  update: string;
  fullPage?: boolean;
  fields: FieldKey[];
  columns?: FieldKey[];
  /** Activity History shown in View (API `<path>/:id/history`). */
  history?: boolean;
  /** The record belongs to one record of this catalog, chosen among its Active ones and locked once used (BRANCH-002, STORAGE-LOC-001). */
  parent?: 'branch' | 'warehouse';
}

const manage = 'PROCUREMENT_CATALOG.MANAGE';
export const catalogs = {
  products: { key: 'products', path: 'products', create: 'PRODUCT.CREATE', update: 'PRODUCT.UPDATE', fullPage: true,
    fields: ['partNumber', 'name', 'brandId', 'unitOfMeasureId', 'isSerialTracked', 'description'],
    columns: ['brandId', 'unitOfMeasureId', 'isSerialTracked'] },
  temporaryProducts: { key: 'temporaryProducts', path: 'temporary-products', create: manage, update: manage,
    fields: ['code', 'name', 'description'] },
  brands: { key: 'brands', path: 'brands', create: manage, update: manage, fields: ['code', 'name', 'description'] },
  unitsOfMeasure: { key: 'unitsOfMeasure', path: 'units-of-measure', create: 'UOM.MANAGE', update: 'UOM.MANAGE', fields: ['code', 'name', 'description'] },
  branches: { key: 'branches', path: 'branches', create: 'BRANCH.CREATE', update: 'BRANCH.UPDATE', history: true,
    fields: ['code', 'name', 'address', 'description'] },
  warehouseGroups: { key: 'warehouseGroups', path: 'warehouse-groups', create: 'WAREHOUSE_GROUP.CREATE', update: 'WAREHOUSE_GROUP.UPDATE', history: true,
    fields: ['code', 'name', 'description'] },
  warehouses: { key: 'warehouses', path: 'warehouses', create: 'WAREHOUSE.CREATE', update: 'WAREHOUSE.UPDATE',
    fields: ['code', 'name', 'branchId', 'warehouseGroupId', 'description'], columns: ['branchId', 'warehouseGroupId'], history: true, parent: 'branch' },
  storageLocations: { key: 'storageLocations', path: 'storage-locations', create: 'WAREHOUSE.UPDATE', update: 'WAREHOUSE.UPDATE',
    fields: ['code', 'name', 'warehouseId', 'description'], columns: ['warehouseId'], history: true, parent: 'warehouse' },
  customers: { key: 'customers', path: 'customers', create: 'CUSTOMER.CREATE', update: 'CUSTOMER.UPDATE', fields: ['code', 'name', 'description'] },
  suppliers: { key: 'suppliers', path: 'suppliers', create: 'SUPPLIER.CREATE', update: 'SUPPLIER.UPDATE', fields: ['code', 'name', 'description'] },
  currencies: { key: 'currencies', path: 'currencies', create: manage, update: manage,
    fields: ['code', 'name', 'exchangeRate', 'decimalPlaces', 'description'], columns: ['exchangeRate', 'decimalPlaces'] },
  taxRates: { key: 'taxRates', path: 'tax-rates', create: manage, update: manage,
    fields: ['code', 'name', 'rate', 'description'], columns: ['rate'] },
  paymentTerms: { key: 'paymentTerms', path: 'payment-terms', create: manage, update: manage, fields: ['code', 'name', 'description'] },
  deliveryLocations: { key: 'deliveryLocations', path: 'delivery-locations', create: manage, update: manage,
    fields: ['code', 'name', 'description'] },
  dossierTypes: { key: 'dossierTypes', path: 'dossier-types', create: 'DOSSIER_TYPE.MANAGE', update: 'DOSSIER_TYPE.MANAGE',
    fields: ['code', 'name', 'description'] },
} satisfies Record<string, Catalog>;

export const label = (t: TFunction, field: FieldKey) => t(`master.fields.${field}`);
export const entryCode = (entry: Entry) => entry.partNumber ?? entry.code ?? '';
export const statusLabel = (t: TFunction, active: boolean) => t(active ? 'master.active' : 'master.inactive');

export function displayDecimal(value: string, locale: string) {
  const [integer, fraction = ''] = value.split('.');
  const format = new Intl.NumberFormat(locale);
  const digits = fraction.replace(/0+$/, '');
  return format.format(Number(integer)) + (digits ? (format.formatToParts(1.1).find(part => part.type === 'decimal')?.value ?? '.') + digits : '');
}

/** Branch of a warehouse as one label; an inactive branch stays visible on its warehouses, marked (BRANCH-001, I-BR-03). */
export const branchLabel = (t: TFunction, row: Pick<Entry, 'branchCode' | 'branchName' | 'branchActive'>) => parentLabel(t, 'branch', row);
/** Parent of a record (warehouse branch, location warehouse) as one label; an inactive parent stays visible, marked. */
export const parentLabel = (t: TFunction, kind: 'branch' | 'warehouse' | 'warehouseGroup', row: Partial<Entry>) => {
  const code = row[`${kind}Code`], name = row[`${kind}Name`];
  return code ? `${code} · ${name}${row[`${kind}Active`] === false ? ` (${t('master.inactive')})` : ''}` : '';
};
export const parentField = (catalog: Catalog) => catalog.parent && (`${catalog.parent}Id` as const);

/**
 * R05: why a warehouse cannot be reactivated, known from the list row before any request (BRANCH-002). A locked branch is not
 * offered as something to change. The API still decides (race), and its error reuses this explanation.
 */
export function activationBlocker(t: TFunction, row: Entry) {
  if (!row.branchId) return t('master.warehouseNoBranch');
  // WH-GROUP-003: an inactive group blocks reactivation; a legacy warehouse without a group may be reactivated (API mirrors this).
  if (row.branchActive !== false) return row.warehouseGroupActive === false
    ? t('master.warehouseGroupInactive', { group: parentLabel(t, 'warehouseGroup', { ...row, warehouseGroupActive: true }) }) : undefined;
  return t(row.branchLocked ? 'master.branchInactiveLocked' : 'master.branchInactiveChangeable', { branch: branchLabel(t, { ...row, branchActive: true }) });
}
