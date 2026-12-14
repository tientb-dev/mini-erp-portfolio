import { EntityManager } from 'typeorm';
import { roleMembershipsSql } from '../identity/authorization';
import { loadDataScope } from '../identity/data-scope';
import { CandidateGroupCode, CANDIDATE_GROUPS } from './candidate-group-registry';

export type CandidateGroupReason = 'NOT_IN_GROUP' | 'ROLE_INACTIVE' | 'NO_ACCOUNT' | 'EMPLOYMENT_INACTIVE'
  | 'ACCOUNT_INACTIVE' | 'MISSING_PERMISSION' | 'BRANCH_INACTIVE' | 'WAREHOUSE_GROUP_INACTIVE';

export type CandidateSource = { kind: 'USER'; id: number } |
  { kind: 'ROLE'; id: number; code: string; name: string; active: boolean };

export interface GroupCandidate {
  id: number;
  employeeCode: string;
  fullName: string;
  sources: CandidateSource[];
  eligible: boolean;
  reasonCodes: CandidateGroupReason[];
}

export interface CandidatePage {
  q?: string;
  status?: 'ELIGIBLE' | 'INELIGIBLE';
  sort?: 'employeeCode' | 'fullName' | 'eligible';
  direction?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

/**
 * `branch` is the placeholder of the branch id: global groups match members with no branch (pass NULL), branch-scoped
 * groups only the members of that branch. A NULL branch on a branch-scoped group matches nobody: no global fallback.
 */
const candidateRows = (code: CandidateGroupCode, branch: string, preview = false) => {
  const warehouseGroup = code === 'GIR_APPROVE';
  const column = warehouseGroup ? 'warehouse_group_id' : 'branch_id';
  const table = warehouseGroup ? 'warehouse_groups' : 'branches';
  const inactive = warehouseGroup ? 'WAREHOUSE_GROUP_INACTIVE' : 'BRANCH_INACTIVE';
  return `
  WITH configured AS (
    ${preview ? `SELECT x.role_id, x.user_id FROM workflow_candidate_groups g CROSS JOIN (SELECT unnest($9::int[]), NULL::int
      UNION ALL SELECT NULL::int, unnest($10::int[])) x(role_id, user_id)
      WHERE g.code = $1 AND (${branch}::int IS NOT NULL) = (g.branch_scoped OR g.code = 'GIR_APPROVE')` : `SELECT member.role_id, member.user_id
      FROM workflow_candidate_members member JOIN workflow_candidate_groups g ON g.id = member.group_id
      WHERE g.code = $1 AND member.${column} IS NOT DISTINCT FROM ${branch}::int`}
  ), members AS (
    SELECT member.user_id, 'USER' AS kind, member.user_id AS source_id, NULL::text AS code, NULL::text AS name, true AS active
      FROM configured member
      WHERE member.user_id IS NOT NULL AND ($3::int IS NULL OR member.user_id = $3)
    UNION ALL
    SELECT r.user_id, 'ROLE', r.role_id, r.code, r.name, r.is_active
      FROM configured member
      JOIN (${roleMembershipsSql}) r ON r.role_id = member.role_id
      WHERE ($3::int IS NULL OR r.user_id = $3)
  ), sources AS (
    SELECT user_id, bool_or(active) AS active,
      jsonb_agg(CASE WHEN kind = 'USER' THEN jsonb_build_object('kind', kind, 'id', source_id)
        ELSE jsonb_build_object('kind', kind, 'id', source_id, 'code', code, 'name', name, 'active', active) END
        ORDER BY kind DESC, source_id) AS refs
    FROM members GROUP BY user_id
  ), checks AS (
    SELECT u.id, u.employee_code AS "employeeCode", u.full_name AS "fullName", coalesce(s.refs, '[]') AS sources,
      CASE
        WHEN s.user_id IS NULL THEN 'NOT_IN_GROUP'
        -- An Inactive branch keeps its configuration for review but offers no candidate (BRANCH-001).
        WHEN EXISTS (SELECT 1 FROM ${table} b WHERE b.id = ${branch}::int AND NOT b.is_active) THEN '${inactive}'
        WHEN NOT s.active THEN 'ROLE_INACTIVE'
        WHEN u.username IS NULL THEN 'NO_ACCOUNT'
        WHEN u.employment_status <> 'ACTIVE' THEN 'EMPLOYMENT_INACTIVE'
        WHEN NOT u.is_active THEN 'ACCOUNT_INACTIVE'
        WHEN NOT EXISTS (SELECT 1 FROM v_user_grants grant_row WHERE grant_row.user_id = u.id AND grant_row.permission = $2)
          THEN 'MISSING_PERMISSION'
      END AS reason
    FROM users u LEFT JOIN sources s ON s.user_id = u.id
    WHERE ($3::int IS NULL AND s.user_id IS NOT NULL) OR u.id = $3
  ), candidates AS (
    SELECT id, "employeeCode", "fullName", sources, reason IS NULL AS eligible,
      CASE WHEN reason IS NULL THEN ARRAY[]::text[] ELSE ARRAY[reason] END AS "reasonCodes"
    FROM checks
  )`;
};

const sortColumns = { employeeCode: '"employeeCode"', fullName: '"fullName"', eligible: 'eligible' };

export async function listGroupCandidates(m: EntityManager, code: CandidateGroupCode, branchId: number | null, query: CandidatePage,
  preview?: { roleIds: number[]; userIds: number[] }) {
  const sort = sortColumns[query.sort ?? 'employeeCode'];
  const direction = query.direction === 'desc' ? 'DESC' : 'ASC';
  const pageSize = query.pageSize ?? 25;
  const [{ items, total, eligibleTotal, ineligibleTotal }]: { items: GroupCandidate[]; total: number; eligibleTotal: number; ineligibleTotal: number }[] = await m.query(`${candidateRows(code, '$8', Boolean(preview))},
    filtered AS (
      SELECT * FROM candidates WHERE ($4::text IS NULL OR "employeeCode" ILIKE $4 OR "fullName" ILIKE $4)
        AND ($5::boolean IS NULL OR eligible = $5)
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      (SELECT count(*)::int FROM candidates WHERE eligible) AS "eligibleTotal",
      (SELECT count(*)::int FROM candidates WHERE NOT eligible) AS "ineligibleTotal",
      coalesce((SELECT jsonb_agg(to_jsonb(page_row) ORDER BY ${sort} ${direction}, id) FROM
        (SELECT * FROM filtered ORDER BY ${sort} ${direction}, id LIMIT $6 OFFSET $7) page_row), '[]') AS items`,
  [code, CANDIDATE_GROUPS[code].processPermission, null, query.q?.trim() ? `%${query.q.trim()}%` : null,
    query.status === undefined ? null : query.status === 'ELIGIBLE', pageSize, ((query.page ?? 1) - 1) * pageSize, branchId, ...(preview ? [preview.roleIds, preview.userIds] : [])]);
  return { items, total, eligibleTotal, ineligibleTotal };
}

/**
 * Document integrations supply the owning module's projection and business rules. Load OA3 access only after the
 * group check passes. Writes call this with the transaction manager after taking the shared grants gate and locking
 * the document. Previews use a repeatable-read snapshot. This helper does not take or upgrade locks.
 */
export async function loadCandidateAccess(m: EntityManager, code: CandidateGroupCode, userId: number, describe = false, branchId: number | null = null) {
  const [candidate]: GroupCandidate[] = await m.query(`${candidateRows(code, '$4')} SELECT * FROM candidates`,
    [code, CANDIDATE_GROUPS[code].processPermission, userId, branchId]);
  return { candidate: candidate ?? null, access: candidate?.eligible ? await loadDataScope(m, userId, false, describe) : null };
}

/** Eligible group members before document filtering and pagination. Only picker fields leave this query. */
export function eligibleGroupOptions(m: EntityManager, code: CandidateGroupCode, q = '', candidateId?: number, branchId: number | null = null):
  Promise<Pick<GroupCandidate, 'id' | 'employeeCode' | 'fullName'>[]> {
  return m.query(`${candidateRows(code, '$5')}
    SELECT id, "employeeCode", "fullName" FROM candidates WHERE eligible
      AND (strpos(lower("employeeCode"), lower($4)) > 0 OR strpos(lower("fullName"), lower($4)) > 0)
    ORDER BY "employeeCode", id`, [code, CANDIDATE_GROUPS[code].processPermission, candidateId ?? null, q.trim(), branchId]);
}
