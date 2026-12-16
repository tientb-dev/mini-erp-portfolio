import { Body, Controller, Get, Header, HttpCode, Param, ParseFilePipe, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, Req,
  UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayNotEmpty, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsPositive, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { ProductChangeDto, SourceLineDto } from '../../common/dto';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import { CandidatePageQuery, dossierFile, dossierIdRange, dossierUpload, dossierUploadBody, PoSubmitDto, PrDecisionDto, PrNoteDto,
  PrReassignDto, PrRejectDto, ReassignCandidateQuery, SavedCandidateQuery } from '../procurement/procurement.controller';
import { GrService } from './gr.service';
import { GrrService } from './grr.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** GRR line finance (03 GRR-FIN-03/04): omitted = keep; `null` = chưa khai báo. Values are decimal strings validated in the service. */
class GrrLineFinanceDto {
  @ApiPropertyOptional({ type: String, nullable: true, description: 'DOMESTIC VAT rate %' }) @IsOptional() @IsString() taxRate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'IMPORT duty (VND)' }) @IsOptional() @IsString() importDutyAmount?: string | null;
}
class GrrLineDto extends SourceLineDto {
  @ApiPropertyOptional({ type: ProductChangeDto }) @IsOptional() @ValidateNested() @Type(() => ProductChangeDto) productChange?: ProductChangeDto;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() taxRate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() importDutyAmount?: string | null;
}
/** Invoice/customs (GRR-DOCINFO-01, business data) and header finance (IMPORT); purchase type is never accepted (PURCHASE-TYPE-05). */
class GrrHeaderFieldsDto {
  @ApiPropertyOptional({ type: Number, nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) draftApproverId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(50) invoiceNumber?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(20) invoiceSeries?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(DATE) @IsDateString({ strict: true }) invoiceDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() hasCustomsDeclaration?: boolean;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(50) customsDeclarationNumber?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(DATE) @IsDateString({ strict: true }) customsDeclarationDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(20) customsTypeCode?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(500) noDeclarationReason?: string | null;
  /** INB-DESC-01: optional Diễn giải, never inherited; omitted = unchanged, blank = cleared. */
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 }) @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() exchangeRate?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() importVatAmount?: string | null;
}
class GrrApproveLineDto extends GrrLineFinanceDto {
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) id!: number;
}
/** Approve with finance completion (GRR-FIN-07, ADR-0020 §11): one transaction with the decision. */
class GrrApproveDto extends PrDecisionDto {
  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() exchangeRate?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() importVatAmount?: string | null;
  @ApiPropertyOptional({ type: [GrrApproveLineDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => GrrApproveLineDto) lines?: GrrApproveLineDto[];
}

class CreateGrrDto extends GrrHeaderFieldsDto {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) purchaseOrderId!: number;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) warehouseId!: number;
  @ApiProperty({ type: [GrrLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => GrrLineDto) lines!: GrrLineDto[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() @Max(2147483647) submitApproverId?: number;
  @ApiPropertyOptional({ type: NewDossierUpdate }) @IsOptional() @ValidateNested() @Type(() => NewDossierUpdate) dossier?: NewDossierUpdate;
}
class UpdateGrrDto extends GrrHeaderFieldsDto {
  @ApiProperty() @IsInt() version!: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(2147483647) warehouseId?: number;
  @ApiProperty({ type: [GrrLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => GrrLineDto) lines!: GrrLineDto[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() @Max(2147483647) submitApproverId?: number;
  @ApiPropertyOptional({ type: DossierUpdate }) @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
}
class DocListQuery {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn(['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId?: number;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() assignedToMe?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsIn([25, 50, 100]) size?: number;
}
class GrrListQuery extends DocListQuery {
  @IsOptional() @IsIn(['DOMESTIC', 'IMPORT']) purchaseType?: string;
  /** COMMON-LIST-SOURCE-001: GRRs a GR can be created from (GR_SOURCE_OPEN). */
  @IsOptional() @IsIn(['GR']) eligibleFor?: string;
}
class NewGrrCandidateQuery extends CandidatePageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId!: number;
}
class GrrCandidateQuery extends SavedCandidateQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId?: number;
}
/** GR-CREATE-01: a detail of the PNK being created (ĐNNK line + unit); same fields as DetailDto. */
class NewGrDetailDto {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) sourceLineId!: number;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) unit!: number;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(100) serialNumber?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) storageLocationId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsDateString({ strict: true }) warrantyStartDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsDateString({ strict: true }) warrantyEndDate?: string | null;
}
/** GR-CREATE-01: Lưu = details + dossier + planned assignees (GR-WF-02a); Gửi xem xét = the same plus both submit assignees, in one transaction. */
class CreateGrDto {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) goodsReceiptRequestId!: number;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 }) @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
  @ApiPropertyOptional({ type: [NewGrDetailDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => NewGrDetailDto) details?: NewGrDetailDto[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() @Max(2147483647) submitReviewerId?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() @Max(2147483647) submitApproverId?: number;
  @ApiPropertyOptional({ type: NewDossierUpdate }) @IsOptional() @ValidateNested() @Type(() => NewDossierUpdate) dossier?: NewDossierUpdate;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) reviewerId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) approverId?: number | null;
}
class NewGrQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grrId!: number;
}
class NewGrCandidateQuery extends CandidatePageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grrId!: number;
}
/** GR-DET-03: only SN, storage location and warranty; any other key is refused by the global whitelist (I-GR-08). */
class DetailDto {
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) id!: number;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(100) serialNumber?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) storageLocationId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsDateString({ strict: true }) warrantyStartDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsDateString({ strict: true }) warrantyEndDate?: string | null;
}
/** GR10: Lưu of a Draft PNK = details + dossier (COMMON-DOC-FOOTER-001). */
class UpdateDetailsDto {
  @ApiProperty() @IsInt() version!: number;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 }) @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
  @ApiProperty({ type: [DetailDto] }) @ValidateNested({ each: true }) @Type(() => DetailDto) details!: DetailDto[];
  @ApiPropertyOptional({ type: DossierUpdate }) @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
  /** GR-WF-02a: planned assignees; omitted = unchanged, null = cleared. */
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) reviewerId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @IsPositive() @Max(2147483647) approverId?: number | null;
}
/** GR10: Gửi xem xét also saves the form's unsaved details and dossier, in the same transaction. */
class GrSubmitDto extends PrDecisionDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 }) @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) reviewerId!: number;
  @ApiProperty() @IsInt() @IsPositive() @Max(2147483647) approverId!: number;
  @ApiPropertyOptional({ type: [DetailDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => DetailDto) details?: DetailDto[];
  @ApiPropertyOptional({ type: DossierUpdate }) @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
}
/** GR-DET-02: Xem xét = details + workflow context, saved and moved in one transaction. */
class GrReviewDto extends PrDecisionDto {
  @ApiProperty({ type: [DetailDto] }) @ValidateNested({ each: true }) @Type(() => DetailDto) details!: DetailDto[];
}
class GrListQuery extends DocListQuery {
  @IsOptional() @IsIn(['DRAFT', 'WAITING_FOR_REVIEW', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED']) declare status?: string;
}

@ApiTags('inbound')
@ApiBearerAuth()
@Controller()
export class InboundController {
  constructor(private readonly gr: GrService, private readonly grr: GrrService) {}

  // ---------- ĐNNK (INV2.6c): Common Document & Workflow ----------

  @Get('purchase-orders/:id/lines-available-for-grr')
  @RequirePermissions('GRR.CREATE')
  poLinesForGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.grr.poLinesAvailable(req.user, id);
  }

  @Get('purchase-orders/:id/receipts')
  @RequirePermissions('PO.VIEW')
  poReceipts(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.grr.poReceipts(req.user, id);
  }

  @Get('goods-receipt-requests/new/candidates')
  @RequirePermissions('GRR.CREATE')
  newGrrCandidates(@Req() req: AuthedRequest, @Query() query: NewGrrCandidateQuery) {
    return this.grr.newCandidates(req.user, query.warehouseId, query);
  }

  @Get('goods-receipt-requests/catalog/dossier')
  @RequirePermissions('GRR.CREATE')
  grrDossierTemplate(@Req() req: AuthedRequest, @Query('warehouseId', new ParseIntPipe({ optional: true })) warehouseId?: number) {
    return this.grr.dossierTemplate(req.user, warehouseId);
  }

  @Post('goods-receipt-requests/dossier-staging/:session/:typeId')
  @RequirePermissions('GRR.CREATE', 'GRR.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageNewGrrDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('warehouseId', new ParseIntPipe({ optional: true })) warehouseId: number | undefined,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.grr.stageDossier(req.user, null, typeId === 0 ? null : typeId, session, file, warehouseId);
  }

  @Get('goods-receipt-requests/dossier-staging/:session/:fileId')
  @RequirePermissions('GRR.CREATE', 'GRR.DOSSIER_MANAGE')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadNewGrrDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('warehouseId', new ParseIntPipe({ optional: true })) warehouseId?: number) {
    return dossierFile(await this.grr.downloadDossier(req.user, null, fileId, session, warehouseId));
  }

  @Get('grr-notifications')
  grrNotifications(@Req() req: AuthedRequest) {
    return this.grr.notifications(req.user.id);
  }

  @Patch('grr-notifications/:id/read')
  @HttpCode(204)
  readGrrNotification(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.grr.readNotification(req.user.id, id);
  }

  @Post('goods-receipt-requests')
  @RequirePermissions('GRR.CREATE')
  createGrr(@Req() req: AuthedRequest, @Body() dto: CreateGrrDto) {
    const { purchaseOrderId, ...rest } = dto;
    return this.grr.create(req.user, purchaseOrderId, rest);
  }

  @Get('goods-receipt-requests')
  @RequirePermissions('GRR.VIEW')
  listGrrs(@Req() req: AuthedRequest, @Query() query: GrrListQuery) {
    return this.grr.list(req.user, query);
  }

  @Get('goods-receipt-requests/:id')
  @RequirePermissions('GRR.VIEW')
  getGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.grr.get(req.user, id);
  }

  @Patch('goods-receipt-requests/:id')
  @HttpCode(204)
  @RequirePermissions('GRR.CREATE')
  updateGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() dto: UpdateGrrDto) {
    const { version, ...rest } = dto;
    return this.grr.update(req.user, id, version, rest);
  }

  @Get('goods-receipt-requests/:id/candidates')
  @RequirePermissions('GRR.CREATE')
  grrCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: GrrCandidateQuery) {
    return this.grr.candidates(req.user, id, query.version, query.warehouseId, query);
  }

  @Get('goods-receipt-requests/:id/reassignment-candidates')
  @RequirePermissions('GRR.VIEW')
  grrReassignmentCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: ReassignCandidateQuery) {
    return this.grr.reassignmentCandidates(id, req.user, query, query);
  }

  @Post('goods-receipt-requests/:id/submit')
  @HttpCode(204)
  @RequirePermissions('GRR.CREATE')
  submitGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PoSubmitDto) {
    return this.grr.submit(id, req.user, dto);
  }

  @Post('goods-receipt-requests/:id/approve')
  @HttpCode(204)
  @RequirePermissions('GRR.APPROVE')
  approveGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: GrrApproveDto) {
    const { version, round, step, ...finance } = dto;
    const hasFinance = Object.values(finance).some(value => value !== undefined);
    return this.grr.act(id, req.user, 'approve', { version, round, step }, undefined, hasFinance ? finance : undefined);
  }

  @Post('goods-receipt-requests/:id/reject')
  @HttpCode(204)
  @RequirePermissions('GRR.APPROVE')
  rejectGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.grr.act(id, req.user, 'reject', dto, dto.reason);
  }

  @Post('goods-receipt-requests/:id/recall')
  @HttpCode(204)
  @RequirePermissions('GRR.CREATE')
  recallGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.grr.act(id, req.user, 'recall', dto, dto.reason);
  }

  @Post('goods-receipt-requests/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('GRR.CREATE')
  cancelGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.grr.act(id, req.user, 'cancel', dto, dto.reason);
  }

  @Post('goods-receipt-requests/:id/reassign')
  @HttpCode(204)
  @RequirePermissions('GRR.VIEW')
  reassignGrr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrReassignDto) {
    return this.grr.reassign(id, req.user, dto);
  }

  @Get('goods-receipt-requests/:id/notes')
  @RequirePermissions('GRR.VIEW')
  grrNotes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.grr.records(req.user, id, 'notes', before);
  }

  @Post('goods-receipt-requests/:id/notes')
  @HttpCode(204)
  @RequirePermissions('GRR.VIEW')
  addGrrNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrNoteDto) {
    return this.grr.addNote(req.user, id, dto.body);
  }

  @Get('goods-receipt-requests/:id/history')
  @RequirePermissions('GRR.VIEW')
  grrHistory(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.grr.records(req.user, id, 'history', before);
  }

  @Get('goods-receipt-requests/:id/dossier')
  @RequirePermissions('GRR.VIEW')
  grrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.grr.dossier(req.user, id);
  }

  @Put('goods-receipt-requests/:id/dossier')
  @RequirePermissions('GRR.VIEW', 'GRR.DOSSIER_MANAGE')
  saveGrrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() body: DossierUpdate) {
    return this.grr.saveDossier(req.user, id, body);
  }

  @Post('goods-receipt-requests/:id/dossier/files/:typeId')
  @RequirePermissions('GRR.VIEW', 'GRR.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageSavedGrrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.grr.stageDossier(req.user, id, typeId === 0 ? null : typeId, session, file);
  }

  @Get('goods-receipt-requests/:id/dossier/files/:fileId')
  @RequirePermissions('GRR.VIEW')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadSavedGrrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('session', new ParseUUIDPipe({ version: '4', optional: true })) session?: string) {
    return dossierFile(await this.grr.downloadDossier(req.user, id, fileId, session));
  }

  // ---------- PNK (INV2.7): Common Document & two-step Workflow ----------

  @Get('gr-notifications')
  grNotifications(@Req() req: AuthedRequest) {
    return this.gr.notifications(req.user.id);
  }

  @Patch('gr-notifications/:id/read')
  @HttpCode(204)
  readGrNotification(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.gr.readNotification(req.user.id, id);
  }

  @Get('goods-receipts')
  @RequirePermissions('GR.VIEW')
  listGrs(@Req() req: AuthedRequest, @Query() query: GrListQuery) {
    return this.gr.list(req.user, query);
  }

  @Post('goods-receipts')
  @RequirePermissions('GR.CREATE')
  createGr(@Req() req: AuthedRequest, @Body() dto: CreateGrDto) {
    const { goodsReceiptRequestId, ...input } = dto;
    return this.gr.create(req.user, goodsReceiptRequestId, input);
  }

  // GR-CREATE-01: the Create form (declared before goods-receipts/:id).
  @Get('goods-receipts/new')
  @RequirePermissions('GR.CREATE')
  previewGr(@Req() req: AuthedRequest, @Query() query: NewGrQuery) {
    return this.gr.preview(req.user, query.grrId);
  }

  @Get('goods-receipts/new/candidates')
  @RequirePermissions('GR.CREATE')
  newGrCandidates(@Req() req: AuthedRequest, @Query() query: NewGrCandidateQuery) {
    return this.gr.newCandidates(req.user, query.grrId, query);
  }

  @Get('goods-receipts/catalog/dossier')
  @RequirePermissions('GR.CREATE')
  grDossierTemplate(@Req() req: AuthedRequest, @Query() query: NewGrQuery) {
    return this.gr.newDossierTemplate(req.user, query.grrId);
  }

  @Post('goods-receipts/dossier-staging/:session/:typeId')
  @RequirePermissions('GR.CREATE', 'GR.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageNewGrDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('typeId', ParseIntPipe) typeId: number, @Query() query: NewGrQuery, @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.gr.stageNewDossier(req.user, query.grrId, typeId === 0 ? null : typeId, session, file);
  }

  @Get('goods-receipts/dossier-staging/:session/:fileId')
  @RequirePermissions('GR.CREATE', 'GR.DOSSIER_MANAGE')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadNewGrDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query() query: NewGrQuery) {
    return dossierFile(await this.gr.downloadNewDossier(req.user, query.grrId, fileId, session));
  }

  @Get('goods-receipts/:id')
  @RequirePermissions('GR.VIEW')
  getGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.gr.get(req.user, id);
  }

  @Patch('goods-receipts/:id/details')
  @HttpCode(204)
  @RequirePermissions('GR.VIEW')
  declareDetails(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() dto: UpdateDetailsDto) {
    return this.gr.declareDetails(id, req.user, dto.version, dto.details, dto.dossier, { reviewerId: dto.reviewerId, approverId: dto.approverId }, dto.description);
  }

  @Get('goods-receipts/:id/candidates')
  @RequirePermissions('GR.CREATE')
  grCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: SavedCandidateQuery) {
    return this.gr.candidates(req.user, id, query.version, query);
  }

  @Get('goods-receipts/:id/reassignment-candidates')
  @RequirePermissions('GR.VIEW')
  grReassignmentCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Query() query: ReassignCandidateQuery) {
    return this.gr.reassignmentCandidates(id, req.user, query, query);
  }

  @Post('goods-receipts/:id/submit')
  @HttpCode(204)
  @RequirePermissions('GR.CREATE')
  submitGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: GrSubmitDto) {
    return this.gr.submit(id, req.user, dto);
  }

  @Post('goods-receipts/:id/review')
  @HttpCode(204)
  @RequirePermissions('GR.REVIEW')
  reviewGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: GrReviewDto) {
    const { details, ...ctx } = dto;
    return this.gr.review(id, req.user, ctx, details);
  }

  @Post('goods-receipts/:id/approve')
  @HttpCode(204)
  @RequirePermissions('GR.APPROVE')
  approveGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.gr.approve(id, req.user, dto);
  }

  /** Either step: GR.REVIEW or GR.APPROVE by the pending step, checked in the service. */
  @Post('goods-receipts/:id/reject')
  @HttpCode(204)
  @RequirePermissions('GR.VIEW')
  rejectGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gr.reject(id, req.user, dto, dto.reason);
  }

  @Post('goods-receipts/:id/recall')
  @HttpCode(204)
  @RequirePermissions('GR.CREATE')
  recallGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gr.leave(id, req.user, 'recall', dto, dto.reason);
  }

  @Post('goods-receipts/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('GR.CREATE')
  cancelGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gr.leave(id, req.user, 'cancel', dto, dto.reason);
  }

  @Post('goods-receipts/:id/reassign')
  @HttpCode(204)
  @RequirePermissions('GR.VIEW')
  reassignGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrReassignDto) {
    return this.gr.reassign(id, req.user, dto);
  }

  @Get('goods-receipts/:id/notes')
  @RequirePermissions('GR.VIEW')
  grNotes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.gr.records(req.user, id, 'notes', before);
  }

  @Post('goods-receipts/:id/notes')
  @HttpCode(204)
  @RequirePermissions('GR.VIEW')
  addGrNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrNoteDto) {
    return this.gr.addNote(req.user, id, dto.body);
  }

  @Get('goods-receipts/:id/history')
  @RequirePermissions('GR.VIEW')
  grHistory(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.gr.records(req.user, id, 'history', before);
  }

  @Get('goods-receipts/:id/dossier')
  @RequirePermissions('GR.VIEW')
  grDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.gr.dossier(req.user, id);
  }

  @Put('goods-receipts/:id/dossier')
  @RequirePermissions('GR.VIEW', 'GR.DOSSIER_MANAGE')
  saveGrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() body: DossierUpdate) {
    return this.gr.saveDossier(req.user, id, body);
  }

  @Post('goods-receipts/:id/dossier/files/:typeId')
  @RequirePermissions('GR.VIEW', 'GR.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageGrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.gr.stageDossier(req.user, id, typeId === 0 ? null : typeId, session, file);
  }

  @Get('goods-receipts/:id/dossier/files/:fileId')
  @RequirePermissions('GR.VIEW')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadGrDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('session', new ParseUUIDPipe({ version: '4', optional: true })) session?: string) {
    return dossierFile(await this.gr.downloadDossier(req.user, id, fileId, session));
  }
}
