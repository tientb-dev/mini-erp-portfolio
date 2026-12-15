import { IsQuantity } from "../../common/quantity";
import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, ParseBoolPipe, ParseEnumPipe, ParseFilePipe, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, Req, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsBoolean, Max, IsDateString, Matches, IsIn, IsInt, IsOptional, IsNotEmpty, IsPositive, IsString, IsUUID, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { ProductChangeDto, SourceLineDto } from "../../common/dto";
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { ProcurementService, PR_SORT } from './procurement.service';
import { PrRoute } from './pr-candidates';
import { WORKFLOW_STEPS, WorkflowStep } from '../workflow/action-context';
import { FileInterceptor } from '@nestjs/platform-express';
import { dossierMaxFileBytes } from '../document-dossier/dossier-file-policy';
import { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { DossierUpdate, MAX_DOSSIER_ID, NewDossierUpdate } from '../document-dossier/dossier-update.dto';

export const dossierIdRange = {
  transform(value: number) {
    if (value < 1 || value > MAX_DOSSIER_ID) throw new BadRequestException('Dossier identifiers must be positive 32-bit integers');
    return value;
  },
};

export const dossierUpload = FileInterceptor('file', { limits: { fileSize: dossierMaxFileBytes() + 1, files: 1, parts: 2 } });
export function dossierFile(file: { name: string; stream: NodeJS.ReadableStream; mediaType: string; size: number }) {
  const name = encodeURIComponent(file.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  return new StreamableFile(file.stream as never, { type: file.mediaType, length: file.size, disposition: "attachment; filename*=UTF-8''" + name });
}
export const dossierUploadBody = { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } };

class PrListQuery {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn(['SALES_GOODS', 'MATERIAL']) category?: string;
  @IsOptional() @IsIn(['DRAFT','WAITING_FOR_APPROVE','WAITING_FOR_RECEIPT','DONE','REJECTED','CANCELED']) status?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) to?: string;
  @IsOptional() @IsIn(Object.keys(PR_SORT)) sort?: keyof typeof PR_SORT;
  @IsOptional() @IsIn(['asc','desc']) direction?: 'asc' | 'desc';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsIn([25,50,100]) size?: number;
}
class PoListQuery {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) supplierId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) buyerId?: number;
  @IsOptional() @IsIn(['DRAFT','WAITING_FOR_APPROVE','WAITING_FOR_CONFIRMATION','DONE','REJECTED','CANCELED']) status?: string;
  @IsOptional() @IsIn(['NOT_RECEIVED','PARTIALLY_RECEIVED','RECEIVED']) receipt?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) to?: string;
  /** COMMON-LIST-SOURCE-001: POs a GRR can be created from (GRR-SRC-01, OPEN_PO). */
  @IsOptional() @IsIn(['GRR']) eligibleFor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsIn([25,50,100]) size?: number;
}
class PickerQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) unitOfMeasureId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) excludeProductId?: number;
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) brandId?: number;
  @IsOptional() @IsIn(['code','name','brand','uom','description']) sort?: string;
  @IsOptional() @IsIn(['asc','desc']) direction?: 'asc' | 'desc';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsIn([25,50,100]) size?: number;
}
class PrRequestListQuery extends PrListQuery {
  @IsOptional() @IsIn(['true','false']) assignedToMe?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) salesContractId?: number;
}

export class PrNoteDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(4000) body!: string;
}
export class PrDecisionDto {
  @ApiProperty() @IsInt() @IsPositive() version!: number;
  @ApiProperty() @IsInt() @Min(0) round!: number;
  @ApiProperty({ enum: WORKFLOW_STEPS }) @IsIn(WORKFLOW_STEPS) step!: WorkflowStep;
}
class PrSubmitDto extends PrDecisionDto {
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) approverId!: number;
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) receiverId!: number;
}
export class PoSubmitDto extends PrDecisionDto {
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) approverId!: number;
}
export class PrRejectDto extends PrDecisionDto {
  @ApiProperty() @IsString() @IsNotEmpty() reason!: string;
}
export class PrReassignDto extends PrRejectDto {
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) assigneeId!: number;
}
/** BA-C3-07 (B22): every PR cancellation carries a reason. */
class PrCancelDto extends PrDecisionDto {
  @ApiProperty() @IsString() @IsNotEmpty() reason!: string;
}
export class CandidatePageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) candidateId?: number;
  @IsOptional() @IsIn(['REVIEW', 'APPROVAL', 'RECEIPT']) slot?: 'REVIEW' | 'APPROVAL' | 'RECEIPT';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
class CreatorCandidateQuery extends CandidatePageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) salesContractId!: number;
  @IsOptional() @IsIn(['SALES', 'PM']) route?: PrRoute;
  @Transform(({ value }) => value === 'null' ? null : Number(value))
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) ownerOrgUnitId?: number | null;
}
class NewPoCandidateQuery extends CandidatePageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) ownerOrgUnitId?: number;
}
export class SavedCandidateQuery extends CandidatePageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) version!: number;
}
export class ReassignCandidateQuery extends SavedCandidateQuery {
  @Type(() => Number) @IsInt() @Min(0) @Max(2147483647) round!: number;
  @IsIn(WORKFLOW_STEPS) step!: WorkflowStep;
}

class PrLineDto {
  @ApiPropertyOptional({ description: "Existing line id when editing; omit for a new line" }) @IsOptional() @IsInt() id?: number;
  @ApiPropertyOptional({ nullable: true, description: 'Required when submitting sales-goods PRs; optional for material PRs' }) @IsOptional() @IsInt() salesContractLineId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() productId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() temporaryProductId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() brandId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() supplierId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() unitOfMeasureId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() taxRateId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() requirementDescription?: string | null;
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() unitPrice?: string;
  @ApiProperty({ oneOf: [{ type: 'string' }, { type: 'number' }], description: 'Use a decimal string for exact input' })
  @ValidateIf((_, value: unknown) => typeof value !== 'string') @IsPositive() quantity!: number | string;
}
class PrDraftSelection {
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() name?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) requisitionDate?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) requiredDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() description?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() currencyId?: number;
  @ApiPropertyOptional({ enum: ['CATALOG', 'MANUAL'] }) @IsOptional() @IsIn(['CATALOG', 'MANUAL']) exchangeRateSource?: 'CATALOG' | 'MANUAL';
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() exchangeRate?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() refreshCatalogExchangeRate?: boolean;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) approverId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) receiverId?: number | null;
}
class CreatePrDto extends PrDraftSelection {
  @ApiPropertyOptional({ enum: ['SALES', 'PM'] }) @IsOptional() @IsIn(['SALES', 'PM']) route?: 'SALES' | 'PM';
  @ApiProperty() @IsInt() @IsPositive() salesContractId!: number;
  @ApiPropertyOptional({ enum: ['SALES_GOODS', 'MATERIAL'], default: 'SALES_GOODS' }) @IsOptional() @IsIn(['SALES_GOODS', 'MATERIAL']) category?: 'SALES_GOODS' | 'MATERIAL';
  @ApiPropertyOptional({ description: 'Purpose of use (materials; reference)' }) @IsOptional() @IsString() purpose?: string;
  @ApiProperty({ type: [PrLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => PrLineDto) lines!: PrLineDto[];
  @ApiPropertyOptional({ nullable: true, description: 'Owner unit (BA-OA3-06): omitted → primary unit; fixed after creation' })
  @IsOptional() @IsInt() ownerOrgUnitId?: number | null;
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** PO header (spec §6); omitted fields keep their value, `null` clears an optional one. */
class PoHeaderDto {
  @ApiPropertyOptional({ type: Number, nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) draftApproverId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() submitApproverId?: number;
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @Matches(DATE) @IsDateString({ strict: true }) orderDate?: string;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(DATE) @IsDateString({ strict: true }) expectedDeliveryDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() paymentTermId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() deliveryLocationId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(100) supplierContractNumber?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(300) supplierContact?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() description?: string | null;
  /** PURCHASE-TYPE-01/04: business data (not price), editable while the PO is editable; new PO defaults to DOMESTIC. */
  @ApiPropertyOptional({ enum: ['DOMESTIC', 'IMPORT'] }) @IsOptional() @IsIn(['DOMESTIC', 'IMPORT']) purchaseType?: 'DOMESTIC' | 'IMPORT';
  @ApiPropertyOptional({ enum: ['CATALOG', 'MANUAL'] }) @IsOptional() @IsIn(['CATALOG', 'MANUAL']) exchangeRateSource?: 'CATALOG' | 'MANUAL';
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() exchangeRate?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() refreshCatalogExchangeRate?: boolean;
}
/** PO line: price, tax and order description default from the PR line on a new line, unchanged on a retained one when omitted. */
class PoLineDto extends SourceLineDto {
  @ApiPropertyOptional({ type: ProductChangeDto }) @IsOptional() @ValidateNested() @Type(() => ProductChangeDto) productChange?: ProductChangeDto;
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() unitPrice?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() taxRateId?: number;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() orderDescription?: string | null;
}
class AssignNeedSupplierDto {
  @ApiProperty({ type: [Number] }) @ArrayNotEmpty() @IsInt({ each: true }) @IsPositive({ each: true }) lineIds!: number[];
  @ApiProperty() @IsInt() @IsPositive() supplierId!: number;
}

class CreatePoDto extends PoHeaderDto {
  @IsOptional() @ValidateNested() @Type(() => NewDossierUpdate) dossier?: NewDossierUpdate;
  @ApiProperty() @IsInt() supplierId!: number;
  @ApiPropertyOptional({ nullable: true, description: 'Owner unit: omitted → primary unit; fixed after creation' })
  @IsOptional() @IsInt() ownerOrgUnitId?: number | null;
  @ApiProperty({ type: [PoLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => PoLineDto) lines!: PoLineDto[];
}
class SaveNewPrDto extends CreatePrDto {
  @ApiProperty() @IsUUID('4') requestKey!: string;
  @ApiProperty() @IsBoolean() submit!: boolean;
  @ApiPropertyOptional({ type: NewDossierUpdate }) @IsOptional() @ValidateNested() @Type(() => NewDossierUpdate) dossier?: NewDossierUpdate;
}

class UpdatePrDto extends PrDraftSelection {
  @ApiProperty() @IsInt() version!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() purpose?: string;
  @ApiProperty({ type: [PrLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => PrLineDto) lines!: PrLineDto[];
  @ApiPropertyOptional({ type: DossierUpdate }) @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
}
class UpdatePoLineDto {
  @ApiPropertyOptional({ type: ProductChangeDto }) @IsOptional() @ValidateNested() @Type(() => ProductChangeDto) productChange?: ProductChangeDto;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() id?: number;
  @ApiPropertyOptional({ description: 'Required for a new PO line; optional on a retained line' })
  @ValidateIf((line: UpdatePoLineDto) => line.id === undefined || line.sourceLineId !== undefined)
  @IsInt() @IsPositive() sourceLineId?: number;
  @ApiProperty({ description: "QTY-001: positive, ≤ 2 decimals" }) @IsQuantity() quantity!: number;
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() unitPrice?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() taxRateId?: number;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() orderDescription?: string | null;
}
class UpdatePoDto extends PoHeaderDto {
  @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
  @ApiPropertyOptional({ description: 'Read-only after creation; a different value is rejected' }) @IsOptional() @IsInt() supplierId?: number;
  @ApiProperty({ type: [UpdatePoLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => UpdatePoLineDto) lines!: UpdatePoLineDto[];
  @ApiProperty() @IsInt() version!: number;
}
class SubmitEditedPrDto extends UpdatePrDto {
  @ApiProperty() @IsInt() @Min(0) round!: number;
  @ApiProperty({ enum: ['CREATE'] }) @IsIn(['CREATE']) step!: 'CREATE';
}

/** PR, PO: list, detail, create, workflow actions. */
@ApiTags('procurement')
@ApiBearerAuth()
@Controller()
export class ProcurementController {
  constructor(private readonly svc: ProcurementService) {}

  /** PR.VIEW with its Data Scope (filtered in the service); `salesContractId` only narrows the list. */
  @Get('purchase-requisitions')
  @RequirePermissions('PR.VIEW')
  listPrs(
    @Req() req: AuthedRequest,
    @Query() query: PrRequestListQuery,
  ) {
    const { assignedToMe, salesContractId, ...filters } = query;
    return this.svc.listPrs(req.user, assignedToMe === 'true', salesContractId, filters);
  }

  @Get('purchase-requisitions/assignment-candidates')
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  creatorCandidates(@Req() req: AuthedRequest, @Query() query: CreatorCandidateQuery) {
    return this.svc.listCreatorCandidates(req.user, query.salesContractId, query.route, query.ownerOrgUnitId, query);
  }

  /** PR.VIEW; outside its scope → 404 (BA-OA3-07). */
  @Get('purchase-requisitions/:id')
  @RequirePermissions('PR.VIEW')
  getPr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.getPr(req.user, id);
  }

  @Get('purchase-requisitions/catalog/dossier')
  @RequirePermissions('PR.CREATE')
  prDossierTemplate() { return this.svc.prDossierTemplate(); }

  @Get('purchase-requisitions/:id/dossier')
  @RequirePermissions('PR.VIEW')
  prDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.svc.prDossier(req.user, id);
  }

  @Put('purchase-requisitions/:id/dossier')
  @RequirePermissions('PR.DOSSIER_MANAGE')
  savePrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() body: DossierUpdate) {
    return this.svc.savePrDossier(req.user, id, body);
  }

  @Post('purchase-requisitions/dossier-staging/:key/:typeId')
  @RequirePermissions('PR.CREATE', 'PR.DOSSIER_MANAGE')
  @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  @UseInterceptors(dossierUpload)
  stageNewDossier(@Req() req: AuthedRequest, @Param('key', new ParseUUIDPipe({ version: '4' })) key: string,
    @Param('typeId', ParseIntPipe) typeId: number, @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.svc.stagePrDossier(req.user, key, typeId === 0 ? null : typeId, file); // 0 = supplemental file, as for PO
  }

  @Post('purchase-requisitions/:id/dossier/files/:typeId')
  @RequirePermissions('PR.DOSSIER_MANAGE')
  @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  @UseInterceptors(dossierUpload)
  stageExistingDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.svc.stagePrDossier(req.user, id, typeId === 0 ? null : typeId, file, session);
  }

  @Get('purchase-requisitions/dossier-staging/:key/:fileId')
  @RequirePermissions('PR.CREATE', 'PR.DOSSIER_MANAGE')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async downloadStagedDossier(@Req() req: AuthedRequest, @Param('key', new ParseUUIDPipe({ version: '4' })) key: string,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number) {
    return this.dossierDownload(await this.svc.downloadPrDossier(req.user, key, fileId));
  }

  @Get('purchase-requisitions/:id/dossier/files/:fileId')
  @RequirePermissions('PR.VIEW')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async downloadDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('session', new ParseUUIDPipe({ version: '4', optional: true })) session?: string) {
    return this.dossierDownload(await this.svc.downloadPrDossier(req.user, id, fileId, session));
  }

  private dossierDownload(file: Awaited<ReturnType<ProcurementService['downloadPrDossier']>>) {
    return dossierFile(file);
  }

  @Get('purchase-needs')
  @RequirePermissions('PO.CREATE', 'PO.VIEW_PRICE')
  purchaseNeeds(@Req() req: AuthedRequest,
    @Query('excludePurchaseOrderId', new ParseIntPipe({ optional: true })) excludePurchaseOrderId?: number) {
    return this.svc.purchaseNeeds(req.user, excludePurchaseOrderId);
  }

  @Post('purchase-needs/supplier')
  @RequirePermissions('PO.CREATE', 'PO.VIEW_PRICE')
  @HttpCode(204)
  assignNeedSupplier(@Req() req: AuthedRequest, @Body() dto: AssignNeedSupplierDto) {
    return this.svc.assignNeedSupplier(req.user, dto.lineIds, dto.supplierId);
  }

  @Get('purchase-requisitions/catalog/contracts')
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  prContracts(@Req() req: AuthedRequest, @Query() query: PickerQuery) {
    return this.svc.listPrContracts(req.user, query.q ?? '', query.page ?? 1);
  }

  @Get('product-picker/:source')
  @RequirePermissions('PRODUCT.VIEW')
  productPicker(@Param('source', new ParseEnumPipe({ main: 'main', temporary: 'temporary' })) source: 'main' | 'temporary',
    @Query() query: PickerQuery) {
    return this.svc.productPicker(source, query);
  }

  @Get('purchase-requisitions/catalog/suppliers')
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  prSuppliers(@Req() req: AuthedRequest, @Query('salesContractId', ParseIntPipe) contractId: number,
    @Query('route', new ParseEnumPipe({ SALES: 'SALES', PM: 'PM' }, { optional: true })) route?: PrRoute) {
    return this.svc.listPrSuppliers(req.user, contractId, route);
  }

  @Get('purchase-requisitions/:id/catalog/suppliers')
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  prEditSuppliers(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.listPrEditSuppliers(req.user, id);
  }

  @Get('purchase-orders')
  @RequirePermissions('PO.VIEW')
  listPos(@Req() req: AuthedRequest, @Query('assignedToMe', new ParseBoolPipe({ optional: true })) mine?: boolean) {
    return this.svc.listPos(req.user, mine ?? false);
  }

  @Get('purchase-orders/list')
  @RequirePermissions('PO.VIEW')
  poPage(@Req() req: AuthedRequest, @Query() query: PoListQuery) {
    return this.svc.poPage(req.user, query);
  }

  @Get('purchase-orders/filter-options')
  @RequirePermissions('PO.VIEW')
  poFilterOptions(@Req() req: AuthedRequest) {
    return this.svc.poFilterOptions(req.user);
  }

  @Get('purchase-orders/new/candidates')
  @RequirePermissions('PO.CREATE', 'PO.VIEW_PRICE')
  newPoCandidates(@Req() req: AuthedRequest, @Query() query: NewPoCandidateQuery) {
    return this.svc.newPoCandidates(req.user, query.ownerOrgUnitId, query);
  }

  @Get('purchase-orders/catalog/dossier')
  @RequirePermissions('PO.CREATE')
  poDossierTemplate(@Req() req: AuthedRequest, @Query('ownerOrgUnitId', new ParseIntPipe({ optional: true })) owner?: number) {
    return this.svc.poDossierTemplate(req.user, owner);
  }

  @Get('purchase-orders/:id/dossier')
  @RequirePermissions('PO.VIEW')
  poDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.svc.poDossier(req.user, id);
  }

  @Put('purchase-orders/:id/dossier')
  @RequirePermissions('PO.VIEW', 'PO.DOSSIER_MANAGE')
  savePoDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() body: DossierUpdate) {
    return this.svc.savePoDossier(req.user, id, body);
  }

  @Post('purchase-orders/dossier-staging/:session/:typeId')
  @RequirePermissions('PO.CREATE', 'PO.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload)
  stageNewPoDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('ownerOrgUnitId', new ParseIntPipe({ optional: true })) owner: number | undefined,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.svc.stagePoDossier(req.user, null, typeId === 0 ? null : typeId, session, file, owner);
  }

  @Post('purchase-orders/:id/dossier/files/:typeId')
  @RequirePermissions('PO.VIEW', 'PO.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload)
  stageSavedPoDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.svc.stagePoDossier(req.user, id, typeId === 0 ? null : typeId, session, file);
  }

  @Get('purchase-orders/dossier-staging/:session/:fileId')
  @RequirePermissions('PO.CREATE', 'PO.DOSSIER_MANAGE')
  async downloadNewPoDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number,
    @Query('ownerOrgUnitId', new ParseIntPipe({ optional: true })) owner?: number) {
    return this.dossierDownload(await this.svc.downloadPoDossier(req.user, null, fileId, session, owner));
  }

  @Get('purchase-orders/:id/dossier/files/:fileId')
  @RequirePermissions('PO.VIEW')
  async downloadSavedPoDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number,
    @Query('session', new ParseUUIDPipe({ version: '4', optional: true })) session?: string) {
    return this.dossierDownload(await this.svc.downloadPoDossier(req.user, id, fileId, session));
  }

  @Get('purchase-orders/:id')
  @RequirePermissions('PO.VIEW')
  getPo(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.getPo(req.user, id);
  }

  @Post('purchase-requisitions')
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  createPr(@Req() req: AuthedRequest, @Body() dto: CreatePrDto) {
    return this.svc.createPurchaseRequisition(req.user, dto.salesContractId, dto.lines, dto.category, dto.purpose, dto.route, dto);
  }

  @Post('purchase-requisitions/save-new')
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  saveNewPr(@Req() req: AuthedRequest, @Body() dto: SaveNewPrDto) {
    return this.svc.saveNewPr(req.user, dto);
  }

  @Patch('purchase-requisitions/:id')
  @HttpCode(204)
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  updatePr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePrDto) {
    return this.svc.updatePurchaseRequisition(req.user, id, dto.version, dto.lines, dto);
  }

  @Patch('purchase-requisitions/:id/submit-edited')
  @HttpCode(204)
  @RequirePermissions('PR.CREATE', 'PR.VIEW_PRICE')
  submitEdited(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SubmitEditedPrDto) {
    return this.svc.submitEditedPr(req.user, id, dto);
  }

  @Get('purchase-requisitions/:id/lines')
  @RequirePermissions('PR.VIEW')
  prLines(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.prLines(req.user, id);
  }

  @Post('purchase-orders')
  @RequirePermissions('PO.CREATE', 'PO.VIEW_PRICE')
  createPo(@Req() req: AuthedRequest, @Body() dto: CreatePoDto) {
    const { supplierId, lines, ...header } = dto;
    return this.svc.createPurchaseOrder(req.user, supplierId, lines, header);
  }

  @Patch('purchase-orders/:id')
  @HttpCode(204)
  @RequirePermissions('PO.CREATE', 'PO.VIEW_PRICE')
  updatePo(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePoDto) {
    const { supplierId, lines, version, ...header } = dto;
    return this.svc.updatePurchaseOrder(req.user, id, version, supplierId, lines, header);
  }

  @Get('purchase-orders/:id/lines')
  @RequirePermissions('PO.VIEW')
  poLines(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.poLines(req.user, id);
  }

  @Get('purchase-orders/:id/notes')
  @RequirePermissions('PO.VIEW')
  poNotes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.svc.poNotes(req.user, id, before);
  }

  @Post('purchase-orders/:id/notes')
  @HttpCode(204)
  @RequirePermissions('PO.VIEW')
  addPoNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrNoteDto) {
    return this.svc.addPoNote(req.user, id, dto.body);
  }

  @Post('purchase-requisitions/:id/notes')
  @HttpCode(204)
  @RequirePermissions('PR.VIEW')
  addNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrNoteDto) {
    return this.svc.addPrNote(req.user, id, dto.body);
  }

  @Get('purchase-requisitions/:id/notes')
  @RequirePermissions('PR.VIEW')
  listNotes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.svc.readPrRecords(req.user, id, 'notes', before);
  }

  @Get('purchase-requisitions/:id/history')
  @RequirePermissions('PR.VIEW')
  listHistory(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.svc.readPrRecords(req.user, id, 'history', before);
  }
  @Get('pr-notifications')
  listNotifications(@Req() req: AuthedRequest) {
    return this.svc.listPrNotifications(req.user.id);
  }

  @Patch('pr-notifications/:id/read')
  @HttpCode(204)
  readNotification(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.readPrNotification(req.user.id, id);
  }

  @Post('purchase-requisitions/:id/submit')
  @HttpCode(204)
  @RequirePermissions('PR.CREATE')
  submitPr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrSubmitDto) {
    return this.svc.submitPr(id, req.user, dto);
  }

  @Get('purchase-requisitions/:id/candidates')
  @RequirePermissions('PR.CREATE')
  listPrCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: SavedCandidateQuery) {
    return this.svc.listPrCandidates(id, req.user, query.version, query);
  }

  @Get('purchase-requisitions/:id/reassignment-candidates')
  @RequirePermissions('PR.VIEW')
  reassignmentCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: ReassignCandidateQuery) {
    return this.svc.prReassignmentCandidates(id, req.user, query, query);
  }

  @Post('purchase-requisitions/:id/reassign')
  @HttpCode(204)
  @RequirePermissions('PR.VIEW')
  reassignPr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrReassignDto) {
    return this.svc.reassignPr(id, req.user, dto);
  }

  @Post('purchase-requisitions/:id/approve')
  @HttpCode(204)
  @RequirePermissions('PR.VIEW')
  approvePr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.svc.actOnPr(id, req.user, 'approve', dto);
  }

  @Post('purchase-requisitions/:id/receive')
  @HttpCode(204)
  @RequirePermissions('PR.VIEW')
  receivePr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.svc.actOnPr(id, req.user, 'receive', dto);
  }

  @Post('purchase-requisitions/:id/reject')
  @HttpCode(204)
  @RequirePermissions('PR.VIEW')
  rejectPR(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.svc.actOnPr(id, req.user, 'reject', dto, dto.reason);
  }

  @Post('purchase-requisitions/:id/recall')
  @HttpCode(204)
  @RequirePermissions('PR.CREATE')
  recallPR(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.svc.actOnPr(id, req.user, 'recall', dto, dto.reason);
  }

  @Post('purchase-requisitions/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('PR.CREATE')
  cancelPR(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrCancelDto) {
    return this.svc.actOnPr(id, req.user, 'cancel', dto, dto.reason);
  }

  @Get('purchase-orders/:id/candidates')
  @RequirePermissions('PO.CREATE')
  listPoCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: SavedCandidateQuery) {
    return this.svc.poCandidates(req.user, id, query.version, query);
  }

  @Get('purchase-orders/:id/reassignment-candidates')
  @RequirePermissions('PO.VIEW')
  poReassignmentCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: ReassignCandidateQuery) {
    return this.svc.poReassignmentCandidates(id, req.user, query, query);
  }

  @Get('purchase-orders/:id/history')
  @RequirePermissions('PO.VIEW')
  poHistory(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.svc.readPoHistory(req.user, id, before);
  }

  @Get('po-notifications')
  listPoNotifications(@Req() req: AuthedRequest) {
    return this.svc.listPoNotifications(req.user.id);
  }

  @Patch('po-notifications/:id/read')
  @HttpCode(204)
  readPoNotification(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.readPoNotification(req.user.id, id);
  }

  @Post('purchase-orders/:id/submit')
  @HttpCode(204)
  @RequirePermissions('PO.CREATE')
  submitPo(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PoSubmitDto) {
    return this.svc.submitPo(id, req.user, dto);
  }

  @Post('purchase-orders/:id/approve')
  @HttpCode(204)
  @RequirePermissions('PO.APPROVE')
  approvePo(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.svc.actOnPo(id, req.user, 'approve', dto);
  }

  @Post('purchase-orders/:id/reject')
  @HttpCode(204)
  @RequirePermissions('PO.APPROVE')
  rejectPO(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.svc.actOnPo(id, req.user, 'reject', dto, dto.reason);
  }

  @Post('purchase-orders/:id/confirm')
  @HttpCode(204)
  @RequirePermissions('PO.CREATE')
  confirmPo(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.svc.actOnPo(id, req.user, 'confirm', dto);
  }

  @Post('purchase-orders/:id/recall')
  @HttpCode(204)
  @RequirePermissions('PO.CREATE')
  recallPO(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.svc.actOnPo(id, req.user, 'recall', dto, dto.reason);
  }

  @Post('purchase-orders/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('PO.CREATE')
  cancelPO(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.svc.actOnPo(id, req.user, 'cancel', dto, dto.reason);
  }

  @Post('purchase-orders/:id/reassign')
  @HttpCode(204)
  @RequirePermissions('PO.VIEW')
  reassignPo(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrReassignDto) {
    return this.svc.reassignPo(id, req.user, dto);
  }
}
