import {
  Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Injectable, Module, NotFoundException, Param, Post, Put, Query, Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { appendActivity, documentPage } from '../document-records/document-records';
import { Actor, lockActor } from '../identity/account-security';
import { loadGrants, lockGrantsExclusive } from '../identity/authorization';
import { AuthedRequest } from '../identity/auth';
import { CandidatePage, listGroupCandidates } from './candidate-eligibility';
import { CANDIDATE_GROUPS, CandidateGroupCode } from './candidate-group-registry';
import { BusinessError } from './workflow';

const MAX_ID = 2147483647;
const kinds = ['ROLE', 'USER'] as const;
type Kind = typeof kinds[number];

class GroupParams {
  @Type(() => Number) @IsInt() @Min(1) @Max(MAX_ID) id!: number;
}

class PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ enum: ['asc', 'desc'] }) @IsOptional() @IsIn(['asc', 'desc']) direction?: 'asc' | 'desc';
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_ID) page?: number;
  @ApiPropertyOptional({ default: 25 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

class MemberOptionsQuery extends PageQuery {
  @ApiProperty({ enum: kinds }) @IsIn(kinds) kind!: Kind;
  @ApiPropertyOptional({ enum: ['code', 'name', 'active'] })
  @IsOptional() @IsIn(['code', 'name', 'active']) sort?: 'code' | 'name' | 'active';
}

class CandidatesQuery extends PageQuery implements CandidatePage {
  @ApiPropertyOptional({ enum: ['ELIGIBLE', 'INELIGIBLE'] })
  @IsOptional() @IsIn(['ELIGIBLE', 'INELIGIBLE']) status?: CandidatePage['status'];
  @ApiPropertyOptional({ enum: ['employeeCode', 'fullName', 'eligible'] })
  @IsOptional() @IsIn(['employeeCode', 'fullName', 'eligible']) sort?: CandidatePage['sort'];
}

class HistoryQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_ID) before?: number;
}

class UpdateGroup {
  @ApiProperty() @IsInt() @Min(1) @Max(MAX_ID) version!: number;
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayUnique() @IsInt({ each: true })
  @Min(1, { each: true }) @Max(MAX_ID, { each: true }) roleIds!: number[];
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayUnique() @IsInt({ each: true })
  @Min(1, { each: true }) @Max(MAX_ID, { each: true }) userIds!: number[];
}

type Group = { id: number; code: CandidateGroupCode; version: number; name: string } & Pick<
  typeof CANDIDATE_GROUPS[CandidateGroupCode], 'documentType' | 'processPermission' | 'configurePermission'>;
type Member = { kind: Kind; id: number; code: string; name: string; active: boolean };

const groupColumns = `id, code, document_type AS "documentType", process_permission AS "processPermission",
  configure_permission AS "configurePermission", name, version`;
const refs = {
  ROLE: `SELECT 'ROLE' AS kind, id, code, name, is_active AS active FROM roles`,
  USER: `SELECT 'USER' AS kind, id, employee_code AS code, full_name AS name,
    (employment_status = 'ACTIVE' AND is_active) AS active FROM users`,
};
const memberOrder = { code: 'code', name: 'name', active: 'active' };
const configurePermissions = [...new Set(Object.values(CANDIDATE_GROUPS).map(group => group.configurePermission))];
const target = 'WORKFLOW_CANDIDATE_GROUP';

@Injectable()
export class CandidateGroupsService {
  constructor(private readonly ds: DataSource) {}

  list(actor: Actor) {
    return this.read(async m => {
      const permissions = await this.permissions(m, actor);
      return m.query(`SELECT ${groupColumns} FROM workflow_candidate_groups WHERE configure_permission = ANY($1) ORDER BY id`, [permissions]);
    });
  }

  detail(actor: Actor, id: number) {
    return this.read(async m => {
      const group = await this.group(m, actor, id);
      return { ...group, members: await this.members(m, id) };
    });
  }

  memberOptions(actor: Actor, id: number, query: MemberOptionsQuery) {
    return this.read(async m => {
      await this.group(m, actor, id);
      const memberColumn = query.kind === 'ROLE' ? 'role_id' : 'user_id';
      const sort = memberOrder[query.sort ?? 'code'];
      const direction = query.direction === 'desc' ? 'DESC' : 'ASC';
      const limit = query.pageSize ?? 25;
      const [{ items, total }] = await m.query(`WITH filtered AS (
        SELECT option.*, EXISTS (SELECT 1 FROM workflow_candidate_members WHERE group_id = $1
          AND ${memberColumn} = option.id) AS "isLocked"
        FROM (${refs[query.kind]}) option
        WHERE ($2::text IS NULL OR option.code ILIKE $2 OR option.name ILIKE $2)
      )
      SELECT (SELECT count(*)::int FROM filtered) AS total,
        coalesce((SELECT jsonb_agg(to_jsonb(page_row) ORDER BY ${sort} ${direction}, id) FROM
          (SELECT * FROM filtered ORDER BY ${sort} ${direction}, id LIMIT $3 OFFSET $4) page_row), '[]') AS items`,
      [id, query.q?.trim() ? `%${query.q.trim()}%` : null, limit, ((query.page ?? 1) - 1) * limit]);
      return { items, total };
    });
  }

  candidates(actor: Actor, id: number, query: CandidatesQuery) {
    return this.read(async m => listGroupCandidates(m, (await this.group(m, actor, id)).code, query));
  }

  preview(actor: Actor, id: number, query: CandidatesQuery, input: UpdateGroup) {
    return this.read(async m => {
      const group = await this.group(m, actor, id);
      if (input.version !== group.version) {
        throw new BusinessError('VERSION_CONFLICT', 'Reload the candidate group and try again', HttpStatus.CONFLICT);
      }
      await this.resolveMembers(m, input);
      return listGroupCandidates(m, group.code, query, input);
    });
  }

  history(actor: Actor, id: number, before?: number) {
    return this.read(async m => {
      await this.group(m, actor, id);
      return documentPage(m, target, id, 'history', before);
    });
  }

  update(actor: Actor, id: number, input: UpdateGroup) {
    return this.ds.transaction(async m => {
      await lockGrantsExclusive(m);
      // Exclusive is acquired first, as in RoleAdmin. lockActor keeps the HTTP session stable until commit.
      await lockActor(m, actor, null, [], 'SHARE');
      const group = await this.group(m, actor, id, true);
      if (input.version !== group.version) {
        throw new BusinessError('VERSION_CONFLICT', 'Reload the candidate group and try again', HttpStatus.CONFLICT);
      }
      const before = await this.members(m, id);
      const after = await this.resolveMembers(m, input);
      const key = (item: Member) => `${item.kind}:${item.id}`;
      const beforeKeys = new Set(before.map(key));
      const afterKeys = new Set(after.map(key));
      const added = after.filter(item => !beforeKeys.has(key(item)));
      const removed = before.filter(item => !afterKeys.has(key(item)));
      if (!added.length && !removed.length) return { ...group, members: before };

      await m.query(`DELETE FROM workflow_candidate_members WHERE group_id = $1
        AND ((role_id IS NOT NULL AND NOT (role_id = ANY($2))) OR (user_id IS NOT NULL AND NOT (user_id = ANY($3))))`,
      [id, input.roleIds, input.userIds]);
      await m.query(`INSERT INTO workflow_candidate_members (group_id, role_id, user_id, created_by)
        SELECT $1, x.role_id, x.user_id, $2 FROM unnest($3::int[], $4::int[]) x(role_id, user_id)`,
      [id, actor.id, added.map(item => item.kind === 'ROLE' ? item.id : null), added.map(item => item.kind === 'USER' ? item.id : null)]);
      const version = group.version + 1;
      await m.query('UPDATE workflow_candidate_groups SET version = $2 WHERE id = $1', [id, version]);
      await appendActivity(m, target, id, 'MEMBERS_UPDATED', actor.id, undefined, {
        metadata: { before: { version: group.version, members: before }, after: { version, members: after }, added, removed },
      });
      return { ...group, version, members: after };
    });
  }

  private read<T>(run: (m: EntityManager) => Promise<T>) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      await m.query('SET TRANSACTION READ ONLY');
      return run(m);
    });
  }

  private async permissions(m: EntityManager, actor: Actor) {
    const grants = await loadGrants(m, actor.id, actor.sessionId);
    const permissions = configurePermissions.filter(permission => grants?.permissions.includes(permission));
    if (!permissions.length || grants?.mustChangePassword) throw new ForbiddenException();
    return permissions;
  }

  private async group(m: EntityManager, actor: Actor, id: number, lock = false): Promise<Group> {
    const permissions = await this.permissions(m, actor);
    const [group]: Group[] = await m.query(`SELECT ${groupColumns} FROM workflow_candidate_groups
      WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
    if (!group) throw new NotFoundException();
    if (!permissions.includes(group.configurePermission)) throw new ForbiddenException();
    return group;
  }

  private async resolveMembers(m: EntityManager, input: UpdateGroup) {
    const members: Member[] = await m.query(`SELECT * FROM (${refs.ROLE}) role_ref WHERE id = ANY($1)
      UNION ALL SELECT * FROM (${refs.USER}) user_ref WHERE id = ANY($2) ORDER BY kind, id`, [input.roleIds, input.userIds]);
    if (members.length !== input.roleIds.length + input.userIds.length) {
      throw new BusinessError('UNKNOWN_WORKFLOW_GROUP_MEMBER', 'Select existing roles and employees');
    }
    return members;
  }

  private members(m: EntityManager, id: number): Promise<Member[]> {
    return m.query(`SELECT role_ref.* FROM workflow_candidate_members member JOIN (${refs.ROLE}) role_ref ON role_ref.id = member.role_id
      WHERE member.group_id = $1 UNION ALL
      SELECT user_ref.* FROM workflow_candidate_members member JOIN (${refs.USER}) user_ref ON user_ref.id = member.user_id
      WHERE member.group_id = $1 ORDER BY kind, id`, [id]);
  }
}

const actorOf = ({ user }: AuthedRequest): Actor => ({ id: user.id, sessionId: user.sessionId });

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/workflow-groups')
class CandidateGroupsController {
  constructor(private readonly groups: CandidateGroupsService) {}

  @Get()
  list(@Req() req: AuthedRequest) { return this.groups.list(actorOf(req)); }

  @Get(':id')
  detail(@Req() req: AuthedRequest, @Param() { id }: GroupParams) { return this.groups.detail(actorOf(req), id); }

  @Get(':id/member-options')
  memberOptions(@Req() req: AuthedRequest, @Param() { id }: GroupParams, @Query() query: MemberOptionsQuery) {
    return this.groups.memberOptions(actorOf(req), id, query);
  }

  @Get(':id/candidates')
  candidates(@Req() req: AuthedRequest, @Param() { id }: GroupParams, @Query() query: CandidatesQuery) {
    return this.groups.candidates(actorOf(req), id, query);
  }

  @Post(':id/preview')
  @HttpCode(HttpStatus.OK)
  preview(@Req() req: AuthedRequest, @Param() { id }: GroupParams, @Query() query: CandidatesQuery, @Body() input: UpdateGroup) {
    return this.groups.preview(actorOf(req), id, query, input);
  }

  @Get(':id/history')
  history(@Req() req: AuthedRequest, @Param() { id }: GroupParams, @Query() query: HistoryQuery) {
    return this.groups.history(actorOf(req), id, query.before);
  }

  @Put(':id')
  update(@Req() req: AuthedRequest, @Param() { id }: GroupParams, @Body() input: UpdateGroup) {
    return this.groups.update(actorOf(req), id, input);
  }
}

@Module({ controllers: [CandidateGroupsController], providers: [CandidateGroupsService] })
export class CandidateGroupsModule {}
