import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { EntityManager, FindOptionsWhere, Repository } from 'typeorm';
import { CodeNameDto } from "../../common/dto";
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { appendActivity, documentPage } from '../document-records/document-records';
import { Product, UnitOfMeasure, Warehouse } from './master-data.entities';
import { CatalogFacade } from './catalog.facade';
import { assertWarehouseCanDeactivate, CatalogSelectionDto, selectionFilter, selectionParams, StatusDto, updateCatalogStatus } from './catalog-status';
import { ProductUsage } from './product-usage';
import { assertActiveBranch, warehouseUsedSql } from './branches';
import { BusinessError } from '../workflow/workflow';

class UomDto {
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string | null;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(20) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(100) name!: string;
}

class CreateProductDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) partNumber!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(300) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiProperty() @IsInt() @Min(1) brandId!: number;
  @ApiProperty() @IsInt() unitOfMeasureId!: number;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isSerialTracked?: boolean;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
}
class UpdateProductDto extends PartialType(CreateProductDto, { skipNullProperties: false }) {}

class CreateWarehouseDto {
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string | null;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(50) code!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(200) name!: string;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
  /** BRANCH-001: required; it must be Active when chosen. */
  @ApiProperty() @IsInt() @Min(1) branchId!: number;
}
class UpdateWarehouseDto extends PartialType(CreateWarehouseDto) {}
class PartyDto extends CodeNameDto {
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string | null;
}

function selectionWhere<T extends { id: number; isActive: boolean }>(query: CatalogSelectionDto) {
  if (!query.activeOnly) return undefined;
  const where = [{ isActive: true }];
  return (query.includeId ? [...where, { id: query.includeId }] : where) as FindOptionsWhere<T>[];
}

@ApiTags('master-data')
@ApiBearerAuth()
@Controller()
export class MasterDataController {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Warehouse) private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(UnitOfMeasure) private readonly uoms: Repository<UnitOfMeasure>,
  ) {}

  @Get('units-of-measure')
  @RequirePermissions('PRODUCT.VIEW')
  listUoms(@Query() query: CatalogSelectionDto) {
    return this.uoms.find({ where: selectionWhere<UnitOfMeasure>(query), order: { code: 'ASC' } });
  }

  @Post('units-of-measure')
  @RequirePermissions('UOM.MANAGE')
  createUom(@Body() dto: UomDto) {
    return this.uoms.save(this.uoms.create({ code: dto.code.trim(), name: dto.name.trim(), description: dto.description }));
  }

  @Patch('units-of-measure/:id')
  @HttpCode(204)
  @RequirePermissions('UOM.MANAGE')
  async updateUom(@Param('id', ParseIntPipe) id: number, @Body() dto: UomDto) {
    const result = await this.uoms.update(id, { code: dto.code.trim(), name: dto.name.trim(), description: dto.description });
    if (!result.affected) throw new NotFoundException();
  }

  @Patch('units-of-measure/:id/status')
  @HttpCode(204)
  @RequirePermissions('UOM.MANAGE')
  setUomStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    return updateCatalogStatus(this.uoms.manager, 'units_of_measure', id, dto.isActive);
  }

  @Get('products')
  @RequirePermissions('PRODUCT.VIEW')
  listProducts(@Query() query: CatalogSelectionDto) {
    return this.products.find({ where: selectionWhere<Product>(query), relations: { unitOfMeasure: true }, order: { partNumber: 'ASC' } });
  }

  @Post('products')
  @RequirePermissions('PRODUCT.CREATE')
  createProduct(@Body() dto: CreateProductDto) {
    return this.products.manager.transaction(async m => {
      await CatalogFacade.assertActive(m, 'brand', dto.brandId);
      await CatalogFacade.assertActive(m, 'uom', dto.unitOfMeasureId);
      return m.getRepository(Product).save(m.getRepository(Product).create(dto));
    });
  }

  @Patch('products/:id')
  @RequirePermissions('PRODUCT.UPDATE')
  updateProduct(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    return this.products.manager.transaction(async (m) => {
      // Serialize identity edits and status changes with document references.
      const product = await m.getRepository(Product).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!product) throw new NotFoundException();
      ProductUsage.assertEditable(product, dto);
      const reactivating = dto.isActive === true && !product.isActive;
      if (reactivating || (dto.brandId !== undefined && dto.brandId !== product.brandId)) {
        await CatalogFacade.assertActive(m, 'brand', dto.brandId ?? product.brandId);
      }
      if (reactivating || (dto.unitOfMeasureId !== undefined && dto.unitOfMeasureId !== product.unitOfMeasureId)) {
        await CatalogFacade.assertActive(m, 'uom', dto.unitOfMeasureId ?? product.unitOfMeasureId);
      }
      return m.getRepository(Product).save(m.getRepository(Product).merge(product, dto));
    });
  }

  @Patch('products/:id/status')
  @RequirePermissions('PRODUCT.UPDATE')
  updateProductStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    return this.updateProduct(id, dto);
  }

  @Get('customers')
  @RequirePermissions('CUSTOMER.VIEW')
  listCustomers(@Query() query: CatalogSelectionDto) {
    return this.products.manager.query(`SELECT id, code, name, description, is_active AS "isActive" FROM customers
      WHERE ${selectionFilter} ORDER BY code`, selectionParams(query));
  }

  @Patch('customers/:id/status')
  @HttpCode(204)
  @RequirePermissions('CUSTOMER.UPDATE')
  setCustomersStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    return updateCatalogStatus(this.products.manager, 'customers', id, dto.isActive);
  }

  @Get('suppliers')
  @RequirePermissions('SUPPLIER.VIEW')
  listSuppliers(@Query() query: CatalogSelectionDto) {
    return this.products.manager.query(`SELECT id, code, name, description, is_active AS "isActive" FROM suppliers
      WHERE ${selectionFilter} ORDER BY code`, selectionParams(query));
  }

  @Patch('suppliers/:id/status')
  @HttpCode(204)
  @RequirePermissions('SUPPLIER.UPDATE')
  setSuppliersStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    return updateCatalogStatus(this.products.manager, 'suppliers', id, dto.isActive);
  }

  @Post("customers")
  @RequirePermissions("CUSTOMER.CREATE")
  async createCustomer(@Body() dto: PartyDto) {
    const [row] = await this.products.manager.query(`INSERT INTO customers (code, name, description) VALUES ($1, $2, $3) RETURNING id`, [dto.code.trim(), dto.name.trim(), dto.description]);
    return row;
  }

  @Post("suppliers")
  @RequirePermissions("SUPPLIER.CREATE")
  async createSupplier(@Body() dto: PartyDto) {
    const [row] = await this.products.manager.query(`INSERT INTO suppliers (code, name, description) VALUES ($1, $2, $3) RETURNING id`, [dto.code.trim(), dto.name.trim(), dto.description]);
    return row;
  }

  @Patch('customers/:id')
  @HttpCode(204)
  @RequirePermissions('CUSTOMER.UPDATE')
  async updateCustomer(@Param('id', ParseIntPipe) id: number, @Body() dto: PartyDto) {
    const [, count] = await this.products.manager.query(
      'UPDATE customers SET code = $2, name = $3, description = CASE WHEN $4 THEN $5 ELSE description END WHERE id = $1',
      [id, dto.code.trim(), dto.name.trim(), dto.description !== undefined, dto.description],
    );
    if (!count) throw new NotFoundException();
  }

  @Patch('suppliers/:id')
  @HttpCode(204)
  @RequirePermissions('SUPPLIER.UPDATE')
  async updateSupplier(@Param('id', ParseIntPipe) id: number, @Body() dto: PartyDto) {
    const [, count] = await this.products.manager.query(
      'UPDATE suppliers SET code = $2, name = $3, description = CASE WHEN $4 THEN $5 ELSE description END WHERE id = $1',
      [id, dto.code.trim(), dto.name.trim(), dto.description !== undefined, dto.description],
    );
    if (!count) throw new NotFoundException();
  }

  @Get('warehouses')
  @RequirePermissions('WAREHOUSE.VIEW')
  listWarehouses(@Query() query: CatalogSelectionDto) {
    // The branch is read with the warehouse (WAREHOUSE.VIEW is enough); `branchLocked` explains the locked field (BRANCH-002).
    return this.warehouses.manager.query(`SELECT w.id, w.code, w.name, w.description, w.is_active AS "isActive", w.branch_id AS "branchId",
        b.code AS "branchCode", b.name AS "branchName", b.is_active AS "branchActive", ${warehouseUsedSql('w.id')} AS "branchLocked"
      FROM warehouses w LEFT JOIN branches b ON b.id = w.branch_id
      WHERE NOT $1::boolean OR w.is_active OR w.id = $2::int ORDER BY w.code`, selectionParams(query));
  }

  @Get('warehouses/:id/history')
  @RequirePermissions('WAREHOUSE.VIEW')
  warehouseHistory(@Param('id', ParseIntPipe) id: number, @Query('before') before?: string) {
    const cursor = Number(before);
    return documentPage(this.warehouses.manager, 'WAREHOUSE', id, 'history', Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined);
  }

  @Post('warehouses')
  @RequirePermissions('WAREHOUSE.CREATE')
  createWarehouse(@Req() req: AuthedRequest, @Body() dto: CreateWarehouseDto) {
    return this.warehouses.manager.transaction(async m => {
      await assertActiveBranch(m, dto.branchId);
      const repo = m.getRepository(Warehouse);
      const saved = await repo.save(repo.create({ ...dto, description: dto.description?.trim() || null }));
      await appendActivity(m, 'WAREHOUSE', saved.id, 'WAREHOUSE_CREATED', req.user.id, undefined, { metadata: { after: {
        code: saved.code, name: saved.name, description: saved.description, branchId: await branchRef(m, saved.branchId) } } });
      return saved;
    });
  }

  @Patch('warehouses/:id')
  @RequirePermissions('WAREHOUSE.UPDATE')
  async updateWarehouse(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateWarehouseDto, statusOnly = false) {
    return this.warehouses.manager.transaction(async m => {
      const repo = m.getRepository(Warehouse);
      // Warehouse documents take this row FOR SHARE when they pick the warehouse, so the usage check below cannot race them.
      const warehouse = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!warehouse) throw new NotFoundException();
      if (dto.description !== undefined) dto.description = dto.description?.trim() || null;
      const branchId = dto.branchId ?? warehouse.branchId;
      // Editing requires a branch: a warehouse still unmapped after M2a gets one in the same save (Admin mapping, M2b).
      if (!statusOnly && branchId === null) throw new BusinessError('WAREHOUSE_BRANCH_REQUIRED', 'Choose the branch of the warehouse');
      const branchChanged = branchId !== warehouse.branchId;
      // The first mapping of an existing warehouse is allowed even if it is already used (BA R01): there is no branch to keep yet.
      if (branchChanged && warehouse.branchId !== null) {
        const [{ used }] = await m.query(`SELECT ${warehouseUsedSql('$1::int')} AS used`, [id]);
        if (used) throw new BusinessError('WAREHOUSE_BRANCH_LOCKED', 'The warehouse is used on warehouse documents; its branch cannot change');
      }
      if (branchChanged || (dto.isActive === true && !warehouse.isActive)) await assertActiveBranch(m, branchId);
      if (dto.isActive === false && warehouse.isActive) await assertWarehouseCanDeactivate(m, id);
      if (Object.keys(dto).length) await repo.update(id, dto);

      // Common Activity History (BA R04), in the same transaction; nothing is written when nothing changed.
      const fields = (['code', 'name', 'description'] as const).filter(key => dto[key] !== undefined && dto[key] !== warehouse[key]);
      if (fields.length || branchChanged) {
        const before: Record<string, unknown> = Object.fromEntries(fields.map(key => [key, warehouse[key]]));
        const after: Record<string, unknown> = Object.fromEntries(fields.map(key => [key, dto[key]]));
        if (branchChanged) { before.branchId = await branchRef(m, warehouse.branchId); after.branchId = await branchRef(m, branchId); }
        await appendActivity(m, 'WAREHOUSE', id, 'WAREHOUSE_UPDATED', req.user.id, undefined, { metadata: { before, after } });
      }
      if (dto.isActive !== undefined && dto.isActive !== warehouse.isActive) {
        await appendActivity(m, 'WAREHOUSE', id, dto.isActive ? 'WAREHOUSE_ENABLED' : 'WAREHOUSE_DISABLED', req.user.id);
      }
      return repo.merge(warehouse, dto);
    });
  }

  @Patch('warehouses/:id/status')
  @HttpCode(204)
  @RequirePermissions('WAREHOUSE.UPDATE')
  async updateWarehouseStatus(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto) {
    await this.updateWarehouse(req, id, dto, true);
  }
}

/** A branch as it reads in Activity History: `code (name)`; null while a warehouse is not mapped yet. */
async function branchRef(m: EntityManager, id: number | null) {
  if (id === null) return null;
  const [branch] = await m.query('SELECT code, name FROM branches WHERE id = $1', [id]);
  return branch ?? null;
}
