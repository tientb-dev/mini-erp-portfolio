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
