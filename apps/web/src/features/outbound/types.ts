import type { HistoryEntry, WorkflowActionContext } from '../workflow';


export interface GirRow {
  id: number; documentNumber: string; category: string; approvalStatus: string; executionStatus: string;
  lineCount?: number; fulfilledLineCount?: number;
  version: number; approvalRound: number; step: WorkflowActionContext['step']; canRecall: boolean; canCancel: boolean; canCreateGi?: boolean;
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
  /** Thu hồi/Hủy and the business blocks shown disabled (COMMON-ACTION-AVAIL-001). */
  canRecall: boolean; canCancel: boolean; recallBlockedReason: string | null; completeBlockedReason: string | null;
  notes: { id: number; body: string; authorName: string; createdAt: string }[]; notesCursor: number | null;
  canCreateGi: boolean; issueWarehouses: { id: number; code: string; name: string }[]; lines: GirLine[];
  goodsIssues: { id: number; documentNumber: string; approvalStatus: string; warehouseCode?: string; warehouseName?: string; createdAt?: string; lineCount?: number }[];
  history: HistoryEntry[];
}
export interface GiRow { id: number; documentNumber: string; approvalStatus: string; goodsIssueRequestId: number; girNumber: string; warehouseCode: string; createdByName: string; assignedApproverName: string | null; createdAt: string; version?: number; approvalRound?: number; step?: string; canRecall?: boolean; canCancel?: boolean }
export interface GiHeaderContext {
  warehouseGroupName?: string | null;
  warehouseName?: string;
  category?: string | null;
  salesContractId?: number | null;
  salesContractNumber?: string | null;
  customerName?: string | null;
}
export interface GiPrReference { prLineId?: number | null; prId?: number | null; prNumber?: string | null }
export interface GiReceiptReference { goodsReceiptId?: number; goodsReceiptNumber?: string }
export interface GiDetail extends GiRow, GiHeaderContext {
  description?: string | null;
  version: number; goodsIssueRequestId: number; warehouseId: number; girExecutionStatus: string; createdBy: number; assignedApproverId: number | null;
  approvalRound: number; step: WorkflowActionContext['step']; draftApproverId: number | null; draftApproverName: string | null;
  processedByName: string | null; processedAt: string | null;
  creatorRole?: string | null; processedRole?: string | null; approverRole?: string | null;
  canEdit: boolean; canCancel: boolean; canRecall: boolean; canApprove: boolean; canReassign: boolean;
  /** INV5.5 (INV-FIN-04): sent only with GI.VIEW_PRICE and not for a canceled GI; null value = lots do not cover the quantity. */
  canViewPrice?: boolean; issueValue?: string | null; issueValueKind?: 'ESTIMATED' | 'ACTUAL'; issueValueComplete?: boolean;
  notes: GirDetail['notes'];
  notesCursor: number | null;
  lines: (GiPrReference & { id: number; goodsIssueRequestLineId: number; requestLineNumber: number; partNumber: string; productName: string; isSerialTracked: boolean; uom: string; quantity: string; serials: (GiReceiptReference & { goodsReceiptDetailId: number; serialNumber: string; unitCost?: string; /** F03: draft SN no longer in stock here. */ unavailable?: boolean })[];
    lots: (GiReceiptReference & { inventoryLotId: number; quantity: string; receivedAt: string; unitCost?: string;
      /** F07 (Draft/Rejected): free quantity of the lot now; `unavailable` when it no longer covers the pick. */ availableQuantity?: string; unavailable?: boolean })[]; issueValue?: string | null })[];
  history: HistoryEntry[];
  historyCursor: number | null;
}

/** A lot bought for a GIR line's PR line in the GIR warehouse, with free quantity (OA6.3c). */
/** `unitCost` (INV5.5): exact lot unit cost, sent only with GI.VIEW_PRICE. */
export interface AvailableLot extends GiReceiptReference { inventoryLotId: number; receivedAt: string; receivedQuantity: string; availableQuantity: string; unitCost?: string }
export type GiSourceLine = GiHeaderContext & GiPrReference & {
  requestId: number;
  requestNumber: string;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  branchName?: string | null;
  lineId: number;
  requestLineNumber: number;
  partNumber: string;
  productName: string;
  uom: string;
  isSerialTracked: boolean;
  availableQuantity: string;
  remainingQuantity: string;
  defaultQuantity: string;
};
