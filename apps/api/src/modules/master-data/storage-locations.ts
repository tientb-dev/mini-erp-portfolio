import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { appendActivity, documentPage } from '../document-records/document-records';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { BusinessError } from '../workflow/workflow';
import { StatusDto } from './catalog-status';

class StorageLocationDto {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) warehouseId!: number;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(50) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
}
class StorageLocationQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId?: number;
  @IsOptional() @Type(() => Boolean) @IsBoolean() activeOnly?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) includeId?: number;
}

/** A location counts as used from its first GR detail in any status, Canceled included (STORAGE-LOC-001). */
export const storageLocationUsedSql = (id: string) => `EXISTS (SELECT 1 FROM goods_receipt_details WHERE storage_location_id = ${id})`;

/**
 * GR-DET-04: the location of a GR detail is Active and belongs to the GR's warehouse. FOR SHARE serializes with
 * deactivation and warehouse change (FOR UPDATE) of the same row.
 */
export async function assertUsableLocation(m: EntityManager, id: number, warehouseId: number) {
  const [row] = await m.query('SELECT warehouse_id, is_active FROM storage_locations WHERE id = $1 FOR SHARE', [id]);
  if (!row || row.warehouse_id !== warehouseId || !row.is_active) {
    throw new BusinessError('STORAGE_LOCATION_INVALID', 'Choose an active storage location of the receiving warehouse');
  }
}

const COLUMNS = `s.id, s.warehouse_id AS "warehouseId", w.code AS "warehouseCode", w.name AS "warehouseName", w.is_active AS "warehouseActive",
  s.code, s.name, s.description, s.is_active AS "isActive", ${storageLocationUsedSql('s.id')} AS "warehouseLocked"`;
const trimmed = (value?: string | null) => value?.trim() || null;

/** Storage locations (STORAGE-LOC-001, BA07–BA09): Common Master Data per warehouse, warehouse permissions (04), no delete. */
@ApiTags('master-data')
@ApiBearerAuth()
@Controller('storage-locations')
export class StorageLocationController {
  constructor(private readonly ds: DataSource) {}

  /**
   * Catalog with WAREHOUSE.VIEW. GR readers (GR.VIEW) get only the selector lookup of one warehouse: Active locations
   * plus `includeId` (a location already on their GR), reference fields only; the GR save checks again.
   */
  @Get()
  list(@Req() req: AuthedRequest, @Query() query: StorageLocationQuery) {
    const can = (code: string) => req.user.permissions.includes(code);
    const params = [query.warehouseId ?? null, query.activeOnly ?? false, query.includeId ?? null];
    const filter = `($1::int IS NULL OR s.warehouse_id = $1) AND (NOT $2::boolean OR s.is_active OR s.id = $3::int)`;
    if (can('WAREHOUSE.VIEW')) {
      return this.ds.query(`SELECT ${COLUMNS} FROM storage_locations s JOIN warehouses w ON w.id = s.warehouse_id
        WHERE ${filter} ORDER BY lower(w.code), lower(s.code)`, params);
    }
    if (!can('GR.VIEW') || !query.warehouseId || !query.activeOnly) throw new ForbiddenException();
    return this.ds.query(`SELECT s.id, s.code, s.name, s.is_active AS "isActive" FROM storage_locations s WHERE ${filter} ORDER BY lower(s.code)`, params);
  }

  @Get(':id/history')
  @RequirePermissions('WAREHOUSE.VIEW')
  history(@Param('id', ParseIntPipe) id: number, @Query('before') before?: string) {
    const cursor = Number(before);
    return documentPage(this.ds.manager, 'STORAGE_LOCATION', id, 'history', Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined);
  }

  @Post()
  @RequirePermissions('WAREHOUSE.UPDATE')
  create(@Req() req: AuthedRequest, @Body() dto: StorageLocationDto) {
    return this.ds.transaction(async m => {
      await this.assertActiveWarehouse(m, dto.warehouseId);
      const after = { warehouseId: dto.warehouseId, code: dto.code.trim(), name: dto.name.trim(), description: trimmed(dto.description) };
      const [{ id }] = await m.query(`INSERT INTO storage_locations (warehouse_id, code, name, description, created_by, updated_by)
        VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`, [after.warehouseId, after.code, after.name, after.description, req.user.id]);
      await appendActivity(m, 'STORAGE_LOCATION', id, 'LOCATION_CREATED', req.user.id, undefined,
        { metadata: { after: { ...after, warehouseId: await this.warehouseRef(m, after.warehouseId) } } });
      return { id: id as number };
    });
  }

  @Patch(':id')
  @HttpCode(204)
  @RequirePermissions('WAREHOUSE.UPDATE')
  async update(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: StorageLocationDto) {
    await this.ds.transaction(async m => {
      const [row] = await m.query(`SELECT warehouse_id AS "warehouseId", code, name, description FROM storage_locations WHERE id = $1 FOR UPDATE`, [id]);
      if (!row) throw new NotFoundException();
      const next = { warehouseId: dto.warehouseId, code: dto.code.trim(), name: dto.name.trim(),
        description: dto.description === undefined ? row.description : trimmed(dto.description) };
      const fields = (Object.keys(next) as (keyof typeof next)[]).filter(key => next[key] !== row[key]);
      if (!fields.length) return;
      if (next.warehouseId !== row.warehouseId) {
        // STORAGE-LOC-001: from its first GR detail a location keeps its warehouse.
        const [{ used }] = await m.query(`SELECT ${storageLocationUsedSql('$1')} AS used`, [id]);
        if (used) throw new BusinessError('STORAGE_LOCATION_WAREHOUSE_LOCKED', 'This location is used on a goods receipt and keeps its warehouse');
        await this.assertActiveWarehouse(m, next.warehouseId);
      }
      await m.query(`UPDATE storage_locations SET warehouse_id = $2, code = $3, name = $4, description = $5, updated_at = now(), updated_by = $6
        WHERE id = $1`, [id, next.warehouseId, next.code, next.name, next.description, req.user.id]);
      const value = async (key: keyof typeof next, source: typeof next) => key === 'warehouseId' ? this.warehouseRef(m, source.warehouseId) : source[key];
      const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
      for (const key of fields) { before[key] = await value(key, row); after[key] = await value(key, next); }
      await appendActivity(m, 'STORAGE_LOCATION', id, 'LOCATION_UPDATED', req.user.id, undefined, { metadata: { before, after } });
    });
  }

  @Patch(':id/status')
  @HttpCode(204)
  @RequirePermissions('WAREHOUSE.UPDATE')
  async setStatus(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    await this.ds.transaction(async m => {
      const [row] = await m.query('SELECT warehouse_id, is_active FROM storage_locations WHERE id = $1 FOR UPDATE', [id]);
      if (!row) throw new NotFoundException();
      if (row.is_active === dto.isActive) return;
      if (dto.isActive) await this.assertActiveWarehouse(m, row.warehouse_id);
      await m.query('UPDATE storage_locations SET is_active = $2, updated_at = now(), updated_by = $3 WHERE id = $1', [id, dto.isActive, req.user.id]);
      await appendActivity(m, 'STORAGE_LOCATION', id, dto.isActive ? 'LOCATION_ENABLED' : 'LOCATION_DISABLED', req.user.id);
    });
  }

  private async assertActiveWarehouse(m: EntityManager, id: number) {
    const [warehouse] = await m.query('SELECT is_active FROM warehouses WHERE id = $1 FOR SHARE', [id]);
    if (!warehouse?.is_active) throw new BusinessError('WAREHOUSE_INACTIVE', 'Choose an active warehouse');
  }

  private async warehouseRef(m: EntityManager, id: number) {
    const [w] = await m.query('SELECT code, name FROM warehouses WHERE id = $1', [id]);
    return w ? { code: w.code, name: w.name } : null;
  }
}
