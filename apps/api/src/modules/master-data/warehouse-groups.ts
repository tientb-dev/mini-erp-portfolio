import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { appendActivity, documentPage } from '../document-records/document-records';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { BusinessError } from '../workflow/workflow';
import { CatalogSelectionDto, StatusDto } from './catalog-status';

class WarehouseGroupDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(50) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
}
class ProjectWarehouseGroupDto {
  @ApiProperty() @IsInt() @Min(1) warehouseGroupId!: number;
}

/**
 * A warehouse group picked for a warehouse must be Active. FOR SHARE serializes with deactivation (FOR UPDATE), so a group
 * never ends Inactive while it has an Active warehouse (WH-GROUP-003).
 */
export async function assertActiveWarehouseGroup(m: EntityManager, id: number) {
  const [group] = await m.query('SELECT is_active FROM warehouse_groups WHERE id = $1 FOR SHARE', [id]);
  if (!group?.is_active) throw new BusinessError('WAREHOUSE_GROUP_INACTIVE', 'Choose an active warehouse group for the warehouse');
}

/**
 * Inbound and outbound documents related to a group (BA O1): GRR/GR/GI at one of its warehouses, any status, Canceled included.
 * shortcut: GIR still holds a physical warehouse until INV5.3 (W3); then it is matched on its own `warehouse_group_id`.
 */
const groupUsedSql = `EXISTS (SELECT 1 FROM warehouses w WHERE w.warehouse_group_id = $1 AND (
  EXISTS (SELECT 1 FROM goods_receipt_requests WHERE warehouse_id = w.id) OR EXISTS (SELECT 1 FROM goods_receipts WHERE warehouse_id = w.id)
  OR EXISTS (SELECT 1 FROM goods_issue_requests WHERE warehouse_id = w.id) OR EXISTS (SELECT 1 FROM goods_issues WHERE warehouse_id = w.id)))`;

const COLUMNS = `g.id, g.code, g.name, g.description, g.is_active AS "isActive", g.is_project AS "isProject",
  ${groupUsedSql.replaceAll('$1', 'g.id')} AS "codeLocked",
  coalesce((SELECT array_agg(w.code ORDER BY w.code) FROM warehouses w WHERE w.warehouse_group_id = g.id AND w.is_active), '{}') AS "activeWarehouses"`;
const trimmed = (value?: string | null) => value?.trim() || null;

/** Warehouse Group catalog (WH-GROUP-001…003, ADR-0021 §1–2): Common Master Data like Branch; no delete, no hierarchy, never a scope. */
@ApiTags('master-data')
@ApiBearerAuth()
@Controller('warehouse-groups')
export class WarehouseGroupController {
  constructor(private readonly ds: DataSource) {}

  /**
   * Admin list with WAREHOUSE_GROUP.VIEW. Warehouse editors (WAREHOUSE.CREATE/UPDATE) get only the selector lookup, as for
   * Branch (BA R03): `activeOnly`, reference fields only, and `includeId` only for a group a warehouse already uses.
   */
  @Get()
  list(@Req() req: AuthedRequest, @Query() query: CatalogSelectionDto) {
    const can = (code: string) => req.user.permissions.includes(code);
    const params = [query.activeOnly ?? false, query.includeId ?? null];
    if (can('WAREHOUSE_GROUP.VIEW')) {
      return this.ds.query(`SELECT ${COLUMNS} FROM warehouse_groups g WHERE NOT $1::boolean OR g.is_active OR g.id = $2::int ORDER BY lower(g.code)`, params);
    }
    if (!query.activeOnly || !(can('WAREHOUSE.CREATE') || can('WAREHOUSE.UPDATE'))) throw new ForbiddenException();
    return this.ds.query(`SELECT g.id, g.code, g.name, g.is_active AS "isActive" FROM warehouse_groups g
      WHERE g.is_active OR (g.id = $1::int AND EXISTS (SELECT 1 FROM warehouses w WHERE w.warehouse_group_id = g.id))
      ORDER BY lower(g.code)`, [query.includeId ?? null]);
  }

  /** The Project Warehouse Group and whether it can still change (BA O1); `locked` names why not. */
  @Get('project')
  @RequirePermissions('WAREHOUSE_GROUP.VIEW')
  async project() {
    const [current] = await this.ds.query(`SELECT g.id, g.code, g.name, ${groupUsedSql.replaceAll('$1', 'g.id')} AS locked
      FROM warehouse_groups g WHERE g.is_project`);
    return current ?? null;
  }

  /** WH-GROUP-002/003 (BA O1): set first, or move only while no inbound/outbound document relates to the current group. */
  @Put('project')
  @HttpCode(204)
  @RequirePermissions('WAREHOUSE_GROUP.UPDATE')
  async setProject(@Req() req: AuthedRequest, @Body() dto: ProjectWarehouseGroupDto) {
    await this.ds.transaction(async m => {
      // GRR create/edit/submit read the project group FOR SHARE (CatalogFacade.assertInboundWarehouse): this lock serializes with them.
      const [current] = await m.query('SELECT id FROM warehouse_groups WHERE is_project FOR UPDATE');
      if (current?.id === dto.warehouseGroupId) return;
      const [target] = await m.query('SELECT is_active FROM warehouse_groups WHERE id = $1 FOR UPDATE', [dto.warehouseGroupId]);
      if (!target) throw new NotFoundException();
      if (!target.is_active) throw new BusinessError('WAREHOUSE_GROUP_INACTIVE', 'Choose an active warehouse group');
      if (current) {
        const [{ used }] = await m.query(`SELECT ${groupUsedSql} AS used`, [current.id]);
        if (used) throw new BusinessError('PROJECT_WAREHOUSE_GROUP_LOCKED',
          'Inbound or outbound documents already relate to the project warehouse group; it cannot change');
        await m.query('UPDATE warehouse_groups SET is_project = false, updated_at = now(), updated_by = $2 WHERE id = $1', [current.id, req.user.id]);
        await appendActivity(m, 'WAREHOUSE_GROUP', current.id, 'PROJECT_GROUP_UNSET', req.user.id);
      }
      await m.query('UPDATE warehouse_groups SET is_project = true, updated_at = now(), updated_by = $2 WHERE id = $1', [dto.warehouseGroupId, req.user.id]);
      await appendActivity(m, 'WAREHOUSE_GROUP', dto.warehouseGroupId, 'PROJECT_GROUP_SET', req.user.id);
    });
  }

  @Get(':id/history')
  @RequirePermissions('WAREHOUSE_GROUP.VIEW')
  history(@Param('id', ParseIntPipe) id: number, @Query('before') before?: string) {
    const cursor = Number(before);
    return documentPage(this.ds.manager, 'WAREHOUSE_GROUP', id, 'history', Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined);
  }

  @Post()
  @RequirePermissions('WAREHOUSE_GROUP.CREATE')
  create(@Req() req: AuthedRequest, @Body() dto: WarehouseGroupDto) {
    return this.ds.transaction(async m => {
      const after = { code: dto.code.trim(), name: dto.name.trim(), description: trimmed(dto.description) };
      const [{ id }] = await m.query(`INSERT INTO warehouse_groups (code, name, description, created_by, updated_by)
        VALUES ($1, $2, $3, $4, $4) RETURNING id`, [after.code, after.name, after.description, req.user.id]);
      await appendActivity(m, 'WAREHOUSE_GROUP', id, 'GROUP_CREATED', req.user.id, undefined, { metadata: { after } });
      return { id: id as number };
    });
  }

  @Patch(':id')
  @HttpCode(204)
  @RequirePermissions('WAREHOUSE_GROUP.UPDATE')
  async update(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: WarehouseGroupDto) {
    await this.ds.transaction(async m => {
      const [row] = await m.query('SELECT code, name, description FROM warehouse_groups WHERE id = $1 FOR UPDATE', [id]);
      if (!row) throw new NotFoundException();
      const next = { code: dto.code.trim(), name: dto.name.trim(),
        description: dto.description === undefined ? row.description : trimmed(dto.description) };
      const fields = (Object.keys(next) as (keyof typeof next)[]).filter(key => next[key] !== row[key]);
      if (!fields.length) return;
      // INV5.1a BA: the code is fixed once any inbound/outbound document (canceled or finished included) relates to the group.
      if (fields.includes('code') && (await m.query(`SELECT ${groupUsedSql} AS used`, [id]))[0].used) {
        throw new BusinessError('WAREHOUSE_GROUP_CODE_LOCKED', 'Inbound or outbound documents relate to the warehouse group; its code cannot change');
      }
      await m.query(`UPDATE warehouse_groups SET code = $2, name = $3, description = $4, updated_at = now(), updated_by = $5
        WHERE id = $1`, [id, next.code, next.name, next.description, req.user.id]);
      await appendActivity(m, 'WAREHOUSE_GROUP', id, 'GROUP_UPDATED', req.user.id, undefined, { metadata: {
        before: Object.fromEntries(fields.map(key => [key, row[key]])), after: Object.fromEntries(fields.map(key => [key, next[key]])) } });
    });
  }

  @Patch(':id/status')
  @HttpCode(204)
  @RequirePermissions('WAREHOUSE_GROUP.UPDATE')
  async setStatus(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    await this.ds.transaction(async m => {
      const [row] = await m.query('SELECT is_active, is_project FROM warehouse_groups WHERE id = $1 FOR UPDATE', [id]);
      if (!row) throw new NotFoundException();
      if (row.is_active === dto.isActive) return;
      if (!dto.isActive) {
        if (row.is_project) throw new BusinessError('WAREHOUSE_GROUP_IS_PROJECT', 'The project warehouse group cannot be deactivated');
        const [{ codes }] = await m.query(`SELECT array_agg(code ORDER BY code) AS codes FROM warehouses WHERE warehouse_group_id = $1 AND is_active`, [id]);
        if (codes) throw new BusinessError('WAREHOUSE_GROUP_HAS_ACTIVE_WAREHOUSE', `The warehouse group still has active warehouses: ${codes.join(', ')}`);
      }
      await m.query('UPDATE warehouse_groups SET is_active = $2, updated_at = now(), updated_by = $3 WHERE id = $1', [id, dto.isActive, req.user.id]);
      await appendActivity(m, 'WAREHOUSE_GROUP', id, dto.isActive ? 'GROUP_ENABLED' : 'GROUP_DISABLED', req.user.id);
    });
  }
}
