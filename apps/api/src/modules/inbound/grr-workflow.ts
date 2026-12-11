import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { DataScope, loadDataScopes, matchesDraft, ScopeDraft } from '../identity/data-scope';
import { ActionContext, assertActionContext, WorkflowStep } from '../workflow/action-context';
import { eligibleGroupOptions, loadCandidateAccess } from '../workflow/candidate-eligibility';
import type { CandidatePage } from '../procurement/pr-candidates';
import { assignedUsers } from '../workflow/assigned-users';
import * as wf from '../workflow/workflow';

/**
 * 03 §2a GRR-WF-01…04: DRAFT → WAITING_FOR_APPROVE → APPROVED, one APPROVAL step by a GRR_APPROVE candidate of the
 * warehouse's branch (GRR-WF-02). Same round/node/task model as the PO (po-workflow), on the GRR's own tables.
 */
export type GrrAction = 'approve' | 'reject' | 'recall' | 'cancel';
export type GrrHeader = wf.DocHeader & { draft_approver_id: number | null; approval_round: number; warehouse_id: number };
const GROUP = 'GRR_APPROVE';
const EDITABLE = ['DRAFT', 'REJECTED'];

export function currentStep(status: string): WorkflowStep {
  if (status === 'WAITING_FOR_APPROVE') return 'APPROVAL';
  return EDITABLE.includes(status) ? 'CREATE' : 'CLOSED';
}

export function lock(m: EntityManager, id: number) {
  return wf.lockDocument(m, 'GRR', id) as Promise<GrrHeader>;
}

// ---- Candidates: GRR_APPROVE at the warehouse's branch + active account + GRR.VIEW and GRR.APPROVE in scope, never the creator.

export type GrrDraft = ScopeDraft & { creatorId: number; warehouseId: number };

/** Branch of the warehouse; NULL (not yet mapped, M2) offers no candidate: no global fallback (GRR-WF-02). */
async function branchOf(m: EntityManager, warehouseId: number): Promise<number | null> {
  const [row] = await m.query('SELECT branch_id FROM warehouses WHERE id = $1', [warehouseId]);
  return row?.branch_id ?? null;
}

async function context(m: EntityManager, doc: GrrHeader): Promise<GrrDraft> {
  const [{ assignees }] = await m.query(`SELECT ARRAY(${assignedUsers('GRR', 'd')}) AS assignees
    FROM goods_receipt_requests d WHERE d.id = $1`, [doc.id]);
  return { creatorId: doc.created_by, warehouseId: doc.warehouse_id, assigneeIds: assignees };
}

function eligibleRole(access: DataScope, draft: ScopeDraft) {
  if (!matchesDraft(access, 'GRR.VIEW', draft)) return;
  return access.sources?.['GRR.APPROVE']?.sort((a, b) => a.roleId - b.roleId).find(role =>
    matchesDraft({ ...access, grants: { 'GRR.APPROVE': role.scopes } }, 'GRR.APPROVE', draft));
}

const projected = (draft: ScopeDraft, userId: number, prospective: boolean) =>
  prospective ? { ...draft, assigneeIds: [...(draft.assigneeIds ?? []), userId] } : draft;

/** `draft` is the document as it will be (GRR-WF-03: a new warehouse means a new branch and new candidates). */
export async function grrCandidate(m: EntityManager, draft: GrrDraft, userId: number, prospective = true) {
  if (userId === draft.creatorId) return;
  const { candidate, access } = await loadCandidateAccess(m, GROUP, userId, true, await branchOf(m, draft.warehouseId));
  if (!candidate || !access) return;
  const role = eligibleRole(access, projected(draft, userId, prospective));
  if (role) return { fullName: candidate.fullName, role: role.roleName };
}

export async function grrCandidates(m: EntityManager, draft: GrrDraft, page: CandidatePage, exclude?: number) {
  const options = (await eligibleGroupOptions(m, GROUP, page.q, page.candidateId, await branchOf(m, draft.warehouseId)))
    .filter(option => option.id !== draft.creatorId && option.id !== exclude);
  const scopes = new Map((await loadDataScopes(m, options.map(option => option.id), true)).map(scope => [scope.userId, scope]));
  const items = options.flatMap(option => {
    const role = eligibleRole(scopes.get(option.id)!, projected(draft, option.id, true));
    return role ? [{ ...option, role: role.roleName }] : [];
  });
  const size = page.pageSize ?? 25;
  const start = ((page.page ?? 1) - 1) * size;
  return { items: items.slice(start, start + size), total: items.length };
}

export const documentCandidates = async (m: EntityManager, doc: GrrHeader, page: CandidatePage, exclude?: number) =>
  grrCandidates(m, await context(m, doc), page, exclude);

// ---- Tasks and notifications (same model as po_notifications).

function notify(m: EntityManager, id: number, recipients: number[], action: string, round: number, reason?: string) {
  return m.query(`INSERT INTO grr_notifications (grr_id, recipient_id, action, round, reason)
    SELECT $1, id, $3, $4, $5 FROM unnest($2::int[]) AS recipients(id) GROUP BY id`, [id, recipients, action, round, reason ?? null]);
}

function assignTask(m: EntityManager, id: number, recipient: number, round: number) {
  return m.query(`INSERT INTO grr_notifications (grr_id, recipient_id, action, round, task_step)
    VALUES ($1, $2, 'REQUEST_APPROVAL', $3, 'APPROVAL')`, [id, recipient, round]);
}

function resolveTasks(m: EntityManager, id: number, round: number) {
  return m.query(`UPDATE grr_notifications SET resolved_at = now()
    WHERE grr_id = $1 AND round = $2 AND task_step IS NOT NULL AND resolved_at IS NULL`, [id, round]);
}

function history(m: EntityManager, doc: GrrHeader, action: string, userId: number, next: string, round: number, reason?: string,
  metadata?: Record<string, unknown>) {
  return wf.record(m, 'GRR', doc.id, action, userId, reason, { previousStatus: doc.approval_status, nextStatus: next, round, metadata });
}

// ---- Actions. The caller checked GRR.VIEW + the action permission in scope, locked the GRR and ran its business checks.

export async function saveDraftApprover(m: EntityManager, doc: GrrHeader, id: number | null, warehouseChanged = false) {
  if (id === doc.draft_approver_id && !warehouseChanged) return;
  if (id !== null && !await grrCandidate(m, await context(m, doc), id)) {
    if (warehouseChanged && id === doc.draft_approver_id) id = null;
    else throw new wf.BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible approver');
  }
  await m.query('UPDATE goods_receipt_requests SET draft_approver_id = $2 WHERE id = $1', [doc.id, id]);
}

export async function submit(m: EntityManager, doc: GrrHeader, user: CurrentUser, dto: ActionContext & { approverId: number }) {
  wf.assertCreator(doc, user);
  assertActionContext(doc, doc.approval_round, currentStep(doc.approval_status), dto);
  wf.assertStatus(doc, EDITABLE);
  const approver = await grrCandidate(m, await context(m, doc), dto.approverId);
  if (!approver) throw new wf.BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible approver of the warehouse branch or contact Admin');
  const round = doc.approval_round + 1;
  await m.query(`INSERT INTO grr_workflow_nodes (grr_id, round, step, assignee_role_label, assignee_id) VALUES ($1, $2, 'APPROVAL', $3, $4)`,
    [doc.id, round, approver.role, dto.approverId]);
  await wf.setStatus(m, 'GRR', doc, 'WAITING_FOR_APPROVE', ', assigned_approver_id = $3, draft_approver_id = $3, approval_round = $4', [dto.approverId, round]);
  await history(m, doc, round === 1 ? 'SUBMIT' : 'RESUBMIT', user.id, 'WAITING_FOR_APPROVE', round);
  await assignTask(m, doc.id, dto.approverId, round);
}

export async function decide(m: EntityManager, doc: GrrHeader, user: CurrentUser, action: GrrAction, reason: string | undefined,
  ctx: ActionContext, hasChildren: () => Promise<boolean>) {
  const round = doc.approval_round;
  assertActionContext(doc, round, currentStep(doc.approval_status), ctx);
  if (action !== 'approve' && !reason?.trim()) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  const approver: number | undefined = (await m.query(`SELECT assignee_id FROM grr_workflow_nodes
    WHERE grr_id = $1 AND round = $2 AND step = 'APPROVAL'`, [doc.id, round]))[0]?.assignee_id;

  if (action === 'recall' || action === 'cancel') {
    wf.assertCreator(doc, user);
    wf.assertStatus(doc, action === 'recall' ? ['WAITING_FOR_APPROVE', 'APPROVED'] : [...EDITABLE, 'APPROVED']);
    // GRR-WF-04: an APPROVED GRR leaves only while it has no GR that is not canceled.
    if (doc.approval_status === 'APPROVED' && await hasChildren()) {
      throw new wf.BusinessError('HAS_ACTIVE_CHILD_DOCUMENTS', 'This GRR has a goods receipt that is not canceled', HttpStatus.CONFLICT);
    }
    const next = action === 'recall' ? 'DRAFT' : 'CANCELED';
    if (doc.approval_status === 'WAITING_FOR_APPROVE' || doc.approval_status === 'APPROVED') {
      // The round's result no longer counts; history keeps it.
      await m.query('UPDATE grr_workflow_nodes SET invalidated_at = now() WHERE grr_id = $1 AND round = $2', [doc.id, round]);
      await resolveTasks(m, doc.id, round);
      if (approver) await notify(m, doc.id, [approver], action.toUpperCase(), round, reason);
    }
    await wf.setStatus(m, 'GRR', doc, next, ', assigned_approver_id = NULL');
    await history(m, doc, action.toUpperCase(), user.id, next, round, reason);
    return;
  }

  wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
  if (!(await isCurrentApprover(m, doc, user))) throw new ForbiddenException('You do not have active eligibility and assignment for this GRR');
  const next = action === 'reject' ? 'REJECTED' : 'APPROVED';
  await m.query(`UPDATE grr_workflow_nodes SET result = $3, actor_id = $4, acted_at = now()
    WHERE grr_id = $1 AND round = $2 AND step = 'APPROVAL'`, [doc.id, round, next, user.id]);
  await wf.setStatus(m, 'GRR', doc, next, ', assigned_approver_id = NULL');
  const event = action === 'reject' ? 'REJECT' : 'APPROVE';
  await history(m, doc, event, user.id, next, round, reason);
  await resolveTasks(m, doc.id, round);
  await notify(m, doc.id, [doc.created_by], event, round, reason);
}

/** The assigned approver of the open node, still a candidate live (group, branch, account, permission, scope; I-CD-06). */
async function isCurrentApprover(m: EntityManager, doc: GrrHeader, user: CurrentUser) {
  if (doc.approval_status !== 'WAITING_FOR_APPROVE' || doc.assigned_approver_id !== user.id || doc.created_by === user.id) return false;
  const [node] = await m.query(`SELECT 1 FROM grr_workflow_nodes WHERE grr_id = $1 AND round = $2 AND step = 'APPROVAL'
    AND assignee_id = $3 AND result IS NULL AND invalidated_at IS NULL`, [doc.id, doc.approval_round, user.id]);
  return Boolean(node && await grrCandidate(m, await context(m, doc), user.id, false));
}

// ---- Reassignment of the pending approval.

function mayReassign(doc: GrrHeader, user: CurrentUser, scoped: string[]) {
  return scoped.includes('GRR.REASSIGN') || (doc.created_by === user.id && scoped.includes('GRR.CREATE'));
}

async function openApproval(m: EntityManager, doc: GrrHeader, user: CurrentUser, scoped: string[]) {
  if (!mayReassign(doc, user, scoped)) throw new ForbiddenException('You cannot reassign this GRR step');
  wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
  const [node]: { assignee_id: number; fullName: string }[] = await m.query(
    `SELECT n.assignee_id, u.full_name AS "fullName" FROM grr_workflow_nodes n JOIN users u ON u.id = n.assignee_id
     WHERE n.grr_id = $1 AND n.round = $2 AND n.step = 'APPROVAL' AND n.result IS NULL AND n.invalidated_at IS NULL`,
    [doc.id, doc.approval_round]);
  if (!node) throw new wf.BusinessError('INVALID_STATUS', 'There is no active assignment', HttpStatus.CONFLICT);
  return node;
}

export async function reassignmentCandidates(m: EntityManager, doc: GrrHeader, user: CurrentUser, scoped: string[], ctx: ActionContext, page: CandidatePage) {
  const node = await openApproval(m, doc, user, scoped);
  assertActionContext(doc, doc.approval_round, 'APPROVAL', ctx);
  const { items, total } = await documentCandidates(m, doc, page, node.assignee_id);
  return { current: { id: node.assignee_id, fullName: node.fullName }, candidates: items, total };
}

export async function reassign(m: EntityManager, doc: GrrHeader, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string },
  scoped: string[]) {
  const node = await openApproval(m, doc, user, scoped);
  assertActionContext(doc, doc.approval_round, 'APPROVAL', dto);
  const reason = dto.reason.trim();
  if (!reason) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  if (node.assignee_id === dto.assigneeId) throw new wf.BusinessError('GRR_SAME_ASSIGNEE', 'Select a different approver');
  const next = await grrCandidate(m, await context(m, doc), dto.assigneeId);
  if (!next) throw new wf.BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible replacement');
  await m.query(`UPDATE grr_workflow_nodes SET assignee_id = $3, assignee_role_label = $4 WHERE grr_id = $1 AND round = $2 AND step = 'APPROVAL'`,
    [doc.id, doc.approval_round, dto.assigneeId, next.role]);
  await wf.setStatus(m, 'GRR', doc, doc.approval_status, ', assigned_approver_id = $3', [dto.assigneeId]);
  await wf.record(m, 'GRR', doc.id, 'REASSIGN', user.id, reason, {
    previousStatus: doc.approval_status, nextStatus: doc.approval_status, round: doc.approval_round,
    metadata: { step: 'APPROVAL', from: { id: node.assignee_id, fullName: node.fullName }, to: { id: dto.assigneeId, fullName: next.fullName } },
  });
  await resolveTasks(m, doc.id, doc.approval_round);
  await notify(m, doc.id, [node.assignee_id], 'REASSIGNED_AWAY', doc.approval_round, reason);
  await assignTask(m, doc.id, dto.assigneeId, doc.approval_round);
}

// ---- Detail flags (UI only; every action re-checks on write).

/** GRR-WF-04: Thu hồi/Hủy availability, shared by the detail and the list (DOC-LIST-ACT-01); `decide` re-checks on write. */
export function leaveFlags(status: string, creator: boolean, hasChildren: boolean) {
  return {
    canRecall: creator && (status === 'WAITING_FOR_APPROVE' || (status === 'APPROVED' && !hasChildren)),
    canCancel: creator && (EDITABLE.includes(status) || (status === 'APPROVED' && !hasChildren)),
  };
}

export async function detailFlags(m: EntityManager, doc: GrrHeader, user: CurrentUser, scoped: string[], hasChildren: boolean) {
  const creator = doc.created_by === user.id && scoped.includes('GRR.CREATE');
  const editable = EDITABLE.includes(doc.approval_status);
  let pendingAssigneeEligible: boolean | null = null;
  if (doc.approval_status === 'WAITING_FOR_APPROVE' && doc.assigned_approver_id) {
    pendingAssigneeEligible = Boolean(await grrCandidate(m, await context(m, doc), doc.assigned_approver_id, false));
  }
  return {
    canEdit: creator && editable,
    canSubmit: creator && editable,
    ...leaveFlags(doc.approval_status, creator, hasChildren),
    canDecide: scoped.includes('GRR.APPROVE') && await isCurrentApprover(m, doc, user),
    canReassign: doc.approval_status === 'WAITING_FOR_APPROVE' && mayReassign(doc, user, scoped),
    pendingAssigneeEligible,
  };
}
