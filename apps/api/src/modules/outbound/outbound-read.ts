import type { EntityManager } from 'typeorm';
import type { DataScope, ScopeSource } from '../identity/data-scope';

export const GI_SCOPE = {
  from: 'goods_issues g', id: 'g.id',
  cols: {
    creator: 'g.created_by',
    warehouse: 'g.warehouse_id',
    assigned: `(g.approval_status = 'WAITING_FOR_APPROVE' AND g.assigned_approver_id = :uid)
      OR EXISTS (SELECT 1 FROM approval_histories h WHERE h.document_type = 'GI' AND h.document_id = g.id
        AND h.actor_id = :uid AND h.action IN ('APPROVE', 'REJECT'))`,
  },
};

export const GIR_SCOPE: ScopeSource = {
  from: 'goods_issue_requests g', id: 'g.id',
  cols: {
    creator: 'g.created_by', warehouse: 'g.warehouse_group_id',
    assigned: `(g.approval_status = 'WAITING_FOR_APPROVE' AND g.assigned_approver_id = :uid)
      OR EXISTS (SELECT 1 FROM approval_histories h WHERE h.document_type = 'GIR' AND h.document_id = g.id
        AND h.actor_id = :uid AND h.action IN ('APPROVE', 'REJECT'))`,
  },
};

/** Project physical warehouse assignments onto the W scope of a GIR. */
export async function issueRequestScope(m: EntityManager, scope: DataScope): Promise<DataScope> {
  if (!scope.warehouseIds.length) return scope;
  const groups: { id: number }[] = await m.query(`SELECT DISTINCT warehouse_group_id AS id
    FROM warehouses WHERE id = ANY($1::int[]) AND warehouse_group_id IS NOT NULL`, [scope.warehouseIds]);
  return { ...scope, warehouseIds: groups.map(group => group.id) };
}
