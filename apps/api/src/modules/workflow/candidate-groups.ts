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

class LocationQuery {
  @ApiPropertyOptional({ description: 'Required for branch-scoped groups, rejected for global ones' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_ID) branchId?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_ID) warehouseGroupId?: number;
}

class PageQuery extends LocationQuery {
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
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(MAX_ID) branchId?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_ID) warehouseGroupId?: number;
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayUnique() @IsInt({ each: true })
  @Min(1, { each: true }) @Max(MAX_ID, { each: true }) roleIds!: number[];
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayUnique() @IsInt({ each: true })
  @Min(1, { each: true }) @Max(MAX_ID, { each: true }) userIds!: number[];
}

type Group = { id: number; code: CandidateGroupCode; version: number; name: string } & Pick<
  typeof CANDIDATE_GROUPS[CandidateGroupCode], 'documentType' | 'processPermission' | 'configurePermission' | 'branchScoped'>;
type Branch = { id: number; code: string; name: string; active: boolean };
type Member = { kind: Kind; id: number; code: string; name: string; active: boolean };

const groupColumns = `id, code, document_type AS "documentType", process_permission AS "processPermission",
  configure_permission AS "configurePermission", branch_scoped AS "branchScoped", name, version`;
const branchColumns = 'id, code, name, is_active AS active';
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

  /** Branch picker of the branch-scoped groups: Active branches, plus Inactive ones that still hold members to review or remove. */
  branches(actor: Actor) {
    return this.read(async m => {
      const permissions = await this.permissions(m, actor);
      const groups = Object.values(CANDIDATE_GROUPS).filter(group => group.branchScoped && permissions.includes(group.configurePermission));
      if (!groups.length) throw new ForbiddenException();
      return m.query(`SELECT ${branchColumns} FROM branches b WHERE is_active OR EXISTS (SELECT 1 FROM workflow_candidate_members member
        JOIN workflow_candidate_groups g ON g.id = member.group_id WHERE member.branch_id = b.id AND g.configure_permission = ANY($1))
        ORDER BY code, id`, [groups.map(group => group.configurePermission)]);
    });
  }

  warehouseGroups(actor: Actor) {
    return this.read(async m => {
      const permissions = await this.permissions(m, actor);
      if (!permissions.includes('GIR.CONFIGURE')) throw new ForbiddenException();
      return m.query(`SELECT ${branchColumns} FROM warehouse_groups w WHERE is_active OR EXISTS
        (SELECT 1 FROM workflow_candidate_members WHERE warehouse_group_id = w.id) ORDER BY code, id`);
    });
  }

  detail(actor: Actor, id: number, query: LocationQuery) {
    return this.read(async m => {
      const group = await this.group(m, actor, id);
      const branch = await this.location(m, group, query);
      return { ...group, ...this.locationFields(group, branch), members: await this.members(m, id, group, branch) };
    });
  }

  memberOptions(actor: Actor, id: number, query: MemberOptionsQuery) {
    return this.read(async m => {
      const group = await this.group(m, actor, id);
      const branch = await this.location(m, group, query);
      const column = this.locationColumn(group);
      const memberColumn = query.kind === 'ROLE' ? 'role_id' : 'user_id';
      const sort = memberOrder[query.sort ?? 'code'];
      const direction = query.direction === 'desc' ? 'DESC' : 'ASC';
      const limit = query.pageSize ?? 25;
      const [{ items, total }] = await m.query(`WITH filtered AS (
        SELECT option.*, EXISTS (SELECT 1 FROM workflow_candidate_members WHERE group_id = $1
          AND ${column} IS NOT DISTINCT FROM $5::int AND ${memberColumn} = option.id) AS "isLocked"
        FROM (${refs[query.kind]}) option
        WHERE ($2::text IS NULL OR option.code ILIKE $2 OR option.name ILIKE $2)
      )
      SELECT (SELECT count(*)::int FROM filtered) AS total,
        coalesce((SELECT jsonb_agg(to_jsonb(page_row) ORDER BY ${sort} ${direction}, id) FROM
          (SELECT * FROM filtered ORDER BY ${sort} ${direction}, id LIMIT $3 OFFSET $4) page_row), '[]') AS items`,
      [id, query.q?.trim() ? `%${query.q.trim()}%` : null, limit, ((query.page ?? 1) - 1) * limit, branch?.id ?? null]);
      return { items, total };
    });
  }

  candidates(actor: Actor, id: number, query: CandidatesQuery) {
    return this.read(async m => {
      const group = await this.group(m, actor, id);
      return listGroupCandidates(m, group.code, (await this.location(m, group, query))?.id ?? null, query);
    });
  }

  preview(actor: Actor, id: number, query: CandidatesQuery, input: UpdateGroup) {
    return this.read(async m => {
      const group = await this.group(m, actor, id);
      if (input.version !== group.version) {
        throw new BusinessError('VERSION_CONFLICT', 'Reload the candidate group and try again', HttpStatus.CONFLICT);
      }
      const branch = await this.location(m, group, input);
      await this.resolveMembers(m, input);
      return listGroupCandidates(m, group.code, branch?.id ?? null, query, input);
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
      const branch = await this.location(m, group, input, true);
      const before = await this.members(m, id, group, branch);
      const column = this.locationColumn(group);
      const after = await this.resolveMembers(m, input);
      const key = (item: Member) => `${item.kind}:${item.id}`;
      const beforeKeys = new Set(before.map(key));
      const afterKeys = new Set(after.map(key));
      const added = after.filter(item => !beforeKeys.has(key(item)));
      const removed = before.filter(item => !afterKeys.has(key(item)));
      if (!added.length && !removed.length) return { ...group, ...this.locationFields(group, branch), members: before };
      if (added.length && branch && !branch.active) {
        throw new BusinessError(group.branchScoped ? 'BRANCH_INACTIVE' : 'WAREHOUSE_GROUP_INACTIVE', 'The selected location is inactive: members can only be removed');
      }

      const branchId = branch?.id ?? null;
      await m.query(`DELETE FROM workflow_candidate_members WHERE group_id = $1 AND ${column} IS NOT DISTINCT FROM $4::int
        AND ((role_id IS NOT NULL AND NOT (role_id = ANY($2))) OR (user_id IS NOT NULL AND NOT (user_id = ANY($3))))`,
      [id, input.roleIds, input.userIds, branchId]);
      await m.query(`INSERT INTO workflow_candidate_members (group_id, ${column}, role_id, user_id, created_by)
        SELECT $1, $5::int, x.role_id, x.user_id, $2 FROM unnest($3::int[], $4::int[]) x(role_id, user_id)`,
      [id, actor.id, added.map(item => item.kind === 'ROLE' ? item.id : null), added.map(item => item.kind === 'USER' ? item.id : null), branchId]);
      const version = group.version + 1;
      await m.query('UPDATE workflow_candidate_groups SET version = $2 WHERE id = $1', [id, version]);
      await appendActivity(m, target, id, 'MEMBERS_UPDATED', actor.id, undefined, {
        metadata: { ...this.locationFields(group, branch),
          before: { version: group.version, members: before }, after: { version, members: after }, added, removed },
      });
      return { ...group, version, branch, members: after };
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

  /**
   * Global groups take no branch; branch-scoped groups need one (ADR-0019 §4). Writes hold the branch FOR SHARE so its
   * status cannot change before commit. Read-only callers just read it.
   */
  private locationColumn(group: Group) {
    return group.code === 'GIR_APPROVE' ? 'warehouse_group_id' : 'branch_id';
  }

  private locationFields(group: Group, location: Branch | null) {
    return group.code === 'GIR_APPROVE' ? { warehouseGroup: location } : { branch: location };
  }

  private async location(m: EntityManager, group: Group, query: LocationQuery, lock = false): Promise<Branch | null> {
    const { branchId, warehouseGroupId } = query;
    if (group.code === 'GIR_APPROVE') {
      if (branchId !== undefined || warehouseGroupId === undefined) {
        throw new BusinessError('WORKFLOW_WAREHOUSE_GROUP_REQUIRED', 'Choose a warehouse group for this candidate group', HttpStatus.BAD_REQUEST);
      }
      const [location]: Branch[] = await m.query(`SELECT ${branchColumns} FROM warehouse_groups WHERE id = $1${lock ? ' FOR SHARE' : ''}`, [warehouseGroupId]);
      if (!location) throw new BusinessError('UNKNOWN_WAREHOUSE_GROUP', 'Choose an existing warehouse group');
      return location;
    }
    if (warehouseGroupId !== undefined) {
      throw new BusinessError('WORKFLOW_WAREHOUSE_GROUP_NOT_APPLICABLE', 'This candidate group is not configured per warehouse group', HttpStatus.BAD_REQUEST);
    }
    if (!group.branchScoped) {
      if (branchId !== undefined) throw new BusinessError('WORKFLOW_BRANCH_NOT_APPLICABLE', 'This candidate group is not configured per branch', HttpStatus.BAD_REQUEST);
      return null;
    }
    if (branchId === undefined) throw new BusinessError('WORKFLOW_BRANCH_REQUIRED', 'Choose a branch for this candidate group', HttpStatus.BAD_REQUEST);
    const [branch]: Branch[] = await m.query(`SELECT ${branchColumns} FROM branches WHERE id = $1${lock ? ' FOR SHARE' : ''}`, [branchId]);
    if (!branch) throw new BusinessError('UNKNOWN_BRANCH', 'Choose an existing branch');
    return branch;
  }

  private async resolveMembers(m: EntityManager, input: UpdateGroup) {
    const members: Member[] = await m.query(`SELECT * FROM (${refs.ROLE}) role_ref WHERE id = ANY($1)
      UNION ALL SELECT * FROM (${refs.USER}) user_ref WHERE id = ANY($2) ORDER BY kind, id`, [input.roleIds, input.userIds]);
    if (members.length !== input.roleIds.length + input.userIds.length) {
      throw new BusinessError('UNKNOWN_WORKFLOW_GROUP_MEMBER', 'Select existing roles and employees');
    }
    return members;
  }

  private members(m: EntityManager, id: number, group: Group, branch: Branch | null): Promise<Member[]> {
    const column = this.locationColumn(group);
    return m.query(`SELECT role_ref.* FROM workflow_candidate_members member JOIN (${refs.ROLE}) role_ref ON role_ref.id = member.role_id
      WHERE member.group_id = $1 AND member.${column} IS NOT DISTINCT FROM $2::int UNION ALL
      SELECT user_ref.* FROM workflow_candidate_members member JOIN (${refs.USER}) user_ref ON user_ref.id = member.user_id
      WHERE member.group_id = $1 AND member.${column} IS NOT DISTINCT FROM $2::int ORDER BY kind, id`, [id, branch?.id ?? null]);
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

  @Get('branches')
  branches(@Req() req: AuthedRequest) { return this.groups.branches(actorOf(req)); }

  @Get('warehouse-groups')
  warehouseGroups(@Req() req: AuthedRequest) { return this.groups.warehouseGroups(actorOf(req)); }

  @Get(':id')
  detail(@Req() req: AuthedRequest, @Param() { id }: GroupParams, @Query() query: LocationQuery) {
    return this.groups.detail(actorOf(req), id, query);
  }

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
