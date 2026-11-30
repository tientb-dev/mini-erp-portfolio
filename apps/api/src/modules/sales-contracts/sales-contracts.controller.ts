import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseFilePipe, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, Req, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { dossierMaxFileBytes } from '../document-dossier/dossier-file-policy';
import { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsDefined, IsUUID, IsIn, IsInt, IsNotEmpty, IsOptional, IsPositive, IsString, MaxLength, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { SalesContractsService } from './sales-contracts.service';

class LineFieldsDto {
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @Min(1) productId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsInt() @Min(1) temporaryProductId?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() itemDescription?: string | null;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) itemCode!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(300) itemName!: string;
  @ApiProperty({ description: 'units_of_measure.id' }) @IsInt() unitOfMeasureId!: number;
  @ApiProperty() @IsPositive() quantity!: number;
}
class ScLineDto extends LineFieldsDto {
  @ApiPropertyOptional({ description: 'Existing line id when editing; omit for a new line' }) @IsOptional() @IsInt() id?: number;
}
/** One line saved on its own; `version` is the contract version the user saw (stale → 409). */
class SaveLineDto extends LineFieldsDto {
  @ApiProperty() @IsInt() version!: number;
}
class ScHeaderDto {
  @ApiProperty() @IsInt() customerId!: number;
  @ApiPropertyOptional({ nullable: true, description: 'Responsible sales; required before activation, editable only while DRAFT. On PATCH: omit to keep, null to clear' })
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) responsibleSalesUserId?: number | null;
  @ApiPropertyOptional({ type: [ScLineDto], description: 'Optional: a DRAFT may start without lines. On PATCH: omit to keep the lines' })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ScLineDto) lines?: ScLineDto[];
  @ApiPropertyOptional({ nullable: true, description: 'Contract file (OA6.2): id staged under fileSession; null removes it; omit to keep. Required before activation' })
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) fileId?: number | null;
  @ApiPropertyOptional({ description: 'Upload session used when staging fileId' }) @IsOptional() @IsUUID('4') fileSession?: string;
}
class CreateScDto extends ScHeaderDto {
  @ApiPropertyOptional({ nullable: true, description: "Owner unit (one of the creator's ACTIVE memberships); omit for the primary unit. Immutable after creation" })
  @IsOptional() @IsInt() ownerOrgUnitId?: number | null;
}
class UpdateScDto extends ScHeaderDto {
  @ApiProperty() @IsInt() version!: number;
}
class AssignmentPageDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) candidateId?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
class DraftAssignmentQuery extends AssignmentPageDto {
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
  @ApiPropertyOptional({ description: 'Contract number or customer name contains' }) @IsOptional() @IsString() q?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'CANCELED'] }) @IsOptional() @IsIn(['DRAFT', 'ACTIVE', 'CANCELED']) status?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() responsibleSalesUserId?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
  @ApiPropertyOptional({ enum: ['createdAt', 'documentNumber'] }) @IsOptional() @IsIn(['createdAt', 'documentNumber']) sort?: 'createdAt' | 'documentNumber';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] }) @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
  @ApiPropertyOptional({ description: 'With page the response is { items, total }' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
class ProposeDto {
  @ApiProperty() @IsInt() productId!: number;
  @ApiProperty() @IsString() @IsNotEmpty() reason!: string;
}
class DecideDto {
  @ApiPropertyOptional({ description: 'Note or appendix number' }) @IsOptional() @IsString() note?: string;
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
const file = (dto: ScHeaderDto) => (dto.fileId === undefined ? undefined : { fileId: dto.fileId, session: dto.fileSession });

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
    return this.svc.create(req.user, dto.customerId, dto.responsibleSalesUserId ?? null, dto.lines ?? [], dto.ownerOrgUnitId, file(dto));
  }

  @Post('sales-contracts/:id/lines')
  @RequirePermissions('SALES_CONTRACT.CREATE')
  addLine(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveLineDto) {
    return this.svc.addLine(req.user, id, dto.version, dto);
  }

  @Patch('sales-contract-lines/:id')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CREATE')
  editLine(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveLineDto) {
    return this.svc.editLine(req.user, id, dto.version, dto);
  }

  @Delete('sales-contract-lines/:id')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CREATE')
  deleteLine(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Query('version', ParseIntPipe) version: number) {
    return this.svc.deleteLine(req.user, id, version);
  }

  @Get('sales-contracts/responsible-sales-filter')
  @RequirePermissions('SALES_CONTRACT.VIEW')
  responsibleSalesFilter(@Req() req: AuthedRequest) {
    return this.svc.responsibleSalesFilter(req.user);
  }

  @Get('sales-contracts/assignment-candidates')
  assignmentCandidates(@Req() req: AuthedRequest, @Query() query: DraftAssignmentQuery) {
    return this.svc.assignmentCandidates(req.user, query, { ownerOrgUnitId: query.ownerOrgUnitId });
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

  @Patch('sales-contracts/:id')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CREATE')
  update(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateScDto) {
    return this.svc.update(req.user, id, dto.version, dto.customerId, dto.responsibleSalesUserId, dto.lines, file(dto));
  }

  @Post('sales-contracts/:id/activate')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CREATE')
  activate(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.activate(req.user, id);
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

  @Post('sales-contract-lines/:id/product-proposals')
  @RequirePermissions('SALES_CONTRACT.PROPOSE_PRODUCT')
  propose(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: ProposeDto) {
    return this.svc.propose(req.user, id, dto.productId, dto.reason);
  }

  @Post('product-proposals/:id/approve')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CONFIRM_PRODUCT')
  approve(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: DecideDto) {
    return this.svc.decide(req.user, id, true, dto.note);
  }

  @Post('product-proposals/:id/reject')
  @HttpCode(204)
  @RequirePermissions('SALES_CONTRACT.CONFIRM_PRODUCT')
  reject(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: DecideDto) {
    return this.svc.decide(req.user, id, false, dto.note);
  }
}
