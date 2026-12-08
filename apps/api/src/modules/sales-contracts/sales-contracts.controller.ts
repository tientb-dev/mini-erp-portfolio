import { Body, Controller, Get, Header, HttpCode, Param, ParseFilePipe, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, Req, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { dossierMaxFileBytes } from '../document-dossier/dossier-file-policy';
import { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsDefined, IsUUID, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, Matches, MaxLength, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { ScDocumentInput, SalesContractsService } from './sales-contracts.service';

const MaxInt = 2147483647;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

class ScLineDto {
  @ApiPropertyOptional({ description: 'Existing line id; omit for a new line' }) @IsOptional() @IsInt() @Min(1) @Max(MaxInt) id?: number;
  @ApiProperty() @IsString() @MaxLength(100) itemCode!: string;
  @ApiProperty() @IsString() @MaxLength(300) itemName!: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(4000) itemDescription?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(4000) note?: string | null;
  @ApiProperty({ description: 'units_of_measure.id' }) @IsInt() @Min(1) @Max(MaxInt) unitOfMeasureId!: number;
  @ApiProperty({ description: 'QTY-001: 0.01 to 999999999.99, up to 2 decimal places' }) @IsNumber() quantity!: number;
}
/** Whole HĐ document from the Create/Edit page (Phase 5.2.3); intent ACTIVATE performs Chốt in the same transaction. */
class ScDocumentDto {
  @ApiProperty({ enum: ['DRAFT', 'ACTIVATE'] }) @IsIn(['DRAFT', 'ACTIVATE']) intent!: 'DRAFT' | 'ACTIVATE';
  @ApiProperty() @IsString() @MaxLength(300) name!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(MaxInt) customerId!: number;
  @ApiProperty() @IsInt() @Min(1) @Max(MaxInt) responsibleSalesUserId!: number;
  @ApiProperty({ example: '2026-11-30' }) @Matches(ISO_DATE) @IsDateString({ strict: true }) contractDate!: string;
  @ApiPropertyOptional({ nullable: true, description: 'Unique case-insensitively; blank = none' }) @IsOptional() @IsString() @MaxLength(100) externalNumber?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @Matches(ISO_DATE) @IsDateString({ strict: true }) expectedDeliveryDate?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(4000) description?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Omit to keep; a change needs SALES_CONTRACT.ASSIGN_PM. Required at Chốt' })
  @IsOptional() @IsInt() @Min(1) @Max(MaxInt) responsiblePmUserId?: number | null;
  @ApiPropertyOptional({ description: 'Required when replacing a saved PM' }) @IsOptional() @IsString() @MaxLength(4000) pmReason?: string;
  @ApiPropertyOptional({ nullable: true, description: 'Contract file staged under fileSession; null removes; omit to keep. Required at Chốt' })
  @IsOptional() @IsInt() @Min(1) @Max(MaxInt) fileId?: number | null;
  @ApiPropertyOptional({ description: 'Upload session used when staging fileId' }) @IsOptional() @IsUUID('4') fileSession?: string;
  @ApiProperty({ type: [ScLineDto], description: 'All lines of the contract; a draft may have none' })
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => ScLineDto) lines!: ScLineDto[];
}
class CreateScDto extends ScDocumentDto {
  @ApiProperty({ description: 'Idempotency key: a retry with the same payload returns the same contract' }) @IsUUID('4') requestKey!: string;
  @ApiPropertyOptional({ nullable: true, description: "Owner unit (one of the creator's ACTIVE memberships); omit for the primary unit. Immutable after creation" })
  @IsOptional() @IsInt() ownerOrgUnitId?: number | null;
}
class SaveScDto extends ScDocumentDto {
  @ApiProperty() @IsInt() @Min(1) @Max(MaxInt) version!: number;
}
class AssignmentPageDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) candidateId?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
class DraftAssignmentQuery extends AssignmentPageDto {
  @ApiPropertyOptional({ enum: ['SALES', 'PM'] }) @IsOptional() @IsIn(['SALES', 'PM']) slot?: 'SALES' | 'PM';
  @ApiPropertyOptional({ description: 'Sales chosen on the Create form (PM slot)' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) responsibleSalesUserId?: number;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @Transform(({ value }) => value === 'null' ? null : Number(value))
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) ownerOrgUnitId?: number | null;
}
class SavedAssignmentQuery extends AssignmentPageDto {
  @ApiProperty({ enum: ['SALES', 'PM'] }) @IsIn(['SALES', 'PM']) slot!: 'SALES' | 'PM';
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) version!: number;
}
class AssignmentParams {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) id!: number;
}
class AssignPmDto {
  @ApiProperty({ type: Number, nullable: true }) @ValidateIf((_obj, value) => value !== null)
  @IsDefined() @IsInt() @Min(1) @Max(2147483647) userId!: number | null;
  @ApiProperty() @IsInt() @Min(1) @Max(2147483647) version!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) reason?: string;
}
class ScListQueryDto {
  @ApiPropertyOptional({ description: 'HĐ code, contract number, contract name or customer name contains' }) @IsOptional() @IsString() @MaxLength(200) q?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'CANCELED'] }) @IsOptional() @IsIn(['DRAFT', 'ACTIVE', 'CANCELED']) status?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() responsibleSalesUserId?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE) @IsDateString({ strict: true }) contractDateFrom?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE) @IsDateString({ strict: true }) contractDateTo?: string;
  @ApiPropertyOptional({ enum: ['createdAt', 'documentNumber', 'contractDate'] }) @IsOptional() @IsIn(['createdAt', 'documentNumber', 'contractDate']) sort?: 'createdAt' | 'documentNumber' | 'contractDate';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] }) @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
  @ApiPropertyOptional({ description: 'With page the response is { items, total }' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
class CancelScDto {
  @ApiProperty() @IsInt() @IsPositive() version!: number;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(4000) reason!: string;
}
class ScNoteDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(4000) body!: string;
}

const fileUpload = FileInterceptor('file', { limits: { fileSize: dossierMaxFileBytes() + 1, files: 1, parts: 2 } });
const fileUploadBody = { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } };
/** DTO → service input: the file intent is grouped; everything else is passed as validated. */
const doc = ({ fileId, fileSession, ...rest }: ScDocumentDto): ScDocumentInput =>
  ({ ...rest, file: fileId === undefined ? undefined : { fileId, session: fileSession } });

@ApiTags('sales-contracts')
@ApiBearerAuth()
@Controller()
export class SalesContractsController {
  constructor(private readonly svc: SalesContractsService) {}

  @Get('sales-contracts')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  list(@Req() req: AuthedRequest, @Query() query: ScListQueryDto) {
    return this.svc.list(req.user, query);
  }

  @Post('sales-contracts')
  @RequirePermissions('SALES_CONTRACT.CREATE')
  create(@Req() req: AuthedRequest, @Body() dto: CreateScDto) {
    const { requestKey, ownerOrgUnitId, ...rest } = dto;
    return this.svc.create(req.user, { ...doc(rest), requestKey, ownerOrgUnitId });
  }

  @Get('sales-contracts/responsible-sales-filter')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  responsibleSalesFilter(@Req() req: AuthedRequest) {
    return this.svc.responsibleSalesFilter(req.user);
  }

  @Get('sales-contracts/assignment-candidates')
  assignmentCandidates(@Req() req: AuthedRequest, @Query() query: DraftAssignmentQuery) {
    return this.svc.assignmentCandidates(req.user, query, { ownerOrgUnitId: query.ownerOrgUnitId, slot: query.slot, responsibleSalesUserId: query.responsibleSalesUserId });
  }

  @Get('sales-contracts/:id/assignment-candidates')
  savedAssignmentCandidates(@Req() req: AuthedRequest, @Param() { id }: AssignmentParams, @Query() query: SavedAssignmentQuery) {
    return this.svc.assignmentCandidates(req.user, query, { id, slot: query.slot, version: query.version });
  }

  @Put('sales-contracts/:id/responsible-pm')
  @HttpCode(204)
  assignPm(@Req() req: AuthedRequest, @Param() { id }: AssignmentParams, @Body() dto: AssignPmDto) {
    return this.svc.assignResponsiblePm(req.user, id, dto.version, dto.userId, dto.reason);
  }

  @Put('sales-contracts/:id')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CREATE')
  save(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveScDto) {
    const { version, ...rest } = dto;
    return this.svc.save(req.user, id, version, doc(rest));
  }

  @Get('sales-contracts/:id')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  get(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.get(req.user, id);
  }

  @Post('sales-contracts/:id/cancel')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CREATE')
  cancel(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: CancelScDto) {
    return this.svc.cancel(req.user, id, dto.version, dto.reason);
  }

  @Post('sales-contracts/file-staging/:session')
  @RequirePermissions('SALES_CONTRACT.VIEW', 'SALES_CONTRACT.CREATE')
  @ApiConsumes('multipart/form-data') @ApiBody(fileUploadBody)
  @UseInterceptors(fileUpload)
  stageFile(@Req() req: AuthedRequest, @Param('session', new ParseUUIDPipe({ version: '4' })) session: string,
    @UploadedFile(new ParseFilePipe()) upload: IncomingDossierFile) {
    return this.svc.stageFile(req.user, session, upload);
  }

  @Get('sales-contracts/:id/files/:fileId')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async downloadFile(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Param('fileId', ParseIntPipe) fileId: number) {
    const f = await this.svc.downloadFile(req.user, id, fileId);
    const name = encodeURIComponent(f.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
    return new StreamableFile(f.stream, { type: f.mediaType, length: f.size, disposition: "attachment; filename*=UTF-8''" + name });
  }

  @Post('sales-contracts/:id/notes')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.VIEW')
  addNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: ScNoteDto) {
    return this.svc.addNote(req.user, id, dto.body);
  }

  @Get('sales-contracts/:id/notes')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  notes(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.svc.records(req.user, id, 'notes', before);
  }

  @Get('sales-contracts/:id/history')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  history(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    return this.svc.records(req.user, id, 'history', before);
  }

  @Get('sales-contracts/:id/lines')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  lines(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.lines(req.user, id);
  }
}
