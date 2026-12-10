import { ComponentType, ReactNode } from 'react';
import { GridColDef } from '@mui/x-data-grid';
import { TFunction } from 'i18next';
import type { HistoryEntry } from '../workflow';

export interface DocRow {
  id: number; documentNumber: string; approvalStatus: string; version: number; createdBy: number; createdByName: string;
  assignedApproverId: number | null; assignedApproverName: string | null; createdAt: string; [extra: string]: unknown;
}
export interface DocLine { id: number; sourceLineId: number | null; productId?: number | null; uomId?: number; productChangeReason?: string | null; ref: string | null; partNumber: string; productName: string; uom: string; quantity: string; prId?: number | null; availableQuantity?: string; usedQuantity?: string; receivedQuantity?: string; orderedQuantity?: string; receiptStatus?: string }
export interface PrNote { id: number; authorName: string; body: string; createdAt: string }
export interface PrNode {
  step: 'APPROVAL' | 'RECEIPT'; round: number; /** Role name snapshot when the step was assigned (OA6.4). */ assigneeRoleLabel: string; result: 'APPROVED' | 'REJECTED' | null;
  assigneeName: string; actorName: string | null; actedAt: string | null; invalidatedAt: string | null;
}
export interface DocDetail extends DocRow { ownerOrgUnitName?: string | null; actionPermissions?: string[]; lines: DocLine[]; children: { id: number; documentNumber: string; approvalStatus: string }[]; history: HistoryEntry[]; approvalRound?: number; historyCursor?: number | null; nodes?: PrNode[]; notes?: PrNote[]; notesCursor?: number | null; creatorRoute?: string; draftApproverName?: string | null; draftReceiverName?: string | null; pendingAssigneeEligible?: boolean | null; receiptAssigneeEligible?: boolean | null; draftApproverId?: number | null; draftReceiverId?: number | null; canReassign?: boolean; canDecide?: boolean; canCancel?: boolean; canRecall?: boolean; canConfirm?: boolean; canEdit?: boolean; canViewPrice?: boolean; creatorRole?: string | null; rejection?: HistoryEntry | null }
/** `edit` set = the same form edits that DRAFT/REJECTED document (PATCH); source document fields stay fixed. */
export interface CreateProps { onClose: () => void; onCreated: (id: number) => void; edit?: DocDetail }

export interface DocConfig {
  /** i18n namespace and permission prefix. */
  key: 'pr' | 'po' | 'grr'; perm: 'PR' | 'PO' | 'GRR'; path: string;
  columns: (t: TFunction) => GridColDef<DocRow>[];
  fields: (d: DocDetail, t: TFunction) => [string, ReactNode][];
  Create?: ComponentType<CreateProps>;
  /** PO3: the list's create button opens this page instead of the Create popup (which then only edits). */
  createPath?: string;
}
