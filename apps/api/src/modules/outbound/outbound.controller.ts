import { IsQuantity } from "../../common/quantity";
import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, ParseFilePipe, ParseIntPipe,
  ParseUUIDPipe, Patch, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsIn, IsInt, IsOptional, IsPositive, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { GiService } from './gi.service';
import { GirService } from './gir.service';
import { CandidatePageQuery, dossierFile, dossierIdRange, dossierUpload, dossierUploadBody, PrDecisionDto, PrNoteDto, PrReassignDto, PrRejectDto,
  ReassignCandidateQuery } from '../procurement/procurement.controller';
import { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';

class GirLineDto {
  @ApiPropertyOptional({ description: 'The PR line; product, HĐ line and category come from it (required unless id retains a line)' })
  @IsOptional() @IsInt() purchaseRequisitionLineId?: number;
  @ApiPropertyOptional({ description: 'Actual product of the selected PR line' }) @IsOptional() @IsInt() @IsPositive() productId?: number;
  @ApiProperty({ description: "QTY-001: positive, ≤ 2 decimals" }) @IsQuantity() quantity!: number;
}
/** GIR from PO-done PR lines of one HĐ (A sales goods / C materials). */
class CreateGirDto {
  @ApiProperty() @IsInt() salesContractId!: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() draftApproverId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() submitApproverId?: number;
  @ApiPropertyOptional({ type: NewDossierUpdate }) @IsOptional() @ValidateNested() @Type(() => NewDossierUpdate) dossier?: NewDossierUpdate;
  @ApiProperty({ type: [GirLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => GirLineDto) lines!: GirLineDto[];
  @ApiPropertyOptional({ description: 'Purpose of use for materials (C): optional, inherited from the PRs when empty' }) @IsOptional() @IsString() purpose?: string;
}
class UpdateGirLineDto extends GirLineDto {
  @ApiPropertyOptional({ description: 'Existing GIR line ID to retain its source; send only ID and quantity' })
  @IsOptional() @IsInt() @IsPositive() id?: number;
}
class UpdateGirDto {
  @ApiProperty() @IsInt() version!: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() draftApproverId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() submitApproverId?: number;
  @ApiPropertyOptional({ type: DossierUpdate }) @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
  @ApiProperty({ type: [UpdateGirLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => UpdateGirLineDto) lines!: UpdateGirLineDto[];
  @ApiPropertyOptional() @IsOptional() @IsString() purpose?: string;
}
class SubmitGirDto extends PrDecisionDto {
  @ApiProperty({ description: 'Eligible GIR_APPROVE candidate in the warehouse group' }) @IsInt() @IsPositive() approverId!: number;
}
class CompleteDto extends PrDecisionDto {
  @ApiPropertyOptional({ description: 'Required when issued < requested' }) @IsOptional() @IsString() reason?: string;
}
class GiLotDto {
  @ApiProperty() @IsInt() inventoryLotId!: number;
  @ApiProperty({ description: "QTY-001: positive, ≤ 2 decimals" }) @IsQuantity() quantity!: number;
}
class GiLineDto {
  @ApiProperty() @IsInt() goodsIssueRequestLineId!: number;
  @ApiProperty({ description: "QTY-001: positive, ≤ 2 decimals" }) @IsQuantity() quantity!: number;
  @ApiPropertyOptional({ type: [Number], description: 'Serial-tracked lines: the chosen serials (their lots must be of the PR line)' })
  @IsOptional() @IsArray() @IsInt({ each: true }) goodsReceiptDetailIds?: number[];
  @ApiPropertyOptional({ type: [GiLotDto], description: 'Bulk lines: lots of the PR line and quantities, adding up to quantity (OA6.3c)' })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => GiLotDto) lots?: GiLotDto[];
}
class CreateGiDto {
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() draftApproverId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() submitApproverId?: number;
  @ApiPropertyOptional({ type: NewDossierUpdate }) @IsOptional() @ValidateNested() @Type(() => NewDossierUpdate) dossier?: NewDossierUpdate;
  @ApiProperty() @IsInt() @IsPositive() warehouseId!: number;
  @ApiProperty() @IsInt() goodsIssueRequestId!: number;
  @ApiProperty({ type: [GiLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => GiLineDto) lines!: GiLineDto[];
}
class UpdateGiDto {
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() draftApproverId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @IsPositive() submitApproverId?: number;
  @ApiPropertyOptional({ type: DossierUpdate }) @IsOptional() @ValidateNested() @Type(() => DossierUpdate) dossier?: DossierUpdate;
  @ApiProperty() @IsInt() version!: number;
  @ApiProperty({ type: [GiLineDto] }) @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => GiLineDto) lines!: GiLineDto[];
}

class GiCandidateQuery extends CandidatePageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @IsPositive() version?: number;
}

class GiWarehouseCandidateQuery extends CandidatePageQuery {
  @Type(() => Number) @IsInt() @IsPositive() warehouseId!: number;
}

class SubmitGiDto extends PrDecisionDto {
  @ApiProperty() @IsInt() @IsPositive() approverId!: number;
}

class GirListQuery {
  @IsOptional() @IsIn(['true', 'false']) assignedToMe?: string;
  @IsOptional() @IsIn(['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED']) status?: string;
  @IsOptional() @IsIn(['SALES_GOODS', 'MATERIAL']) category?: string;
  @IsOptional() @IsIn(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']) execution?: string;
  @IsOptional() @IsIn(['GI']) eligibleFor?: string;
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) size?: number;
  @IsOptional() @IsIn(['documentNumber', 'approvalStatus', 'warehouseGroupName', 'category', 'executionStatus', 'createdAt', 'assignedApproverName']) sort?: string;
  @IsOptional() @IsIn(['asc', 'desc']) dir?: string;
}

class GiListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @IsPositive() warehouseId?: number;
  @IsOptional() @IsIn(['true', 'false']) assignedToMe?: string;
  @IsOptional() @IsIn(['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED']) status?: string;
  @IsOptional() @IsString() @MaxLength(150) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) size?: number;
  @IsOptional() @IsIn(['documentNumber', 'approvalStatus', 'girNumber', 'warehouseCode', 'createdByName', 'assignedApproverName', 'createdAt']) sort?: string;
  @IsOptional() @IsIn(['asc', 'desc']) dir?: string;
}

@ApiTags('outbound')
@ApiBearerAuth()
@Controller()
export class OutboundController {
  constructor(private readonly gir: GirService, private readonly gi: GiService) {}

  @Get('gir-notifications')
  girNotifications(@Req() req: AuthedRequest) {
    return this.gir.notifications(req.user);
  }

  @Patch('gir-notifications/:id/read')
  @HttpCode(204)
  readGirNotification(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.gir.readNotification(req.user, id);
  }

  // ---------- GIR ----------

  @Get('goods-issue-requests')
  @RequirePermissions('GIR.VIEW')
  async listGirs(@Req() req: AuthedRequest, @Query() query: GirListQuery) {
    // COMMON-LIST-SOURCE-001: the eligibleFor=GI filter and the canCreateGi row flag both come from the GI source query.
    const canCreateGi = ['GI.VIEW', 'GI.CREATE'].every(p => req.user.permissions.includes(p));
    const eligible = canCreateGi ? (await this.gi.sources(req.user)).map(({ requestId }: { requestId: number }) => requestId) : null;
    return this.gir.list(req.user, query, eligible);
  }

  @Get('goods-issue-requests/project-group')
  @RequirePermissions('GIR.CREATE')
  projectGroup(@Req() req: AuthedRequest) {
    return this.gir.projectGroupForCreate(req.user);
  }

  @Get('goods-issue-requests/project-group/approvers')
  @RequirePermissions('GIR.CREATE')
  draftApprovers(@Req() req: AuthedRequest, @Query() query: CandidatePageQuery) {
    return this.gir.draftApprovers(req.user, query);
  }

  @Get('goods-issue-requests/catalog/dossier')
  @RequirePermissions('GIR.CREATE')
  girDossierTemplate(@Req() req: AuthedRequest) {
    return this.gir.dossier(req.user, null);
  }

  @Post('goods-issue-requests/dossier-staging/:session/:typeId')
  @RequirePermissions('GIR.CREATE', 'GIR.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageNewGirDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('typeId', ParseIntPipe) typeId: number, @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.gir.stageDossier(req.user, null, typeId === 0 ? null : typeId, session, file);
  }

  @Get('goods-issue-requests/dossier-staging/:session/:fileId')
  @RequirePermissions('GIR.CREATE', 'GIR.DOSSIER_MANAGE')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadStagedGirDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number) {
    return dossierFile(await this.gir.downloadDossier(req.user, null, fileId, session));
  }

  @Get('goods-issue-requests/:id')
  @RequirePermissions('GIR.VIEW')
  getGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.gir.get(req.user, id);
  }

  @Get('sales-contracts/:id/gir-quota')
  @RequirePermissions('GIR.VIEW')
  quota(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('excludeGirId') exclude?: string) {
    return this.gir.quota(req.user, id, exclude ? Number(exclude) : undefined);
  }

  /**
   * BA-C3-09 `canCreateGir` of the HĐ list rows: which of `ids` (one list page) have a line the user may request for
   * issue. Served here rather than in the HĐ list because Sales Contracts must not call Outbound (module cycle, OA7.1).
   */
  @Get('gir-source-contracts')
  @RequirePermissions('GIR.CREATE')
  girSourceContracts(@Req() req: AuthedRequest, @Query('ids') ids = '') {
    const list = ids.split(',').filter(Boolean).map(Number);
    if (list.length > 100 || list.some(id => !Number.isSafeInteger(id) || id <= 0 || id > 2147483647)) {
      throw new BadRequestException('ids must be up to 100 positive integers');
    }
    return list.length ? this.gir.issuableContracts(req.user, list) : [];
  }

  /** A/C picker: lines of the HĐ's PO-done PRs with PR-line quota left and received quantity (reference). */
  @Get('sales-contracts/:id/gir-pr-lines')
  @RequirePermissions('GIR.CREATE')
  prLineOptions(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('excludeGirId') exclude?: string) {
    return this.gir.prLineOptions(req.user, id, exclude ? Number(exclude) : undefined);
  }

  @Post('goods-issue-requests')
  @RequirePermissions('GIR.CREATE')
  createGir(@Req() req: AuthedRequest, @Body() dto: CreateGirDto) {
    return this.gir.create(req.user, dto);
  }

  @Patch('goods-issue-requests/:id')
  @HttpCode(204)
  @RequirePermissions('GIR.CREATE')
  updateGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateGirDto) {
    return this.gir.update(req.user, id, dto.version, dto.lines, dto.purpose, dto.draftApproverId, dto.submitApproverId, dto.dossier);
  }

  @Get('goods-issue-requests/:id/dossier')
  @RequirePermissions('GIR.VIEW')
  girDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.gir.dossier(req.user, id);
  }

  @Put('goods-issue-requests/:id/dossier')
  @RequirePermissions('GIR.VIEW', 'GIR.DOSSIER_MANAGE')
  saveGirDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() dto: DossierUpdate) {
    return this.gir.saveDossier(req.user, id, dto);
  }

  @Post('goods-issue-requests/:id/dossier/files/:typeId')
  @RequirePermissions('GIR.VIEW', 'GIR.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageSavedGirDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.gir.stageDossier(req.user, id, typeId === 0 ? null : typeId, session, file);
  }

  @Get('goods-issue-requests/:id/dossier/files/:fileId')
  @RequirePermissions('GIR.VIEW')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadSavedGirDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('session', new ParseUUIDPipe({ version: '4', optional: true })) session?: string) {
    return dossierFile(await this.gir.downloadDossier(req.user, id, fileId, session));
  }

  @Get('goods-issue-requests/:id/notes')
  @RequirePermissions('GIR.VIEW')
  girNotes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.gir.records(req.user, id, 'notes', before);
  }

  @Post('goods-issue-requests/:id/notes')
  @HttpCode(204)
  @RequirePermissions('GIR.VIEW')
  addGirNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrNoteDto) {
    return this.gir.note(req.user, id, dto.body);
  }

  @Get('goods-issue-requests/:id/history')
  @RequirePermissions('GIR.VIEW')
  girHistory(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.gir.records(req.user, id, 'history', before);
  }

  @Get('goods-issue-requests/:id/approvers')
  @RequirePermissions('GIR.CREATE')
  girApprovers(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query() query: CandidatePageQuery) {
    return this.gir.approvers(req.user, id, query);
  }

  @Get('goods-issue-requests/:id/reassignment-candidates')
  @RequirePermissions('GIR.VIEW', 'GIR.REASSIGN')
  girReassignmentCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query() query: ReassignCandidateQuery) {
    return this.gir.reassignmentCandidates(req.user, id, query, query);
  }

  @Post('goods-issue-requests/:id/reassign')
  @HttpCode(204)
  @RequirePermissions('GIR.VIEW', 'GIR.REASSIGN')
  reassignGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrReassignDto) {
    return this.gir.reassign(req.user, id, dto);
  }

  @Post('goods-issue-requests/:id/submit')
  @HttpCode(204)
  @RequirePermissions('GIR.CREATE')
  submitGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SubmitGirDto) {
    return this.gir.submit(req.user, id, dto);
  }

  /** GIR.APPROVE and the assigned approver are checked in the service. */
  @Post('goods-issue-requests/:id/approve')
  @HttpCode(204)
  @RequirePermissions('GIR.VIEW')
  approveGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.gir.approve(req.user, id, dto);
  }

  @Post('goods-issue-requests/:id/reject')
  @HttpCode(204)
  @RequirePermissions('GIR.VIEW')
  rejectGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gir.reject(req.user, id, dto);
  }

  @Post('goods-issue-requests/:id/recall')
  @HttpCode(204)
  @RequirePermissions('GIR.CREATE')
  recallGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gir.recall(req.user, id, dto);
  }

  @Post('goods-issue-requests/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('GIR.CREATE')
  cancelGir(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gir.cancel(req.user, id, dto);
  }

  @Post('goods-issue-requests/:id/complete')
  @HttpCode(204)
  @RequirePermissions('GIR.COMPLETE')
  complete(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: CompleteDto) {
    return this.gir.complete(req.user, id, dto);
  }

  // ---------- GI ----------

  @Get('gi-notifications')
  giNotifications(@Req() req: AuthedRequest) {
    return this.gi.notifications(req.user);
  }

  @Patch('gi-notifications/:id/read')
  @HttpCode(204)
  readGiNotification(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.gi.readNotification(req.user, id);
  }

  @Get('goods-issues')
  @RequirePermissions('GI.VIEW')
  listGis(@Req() req: AuthedRequest, @Query() query: GiListQuery) {
    return this.gi.list(req.user, query);
  }

  @Get('goods-issues/sources')
  @RequirePermissions('GI.VIEW', 'GI.CREATE', 'GIR.VIEW')
  giSources(@Req() req: AuthedRequest, @Query('requestId', new ParseIntPipe({ optional: true })) requestId?: number,
    @Query('includeUnstocked') includeUnstocked?: string) {
    return this.gi.sources(req.user, requestId, includeUnstocked === 'true');
  }

  @Get('goods-issues/catalog/dossier')
  @RequirePermissions('GI.CREATE')
  giDossierTemplate(@Req() req: AuthedRequest, @Query('warehouseId', ParseIntPipe) warehouseId: number) {
    return this.gi.dossier(req.user, null, warehouseId);
  }

  @Post('goods-issues/dossier-staging/:session/:typeId')
  @RequirePermissions('GI.CREATE', 'GI.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageNewGiDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('warehouseId', ParseIntPipe) warehouseId: number, @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.gi.stageDossier(req.user, null, typeId === 0 ? null : typeId, session, file, warehouseId);
  }

  @Get('goods-issues/dossier-staging/:session/:fileId')
  @RequirePermissions('GI.CREATE', 'GI.DOSSIER_MANAGE')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadStagedGiDossier(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('warehouseId', ParseIntPipe) warehouseId: number) {
    return dossierFile(await this.gi.downloadDossier(req.user, null, fileId, session, warehouseId));
  }

  @Get('goods-issues/:id')
  @RequirePermissions('GI.VIEW')
  getGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.gi.get(req.user, id);
  }

  @Get('goods-issues/:id/dossier')
  @RequirePermissions('GI.VIEW')
  giDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number) {
    return this.gi.dossier(req.user, id);
  }

  @Put('goods-issues/:id/dossier')
  @RequirePermissions('GI.VIEW', 'GI.DOSSIER_MANAGE')
  saveGiDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number, @Body() dto: DossierUpdate) {
    return this.gi.saveDossier(req.user, id, dto);
  }

  @Post('goods-issues/:id/dossier/files/:typeId')
  @RequirePermissions('GI.VIEW', 'GI.DOSSIER_MANAGE')
  @UseInterceptors(dossierUpload) @ApiConsumes('multipart/form-data') @ApiBody(dossierUploadBody)
  stageSavedGiDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('typeId', ParseIntPipe) typeId: number, @Query('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) file: IncomingDossierFile) {
    return this.gi.stageDossier(req.user, id, typeId === 0 ? null : typeId, session, file);
  }

  @Get('goods-issues/:id/dossier/files/:fileId')
  @RequirePermissions('GI.VIEW')
  @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async downloadSavedGiDossier(@Req() req: AuthedRequest, @Param('id', ParseIntPipe, dossierIdRange) id: number,
    @Param('fileId', ParseIntPipe, dossierIdRange) fileId: number, @Query('session', new ParseUUIDPipe({ version: '4', optional: true })) session?: string) {
    return dossierFile(await this.gi.downloadDossier(req.user, id, fileId, session));
  }

  @Get('goods-issues/:id/notes')
  @RequirePermissions('GI.VIEW')
  giNotes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.gi.records(req.user, id, 'notes', before);
  }

  @Post('goods-issues/:id/notes')
  @HttpCode(204)
  @RequirePermissions('GI.VIEW')
  addGiNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrNoteDto) {
    return this.gi.note(req.user, id, dto.body);
  }

  @Get('goods-issues/:id/history')
  @RequirePermissions('GI.VIEW')
  giHistory(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.gi.records(req.user, id, 'history', before);
  }

  /** Lots of the GIR line's PR line with free quantity, oldest first (OA6.3c). */
  @Get('goods-issue-request-lines/:id/available-lots')
  @RequirePermissions('GI.CREATE')
  availableLots(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('warehouseId', ParseIntPipe) warehouseId: number) {
    return this.gi.availableLots(req.user, id, warehouseId);
  }

  @Get('goods-issue-request-lines/:id/available-serials')
  @RequirePermissions('GI.CREATE')
  availableSerials(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('warehouseId', ParseIntPipe) warehouseId: number) {
    return this.gi.availableSerials(req.user, id, warehouseId);
  }

  @Post('goods-issues')
  @RequirePermissions('GI.CREATE')
  createGi(@Req() req: AuthedRequest, @Body() dto: CreateGiDto) {
    return this.gi.create(req.user, dto.goodsIssueRequestId, dto.warehouseId, dto.lines, dto);
  }

  @Patch('goods-issues/:id')
  @HttpCode(204)
  @RequirePermissions('GI.CREATE')
  updateGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateGiDto) {
    return this.gi.update(req.user, id, dto.version, dto.lines, dto);
  }

  @Get('goods-issues/catalog/approvers')
  @RequirePermissions('GI.CREATE')
  giDraftApprovers(@Req() req: AuthedRequest, @Query() query: GiWarehouseCandidateQuery) {
    return this.gi.approvers(req.user, query, { warehouseId: query.warehouseId });
  }

  @Get('goods-issues/:id/candidates')
  @RequirePermissions('GI.CREATE')
  giApprovers(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query() query: GiCandidateQuery) {
    return this.gi.approvers(req.user, query, { id, version: query.version });
  }

  @Get('goods-issues/:id/reassignment-candidates')
  @RequirePermissions('GI.VIEW', 'GI.REASSIGN')
  giReassignmentCandidates(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query() query: ReassignCandidateQuery) {
    return this.gi.reassignmentCandidates(req.user, id, query, query);
  }

  @Post('goods-issues/:id/reassign')
  @HttpCode(204)
  @RequirePermissions('GI.VIEW', 'GI.REASSIGN')
  giReassign(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrReassignDto) {
    return this.gi.reassign(req.user, id, dto);
  }

  @Post('goods-issues/:id/submit')
  @HttpCode(204)
  @RequirePermissions('GI.CREATE')
  submitGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SubmitGiDto) {
    return this.gi.submit(req.user, id, dto);
  }

  @Post('goods-issues/:id/approve')
  @HttpCode(204)
  @RequirePermissions('GI.APPROVE')
  approveGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrDecisionDto) {
    return this.gi.approve(req.user, id, dto);
  }

  @Post('goods-issues/:id/reject')
  @HttpCode(204)
  @RequirePermissions('GI.APPROVE')
  rejectGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gi.decide('reject', req.user, id, dto);
  }

  @Post('goods-issues/:id/recall')
  @HttpCode(204)
  @RequirePermissions('GI.CREATE')
  recallGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gi.decide('recall', req.user, id, dto);
  }

  @Post('goods-issues/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('GI.CREATE')
  cancelGi(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: PrRejectDto) {
    return this.gi.decide('cancel', req.user, id, dto);
  }
}
