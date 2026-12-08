import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { appendActivity, documentPage } from '../document-records/document-records';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { BusinessError } from '../workflow/workflow';
import { CatalogSelectionDto, StatusDto } from './catalog-status';

class BranchDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(50) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(200) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
}

/** A warehouse counts as used from its first warehouse document in any status, Canceled and finished included (BRANCH-002). */
export const warehouseUsedSql = (id: string) => `(EXISTS (SELECT 1 FROM goods_receipt_requests WHERE warehouse_id = ${id})
  OR EXISTS (SELECT 1 FROM goods_receipts WHERE warehouse_id = ${id})
  OR EXISTS (SELECT 1 FROM goods_issue_requests WHERE warehouse_id = ${id})
  OR EXISTS (SELECT 1 FROM goods_issues WHERE warehouse_id = ${id}))`;

/**
 * A branch picked for new configuration must be Active. FOR SHARE serializes with deactivation (FOR UPDATE), so a
 * branch can never end Inactive while it has an Active warehouse (I-BR-09).
 */
export async function assertActiveBranch(m: EntityManager, id: number | null) {
  const [branch] = id ? await m.query('SELECT is_active FROM branches WHERE id = $1 FOR SHARE', [id]) : [];
  if (!branch?.is_active) throw new BusinessError('BRANCH_INACTIVE', 'Choose an active branch for the warehouse');
}

const COLUMNS = `b.id, b.code, b.name, b.address, b.description, b.is_active AS "isActive",
  coalesce((SELECT array_agg(w.code ORDER BY w.code) FROM warehouses w WHERE w.branch_id = b.id AND w.is_active), '{}') AS "activeWarehouses"`;
const trimmed = (value?: string | null) => value?.trim() || null;

/** Branch catalog (BRANCH-001/002, ADR-0019 §3): Common Master Data, no delete, no hierarchy, never a scope. */
@ApiTags('master-data')
@ApiBearerAuth()
@Controller('branches')
export class BranchController {
  constructor(private readonly ds: DataSource) {}

  /**
   * Admin list with BRANCH.VIEW. Warehouse editors (WAREHOUSE.CREATE/UPDATE, BA R03) get only the selector lookup:
   * `activeOnly`, reference fields only, and `includeId` only for a branch a warehouse already uses — which /warehouses shows them anyway.
   */
  @Get()
  list(@Req() req: AuthedRequest, @Query() query: CatalogSelectionDto) {
    const can = (code: string) => req.user.permissions.includes(code);
    const params = [query.activeOnly ?? false, query.includeId ?? null];
    if (can('BRANCH.VIEW')) {
      return this.ds.query(`SELECT ${COLUMNS} FROM branches b WHERE NOT $1::boolean OR b.is_active OR b.id = $2::int ORDER BY lower(b.code)`, params);
    }
    if (!query.activeOnly || !(can('WAREHOUSE.CREATE') || can('WAREHOUSE.UPDATE'))) throw new ForbiddenException();
    return this.ds.query(`SELECT b.id, b.code, b.name, b.is_active AS "isActive" FROM branches b
      WHERE b.is_active OR (b.id = $1::int AND EXISTS (SELECT 1 FROM warehouses w WHERE w.branch_id = b.id))
      ORDER BY lower(b.code)`, [query.includeId ?? null]);
  }

  @Get(':id/history')
  @RequirePermissions('BRANCH.VIEW')
  history(@Param('id', ParseIntPipe) id: number, @Query('before') before?: string) {
    const cursor = Number(before);
    return documentPage(this.ds.manager, 'BRANCH', id, 'history', Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined);
  }

  @Post()
  @RequirePermissions('BRANCH.CREATE')
  create(@Req() req: AuthedRequest, @Body() dto: BranchDto) {
    return this.ds.transaction(async m => {
      const after = { code: dto.code.trim(), name: dto.name.trim(), address: trimmed(dto.address), description: trimmed(dto.description) };
      const [{ id }] = await m.query(`INSERT INTO branches (code, name, address, description, created_by, updated_by)
        VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`, [after.code, after.name, after.address, after.description, req.user.id]);
      await appendActivity(m, 'BRANCH', id, 'BRANCH_CREATED', req.user.id, undefined, { metadata: { after } });
      return { id: id as number };
    });
  }

  @Patch(':id')
  @HttpCode(204)
  @RequirePermissions('BRANCH.UPDATE')
  async update(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: BranchDto) {
    await this.ds.transaction(async m => {
      const [row] = await m.query('SELECT code, name, address, description FROM branches WHERE id = $1 FOR UPDATE', [id]);
      if (!row) throw new NotFoundException();
      const next = { code: dto.code.trim(), name: dto.name.trim(),
        address: dto.address === undefined ? row.address : trimmed(dto.address),
        description: dto.description === undefined ? row.description : trimmed(dto.description) };
      const fields = (Object.keys(next) as (keyof typeof next)[]).filter(key => next[key] !== row[key]);
      if (!fields.length) return;
      await m.query(`UPDATE branches SET code = $2, name = $3, address = $4, description = $5, updated_at = now(), updated_by = $6
        WHERE id = $1`, [id, next.code, next.name, next.address, next.description, req.user.id]);
      await appendActivity(m, 'BRANCH', id, 'BRANCH_UPDATED', req.user.id, undefined, { metadata: {
        before: Object.fromEntries(fields.map(key => [key, row[key]])), after: Object.fromEntries(fields.map(key => [key, next[key]])) } });
    });
  }

  @Patch(':id/status')
  @HttpCode(204)
  @RequirePermissions('BRANCH.UPDATE')
  async setStatus(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    await this.ds.transaction(async m => {
      const [row] = await m.query('SELECT is_active FROM branches WHERE id = $1 FOR UPDATE', [id]);
      if (!row) throw new NotFoundException();
      if (row.is_active === dto.isActive) return;
      if (!dto.isActive) {
        const [{ codes }] = await m.query(`SELECT array_agg(code ORDER BY code) AS codes FROM warehouses WHERE branch_id = $1 AND is_active`, [id]);
        if (codes) throw new BusinessError('BRANCH_HAS_ACTIVE_WAREHOUSE',
          `The branch still has active warehouses: ${codes.join(', ')}`);
      }
      await m.query('UPDATE branches SET is_active = $2, updated_at = now(), updated_by = $3 WHERE id = $1', [id, dto.isActive, req.user.id]);
      await appendActivity(m, 'BRANCH', id, dto.isActive ? 'BRANCH_ENABLED' : 'BRANCH_DISABLED', req.user.id);
    });
  }
}
