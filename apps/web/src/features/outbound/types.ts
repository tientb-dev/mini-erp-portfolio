import type { HistoryEntry, WorkflowActionContext } from '../workflow';


export interface GirRow {
  id: number; documentNumber: string; category: string; approvalStatus: string; executionStatus: string;
  lineCount?: number; fulfilledLineCount?: number;
  version: number; approvalRound: number; step: WorkflowActionContext['step']; canRecall: boolean; canCancel: boolean;
  salesContractNumber: string | null; warehouseGroupCode: string; warehouseGroupName: string; createdByName: string; assignedApproverName: string | null; createdAt: string;
}
export interface PrLineOption {
  customerName?: string; responsibleSalesName?: string; responsiblePmName?: string;
  contractLineNumber?: number; contractItemCode?: string; contractItem?: string; approvedReceiptQuantity?: number; receiptWarehouseCodes?: string[];
  productId: number;
  id: number; purchaseRequisitionId: number; prNumber: string; category: string; partNumber: string; productName: string; uom: string;
  quantity: string; receivedQuantity: string; remainingQuantity: number; isSerialTracked: boolean;
}
export interface GirLine {
  purchaseRequisitionId?: number | null;
  /** Reference (03 §3a): first approved GR of the PR line and the quantity received for it. */
  firstGoodsReceipt?: { goodsReceiptId: number; documentNumber: string; warehouseCode: string } | null; receivedQuantity?: number | null;
  warehouseProgress?: { warehouseId: number; warehouseCode: string; receivedQuantity: number; committedQuantity: number; issuedQuantity: number }[];
  id: number; purchaseRequisitionLineId?: number | null; prNumber: string | null; salesContractLineId: number | null; contractItemCode?: string | null; contractItem: string | null; contractQuantity: string | null; productId: number; partNumber: string;
  productName: string; isSerialTracked: boolean; uom: string; quantity: string; issuedQuantity: string; committedQuantity: string;
}
export interface GirDetail extends Omit<GirRow, 'step' | 'canRecall' | 'canCancel'> {
  customerName?: string; responsibleSalesName?: string; responsiblePmName?: string;
  creatorRole?: string; approverRole?: string;
  version: number; purpose: string | null; warehouseGroupId: number; salesContractId: number | null; createdBy: number; assignedApproverId: number | null;
  completionReason: string | null;
  approvalRound: number; draftApproverId: number | null; draftApproverName: string | null;
  canEdit: boolean; isOwner: boolean; canApprove: boolean; canReassign: boolean; canComplete: boolean;
  notes: { id: number; body: string; authorName: string; createdAt: string }[]; notesCursor: number | null;
  canCreateGi: boolean; issueWarehouses: { id: number; code: string; name: string }[]; lines: GirLine[]; goodsIssues: { id: number; documentNumber: string; approvalStatus: string }[]; history: HistoryEntry[];
}
export interface GiRow { id: number; documentNumber: string; approvalStatus: string; girNumber: string; warehouseCode: string; createdByName: string; assignedApproverName: string | null; createdAt: string }
export interface GiDetail extends GiRow {
  version: number; goodsIssueRequestId: number; girExecutionStatus: string; createdBy: number; assignedApproverId: number | null;
  canEdit: boolean; canApprove: boolean;
  lines: { id: number; goodsIssueRequestLineId: number; partNumber: string; productName: string; isSerialTracked: boolean; uom: string; quantity: string; serials: { goodsReceiptDetailId: number; serialNumber: string }[];
    lots: { inventoryLotId: number; quantity: string; goodsReceiptNumber: string; receivedAt: string }[] }[];
  history: HistoryEntry[];
}

/** A lot bought for a GIR line's PR line in the GIR warehouse, with free quantity (OA6.3c). */
export interface AvailableLot { inventoryLotId: number; goodsReceiptNumber: string; receivedAt: string; receivedQuantity: string; availableQuantity: string }
