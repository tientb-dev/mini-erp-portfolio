export function canReadIssue(
  userId: number, warehouseIds: readonly number[], document: { warehouseId: number | null; createdBy: number },
) {
  return document.createdBy === userId || (document.warehouseId !== null && warehouseIds.includes(document.warehouseId));
}

export function canReadIssueRequest(
  userId: number, warehouseIds: readonly number[],
  document: { warehouseId: number | null; createdBy: number; assignedApproverId: number | null },
) {
  return document.assignedApproverId === userId || canReadIssue(userId, warehouseIds, document);
}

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
