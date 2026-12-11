import { EntityManager } from 'typeorm';
import { DataScope, loadDataScopes, matchesDraft, ScopeDraft } from '../identity/data-scope';
import { assignedUsers } from '../workflow/assigned-users';
import { eligibleGroupOptions, loadCandidateAccess } from '../workflow/candidate-eligibility';
import { SalesContractFacade } from '../sales-contracts/sales-contracts.service';

export type PrRoute = 'SALES' | 'PM';
export type PrSlot = 'APPROVAL' | 'RECEIPT';
export interface PrCandidateContext extends ScopeDraft { route: PrRoute; creatorId: number }
/** `REVIEW` is the GR review slot (INV2.7); PR treats it like no slot filter. */
export interface CandidatePage { q?: string; candidateId?: number; slot?: PrSlot | 'REVIEW'; page?: number; pageSize?: number }

const group = (route: PrRoute, step: PrSlot) => step === 'RECEIPT' ? 'PR_RECEIVE'
  : route === 'SALES' ? 'PR_APPROVE_SALES' : 'PR_APPROVE_PM';
export const actionForStep = (step: PrSlot) => step === 'RECEIPT' ? 'PR.RECEIVE' : 'PR.APPROVE';

export async function savedCandidateContext(m: EntityManager, doc: {
  id: number; sales_contract_id: number; creator_route: PrRoute; created_by: number; owner_org_unit_id: number | null;
}): Promise<PrCandidateContext> {
  const source = await SalesContractFacade.sourceContract(m, doc.sales_contract_id, false);
  const [{ assignees }] = await m.query(`SELECT ARRAY(${assignedUsers('PR', 'd')}) AS assignees
    FROM purchase_requisitions d WHERE d.id = $1`, [doc.id]);
  return { route: doc.creator_route, creatorId: doc.created_by, orgUnitId: doc.owner_org_unit_id,
    responsibleIds: [source?.responsibleSalesUserId ?? null, source?.responsiblePmUserId ?? null], assigneeIds: assignees };
}

function projected(context: PrCandidateContext, userId: number, prospective: boolean): ScopeDraft {
  return prospective ? { ...context, assigneeIds: [...(context.assigneeIds ?? []), userId] } : context;
}

function eligibleRole(access: DataScope, step: PrSlot, draft: ScopeDraft) {
  const action = actionForStep(step);
  if (!matchesDraft(access, 'PR.VIEW', draft)) return;
  return access.sources?.[action]?.sort((a, b) => a.roleId - b.roleId).find(role =>
    matchesDraft({ ...access, grants: { [action]: role.scopes } }, action, draft));
}

export async function prCandidate(m: EntityManager, context: PrCandidateContext, step: PrSlot, userId: number, prospective = true) {
  if (userId === context.creatorId) return;
  const { candidate, access } = await loadCandidateAccess(m, group(context.route, step), userId, true);
  const draft = projected(context, userId, prospective);
  if (!candidate || !access) return;
  const source = eligibleRole(access, step, draft);
  if (source) return { fullName: candidate.fullName, role: source.roleName };
}

export async function prCandidates(m: EntityManager, context: PrCandidateContext, step: PrSlot, page: CandidatePage, exclude?: number) {
  const options = (await eligibleGroupOptions(m, group(context.route, step), page.q, page.candidateId)).filter(
    option => option.id !== context.creatorId && option.id !== exclude);
  const scopes = new Map((await loadDataScopes(m, options.map(option => option.id), true)).map(scope => [scope.userId, scope]));
  const items = options.flatMap(option => {
    const scope = scopes.get(option.id)!;
    const draft = projected(context, option.id, true);
    const role = eligibleRole(scope, step, draft);
    return role ? [{ ...option, role: role.roleName }] : [];
  });
  const size = page.pageSize ?? 25;
  const start = ((page.page ?? 1) - 1) * size;
  return { items: items.slice(start, start + size), total: items.length };
}
