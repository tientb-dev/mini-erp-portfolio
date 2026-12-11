import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { grantRole } from '../identity/authorization';
import { DataScope, loadDataScopes, matchesDraft, ScopeDraft } from '../identity/data-scope';
import { ActionContext, assertActionContext, WorkflowStep } from '../workflow/action-context';
import { eligibleGroupOptions, loadCandidateAccess } from '../workflow/candidate-eligibility';
import { assignedUsers } from '../workflow/assigned-users';
import * as wf from '../workflow/workflow';
import type { CandidatePage } from './pr-candidates';
import { poProductSnapshots } from './po-line-product';

/**
 * PO4 (po0-ba-specification §8): DRAFT → WAITING_FOR_APPROVE → WAITING_FOR_CONFIRMATION → DONE, one approval by a
 * PO_APPROVE candidate, then the creator confirms the order. Same round/node/task model as the PR (pr-workflow), on the
 * PO's own tables. The confirmation node always belongs to the creator: never configured, reassigned or done by another.
 */
export type PoAction = 'approve' | 'reject' | 'confirm' | 'recall' | 'cancel';
export type PoStep = 'APPROVAL' | 'CONFIRMATION';
export type PoHeader = wf.DocHeader & { draft_approver_id: number | null; approval_round: number; owner_org_unit_id: number | null };
const pending = ['WAITING_FOR_APPROVE', 'WAITING_FOR_CONFIRMATION'];
const GROUP = 'PO_APPROVE';

export function currentStep(status: string): WorkflowStep {
  if (status === 'WAITING_FOR_APPROVE') return 'APPROVAL';
  if (status === 'WAITING_FOR_CONFIRMATION') return 'CONFIRMATION';
  return status === 'DRAFT' || status === 'REJECTED' ? 'CREATE' : 'CLOSED';
}

export function lock(m: EntityManager, id: number) {
  return wf.lockDocument(m, 'PO', id) as Promise<PoHeader>;
}

// ---- Candidates: group PO_APPROVE + active account/employment + PO.VIEW and PO.APPROVE in scope of this PO, never the creator.

async function candidateContext(m: EntityManager, doc: PoHeader): Promise<ScopeDraft & { creatorId: number }> {
  const [{ assignees }] = await m.query(`SELECT ARRAY(${assignedUsers('PO', 'd')}) AS assignees
    FROM purchase_orders d WHERE d.id = $1`, [doc.id]);
  return { creatorId: doc.created_by, orgUnitId: doc.owner_org_unit_id, assigneeIds: assignees };
}

function eligibleRole(access: DataScope, draft: ScopeDraft) {
  if (!matchesDraft(access, 'PO.VIEW', draft)) return;
  return access.sources?.['PO.APPROVE']?.sort((a, b) => a.roleId - b.roleId).find(role =>
    matchesDraft({ ...access, grants: { 'PO.APPROVE': role.scopes } }, 'PO.APPROVE', draft));
}

const projected = (draft: ScopeDraft, userId: number, prospective: boolean) =>
  prospective ? { ...draft, assigneeIds: [...(draft.assigneeIds ?? []), userId] } : draft;

export async function poCandidate(m: EntityManager, doc: PoHeader, userId: number, prospective = true) {
  if (userId === doc.created_by) return;
  const { candidate, access } = await loadCandidateAccess(m, GROUP, userId, true);
  if (!candidate || !access) return;
  const role = eligibleRole(access, projected(await candidateContext(m, doc), userId, prospective));
  if (role) return { fullName: candidate.fullName, role: role.roleName };
}

export async function poCandidates(m: EntityManager, doc: PoHeader, page: CandidatePage, exclude?: number) {
  return projectedPoCandidates(m, await candidateContext(m, doc), page, exclude);
}

export async function projectedPoCandidates(m: EntityManager, context: ScopeDraft & { creatorId: number }, page: CandidatePage, exclude?: number) {
  const options = (await eligibleGroupOptions(m, GROUP, page.q, page.candidateId))
    .filter(option => option.id !== context.creatorId && option.id !== exclude);
  const scopes = new Map((await loadDataScopes(m, options.map(option => option.id), true)).map(scope => [scope.userId, scope]));
  const items = options.flatMap(option => {
    const role = eligibleRole(scopes.get(option.id)!, projected(context, option.id, true));
    return role ? [{ ...option, role: role.roleName }] : [];
  });
  const size = page.pageSize ?? 25;
  const start = ((page.page ?? 1) - 1) * size;
  return { items: items.slice(start, start + size), total: items.length };
}

// ---- Tasks and notifications (same model as pr_notifications).

function notify(m: EntityManager, id: number, recipients: number[], action: string, round: number, reason?: string) {
  return m.query(`INSERT INTO po_notifications (po_id, recipient_id, action, round, reason)
    SELECT $1, id, $3, $4, $5 FROM unnest($2::int[]) AS recipients(id) GROUP BY id`, [id, recipients, action, round, reason ?? null]);
}

function assignTask(m: EntityManager, id: number, recipient: number, round: number, step: PoStep) {
  return m.query(`INSERT INTO po_notifications (po_id, recipient_id, action, round, task_step) VALUES ($1, $2, $3, $4, $5)`,
    [id, recipient, step === 'APPROVAL' ? 'REQUEST_APPROVAL' : 'REQUEST_CONFIRMATION', round, step]);
}

function resolveTasks(m: EntityManager, id: number, round: number) {
  return m.query(`UPDATE po_notifications SET resolved_at = now()
    WHERE po_id = $1 AND round = $2 AND task_step IS NOT NULL AND resolved_at IS NULL`, [id, round]);
}

function history(m: EntityManager, doc: PoHeader, action: string, userId: number, next: string, round: number, reason?: string,
  metadata?: Record<string, unknown>) {
  return wf.record(m, 'PO', doc.id, action, userId, reason, { previousStatus: doc.approval_status, nextStatus: next, round, metadata });
}

// ---- Actions. The caller has taken the grants gate, checked PO.VIEW + the action permission in scope and locked the PO.

export async function saveDraftApprover(m: EntityManager, doc: PoHeader, id: number | null) {
  if (id === doc.draft_approver_id) return;
  if (id !== null && !await poCandidate(m, doc, id)) {
    throw new wf.BusinessError('PO_CANDIDATE_NOT_ELIGIBLE', 'Choose an eligible approver');
  }
  await m.query('UPDATE purchase_orders SET draft_approver_id = $2 WHERE id = $1', [doc.id, id]);
}

/** `ready` runs the submit checks (commercial data, sources, PR allocation) inside the same transaction. */
export async function submit(m: EntityManager, doc: PoHeader, user: CurrentUser, dto: ActionContext & { approverId: number },
  ready: () => Promise<void>) {
  wf.assertCreator(doc, user);
  assertActionContext(doc, doc.approval_round, currentStep(doc.approval_status), dto);
  wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
  await ready();
  const approver = await poCandidate(m, doc, dto.approverId);
  if (!approver) throw new wf.BusinessError('PO_CANDIDATE_NOT_ELIGIBLE', 'Choose an eligible approver or contact Admin');
  // The creator confirms: snapshot the Role granting PO.CREATE (UAT R03). The submit activity carries it too: it is the
  // trusted source for display, since CONFIRMATION nodes written before this change hold a person's name (F02).
  const creatorRole = (await grantRole(m, doc.created_by, 'PO.CREATE'))?.role ?? null;
  const round = doc.approval_round + 1;
  await m.query(`INSERT INTO po_workflow_nodes (po_id, round, step, assignee_role_label, assignee_id)
    VALUES ($1, $2, 'APPROVAL', $3, $4), ($1, $2, 'CONFIRMATION', $5, $6)`,
  [doc.id, round, approver.role, dto.approverId, creatorRole ?? '', doc.created_by]);
  await wf.setStatus(m, 'PO', doc, 'WAITING_FOR_APPROVE', ', assigned_approver_id = $3, draft_approver_id = $3, approval_round = $4', [dto.approverId, round]);
  await history(m, doc, round === 1 ? 'SUBMIT' : 'RESUBMIT', user.id, 'WAITING_FOR_APPROVE', round, undefined, { confirmerRole: creatorRole });
  await assignTask(m, doc.id, dto.approverId, round, 'APPROVAL');
}

export async function decide(m: EntityManager, doc: PoHeader, user: CurrentUser, action: PoAction, reason: string | undefined,
  context: ActionContext, hasChildren: () => Promise<boolean>) {
  const round = doc.approval_round;
  assertActionContext(doc, round, currentStep(doc.approval_status), context);
  if (action !== 'approve' && action !== 'confirm' && !reason?.trim()) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  const approver: number | undefined = (await m.query(`SELECT assignee_id FROM po_workflow_nodes
    WHERE po_id = $1 AND round = $2 AND step = 'APPROVAL'`, [doc.id, round]))[0]?.assignee_id;

  if (action === 'recall' || action === 'cancel') {
    wf.assertCreator(doc, user);
    wf.assertStatus(doc, action === 'recall' ? pending : ['DRAFT', 'REJECTED', 'DONE']);
    if (action === 'cancel' && await hasChildren()) {
      throw new wf.BusinessError('HAS_ACTIVE_CHILD_DOCUMENTS', 'This PO has a goods receipt request that is not canceled', HttpStatus.CONFLICT);
    }
    const next = action === 'recall' ? 'DRAFT' : 'CANCELED';
    if (action === 'recall' || doc.approval_status === 'DONE') {
      // The round's approval result no longer counts; history keeps it (spec §8).
      await m.query('UPDATE po_workflow_nodes SET invalidated_at = now() WHERE po_id = $1 AND round = $2', [doc.id, round]);
      await resolveTasks(m, doc.id, round);
      if (approver) await notify(m, doc.id, [approver], action.toUpperCase(), round, reason);
    }
    const products = action === 'cancel' ? await poProductSnapshots(m, doc.id) : undefined;
    await wf.setStatus(m, 'PO', doc, next, ', assigned_approver_id = NULL');
    await wf.record(m, 'PO', doc.id, action.toUpperCase(), user.id, reason, {
      previousStatus: doc.approval_status, nextStatus: next, round, metadata: products && { products },
    });
    return;
  }

  if (action === 'confirm') {
    // Creator only, PO.CREATE checked by the caller; nobody confirms on the creator's behalf (Q4).
    wf.assertCreator(doc, user);
    wf.assertStatus(doc, ['WAITING_FOR_CONFIRMATION']);
    await m.query(`UPDATE po_workflow_nodes SET result = 'APPROVED', actor_id = $3, acted_at = now()
      WHERE po_id = $1 AND round = $2 AND step = 'CONFIRMATION'`, [doc.id, round, user.id]);
    await wf.setStatus(m, 'PO', doc, 'DONE', ', assigned_approver_id = NULL');
    const products = await poProductSnapshots(m, doc.id);
    await wf.record(m, 'PO', doc.id, 'CONFIRM_ORDER', user.id, undefined, {
      previousStatus: doc.approval_status, nextStatus: 'DONE', round, metadata: { products },
    });
    await resolveTasks(m, doc.id, round);
    if (approver) await notify(m, doc.id, [approver], 'CONFIRM_ORDER', round);
    return;
  }

  wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
  if (!(await isCurrentApprover(m, doc, user))) {
    throw new ForbiddenException('You do not have active eligibility and assignment for this PO');
  }
  const next = action === 'reject' ? 'REJECTED' : 'WAITING_FOR_CONFIRMATION';
  await m.query(`UPDATE po_workflow_nodes SET result = $3, actor_id = $4, acted_at = now()
    WHERE po_id = $1 AND round = $2 AND step = 'APPROVAL'`, [doc.id, round, action === 'reject' ? 'REJECTED' : 'APPROVED', user.id]);
  // Waiting for confirmation: the creator is the person handling the PO (spec §10).
  await wf.setStatus(m, 'PO', doc, next, ', assigned_approver_id = $3', [action === 'reject' ? null : doc.created_by]);
  const event = action === 'reject' ? 'REJECT' : 'APPROVE';
  await history(m, doc, event, user.id, next, round, reason);
  await resolveTasks(m, doc.id, round);
  if (action === 'reject') await notify(m, doc.id, [doc.created_by], event, round, reason);
  else await assignTask(m, doc.id, doc.created_by, round, 'CONFIRMATION');
}

/** The assigned approver of the open approval node, still a candidate (group, account, permission, scope). */
async function isCurrentApprover(m: EntityManager, doc: PoHeader, user: CurrentUser) {
  if (doc.approval_status !== 'WAITING_FOR_APPROVE' || doc.assigned_approver_id !== user.id || doc.created_by === user.id) return false;
  const [node] = await m.query(`SELECT 1 FROM po_workflow_nodes WHERE po_id = $1 AND round = $2 AND step = 'APPROVAL'
    AND assignee_id = $3 AND result IS NULL AND invalidated_at IS NULL`, [doc.id, doc.approval_round, user.id]);
  return Boolean(node && await poCandidate(m, doc, user.id, false));
}

// ---- Reassignment: approval step only.

function mayReassign(doc: PoHeader, user: CurrentUser, scoped: string[]) {
  return scoped.includes('PO.REASSIGN') || (doc.created_by === user.id && scoped.includes('PO.CREATE'));
}

async function openApproval(m: EntityManager, doc: PoHeader, user: CurrentUser, scoped: string[]) {
  if (!mayReassign(doc, user, scoped)) throw new ForbiddenException('You cannot reassign this PO step');
  wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
  const [node]: { assignee_id: number; fullName: string }[] = await m.query(
    `SELECT n.assignee_id, u.full_name AS "fullName" FROM po_workflow_nodes n JOIN users u ON u.id = n.assignee_id
     WHERE n.po_id = $1 AND n.round = $2 AND n.step = 'APPROVAL' AND n.result IS NULL AND n.invalidated_at IS NULL`,
    [doc.id, doc.approval_round]);
  if (!node) throw new wf.BusinessError('INVALID_STATUS', 'There is no active assignment', HttpStatus.CONFLICT);
  return node;
}

export async function reassignmentCandidates(m: EntityManager, doc: PoHeader, user: CurrentUser, scoped: string[], context: ActionContext, page: CandidatePage) {
  const node = await openApproval(m, doc, user, scoped);
  assertActionContext(doc, doc.approval_round, 'APPROVAL', context);
  const { items, total } = await poCandidates(m, doc, page, node.assignee_id);
  return { current: { id: node.assignee_id, fullName: node.fullName }, candidates: items, total };
}

export async function reassign(m: EntityManager, doc: PoHeader, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string },
  scoped: string[]) {
  const node = await openApproval(m, doc, user, scoped);
  assertActionContext(doc, doc.approval_round, 'APPROVAL', dto);
  const reason = dto.reason.trim();
  if (!reason) throw new wf.BusinessError('REASON_REQUIRED', 'A reason is required');
  if (node.assignee_id === dto.assigneeId) throw new wf.BusinessError('PO_SAME_ASSIGNEE', 'Select a different approver');
  const next = await poCandidate(m, doc, dto.assigneeId);
  if (!next) throw new wf.BusinessError('PO_CANDIDATE_NOT_ELIGIBLE', 'Choose an eligible replacement');
  await m.query(`UPDATE po_workflow_nodes SET assignee_id = $3, assignee_role_label = $4 WHERE po_id = $1 AND round = $2 AND step = 'APPROVAL'`,
    [doc.id, doc.approval_round, dto.assigneeId, next.role]);
  await wf.setStatus(m, 'PO', doc, doc.approval_status, ', assigned_approver_id = $3', [dto.assigneeId]);
  await wf.record(m, 'PO', doc.id, 'REASSIGN', user.id, reason, {
    previousStatus: doc.approval_status, nextStatus: doc.approval_status, round: doc.approval_round,
    metadata: { step: 'APPROVAL', from: { id: node.assignee_id, fullName: node.fullName }, to: { id: dto.assigneeId, fullName: next.fullName } },
  });
  await resolveTasks(m, doc.id, doc.approval_round);
  await notify(m, doc.id, [node.assignee_id], 'REASSIGNED_AWAY', doc.approval_round, reason);
  await assignTask(m, doc.id, dto.assigneeId, doc.approval_round, 'APPROVAL');
}

// ---- Detail flags (UI only; every action re-checks on write).

/** Thu hồi/Hủy availability, shared by the detail and the list (DOC-LIST-ACT-01); `decide` re-checks on write. */
export function leaveFlags(status: string, creator: boolean, hasChildren: boolean) {
  return {
    canRecall: creator && pending.includes(status),
    canCancel: creator && (['DRAFT', 'REJECTED'].includes(status) || (status === 'DONE' && !hasChildren)),
  };
}

export async function detailFlags(m: EntityManager, doc: PoHeader, user: CurrentUser, scoped: string[], hasChildren: boolean) {
  const creator = doc.created_by === user.id && scoped.includes('PO.CREATE');
  const canDecide = scoped.includes('PO.APPROVE') && await isCurrentApprover(m, doc, user);
  let pendingAssigneeEligible: boolean | null = null;
  if (doc.approval_status === 'WAITING_FOR_APPROVE' && doc.assigned_approver_id) {
    pendingAssigneeEligible = Boolean(await poCandidate(m, doc, doc.assigned_approver_id, false));
  }
  return {
    canEdit: creator && ['DRAFT', 'REJECTED'].includes(doc.approval_status),
    canSubmit: creator && ['DRAFT', 'REJECTED'].includes(doc.approval_status),
    canConfirm: creator && doc.approval_status === 'WAITING_FOR_CONFIRMATION',
    ...leaveFlags(doc.approval_status, creator, hasChildren),
    canDecide,
    canReassign: doc.approval_status === 'WAITING_FOR_APPROVE' && mayReassign(doc, user, scoped),
    pendingAssigneeEligible,
  };
}
