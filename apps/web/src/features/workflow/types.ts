export interface Person { id: number; fullName: string; username: string }
type DossierActivityValue = {
  hasPaper: boolean; issuedOn: string | null; issuer: string | null; note: string | null; file: { id: number; name: string } | null;
};
export interface HistoryEntry {
  action: string; reason: string | null; createdAt: string; actorName: string;
  round?: number | null; previousStatus?: string | null; nextStatus?: string | null;
  metadata?: { step?: string; role?: string; from?: { fullName: string }; to?: { fullName: string }; code?: string; name?: string;
    productChange?: { before: { partNumber: string }; after: { partNumber: string } };
    before?: DossierActivityValue; after?: DossierActivityValue; supplemental?: boolean;
    /** GR DECLARE_DETAILS (INV2.7): one entry per changed field. */ details?: { detailId: number; partNumber: string; field: string; before: string | null; after: string | null }[];
    fileAction?: 'UPLOAD' | 'REPLACE' | 'REMOVE' | null } | null;
}
export type DocAction = 'submit' | 'approve' | 'receive' | 'confirm' | 'reject' | 'recall' | 'cancel' | 'complete' | 'reassign' | 'review';
export interface WorkflowActionContext { version: number; round: number; step: 'CREATE' | 'REVIEW' | 'APPROVAL' | 'RECEIPT' | 'CONFIRMATION' | 'CLOSED' }
