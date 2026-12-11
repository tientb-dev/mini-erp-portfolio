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
 * 03 §2b GR-WF-01…03: DRAFT → WAITING_FOR_REVIEW → WAITING_FOR_APPROVE → APPROVED. Both assignees are chosen on submit
 * (a GR_REVIEW and a GR_APPROVE candidate of the warehouse's branch, never the creator; the same person may hold both,
 * INV-Q04) and stored as the round's two nodes. Same round/node/task model as the GRR (grr-workflow), on the GR's tables.
 */
export type GrStep = 'REVIEW' | 'APPROVAL';
export type GrHeader = wf.DocHeader & { approval_round: number; warehouse_id: number; draft_reviewer_id: number | null; draft_approver_id: number | null };
/** GR-WF-02a: planned assignees on a Draft; `undefined` keeps the saved value, `null` clears it. */
export interface DraftAssignees { reviewerId?: number | null; approverId?: number | null }
const EDITABLE = ['DRAFT', 'REJECTED'];
const PENDING = { WAITING_FOR_REVIEW: 'REVIEW', WAITING_FOR_APPROVE: 'APPROVAL' } as Record<string, GrStep | undefined>;
const STEP = {
  REVIEW: { group: 'GR_REVIEW', permission: 'GR.REVIEW' },
  APPROVAL: { group: 'GR_APPROVE', permission: 'GR.APPROVE' },
} as const;

export const pendingStep = (status: string) => PENDING[status];
export function currentStep(status: string): WorkflowStep {
  return pendingStep(status) ?? (EDITABLE.includes(status) ? 'CREATE' : 'CLOSED');
}

export function lock(m: EntityManager, id: number) {
  return wf.lockDocument(m, 'GR', id) as Promise<GrHeader>;
}

// ---- Candidates: group at the warehouse's branch + active account + GR.VIEW and the step permission in scope, never the creator.

export type GrDraft = ScopeDraft & { creatorId: number; warehouseId: number };

/** Branch of the warehouse; NULL offers no candidate: no global fallback (GR-WF-02). */
async function branchOf(m: EntityManager, warehouseId: number): Promise<number | null> {
  const [row] = await m.query('SELECT branch_id FROM warehouses WHERE id = $1', [warehouseId]);
  return row?.branch_id ?? null;
}

async function context(m: EntityManager, doc: GrHeader): Promise<GrDraft> {
  const [{ assignees }] = await m.query(`SELECT ARRAY(${assignedUsers('GR', 'd')}) AS assignees FROM goods_receipts d WHERE d.id = $1`, [doc.id]);
  return { creatorId: doc.created_by, warehouseId: doc.warehouse_id, assigneeIds: assignees };
}

function eligibleRole(access: DataScope, draft: ScopeDraft, step: GrStep) {
  const permission = STEP[step].permission;
  if (!matchesDraft(access, 'GR.VIEW', draft)) return;
  return access.sources?.[permission]?.sort((a, b) => a.roleId - b.roleId).find(role =>
    matchesDraft({ ...access, grants: { [permission]: role.scopes } }, permission, draft));
}

const projected = (draft: ScopeDraft, userId: number, prospective: boolean) =>
  prospective ? { ...draft, assigneeIds: [...(draft.assigneeIds ?? []), userId] } : draft;

/** Eligibility of `userId` for `step`, checked on its own at each step (GR-WF-03). */
export async function grCandidate(m: EntityManager, draft: GrDraft, step: GrStep, userId: number, prospective = true) {
  if (userId === draft.creatorId) return;
  const { candidate, access } = await loadCandidateAccess(m, STEP[step].group, userId, true, await branchOf(m, draft.warehouseId));
  if (!candidate || !access) return;
  const role = eligibleRole(access, projected(draft, userId, prospective), step);
  if (role) return { fullName: candidate.fullName, role: role.roleName };
}

export async function grCandidates(m: EntityManager, draft: GrDraft, step: GrStep, page: CandidatePage, exclude?: number) {
  const options = (await eligibleGroupOptions(m, STEP[step].group, page.q, page.candidateId, await branchOf(m, draft.warehouseId)))
    .filter(option => option.id !== draft.creatorId && option.id !== exclude);
  const scopes = new Map((await loadDataScopes(m, options.map(option => option.id), true)).map(scope => [scope.userId, scope]));
  const items = options.flatMap(option => {
    const role = eligibleRole(scopes.get(option.id)!, projected(draft, option.id, true), step);
    return role ? [{ ...option, role: role.roleName }] : [];
  });
  const size = page.pageSize ?? 25;
  const start = ((page.page ?? 1) - 1) * size;
  return { items: items.slice(start, start + size), total: items.length };
}

/** Submit pickers of a saved GR (`slot` limits to one list, as the PR picker). */
export async function submitCandidates(m: EntityManager, doc: GrHeader, page: CandidatePage) {
  return draftCandidates(m, await context(m, doc), page);
}

/** Submit pickers of a PNK draft, saved or not yet created (GR-CREATE-01: creator and warehouse only). */
export async function draftCandidates(m: EntityManager, draft: GrDraft, page: CandidatePage) {
  const empty = { items: [], total: 0 };
  const reviewers = page.slot === 'APPROVAL' ? empty : await grCandidates(m, draft, 'REVIEW', page);
  const approvers = page.slot === 'REVIEW' ? empty : await grCandidates(m, draft, 'APPROVAL', page);
  return { reviewers: reviewers.items, reviewerTotal: reviewers.total, approvers: approvers.items, approverTotal: approvers.total };
}

// ---- Tasks and notifications (same model as grr_notifications).

function notify(m: EntityManager, id: number, recipients: number[], action: string, round: number, reason?: string) {
  return m.query(`INSERT INTO gr_notifications (gr_id, recipient_id, action, round, reason)
    SELECT $1, id, $3, $4, $5 FROM unnest($2::int[]) AS recipients(id) GROUP BY id`, [id, recipients, action, round, reason ?? null]);
}

function assignTask(m: EntityManager, id: number, recipient: number, round: number, step: GrStep) {
  return m.query(`INSERT INTO gr_notifications (gr_id, recipient_id, action, round, task_step) VALUES ($1, $2, $3, $4, $5)`,
    [id, recipient, step === 'REVIEW' ? 'REQUEST_REVIEW' : 'REQUEST_APPROVAL', round, step]);
}

function resolveTasks(m: EntityManager, id: number, round: number) {
  return m.query(`UPDATE gr_notifications SET resolved_at = now()
    WHERE gr_id = $1 AND round = $2 AND task_step IS NOT NULL AND resolved_at IS NULL`, [id, round]);
}

function history(m: EntityManager, doc: GrHeader, action: string, userId: number, next: string, round: number, reason?: string,
  metadata?: Record<string, unknown>) {
  return wf.record(m, 'GR', doc.id, action, userId, reason, { previousStatus: doc.approval_status, nextStatus: next, round, metadata });
}

async function nodeAssignee(m: EntityManager, doc: GrHeader, step: GrStep): Promise<number | undefined> {
  return (await m.query(`SELECT assignee_id FROM gr_workflow_nodes WHERE gr_id = $1 AND round = $2 AND step = $3`,
    [doc.id, doc.approval_round, step]))[0]?.assignee_id;
}

/**
 * GR-WF-02a (COMMON-DOC-SAVE-001, as PR draft assignees): Lưu keeps the planned reviewer/approver of a Draft/Rejected PNK.
 * None, one or both may be chosen; only the creator changes them; a changed (non-null) choice must be an eligible candidate
 * now. No workflow node, task or notification is created.
 */
export async function saveDraftAssignees(m: EntityManager, doc: GrHeader, user: CurrentUser, assignees: DraftAssignees) {
  const changed = ([['REVIEW', assignees.reviewerId, doc.draft_reviewer_id], ['APPROVAL', assignees.approverId, doc.draft_approver_id]] as const)
    .filter(([, value, saved]) => value !== undefined && value !== saved);
  if (!changed.length) return;
  wf.assertCreator(doc, user);
  wf.assertStatus(doc, EDITABLE);
  const draft = await context(m, doc);
  for (const [step, value] of changed) {
    if (value !== null && value !== undefined && !(await grCandidate(m, draft, step, value))) {
      throw new wf.BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible reviewer and approver of the warehouse branch or contact Admin');
    }
  }
  await m.query(`UPDATE goods_receipts SET draft_reviewer_id = CASE WHEN $2 THEN $3 ELSE draft_reviewer_id END,
    draft_approver_id = CASE WHEN $4 THEN $5 ELSE draft_approver_id END WHERE id = $1`,
  [doc.id, assignees.reviewerId !== undefined, assignees.reviewerId ?? null, assignees.approverId !== undefined, assignees.approverId ?? null]);
}

// ---- Actions. The caller checked GR.VIEW + the action permission in scope, locked the GR and ran its business checks.

export async function submit(m: EntityManager, doc: GrHeader, user: CurrentUser, dto: ActionContext & { reviewerId: number; approverId: number }) {
  wf.assertCreator(doc, user);
  assertActionContext(doc, doc.approval_round, currentStep(doc.approval_status), dto);
  wf.assertStatus(doc, EDITABLE);
  const draft = await context(m, doc);
  const reviewer = await grCandidate(m, draft, 'REVIEW', dto.reviewerId);
  const approver = await grCandidate(m, draft, 'APPROVAL', dto.approverId);
  if (!reviewer || !approver) {
    throw new wf.BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible reviewer and approver of the warehouse branch or contact Admin');
  }
  const round = doc.approval_round + 1;
  await m.query(`INSERT INTO gr_workflow_nodes (gr_id, round, step, assignee_role_label, assignee_id)
    VALUES ($1, $2, 'REVIEW', $3, $4), ($1, $2, 'APPROVAL', $5, $6)`, [doc.id, round, reviewer.role, dto.reviewerId, approver.role, dto.approverId]);
  // The submitted pair stays the planned pair, so a recalled or rejected PNK reopens with it (as PR).
  await wf.setStatus(m, 'GR', doc, 'WAITING_FOR_REVIEW', ', assigned_approver_id = $3, approval_round = $4, draft_reviewer_id = $3, draft_approver_id = $5',
    [dto.reviewerId, round, dto.approverId]);
  await history(m, doc, round === 1 ? 'SUBMIT' : 'RESUBMIT', user.id, 'WAITING_FOR_REVIEW', round);
  await assignTask(m, doc.id, dto.reviewerId, round, 'REVIEW');
}

/** The assigned person of the open node of the current step, still a candidate live (group, branch, account, permission, scope). */
export async function isCurrentAssignee(m: EntityManager, doc: GrHeader, user: CurrentUser) {
  const step = pendingStep(doc.approval_status);
  if (!step || doc.assigned_approver_id !== user.id || doc.created_by === user.id) return false;
  const [node] = await m.query(`SELECT 1 FROM gr_workflow_nodes WHERE gr_id = $1 AND round = $2 AND step = $3
    AND assignee_id = $4 AND result IS NULL AND invalidated_at IS NULL`, [doc.id, doc.approval_round, step, user.id]);
  return Boolean(node && await grCandidate(m, await context(m, doc), step, user.id, false));
}

/** Review/approve/reject of the current step by its assignee; `step` is the one the action is for (REVIEW or APPROVAL). */
export async function decide(m: EntityManager, doc: GrHeader, user: CurrentUser, action: 'complete' | 'reject', ctx: ActionContext, reason?: string) {
  const round = doc.approval_round;
  const step = pendingStep(doc.approval_status);
  assertActionContext(doc, round, currentStep(doc.approval_status), ctx);
  if (!step) wf.assertStatus(doc, Object.keys(PENDING));
  if (action === 'reject' && !reason?.trim()) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  if (!(await isCurrentAssignee(m, doc, user))) throw new ForbiddenException('You do not have active eligibility and assignment for this GR step');
  const next = action === 'reject' ? 'REJECTED' : step === 'REVIEW' ? 'WAITING_FOR_APPROVE' : 'APPROVED';
  await m.query(`UPDATE gr_workflow_nodes SET result = $4, actor_id = $5, acted_at = now() WHERE gr_id = $1 AND round = $2 AND step = $3`,
    [doc.id, round, step, action === 'reject' ? 'REJECTED' : 'APPROVED', user.id]);
  await resolveTasks(m, doc.id, round);
  if (next === 'WAITING_FOR_APPROVE') {
    const approver = (await nodeAssignee(m, doc, 'APPROVAL'))!;
    await wf.setStatus(m, 'GR', doc, next, ', assigned_approver_id = $3', [approver]);
    await history(m, doc, 'REVIEW', user.id, next, round);
    await assignTask(m, doc.id, approver, round, 'APPROVAL');
    return;
  }
  await wf.setStatus(m, 'GR', doc, next, `, assigned_approver_id = NULL${next === 'APPROVED' ? ', approved_at = now()' : ''}`);
  const event = action === 'reject' ? 'REJECT' : 'APPROVE';
  await history(m, doc, event, user.id, next, round, reason, { step });
  await notify(m, doc.id, [doc.created_by], event, round, reason);
}

/**
 * Recall (pending or APPROVED → DRAFT) / cancel (DRAFT/REJECTED → CANCELED) by the creator. The round's result no longer
 * counts (history keeps it); the pending assignee is told. `extra` carries the APPROVED recall's own columns.
 */
export async function leave(m: EntityManager, doc: GrHeader, user: CurrentUser, action: 'recall' | 'cancel', reason: string, ctx: ActionContext,
  extra = '') {
  wf.assertCreator(doc, user);
  assertActionContext(doc, doc.approval_round, currentStep(doc.approval_status), ctx);
  wf.assertStatus(doc, action === 'recall' ? [...Object.keys(PENDING), 'APPROVED'] : EDITABLE);
  if (!reason.trim()) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  const round = doc.approval_round;
  if (action === 'recall') {
    await m.query('UPDATE gr_workflow_nodes SET invalidated_at = now() WHERE gr_id = $1 AND round = $2', [doc.id, round]);
    await resolveTasks(m, doc.id, round);
    if (pendingStep(doc.approval_status) && doc.assigned_approver_id) await notify(m, doc.id, [doc.assigned_approver_id], 'RECALL', round, reason);
  }
  const next = action === 'recall' ? 'DRAFT' : 'CANCELED';
  await wf.setStatus(m, 'GR', doc, next, `, assigned_approver_id = NULL${extra}`);
  await history(m, doc, action.toUpperCase(), user.id, next, round, reason);
}

// ---- Reassignment of the pending step.

function mayReassign(doc: GrHeader, user: CurrentUser, scoped: string[]) {
  return scoped.includes('GR.REASSIGN') || (doc.created_by === user.id && scoped.includes('GR.CREATE'));
}

async function openNode(m: EntityManager, doc: GrHeader, user: CurrentUser, scoped: string[]) {
  if (!mayReassign(doc, user, scoped)) throw new ForbiddenException('You cannot reassign this GR step');
  const step = pendingStep(doc.approval_status);
  if (!step) wf.assertStatus(doc, Object.keys(PENDING));
  const [node]: { assignee_id: number; fullName: string }[] = await m.query(
    `SELECT n.assignee_id, u.full_name AS "fullName" FROM gr_workflow_nodes n JOIN users u ON u.id = n.assignee_id
     WHERE n.gr_id = $1 AND n.round = $2 AND n.step = $3 AND n.result IS NULL AND n.invalidated_at IS NULL`,
    [doc.id, doc.approval_round, step]);
  if (!node) throw new wf.BusinessError('INVALID_STATUS', 'There is no active assignment', HttpStatus.CONFLICT);
  return { ...node, step: step! };
}

export async function reassignmentCandidates(m: EntityManager, doc: GrHeader, user: CurrentUser, scoped: string[], ctx: ActionContext, page: CandidatePage) {
  const node = await openNode(m, doc, user, scoped);
  assertActionContext(doc, doc.approval_round, node.step, ctx);
  const { items, total } = await grCandidates(m, await context(m, doc), node.step, page, node.assignee_id);
  return { current: { id: node.assignee_id, fullName: node.fullName }, candidates: items, total };
}

export async function reassign(m: EntityManager, doc: GrHeader, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string },
  scoped: string[]) {
  const node = await openNode(m, doc, user, scoped);
  assertActionContext(doc, doc.approval_round, node.step, dto);
  const reason = dto.reason.trim();
  if (!reason) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  if (node.assignee_id === dto.assigneeId) throw new wf.BusinessError('GR_SAME_ASSIGNEE', 'Select a different assignee');
  const next = await grCandidate(m, await context(m, doc), node.step, dto.assigneeId);
  if (!next) throw new wf.BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible replacement');
  await m.query(`UPDATE gr_workflow_nodes SET assignee_id = $4, assignee_role_label = $5 WHERE gr_id = $1 AND round = $2 AND step = $3`,
    [doc.id, doc.approval_round, node.step, dto.assigneeId, next.role]);
  await wf.setStatus(m, 'GR', doc, doc.approval_status, ', assigned_approver_id = $3', [dto.assigneeId]);
  await wf.record(m, 'GR', doc.id, 'REASSIGN', user.id, reason, {
    previousStatus: doc.approval_status, nextStatus: doc.approval_status, round: doc.approval_round,
    metadata: { step: node.step, from: { id: node.assignee_id, fullName: node.fullName }, to: { id: dto.assigneeId, fullName: next.fullName } },
  });
  await resolveTasks(m, doc.id, doc.approval_round);
  await notify(m, doc.id, [node.assignee_id], 'REASSIGNED_AWAY', doc.approval_round, reason);
  await assignTask(m, doc.id, dto.assigneeId, doc.approval_round, node.step);
}

// ---- Detail flags (UI only; every action re-checks on write).

/** GR-WF-01: Thu hồi/Hủy availability, shared by the detail and the list (DOC-LIST-ACT-01, BA01); the action re-checks on write. */
export function leaveFlags(status: string, creator: boolean) {
  return { canRecall: creator && (Boolean(pendingStep(status)) || status === 'APPROVED'), canCancel: creator && EDITABLE.includes(status) };
}

export async function detailFlags(m: EntityManager, doc: GrHeader, user: CurrentUser, scoped: string[], declarer: boolean) {
  const creator = doc.created_by === user.id && scoped.includes('GR.CREATE');
  const editable = EDITABLE.includes(doc.approval_status);
  const step = pendingStep(doc.approval_status);
  const assignee = step ? scoped.includes(STEP[step].permission) && await isCurrentAssignee(m, doc, user) : false;
  const pendingAssigneeEligible = step && doc.assigned_approver_id
    ? Boolean(await grCandidate(m, await context(m, doc), step, doc.assigned_approver_id, false)) : null;
  return {
    // GR-DET-01: creator or declarer at DRAFT/REJECTED; the assigned reviewer at WAITING_FOR_REVIEW (saved with Review).
    canDeclareDetails: editable && (creator || declarer),
    canReview: step === 'REVIEW' && assignee,
    canSubmit: creator && editable,
    ...leaveFlags(doc.approval_status, creator),
    canDecide: step === 'APPROVAL' && assignee,
    canReject: assignee,
    canReassign: Boolean(step) && mayReassign(doc, user, scoped),
    pendingAssigneeEligible,
  };
}
