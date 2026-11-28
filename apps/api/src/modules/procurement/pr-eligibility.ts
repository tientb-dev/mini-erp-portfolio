import { EntityManager } from 'typeorm';
import { BusinessError } from '../workflow/workflow';

export const PR_POOLS = ['SALES', 'PM', 'RECEIPT'] as const;
export type PrPool = typeof PR_POOLS[number];
const permissionFor = (pool: PrPool) => pool === 'RECEIPT' ? 'PR.RECEIVE' : 'PR.APPROVE';

interface Candidate {
  id: number;
  fullName: string;
  username: string;
  role: string;
}

/** Legacy administration only. Workflow runtime uses pr-candidates.ts. */
export function listPoolOptions(m: EntityManager, pool: PrPool): Promise<Candidate[]> {
  return m.query(`SELECT DISTINCT ON (u.id) u.id, u.full_name AS "fullName", u.username, g.role_name AS role
    FROM v_user_grants g JOIN users u ON u.id = g.user_id
    WHERE g.permission = $1 ORDER BY u.id, g.role_id`, [permissionFor(pool)]);
}

export async function configurePool(m: EntityManager, pool: PrPool, userIds: number[]) {
  await m.query(`SELECT pg_advisory_xact_lock(hashtext('pr-candidate-pool'), hashtext($1))`, [pool]);
  const candidates = await listPoolOptions(m, pool);
  if (userIds.some(id => !candidates.some(candidate => candidate.id === id))) {
    throw new BusinessError('PR_CANDIDATE_NOT_ELIGIBLE', 'Select active users with permission for this candidate pool');
  }
  await m.query('DELETE FROM pr_candidate_pool_members WHERE pool = $1', [pool]);
  await m.query('INSERT INTO pr_candidate_pool_members (pool, user_id) SELECT $1, unnest($2::int[])', [pool, userIds]);
}
