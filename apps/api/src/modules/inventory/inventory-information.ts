import { ForbiddenException, HttpStatus, NotFoundException } from '@nestjs/common';
import { IsDateString, IsInt, Matches, Max, Min, ValidateIf } from 'class-validator';
import type { EntityManager } from 'typeorm';
import { hasPermission, loadDataScope } from '../identity/data-scope';
import { assertUsableLocation } from '../master-data/storage-locations';
import { BusinessError } from '../workflow/workflow';

export const UPDATE_INVENTORY_INFO = 'INVENTORY.UPDATE_INFO';

export class InventoryInformationDto {
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsInt() @Min(1) @Max(2147483647)
  storageLocationId?: number | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  warrantyStartDate?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  warrantyEndDate?: string | null;
}

type Target = 'lots' | 'serials';
type Values = Required<InventoryInformationDto>;
type Information = Values & { informationId: number | null; warehouseId: number; editable: boolean;
  storageLocation: string | null; storageLocationCode: string | null };

export const effectiveInformation = (column: 'storage_location_id' | 'warranty_start_date' | 'warranty_end_date') =>
  `CASE WHEN info.id IS NULL THEN d.${column} ELSE info.${column} END`;

const columns = {
  lots: { table: 'inventory_lots', key: 'lot_id',
    detail: 'd.goods_receipt_line_id = x.goods_receipt_line_id',
    eligible: 'NOT p.is_serial_tracked', editable: 'x.on_hand_quantity > 0' },
  serials: { table: 'inventory_serials', key: 'serial_id',
    detail: 'd.id = x.goods_receipt_detail_id', eligible: 'TRUE', editable: "x.status IN ('IN_STOCK', 'RESERVED')" },
} as const;

async function targetInformation(m: EntityManager, target: Target, id: number, userId: number, write = false) {
  const scope = await loadDataScope(m, userId, write);
  const canEdit = hasPermission(scope, UPDATE_INVENTORY_INFO);
  if (!hasPermission(scope, 'INVENTORY.VIEW') || (write && !canEdit)) throw new ForbiddenException();
  const c = columns[target];
  const from = `FROM ${c.table} x JOIN products p ON p.id = x.product_id`;
  const where = `WHERE x.id = $1 AND x.warehouse_id = ANY($2) AND ${c.eligible}`;
  const params = [id, scope.warehouseIds];
  if (write) {
    // Lock separately, then read with a fresh statement snapshot if another edit committed while we waited.
    const [locked] = await m.query(`SELECT x.id ${from} ${where} FOR UPDATE OF x`, params);
    if (!locked) throw new NotFoundException();
  }
  const [item]: Information[] = await m.query(`SELECT x.warehouse_id AS "warehouseId", info.id AS "informationId",
    ${c.editable} AS editable, loc.id AS "storageLocationId", loc.name AS "storageLocation", loc.code AS "storageLocationCode",
    to_char(${effectiveInformation('warranty_start_date')}, 'YYYY-MM-DD') AS "warrantyStartDate",
    to_char(${effectiveInformation('warranty_end_date')}, 'YYYY-MM-DD') AS "warrantyEndDate"
    ${from} JOIN goods_receipt_details d ON ${c.detail}
    LEFT JOIN inventory_current_information info ON info.${c.key} = x.id
    LEFT JOIN storage_locations loc ON loc.id = ${effectiveInformation('storage_location_id')}
    ${where}`, params);
  if (!item) throw new NotFoundException();
  return { item, canEdit };
}

export async function readInformation(m: EntityManager, target: Target, id: number, userId: number) {
  const { item, canEdit } = await targetInformation(m, target, id, userId);
  const { storageLocationId, storageLocation, storageLocationCode, warrantyStartDate, warrantyEndDate } = item;
  const canUpdate = item.editable && canEdit;
  const showLocation = target === 'lots' || item.editable;
  return { canUpdate, warrantyStartDate, warrantyEndDate,
    storageLocationId: showLocation ? storageLocationId : null,
    storageLocation: showLocation ? storageLocation : null,
    storageLocationCode: showLocation ? storageLocationCode : null };
}

export async function informationHistory(m: EntityManager, target: Target, id: number, userId: number) {
  const { item } = await targetInformation(m, target, id, userId);
  return m.query(`SELECT h.id, h.created_at AS "createdAt", u.full_name AS "actorName", h.changes
    FROM inventory_information_history h JOIN users u ON u.id = h.actor_id
    WHERE h.information_id = $1 ORDER BY h.id DESC`, [item.informationId]);
}

export async function informationLocations(m: EntityManager, target: Target, id: number, userId: number) {
  const { item, canEdit } = await targetInformation(m, target, id, userId);
  if (!canEdit) throw new ForbiddenException();
  return m.query(`SELECT id, code, name FROM storage_locations
    WHERE warehouse_id = $1 AND is_active ORDER BY lower(code), id`, [item.warehouseId]);
}

export async function updateInformation(m: EntityManager, target: Target, id: number, userId: number, dto: InventoryInformationDto) {
  const { item } = await targetInformation(m, target, id, userId, true);
  if (!item.editable) throw new BusinessError('INVENTORY_INFO_UNAVAILABLE', 'Inventory item is no longer eligible for updates', HttpStatus.CONFLICT);
  const next: Values = {
    storageLocationId: dto.storageLocationId === undefined ? item.storageLocationId : dto.storageLocationId,
    warrantyStartDate: dto.warrantyStartDate === undefined ? item.warrantyStartDate : dto.warrantyStartDate,
    warrantyEndDate: dto.warrantyEndDate === undefined ? item.warrantyEndDate : dto.warrantyEndDate,
  };
  if ((next.warrantyStartDate === null) !== (next.warrantyEndDate === null) ||
      (next.warrantyStartDate && next.warrantyEndDate && next.warrantyEndDate < next.warrantyStartDate)) {
    throw new BusinessError('INVENTORY_WARRANTY_INVALID', 'Both warranty dates are required, in chronological order');
  }
  const changed = (Object.keys(next) as (keyof Values)[]).filter(field => item[field] !== next[field]);
  if (!changed.length) return;
  let locationAfter = null;
  if (changed.includes('storageLocationId') && next.storageLocationId !== null) {
    await assertUsableLocation(m, next.storageLocationId, item.warehouseId);
    const [location] = await m.query('SELECT code, name FROM storage_locations WHERE id = $1', [next.storageLocationId]);
    locationAfter = `${location.code} · ${location.name}`;
  }
  const changes = changed.map(field => field === 'storageLocationId'
    ? { field, before: item.storageLocationId === null ? null : `${item.storageLocationCode} · ${item.storageLocation}`, after: locationAfter }
    : { field, before: item[field], after: next[field] });
  const key = columns[target].key;
  const [{ informationId }] = await m.query(`INSERT INTO inventory_current_information
    (${key}, storage_location_id, warranty_start_date, warranty_end_date) VALUES ($1, $2, $3, $4)
    ON CONFLICT (${key}) DO UPDATE SET storage_location_id = EXCLUDED.storage_location_id,
      warranty_start_date = EXCLUDED.warranty_start_date, warranty_end_date = EXCLUDED.warranty_end_date
    RETURNING id AS "informationId"`, [id, next.storageLocationId, next.warrantyStartDate, next.warrantyEndDate]);
  await m.query(`INSERT INTO inventory_information_history (information_id, actor_id, changes)
    VALUES ($1, $2, $3)`, [informationId, userId, JSON.stringify(changes)]);
}
