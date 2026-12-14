import type { HistoryEntry } from '../workflow';


export interface GirRow {
  id: number; documentNumber: string; category: string; approvalStatus: string; executionStatus: string;
  salesContractNumber: string | null; warehouseCode: string; createdByName: string; assignedApproverName: string | null; createdAt: string;
}
export interface PrLineOption {
  productId: number;
  id: number; purchaseRequisitionId: number; prNumber: string; category: string; partNumber: string; productName: string; uom: string;
  quantity: string; receivedQuantity: string; remainingQuantity: number; isSerialTracked: boolean;
}
export interface GirLine {
  /** Reference (03 §3a): first approved GR of the PR line and the quantity received for it. */
  firstGoodsReceipt?: { goodsReceiptId: number; documentNumber: string; warehouseCode: string } | null; receivedQuantity?: number | null;
  id: number; purchaseRequisitionLineId?: number | null; prNumber: string | null; salesContractLineId: number | null; contractItem: string | null; contractQuantity: string | null; productId: number; partNumber: string;
  productName: string; isSerialTracked: boolean; uom: string; quantity: string; issuedQuantity: string; committedQuantity: string;
}
export interface GirDetail extends GirRow {
  version: number; purpose: string | null; warehouseId: number; salesContractId: number | null; createdBy: number; assignedApproverId: number | null;
  completionReason: string | null;
  canCreateGi: boolean; lines: GirLine[]; goodsIssues: { id: number | null; documentNumber: string; approvalStatus: string }[]; history: HistoryEntry[];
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
