import { Body, Controller, Get, Header, HttpCode, Param, ParseBoolPipe, ParseFilePipe, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, Req,
  UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayNotEmpty, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsPositive, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { ProductChangeDto, ReasonDto, SourceLineDto, SubmitDto } from '../../common/dto';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import { CandidatePageQuery, dossierFile, dossierIdRange, dossierUpload, dossierUploadBody, PoSubmitDto, PrDecisionDto, PrNoteDto,
  PrReassignDto, PrRejectDto, ReassignCandidateQuery, SavedCandidateQuery } from '../procurement/procurement.controller';
import { InboundService } from './inbound.service';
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
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(50) invoiceNumber?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(20) invoiceSeries?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(DATE) @IsDateString({ strict: true }) invoiceDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() hasCustomsDeclaration?: boolean;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(50) customsDeclarationNumber?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date' }) @IsOptional() @Matches(DATE) @IsDateString({ strict: true }) customsDeclarationDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(20) customsTypeCode?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(500) noDeclarationReason?: string | null;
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
class GrrListQuery {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn(['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId?: number;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() assignedToMe?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsIn([25, 50, 100]) size?: number;
}
class SourcePoQuery {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) supplierId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsIn([25, 50, 100]) size?: number;
}
class NewGrrCandidateQuery extends CandidatePageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId!: number;
}
class GrrCandidateQuery extends SavedCandidateQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) warehouseId?: number;
}
class CreateGrDto {
  @ApiProperty() @IsInt() goodsReceiptRequestId!: number;
}
class DetailDto {
  @ApiProperty() @IsInt() id!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) serialNumber?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) location?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) warrantyInfo?: string | null;
}
class UpdateDetailsDto {
  @ApiProperty() @IsInt() version!: number;
  @ApiProperty({ type: [DetailDto] }) @ValidateNested({ each: true }) @Type(() => DetailDto) details!: DetailDto[];
}

@ApiTags('inbound')
@ApiBearerAuth()
@Controller()
export class InboundController {
  constructor(private readonly svc: InboundService, private readonly grr: GrrService) {}

  // ---------- ĐNNK (INV2.6c): Common Document & Workflow ----------

  @Get('goods-receipt-requests/source-purchase-orders')
  @RequirePermissions('GRR.CREATE')
  grrSourcePos(@Req() req: AuthedRequest, @Query() query: SourcePoQuery) {
    return this.grr.sourcePurchaseOrders(req.user, query);
  }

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

  @Get('goods-receipt-requests/available-for-gr')
  @RequirePermissions('GR.CREATE')
  grrsForGr(@Req() req: AuthedRequest) {
    return this.svc.grrsAvailableForGr(req.user);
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

  // ---------- PNK (legacy one-step until INV2.7) ----------
  @Get('goods-receipts')
  @RequirePermissions('GR.VIEW')
  listGrs(@Req() req: AuthedRequest, @Query('assignedToMe', new ParseBoolPipe({ optional: true })) assignedToMe?: boolean) {
    return this.svc.listGrs(req.user, assignedToMe ?? false);
  }

  @Get('goods-receipts/:id')
  @RequirePermissions('GR.VIEW')
  getGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.getGr(id, req.user);
  }

  @Post('goods-receipts')
  @RequirePermissions('GR.CREATE')
  createGr(@Req() req: AuthedRequest, @Body() dto: CreateGrDto) {
    return this.svc.createGr(req.user, dto.goodsReceiptRequestId);
  }

  @Patch('goods-receipts/:id/details')
  @HttpCode(204)
  @RequirePermissions('GR.VIEW')
  updateDetails(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDetailsDto) {
    return this.svc.updateGrDetails(id, req.user, dto.version, dto.details);
  }

  @Get('goods-receipts/:id/approvers')
  @RequirePermissions('GR.CREATE')
  grApprovers(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.grApprovers(id, req.user);
  }

  @Post('goods-receipts/:id/submit')
  @HttpCode(204)
  @RequirePermissions('GR.CREATE')
  submitGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SubmitDto) {
    return this.svc.submitGr(id, req.user, dto.approverId);
  }

  @Post('goods-receipts/:id/approve')
  @HttpCode(204)
  @RequirePermissions('GR.APPROVE')
  approveGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.approveGr(id, req.user);
  }

  @Post('goods-receipts/:id/reject')
  @HttpCode(204)
  @RequirePermissions('GR.APPROVE')
  rejectGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: ReasonDto) {
    return this.svc.decideGr('reject', id, req.user, dto.reason);
  }

  @Post('goods-receipts/:id/recall')
  @HttpCode(204)
  @RequirePermissions('GR.CREATE')
  recallGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: ReasonDto) {
    return this.svc.decideGr('recall', id, req.user, dto.reason);
  }

  @Post('goods-receipts/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('GR.CREATE')
  cancelGr(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.decideGr('cancel', id, req.user);
  }
}
