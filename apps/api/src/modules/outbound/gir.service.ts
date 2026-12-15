import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { grantRole } from '../identity/authorization';
import { ProductUsage } from '../master-data/product-usage';
import { InboundFacade } from '../inbound/inbound.service';
import { LineCategory, PrLineForIssue, ProcurementFacade } from '../procurement/procurement.service';
import { assertCanAct, assertCanRead, canAccessDraft, DataScope, hasPermission, inScope, loadDataScope, loadDataScopes, matchesDraft, scopeFilter } from '../identity/data-scope';
import { SalesContractFacade, readSnapshot } from '../sales-contracts/sales-contracts.service';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import { GIR_SCOPE, GI_SCOPE, issueRequestScope } from './outbound-read';
import { type CandidatePage, eligibleGroupOptions } from '../workflow/candidate-eligibility';
import { assertSerialQuantities, quantityHundredths } from '../../common/quantity';
import { documentPage, insertNote } from '../document-records/document-records';
import { DossierDocuments } from '../document-dossier/dossier-documents';
import { dossierTemplate, snapshotDocumentDossier } from '../document-dossier/dossier-snapshot';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';
import type { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import { ActionContext, assertActionContext } from '../workflow/action-context';

const GIR_SERIAL_LINES = 'FROM goods_issue_request_lines l JOIN products p ON p.id = l.product_id WHERE l.goods_issue_request_id = $1';
const editable = ['DRAFT', 'REJECTED'];

/**
 * Thu hồi/Hủy availability, shared by the list and the detail (DOC-LIST-ACT-01, COMMON-ACTION-AVAIL-001); `recall` and
 * `cancel` re-check on write. `owner`: creator with GIR.CREATE in scope. Recall of an APPROVED request is blocked
 * (`recallBlockedReason`, shown disabled on the detail, hidden on the list) once a goods issue exists or issuing started.
 */
export function girLeaveFlags(status: string, executionStatus: string, owner: boolean, hasLiveIssues: boolean) {
  const blocked = status === 'APPROVED' && executionStatus !== 'COMPLETED'
    && (executionStatus !== 'NOT_STARTED' || hasLiveIssues);
  return {
    canCancel: owner && editable.includes(status),
    canRecall: owner && !blocked && (status === 'WAITING_FOR_APPROVE' || (status === 'APPROVED' && executionStatus === 'NOT_STARTED')),
    recallBlockedReason: owner && blocked ? 'GIR_HAS_GOODS_ISSUES' as const : null,
  };
}
export type GirListOptions = { assignedToMe?: string; status?: string; category?: string; execution?: string; eligibleFor?: string;
  q?: string; page?: number; size?: number; sort?: string; dir?: string };
const girListSort = new Map([
  ['documentNumber', 'g.document_number'], ['approvalStatus', 'g.approval_status'], ['warehouseGroupName', 'w.name'],
  ['category', 'g.category'], ['executionStatus', 'g.execution_status'], ['createdAt', 'g.created_at'],
  ['assignedApproverName', 'a.full_name'],
]);
const stepOf = (status: string) => status === 'WAITING_FOR_APPROVE' ? 'APPROVAL' : editable.includes(status) ? 'CREATE' : 'CLOSED';

/**
 * Every GIR is issued from the PR that bought the goods for this HĐ (A: sales goods, C: materials; "mua HĐ nào xuất HĐ đó").
 * A line names one PR line (or, when retained on edit, its GIR line id); product, HĐ line and category come from the PR.
 * Issuing stock of another HĐ (former B/D, AVAILABLE_STOCK) is out of MVP and removed in OA6.3b (D01, D09-N).
 */
export interface GirLineInput { id?: number; purchaseRequisitionLineId?: number; productId?: number; quantity: number }
interface ResolvedLine { purchaseRequisitionLineId: number; salesContractLineId: number | null; productId: number; quantity: number }
interface WarehouseProgress {
  warehouseId: number;
  warehouseCode: string;
  receivedQuantity: number;
  committedQuantity: number;
  issuedQuantity: number;
}
interface GirHeader extends wf.DocHeader {
  category: LineCategory;
  purpose: string | null;
  sales_contract_id: number;
  warehouse_group_id: number;
  approval_round: number;
  execution_status: string;
}

/**
 * GIR (03 §3, §10, ADR-0010). Quota per HĐ line id; GIR never reserves inventory.
 * Lock order: HĐ lines → GIR row → (GI) → inventories → serials.
 */
@Injectable()
export class GirService {
  constructor(private readonly ds: DataSource, private readonly dossiers: DossierDocuments) {}

  create(user: CurrentUser, input: { salesContractId: number; lines: GirLineInput[]; purpose?: string;
    draftApproverId?: number | null; submitApproverId?: number; dossier?: NewDossierUpdate }) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const group = await this.projectGroup(m, true);
      this.assertCreate(await issueRequestScope(m, scope), user.id, group.id);
      await SalesContractFacade.lockReadable(m, scope, [input.salesContractId]);
      const { lines, category } = await this.resolveLines(m, scope, input.salesContractId, input.lines);
      const purpose = await this.resolvePurpose(m, category, input.purpose, lines);
      const number = await wf.nextDocumentNumber(m, 'GIR');
      const [gir] = await m.query(
        `INSERT INTO goods_issue_requests (document_number, category, sales_contract_id, warehouse_group_id, purpose, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [number, category, input.salesContractId, group.id, purpose, user.id],
      );
      // A DRAFT holds no quota (CT2): it is checked at submit and at approval.
      await this.insertLines(m, gir.id, lines);
      await assertSerialQuantities(m, GIR_SERIAL_LINES, [gir.id]);
      await this.saveApprover(m, await this.peek(m, gir.id), input.draftApproverId);
      const template = await dossierTemplate(m, 'GIR');
      if (input.dossier && input.dossier.revision !== template.revision) {
        throw new BusinessError('PR_DOSSIER_TEMPLATE_CHANGED', 'The dossier template has changed', HttpStatus.CONFLICT);
      }
      await snapshotDocumentDossier(m, 'GIR', gir.id, user.id, template.rows);
      if (input.dossier) {
        await this.assertDossierAccess(m, await issueRequestScope(m, scope), gir.id);
        await this.writeDossier(m, gir.id, user.id, input.dossier, true);
      }
      await wf.record(m, 'GIR', gir.id, 'CREATE', user.id, undefined, { nextStatus: 'DRAFT', round: 0 });
      if (input.submitApproverId !== undefined) await this.submitLocked(m, await this.lockForDecision(m, gir.id), user, input.submitApproverId);
      return { id: gir.id as number, documentNumber: number };
    });
  }

  /** Replace lines of a DRAFT/REJECTED GIR (submitted GIRs are never edited directly, 03 §3). */
  /** The category follows the PR lines; purpose may change while DRAFT/REJECTED. */
  update(user: CurrentUser, id: number, version: number, lines: GirLineInput[], purpose?: string,
    draftApproverId?: number | null, submitApproverId?: number, dossier?: DossierUpdate) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      await assertCanAct(m, await issueRequestScope(m, scope), 'GIR.VIEW', 'GIR.CREATE', GIR_SCOPE, id);
      const head = await this.peek(m, id);
      wf.assertCreator(head, user);
      wf.assertVersion(head, version);
      const previous: (ResolvedLine & { id: number })[] = await m.query(
        `SELECT id, product_id AS "productId", sales_contract_line_id AS "salesContractLineId",
                purchase_requisition_line_id AS "purchaseRequisitionLineId", quantity
           FROM goods_issue_request_lines WHERE goods_issue_request_id = $1`, [id],
      );
      const byId = new Map(previous.map(line => [line.id, line]));
      const inputs = lines.map(line => {
        if (line.id === undefined) return line;
        const saved = byId.get(line.id);
        if (!saved || line.purchaseRequisitionLineId !== undefined || line.productId !== undefined) {
          throw new BusinessError('GIR_LINE_SOURCE_INVALID', 'Supply only line ID and quantity to retain an existing GIR line');
        }
        return { id: line.id, quantity: line.quantity, purchaseRequisitionLineId: saved.purchaseRequisitionLineId, productId: saved.productId };
      });
      const resolved = await this.resolveLines(m, scope, head.sales_contract_id, inputs, byId);
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      const previousBySource = new Map(previous.map(line => [`${line.purchaseRequisitionLineId}:${line.productId}`, line.id]));
      const retainedIds: number[] = [];
      const added: ResolvedLine[] = [];
      for (const line of resolved.lines) {
        const savedId = previousBySource.get(`${line.purchaseRequisitionLineId}:${line.productId}`);
        if (savedId === undefined) added.push(line);
        else {
          retainedIds.push(savedId);
          await m.query('UPDATE goods_issue_request_lines SET quantity = $2 WHERE id = $1', [savedId, line.quantity]);
        }
      }
      await wf.deleteOmittedLines(m, 'goods_issue_request_lines', 'goods_issue_request_id', id, retainedIds);
      await this.insertLines(m, id, added);
      await assertSerialQuantities(m, GIR_SERIAL_LINES, [id]);
      const newPurpose = await this.resolvePurpose(m, resolved.category, purpose ?? doc.purpose ?? undefined, resolved.lines);
      await m.query(`UPDATE goods_issue_requests SET category = $2, purpose = $3, version = version + 1, updated_at = now() WHERE id = $1`, [
        id, resolved.category, newPurpose,
      ]);
      if (doc.approval_status === 'REJECTED') {
        const sources = await ProcurementFacade.lockLinesForIssue(m, resolved.lines.map(line => line.purchaseRequisitionLineId));
        await this.checkBeforeApproval(m, { ...doc, prLines: sources }, 'approve');
      }
      await this.saveApprover(m, doc, draftApproverId);
      if (dossier) {
        await this.assertDossierAccess(m, await issueRequestScope(m, scope), id);
        await this.writeDossier(m, id, user.id, dossier);
      }
      await wf.record(m, 'GIR', id, 'EDIT', user.id, undefined, { round: doc.approval_round, nextStatus: doc.approval_status });
      if (submitApproverId !== undefined) await this.submitLocked(m, await this.lockForDecision(m, id), user, submitApproverId);
    });
  }

  submit(user: CurrentUser, id: number, context: ActionContext & { approverId: number }) {
    return this.ds.transaction(async (m) => {
      await this.assertAction(m, user, id, 'GIR.CREATE');
      const doc = await this.lockForDecision(m, id);
      assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
      await this.submitLocked(m, doc, user, context.approverId);
    });
  }

  private async submitLocked(m: EntityManager, doc: GirHeader & { prLines: Map<number, PrLineForIssue> }, user: CurrentUser, approverId: number) {
    wf.assertCreator(doc, user);
    wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
    if (!(await this.candidates(m, doc, approverId)).length) {
      throw new BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible approver for the warehouse group');
    }
    await this.checkBeforeApproval(m, doc, 'submit');
    const round = doc.approval_round + 1;
    await m.query(`INSERT INTO gir_workflow_nodes (gir_id, round, step, assignee_id) VALUES ($1, $2, 'APPROVAL', $3)`, [doc.id, round, approverId]);
    await wf.setStatus(m, 'GIR', doc, 'WAITING_FOR_APPROVE',
      ', assigned_approver_id = $3, draft_approver_id = $3, approval_round = $4', [approverId, round]);
    await wf.record(m, 'GIR', doc.id, round === 1 ? 'SUBMIT' : 'RESUBMIT', user.id, undefined, {
      round, previousStatus: doc.approval_status, nextStatus: 'WAITING_FOR_APPROVE',
    });
    await this.notify(m, doc.id, approverId, 'REQUEST_APPROVAL', round, undefined, true);
  }

  /** Re-checks PR-line and HĐ-line quota, then approves. */
  approve(user: CurrentUser, id: number, context: ActionContext) {
    return this.ds.transaction(async (m) => {
      await this.assertAction(m, user, id, 'GIR.APPROVE');
      const doc = await this.lockForDecision(m, id);
      assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
      await this.assertDecision(m, doc, user);
      await this.checkBeforeApproval(m, doc, 'approve');
      await this.decide(m, doc, user.id, 'APPROVED');
    });
  }

  reject(user: CurrentUser, id: number, context: ActionContext & { reason: string }) {
    return this.ds.transaction(async (m) => {
      await this.assertAction(m, user, id, 'GIR.APPROVE');
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
      await this.assertDecision(m, doc, user);
      await this.decide(m, doc, user.id, 'REJECTED', this.reason(context.reason));
    });
  }

  /** Back to DRAFT: pending any time; APPROVED only while every GI is CANCELED (03 §10.4). */
  recall(user: CurrentUser, id: number, context: ActionContext & { reason: string }) {
    return this.ds.transaction(async (m) => {
      await this.assertAction(m, user, id, 'GIR.CREATE');
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
      const reason = this.reason(context.reason);
      if (doc.approval_status === 'APPROVED') {
        const [open] = await m.query(`SELECT 1 FROM goods_issues WHERE goods_issue_request_id = $1 AND approval_status <> 'CANCELED'`, [id]);
        if (open || doc.execution_status !== 'NOT_STARTED') {
          throw new BusinessError('GIR_HAS_GOODS_ISSUES', 'Cancel all goods issues of this request before recalling it', HttpStatus.CONFLICT);
        }
      }
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['WAITING_FOR_APPROVE', 'APPROVED']);
      const [[node]] = await m.query(`UPDATE gir_workflow_nodes SET invalidated_at = now()
        WHERE gir_id = $1 AND round = $2 AND step = 'APPROVAL' RETURNING assignee_id`, [id, doc.approval_round]);
      await this.resolveTask(m, id, doc.approval_round);
      if (node) await this.notify(m, id, node.assignee_id, 'RECALL', doc.approval_round, reason);
      await wf.setStatus(m, 'GIR', doc, 'DRAFT', ', assigned_approver_id = NULL');
      await wf.record(m, 'GIR', id, 'RECALL', user.id, reason, {
        round: doc.approval_round, previousStatus: doc.approval_status, nextStatus: 'DRAFT',
      });
    });
  }

  cancel(user: CurrentUser, id: number, context: ActionContext & { reason: string }) {
    return this.ds.transaction(async (m) => {
      await this.assertAction(m, user, id, 'GIR.CREATE');
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, editable);
      const reason = this.reason(context.reason);
      await wf.setStatus(m, 'GIR', doc, 'CANCELED');
      await wf.record(m, 'GIR', id, 'CANCEL', user.id, reason, { round: doc.approval_round,
        previousStatus: doc.approval_status, nextStatus: 'CANCELED' });
    });
  }

  /**
   * "Xác nhận hoàn thành xuất" (03 §10.3): no GI may be DRAFT/WAITING/REJECTED; shortfall needs a reason; the
   * unissued part leaves the HĐ quota (quota counts issued quantity for COMPLETED GIRs). GI creation locks the
   * same GIR row, so no new GI can appear concurrently.
   */
  complete(user: CurrentUser, id: number, context: ActionContext & { reason?: string }) {
    return this.ds.transaction(async (m) => {
      await this.assertAction(m, user, id, 'GIR.COMPLETE');
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
      const reason = context.reason;
      if (!(await eligibleGroupOptions(m, 'GIR_APPROVE', '', user.id, doc.warehouse_group_id)).length) throw new ForbiddenException();
      wf.assertStatus(doc, ['APPROVED']);
      if (doc.execution_status === 'COMPLETED') throw new BusinessError('GIR_COMPLETED', 'This request is already completed', HttpStatus.CONFLICT);
      const [open] = await m.query(
        `SELECT document_number FROM goods_issues WHERE goods_issue_request_id = $1 AND approval_status IN ('DRAFT', 'WAITING_FOR_APPROVE', 'REJECTED') LIMIT 1`,
        [id],
      );
      if (open) throw new BusinessError('GIR_HAS_OPEN_GOODS_ISSUES', `Approve or cancel ${open.document_number} first`, HttpStatus.CONFLICT);
      const [{ short }] = await m.query(
        `SELECT bool_or(l.quantity > COALESCE(i.issued, 0)) AS short FROM goods_issue_request_lines l
           LEFT JOIN (SELECT gl.goods_issue_request_line_id, SUM(gl.quantity) AS issued FROM goods_issue_lines gl
                        JOIN goods_issues g ON g.id = gl.goods_issue_id AND g.approval_status = 'APPROVED'
                       GROUP BY gl.goods_issue_request_line_id) i ON i.goods_issue_request_line_id = l.id
          WHERE l.goods_issue_request_id = $1`,
        [id],
      );
      if (short && !reason?.trim()) throw new BusinessError('REASON_REQUIRED', 'Issued quantity is below the request; a reason is required');
      await m.query(
        `UPDATE goods_issue_requests SET execution_status = 'COMPLETED', completion_reason = $2, completed_by = $3, completed_at = now(),
           version = version + 1, updated_at = now() WHERE id = $1`,
        [id, reason?.trim() || null, user.id],
      );
      await wf.record(m, 'GIR', id, 'COMPLETE', user.id, reason?.trim() || undefined);
      await this.notify(m, id, doc.created_by, short ? 'COMPLETE_SHORT' : 'COMPLETE_FULL', doc.approval_round, reason);
    });
  }

  approvers(user: CurrentUser, id: number, query: CandidatePage & { candidateId?: number }) {
    return readSnapshot(this.ds, async m => {
      const doc = await this.peek(m, id);
      wf.assertCreator(doc, user);
      await assertCanAct(m, await issueRequestScope(m, await loadDataScope(m, user.id)), 'GIR.VIEW', 'GIR.CREATE', GIR_SCOPE, id);
      return this.approverPage(m, doc, query);
    });
  }

  /**
   * COM2.3 (COMMON-LIST-001): search, filters, sort and paging on the server, scope applied before COUNT. `eligibleIds` is
   * the GI source set of `GiService.sources` (one eligibility expression for the filter and the row flag); `null` when the
   * user cannot create a GI. The contract number is shown and searched only where the contract is readable.
   */
  list(user: CurrentUser, query: GirListOptions, eligibleIds: number[] | null) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const scoped = await issueRequestScope(m, scope);
      const view = scopeFilter(scoped, 'GIR.VIEW', GIR_SCOPE.cols, 8);
      if (!view) return { items: [], total: 0 };
      const contract = SalesContractFacade.readFilter(scope, 8 + view.params.length);
      const contractNumber = `CASE WHEN ${contract?.sql ?? 'false'} THEN s.document_number END`;
      const joins = `FROM goods_issue_requests g
           JOIN warehouse_groups w ON w.id = g.warehouse_group_id
           LEFT JOIN sales_contracts s ON s.id = g.sales_contract_id
           JOIN users c ON c.id = g.created_by
           LEFT JOIN users a ON a.id = g.assigned_approver_id`;
      const where = `WHERE ${view.sql}
            AND (NOT $1 OR (g.approval_status = 'WAITING_FOR_APPROVE' AND g.assigned_approver_id = $2))
            AND ($3::text IS NULL OR g.approval_status = $3)
            AND ($4::text IS NULL OR g.category = $4)
            AND ($5::text IS NULL OR g.execution_status = $5)
            AND ($6::text IS NULL OR strpos(lower(g.document_number), $6) > 0 OR strpos(lower(${contractNumber}), $6) > 0)
            AND ($7::int[] IS NULL OR g.id = ANY($7))`;
      const eligibleOnly = query.eligibleFor === 'GI' ? eligibleIds ?? [] : null;
      const params = [query.assignedToMe === 'true', user.id, query.status ?? null, query.category ?? null, query.execution ?? null,
        query.q?.trim().toLowerCase() || null, eligibleOnly, ...view.params, ...(contract?.params ?? [])];
      const [count] = await m.query(`SELECT COUNT(*)::int AS total ${joins} ${where}`, params);
      const size = query.size ?? 25;
      const sort = query.sort && girListSort.get(query.sort);
      const order = sort ? `${sort} ${query.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, g.id DESC` : 'g.id DESC';
      const rows: { createdBy: number; approvalStatus: string; executionStatus: string; hasLiveIssues: boolean; id: number }[] = await m.query(
        `SELECT g.id, g.document_number AS "documentNumber", g.category, g.approval_status AS "approvalStatus",
                g.execution_status AS "executionStatus", ${contractNumber} AS "salesContractNumber",
                g.version, g.approval_round AS "approvalRound", g.created_by AS "createdBy",
                EXISTS (SELECT 1 FROM goods_issues gi WHERE gi.goods_issue_request_id = g.id AND gi.approval_status <> 'CANCELED') AS "hasLiveIssues",
                progress.total AS "lineCount", progress.fulfilled AS "fulfilledLineCount",
                w.code AS "warehouseGroupCode", w.name AS "warehouseGroupName", c.full_name AS "createdByName", a.full_name AS "assignedApproverName", g.created_at AS "createdAt"
           ${joins}
           CROSS JOIN LATERAL (
             SELECT count(*)::int AS total, count(*) FILTER (WHERE l.quantity <= COALESCE((
                SELECT SUM(gl.quantity) FROM goods_issue_lines gl JOIN goods_issues gi ON gi.id = gl.goods_issue_id
                 WHERE gl.goods_issue_request_line_id = l.id AND gi.approval_status = 'APPROVED'
             ), 0))::int AS fulfilled
             FROM goods_issue_request_lines l WHERE l.goods_issue_request_id = g.id
           ) progress
           ${where}
          ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, size, ((query.page ?? 1) - 1) * size],
      );
      const eligible = new Set(eligibleIds ?? []);
      const items = rows.map(({ createdBy, hasLiveIssues, ...row }) => {
        const owner = createdBy === user.id && matchesDraft(scoped, 'GIR.CREATE', { creatorId: createdBy });
        const { canCancel, canRecall } = girLeaveFlags(row.approvalStatus, row.executionStatus, owner, hasLiveIssues);
        return { ...row, step: stepOf(row.approvalStatus), canCreateGi: eligible.has(row.id), canCancel, canRecall };
      });
      return { items, total: count.total };
    });
  }

  get(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const [gir] = await m.query(
        `SELECT g.id, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus",
                g.execution_status AS "executionStatus", g.version, g.warehouse_group_id AS "warehouseGroupId",
                g.category, g.sales_contract_id AS "salesContractId", s.document_number AS "salesContractNumber", customer.name AS "customerName", sales.full_name AS "responsibleSalesName", pm.full_name AS "responsiblePmName", w.code AS "warehouseGroupCode", w.name AS "warehouseGroupName",
                g.purpose, g.approval_round AS "approvalRound", g.draft_approver_id AS "draftApproverId", proposed.full_name AS "draftApproverName",
                g.created_by AS "createdBy", c.full_name AS "createdByName", g.assigned_approver_id AS "assignedApproverId",
                a.full_name AS "assignedApproverName", g.completion_reason AS "completionReason",
                g.created_at AS "createdAt"
           FROM goods_issue_requests g
           JOIN sales_contracts s ON s.id = g.sales_contract_id
           JOIN customers customer ON customer.id = s.customer_id
           LEFT JOIN users sales ON sales.id = s.responsible_sales_user_id
           LEFT JOIN users pm ON pm.id = s.responsible_pm_user_id
           JOIN warehouse_groups w ON w.id = g.warehouse_group_id
           JOIN users c ON c.id = g.created_by
           LEFT JOIN users a ON a.id = g.assigned_approver_id
           LEFT JOIN users proposed ON proposed.id = g.draft_approver_id
          WHERE g.id = $1`,
        [id],
      );
      if (!gir) throw new NotFoundException();
      const scope = await loadDataScope(m, user.id);
      const scoped = await issueRequestScope(m, scope);
      await assertCanRead(m, scoped, 'GIR.VIEW', GIR_SCOPE, id);
      const lines = await m.query(
        `SELECT l.id, l.purchase_requisition_line_id AS "purchaseRequisitionLineId", pr.id AS "purchaseRequisitionId", pr.document_number AS "prNumber",
                l.sales_contract_line_id AS "salesContractLineId", scl.item_code AS "contractItemCode", scl.item_name AS "contractItem", scl.quantity AS "contractQuantity",
                l.product_id AS "productId", p.part_number AS "partNumber", p.name AS "productName", p.is_serial_tracked AS "isSerialTracked",
                u.code AS uom, l.quantity,
                COALESCE((SELECT SUM(gl.quantity) FROM goods_issue_lines gl JOIN goods_issues gi ON gi.id = gl.goods_issue_id
                           WHERE gl.goods_issue_request_line_id = l.id AND gi.approval_status = 'APPROVED'), 0) AS "issuedQuantity",
                COALESCE((SELECT SUM(gl.quantity) FROM goods_issue_lines gl JOIN goods_issues gi ON gi.id = gl.goods_issue_id
                           WHERE gl.goods_issue_request_line_id = l.id AND gi.approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED')), 0) AS "committedQuantity"
           FROM goods_issue_request_lines l
           LEFT JOIN sales_contract_lines scl ON scl.id = l.sales_contract_line_id
           JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
           JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
           JOIN products p ON p.id = l.product_id
           JOIN units_of_measure u ON u.id = p.unit_of_measure_id
          WHERE l.goods_issue_request_id = $1 ORDER BY l.id`,
        [id],
      );
      const targetVisible = await SalesContractFacade.canRead(m, scope, gir.salesContractId);
      if (!targetVisible) {
        gir.salesContractId = null;
        gir.salesContractNumber = null;
        gir.customerName = null;
        gir.responsibleSalesName = null;
        gir.responsiblePmName = null;
      }
      const readable = await ProcurementFacade.readableLines(m, scope, lines.flatMap((line: { purchaseRequisitionLineId?: number | null }) => line.purchaseRequisitionLineId ? [line.purchaseRequisitionLineId] : []));
      const sources = new Map<number, number | null>(lines.map((line: { id: number; purchaseRequisitionLineId: number | null }) =>
        [line.id, line.purchaseRequisitionLineId]));
      let hiddenPr = false;
      for (const line of lines) {
        if (!targetVisible) {
          line.salesContractLineId = null;
          line.contractItemCode = null;
          line.contractItem = null;
          line.contractQuantity = null;
        }
        if (line.purchaseRequisitionLineId && !readable.has(line.purchaseRequisitionLineId)) {
          hiddenPr = true;
          line.purchaseRequisitionLineId = null;
          line.purchaseRequisitionId = null;
          line.prNumber = null;
        }
      }
      if (hiddenPr && gir.category === 'MATERIAL') gir.purpose = null;
      // First approved GR and received quantity of the PR line, for reference only (03 §3a; never a condition).
      const prLineIds = [...new Set([...sources.values()].filter((source): source is number => source !== null))];
      const receipts = await InboundFacade.receiptsByActualProduct(m, prLineIds);
      const warehouseIssues: (Omit<WarehouseProgress, 'receivedQuantity'> & { lineId: number })[] = await m.query(`
        SELECT l.goods_issue_request_line_id AS "lineId", w.id AS "warehouseId", w.code AS "warehouseCode",
               SUM(l.quantity)::float8 AS "committedQuantity",
               COALESCE(SUM(l.quantity) FILTER (WHERE g.approval_status = 'APPROVED'), 0)::float8 AS "issuedQuantity"
          FROM goods_issue_lines l JOIN goods_issues g ON g.id = l.goods_issue_id
          JOIN warehouses w ON w.id = g.warehouse_id
         WHERE g.goods_issue_request_id = $1 AND g.approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED')
         GROUP BY l.goods_issue_request_line_id, w.id ORDER BY w.code`, [id]);
      const byLine = new Map<number, Map<number, WarehouseProgress>>();
      for (const { lineId, ...issue } of warehouseIssues) {
        const progress = byLine.get(lineId) ?? new Map<number, WarehouseProgress>();
        progress.set(issue.warehouseId, { ...issue, receivedQuantity: 0 });
        byLine.set(lineId, progress);
      }
      for (const l of lines as { id: number; purchaseRequisitionLineId: number | null; productId: number; firstGoodsReceipt?: unknown;
        receivedQuantity?: number | null; warehouseProgress?: WarehouseProgress[] }[]) {
        const source = sources.get(l.id);
        const receipt = receipts.get(`${source}:${l.productId}`);
        l.firstGoodsReceipt = receipt ? {
          goodsReceiptId: receipt.first.goodsReceiptId, documentNumber: receipt.first.documentNumber,
          approvalStatus: 'APPROVED', warehouseCode: receipt.first.warehouseCode,
        } : null;
        l.receivedQuantity = source != null ? receipt?.quantity ?? 0 : null;
        const progress = byLine.get(l.id) ?? new Map<number, WarehouseProgress>();
        for (const warehouseReceipt of receipt?.warehouses ?? []) {
          const issue = progress.get(warehouseReceipt.warehouseId);
          progress.set(warehouseReceipt.warehouseId, { committedQuantity: 0, issuedQuantity: 0, ...issue, ...warehouseReceipt });
        }
        l.warehouseProgress = [...progress.values()].sort((a, b) => a.warehouseCode.localeCompare(b.warehouseCode));
      }
      const issueScope = scopeFilter(scope, 'GI.VIEW', GI_SCOPE.cols, 2);
      const issues = await m.query(`SELECT g.id, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus",
        CASE WHEN ${issueScope?.sql ?? 'FALSE'} THEN json_build_object(
          'warehouseCode', w.code, 'warehouseName', w.name, 'createdAt', g.created_at,
          'lineCount', (SELECT COUNT(*) FROM goods_issue_lines l WHERE l.goods_issue_id = g.id)
        ) END AS details
        FROM goods_issues g JOIN warehouses w ON w.id = g.warehouse_id
        WHERE g.goods_issue_request_id = $1 ORDER BY g.id`, [id, ...issueScope?.params ?? []]);
      const warehouses: { id: number; code: string; name: string }[] = await m.query(
        'SELECT id, code, name FROM warehouses WHERE warehouse_group_id = $1 AND is_active AND id = ANY($2::int[]) ORDER BY code',
        [gir.warehouseGroupId, scope.warehouseIds]);
      const issueWarehouses = warehouses.filter(({ id: warehouseId }) => canAccessDraft(scope, 'GI.VIEW', 'GI.CREATE', { creatorId: user.id, warehouseId }));
      const canCreateGi = issueWarehouses.length > 0;
      gir.issueWarehouses = issueWarehouses;
      const isOwner = gir.createdBy === user.id && matchesDraft(scoped, 'GIR.CREATE', { creatorId: gir.createdBy });
      const canEdit = isOwner && ['DRAFT', 'REJECTED'].includes(gir.approvalStatus);
      const canApprove = gir.approvalStatus === 'WAITING_FOR_APPROVE' && gir.assignedApproverId === user.id
        && (await this.candidates(m, { created_by: gir.createdBy, warehouse_group_id: gir.warehouseGroupId }, user.id)).length > 0;
      const canReassign = gir.approvalStatus === 'WAITING_FOR_APPROVE' && await inScope(m, scoped, 'GIR.REASSIGN', GIR_SCOPE, id);
      const canComplete = gir.approvalStatus === 'APPROVED' && gir.executionStatus !== 'COMPLETED'
        && await inScope(m, scoped, 'GIR.COMPLETE', GIR_SCOPE, id)
        && (await eligibleGroupOptions(m, 'GIR_APPROVE', '', user.id, gir.warehouseGroupId)).length > 0;
      const notes = await documentPage(m, 'GIR', id, 'notes');
      const approverId = gir.assignedApproverId ?? gir.draftApproverId;
      const creatorRole = (await grantRole(m, gir.createdBy, 'GIR.CREATE'))?.role;
      const approverRole = approverId ? (await grantRole(m, approverId, 'GIR.APPROVE'))?.role : undefined;
      const leave = girLeaveFlags(gir.approvalStatus, gir.executionStatus, isOwner,
        issues.some((issue: { approvalStatus: string }) => issue.approvalStatus !== 'CANCELED'));
      // Xác nhận hoàn thành waits for every open goods issue (complete() re-checks); shown disabled with this reason.
      const completeBlockedReason = canComplete && issues.some((issue: { approvalStatus: string }) =>
        ['DRAFT', 'WAITING_FOR_APPROVE', 'REJECTED'].includes(issue.approvalStatus)) ? 'GIR_HAS_OPEN_GOODS_ISSUES' : null;
      return { ...gir, creatorRole, approverRole, canCreateGi, canEdit, isOwner, canApprove, canReassign, canComplete, completeBlockedReason, ...leave, lines,
        goodsIssues: issues.map(({ details, ...reference }: { details: Record<string, unknown> | null }) => ({ ...reference, ...details })), notes: notes.items,
        notesCursor: notes.nextCursor, history: await wf.history(m, 'GIR', id) };
    });
  }

  /**
   * Remaining quota per HĐ line of a contract (UI: contract qty, held by other GIRs, remaining). Only GIRs that hold the
   * quota count (CT2: WAITING/REJECTED/APPROVED, COMPLETED → issued); DRAFTs and material lines never do.
   */
  quota(user: CurrentUser, salesContractId: number, excludeGirId?: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await SalesContractFacade.assertReadable(m, scope, salesContractId);
      await this.assertQuotaExclusion(m, scope, salesContractId, excludeGirId);
      return m.query(
        `SELECT scl.id AS "salesContractLineId", scl.quantity AS "contractQuantity",
                COALESCE(SUM(${USED_EXPR}) FILTER (WHERE g.id <> COALESCE($2, -1)), 0) AS "usedQuantity"
           FROM sales_contract_lines scl
           LEFT JOIN goods_issue_request_lines l ON l.sales_contract_line_id = scl.id
           LEFT JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id AND g.category = 'SALES_GOODS'
                                            AND g.approval_status IN (${HOLDING})
          WHERE scl.sales_contract_id = $1
          GROUP BY scl.id, scl.quantity ORDER BY scl.id`,
        [salesContractId, excludeGirId ?? null],
      );
    });
  }

  /**
   * A/C picker (02 §B.1): lines of the HĐ's `PO done` PRs with PR-line quota left (requested by other GIRs that hold it)
   * and the received quantity for reference only. `excludeGirId` keeps an edited GIR's own lines out of "used".
   */
  prLineOptions(user: CurrentUser, salesContractId: number, excludeGirId?: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await SalesContractFacade.assertReadable(m, scope, salesContractId);
      await this.assertQuotaExclusion(m, scope, salesContractId, excludeGirId);
      const lines = await issuableLines(m, scope, [salesContractId], excludeGirId ?? null);
      if (!lines.length) return [];
      const [contractInfo] = await m.query(`
        SELECT customer.name AS "customerName", sales.full_name AS "responsibleSalesName", pm.full_name AS "responsiblePmName"
        FROM sales_contracts s JOIN customers customer ON customer.id = s.customer_id
        LEFT JOIN users sales ON sales.id = s.responsible_sales_user_id
        LEFT JOIN users pm ON pm.id = s.responsible_pm_user_id
        WHERE s.id = $1`, [salesContractId]);
      const contract: { id: number; lineNumber: number; itemCode: string; itemName: string }[] = await m.query(`
        SELECT scl.id, ROW_NUMBER() OVER (ORDER BY scl.id)::int AS "lineNumber",
               scl.item_code AS "itemCode", scl.item_name AS "itemName"
          FROM sales_contract_lines scl WHERE scl.sales_contract_id = $1`, [salesContractId]);
      const contractLines = new Map(contract.map(row => [row.id, row]));
      const receipts = await InboundFacade.receiptsByActualProduct(m, lines.map(line => line.id));
      return lines.map(line => {
        const source = line.salesContractLineId == null ? undefined : contractLines.get(line.salesContractLineId);
        const receipt = receipts.get(line.id + ":" + line.productId);
        return { ...line, ...contractInfo, contractLineNumber: source?.lineNumber, contractItemCode: source?.itemCode, contractItem: source?.itemName,
          approvedReceiptQuantity: receipt?.quantity, receiptWarehouseCodes: receipt?.warehouses.map(warehouse => warehouse.warehouseCode) };
      }).filter(line => line.remainingQuantity > 0 || excludeGirId !== undefined);
    });
  }

  private async assertQuotaExclusion(m: EntityManager, scope: DataScope, contractId: number, excludeGirId?: number) {
    if (excludeGirId === undefined) return;
    if (!Number.isSafeInteger(excludeGirId) || excludeGirId <= 0 || excludeGirId > 2147483647) throw new NotFoundException();
    const [row] = await m.query(
      `SELECT 1 FROM goods_issue_requests WHERE id = $1 AND sales_contract_id = $2
        AND created_by = $3 AND approval_status IN ('DRAFT', 'REJECTED')`,
      [excludeGirId, contractId, scope.userId],
    );
    if (!row) throw new NotFoundException();
    await assertCanAct(m, await issueRequestScope(m, scope), 'GIR.VIEW', 'GIR.CREATE', GIR_SCOPE, excludeGirId);
  }

  // ---------- internals ----------

  /**
   * Turns input lines into stored lines and the GIR category, locking HĐ lines then PR lines (CT8).
   * Every PR line belongs to a PR of this HĐ, all PRs share one category (CM3); product and HĐ line are inherited
   * (material lines keep no HĐ line: no HĐ quota).
   */
  private async resolveLines(m: EntityManager, scope: DataScope, salesContractId: number, input: GirLineInput[], retained = new Map<number, ResolvedLine>())
    : Promise<{ lines: ResolvedLine[]; category: LineCategory }> {
    if (input.some((l) => !l.purchaseRequisitionLineId)) {
      throw new BusinessError('GIR_LINE_SOURCE_INVALID', 'Each line references exactly one PR line; product and HĐ line come from it');
    }
    const ids = [...new Set(input.map(line => line.purchaseRequisitionLineId!))];
    const newSources = [...new Set(input.filter(line => line.id === undefined || !retained.has(line.id)).map(line => line.purchaseRequisitionLineId!))];
    if ((await ProcurementFacade.readableLines(m, scope, newSources)).size !== newSources.length) throw new NotFoundException();
    const peek = new Map((await ProcurementFacade.peekLines(m, ids)).map((p) => [p.id, p]));
    const foreign = ids.filter((id) => peek.get(id)?.salesContractId !== salesContractId);
    if (foreign.length) throw new BusinessError('PR_LINE_NOT_IN_CONTRACT', `PR line(s) ${foreign.join(', ')} do not belong to a PR of this HĐ`);
    await SalesContractFacade.lockActiveLines(m, salesContractId, [...peek.values()].flatMap((p) => (p.salesContractLineId ? [p.salesContractLineId] : [])));
    await ProcurementFacade.lockReadableLines(m, scope, newSources);
    const pr = await ProcurementFacade.lockLinesForIssue(m, ids); // a PR line never changes PR, so the HĐ check above still holds
    const products = await ProcurementFacade.doneProductsForIssue(m, ids);
    const categories = new Set([...pr.values()].map((l) => l.category));
    if (categories.size > 1) throw new BusinessError('GIR_CATEGORY_MIXED', 'Sales goods and materials cannot be mixed in one request');
    const prCategory = [...categories][0]; // PR-based: the category always comes from the PRs
    const lines = input.map((line) => {
      const p = pr.get(line.purchaseRequisitionLineId!)!;
      const choices = products.get(p.id) ?? (!p.poDone && p.originalProductId !== null ? [p.originalProductId] : []);
      const saved = line.id === undefined ? undefined : retained.get(line.id);
      const productId = saved?.productId ?? line.productId ?? (choices.length === 1 ? choices[0] : undefined);
      if (productId === undefined || (!saved && !choices.includes(productId))) {
        throw new BusinessError('GIR_LINE_PRODUCT_INVALID', 'Choose a valid actual product for the PR line');
      }
      return { purchaseRequisitionLineId: p.id, salesContractLineId: prCategory === 'SALES_GOODS' ? p.salesContractLineId : null, productId, quantity: line.quantity };
    });
    if (new Set(lines.map(line => `${line.purchaseRequisitionLineId}:${line.productId}`)).size !== lines.length) {
      throw new BusinessError('DUPLICATE_SOURCE_LINE', 'A PR line and product may only appear once');
    }
    return { category: prCategory, lines };
  }

  /** Optional description; materials may inherit the source PR purpose. */
  private async resolvePurpose(m: EntityManager, category: LineCategory, purpose: string | undefined, lines: ResolvedLine[]) {
    const text = purpose?.trim() || null;
    if (text || category !== 'MATERIAL') return text;
    const inherited = await ProcurementFacade.purposesOf(m, lines.map((l) => l.purchaseRequisitionLineId));
    return inherited.length ? inherited.join('; ') : null;
  }


  /**
   * BA-C3-09: HĐ ids among `contractIds` with at least one PR line the user may request for issue (same rule as the picker,
   * `issuableLines`; one set of queries for the whole page, no N+1). ACTIVE and GIR.CREATE/VIEW, PR.VIEW are checked here;
   * the HĐ list already limits rows to readable HĐ. The picker and `create` re-check.
   */
  issuableContracts(user: CurrentUser, contractIds: number[]) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      if (!['GIR.CREATE', 'GIR.VIEW', 'PR.VIEW'].every(permission => hasPermission(scope, permission))) return [];
      const active: { id: number }[] = await m.query(
        `SELECT id FROM sales_contracts WHERE id = ANY($1::int[]) AND status = 'ACTIVE'`, [contractIds]);
      if (!active.length) return [];
      const lines = await issuableLines(m, scope, active.map(row => row.id), null);
      return [...new Set(lines.filter(line => line.remainingQuantity > 0).map(line => line.salesContractId))];
    });
  }

  private async peek(m: EntityManager, id: number): Promise<GirHeader> {
    const [doc] = await m.query(`SELECT * FROM goods_issue_requests WHERE id = $1`, [id]);
    if (!doc) throw new NotFoundException(`GIR ${id} not found`);
    return doc;
  }

  /** HĐ lines first (quota), then PR lines (PR quota), then the GIR row — the agreed lock order (CT8). */
  private async lockForDecision(m: EntityManager, id: number): Promise<GirHeader & { prLines: Map<number, PrLineForIssue> }> {
    const head = await this.peek(m, id);
    const lineIds: { sales_contract_line_id: number | null; purchase_requisition_line_id: number | null }[] = await m.query(
      `SELECT sales_contract_line_id, purchase_requisition_line_id FROM goods_issue_request_lines WHERE goods_issue_request_id = $1`,
      [id],
    );
    await SalesContractFacade.lockActiveLines(m, head.sales_contract_id, lineIds.flatMap((l) => (l.sales_contract_line_id ? [l.sales_contract_line_id] : [])));
    const prIds = lineIds.flatMap((l) => (l.purchase_requisition_line_id ? [l.purchase_requisition_line_id] : []));
    const prLines = await ProcurementFacade.lockLinesForIssue(m, prIds);
    const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
    wf.assertVersion(doc, head.version);
    return { ...doc, prLines };
  }

  /**
   * Checks at Submit and at approval (03 §3, §10.1): lines, PR-line quota, HĐ-line quota; `PO done` only at Submit
   * (not retroactive, C60). Stock is checked by the GI, never here (GIR reserves nothing).
   */
  private async checkBeforeApproval(m: EntityManager, doc: GirHeader & { prLines: Map<number, PrLineForIssue> }, phase: 'submit' | 'approve') {
    if (!doc.prLines.size) throw new BusinessError('GIR_EMPTY', 'The request has no lines');
    if (phase === 'submit' && [...doc.prLines.values()].some(line => !line.poDone)) {
      throw new BusinessError('PR_NOT_PO_DONE', 'A source PR is not fully ordered on approved POs (PO done)');
    }
    const ids = [...doc.prLines.keys()];
    if (phase === 'submit') {
      const products = await ProcurementFacade.doneProductsForIssue(m, ids);
      const lines: { prLineId: number; productId: number }[] = await m.query(`
        SELECT purchase_requisition_line_id AS "prLineId", product_id AS "productId"
        FROM goods_issue_request_lines WHERE goods_issue_request_id = $1`, [doc.id]);
      if (lines.some(line => !products.get(line.prLineId)?.includes(line.productId))) {
        throw new BusinessError('GIR_LINE_PRODUCT_INVALID', 'A requested product is no longer on a DONE PO for its PR line');
      }
    }
    const used = await prLineUsage(m, ids, null, doc.id);
    if (ids.some((id) => (used.get(id) ?? 0) > doc.prLines.get(id)!.quantity)) {
      throw new BusinessError('PR_LINE_QUOTA_EXCEEDED', 'Requested quantity exceeds the source PR line limit');
    }
    await this.checkQuota(m, doc.id);
    await assertSerialQuantities(m, GIR_SERIAL_LINES, [doc.id]);
  }

  private async insertLines(m: EntityManager, girId: number, lines: ResolvedLine[]) {
    for (const l of lines) {
      // The product is already referenced by its PR line.
      await ProductUsage.markUsed(m, l.productId, { stock: true, existingReference: true });
      await m.query(
        `INSERT INTO goods_issue_request_lines (goods_issue_request_id, purchase_requisition_line_id, sales_contract_line_id, product_id, quantity)
         VALUES ($1, $2, $3, $4, $5)`,
        [girId, l.purchaseRequisitionLineId, l.salesContractLineId, l.productId, l.quantity],
      );
    }
  }

  projectGroupForCreate(user: CurrentUser) {
    return readSnapshot(this.ds, async m => {
      const group = await this.projectGroup(m);
      this.assertCreate(await issueRequestScope(m, await loadDataScope(m, user.id)), user.id, group.id);
      return group;
    });
  }

  draftApprovers(user: CurrentUser, query: CandidatePage & { candidateId?: number }) {
    return readSnapshot(this.ds, async m => {
      const group = await this.projectGroup(m);
      this.assertCreate(await issueRequestScope(m, await loadDataScope(m, user.id)), user.id, group.id);
      return this.approverPage(m, { warehouse_group_id: group.id, created_by: user.id }, query);
    });
  }

  private async approverPage(m: EntityManager, doc: Pick<GirHeader, 'warehouse_group_id' | 'created_by'>,
    query: CandidatePage & { candidateId?: number }) {
    const candidates = await this.candidates(m, doc, query.candidateId, query.q);
    const size = query.pageSize ?? 25;
    const first = ((query.page ?? 1) - 1) * size;
    return { approvers: candidates.slice(first, first + size), approverTotal: candidates.length };
  }

  records(user: CurrentUser, id: number, kind: 'notes' | 'history', before?: number) {
    return readSnapshot(this.ds, async m => {
      await assertCanRead(m, await issueRequestScope(m, await loadDataScope(m, user.id)), 'GIR.VIEW', GIR_SCOPE, id);
      return documentPage(m, 'GIR', id, kind, before);
    });
  }

  notifications(user: CurrentUser) {
    return readSnapshot(this.ds, async m => {
      const scope = scopeFilter(await issueRequestScope(m, await loadDataScope(m, user.id)), 'GIR.VIEW', GIR_SCOPE.cols, 2);
      if (!scope) return [];
      return m.query(`SELECT n.id, g.id AS "girId", g.document_number AS "documentNumber", n.action, n.round, n.reason,
          n.created_at AS "createdAt", n.read_at AS "readAt", n.task_step AS "taskStep", n.resolved_at AS "resolvedAt"
        FROM gir_notifications n JOIN goods_issue_requests g ON g.id = n.gir_id
        WHERE n.recipient_id = $1 AND ${scope.sql} ORDER BY n.id DESC LIMIT 100`, [user.id, ...scope.params]);
    });
  }

  async readNotification(user: CurrentUser, id: number) {
    await this.ds.query('UPDATE gir_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2', [id, user.id]);
  }

  reassignmentCandidates(user: CurrentUser, id: number, context: ActionContext, query: CandidatePage & { candidateId?: number }) {
    return readSnapshot(this.ds, async m => {
      const scope = await issueRequestScope(m, await loadDataScope(m, user.id));
      await assertCanAct(m, scope, 'GIR.VIEW', 'GIR.REASSIGN', GIR_SCOPE, id);
      const doc = await this.peek(m, id);
      wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
      assertActionContext(doc, doc.approval_round, 'APPROVAL', context);
      const [current] = await m.query('SELECT id, full_name AS "fullName" FROM users WHERE id = $1', [doc.assigned_approver_id]);
      const needle = query.q?.trim().toLowerCase();
      const matches = (await this.candidates(m, doc, query.candidateId)).filter(person => person.id !== doc.assigned_approver_id
        && (!needle || `${person.employeeCode} ${person.fullName}`.toLowerCase().includes(needle)));
      const size = query.pageSize ?? 25;
      const first = ((query.page ?? 1) - 1) * size;
      return { current, candidates: matches.slice(first, first + size), total: matches.length };
    });
  }

  reassign(user: CurrentUser, id: number, context: ActionContext & { assigneeId: number; reason: string }) {
    return this.ds.transaction(async m => {
      await this.assertAction(m, user, id, 'GIR.REASSIGN');
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
      assertActionContext(doc, doc.approval_round, 'APPROVAL', context);
      const reason = context.reason.trim();
      if (!reason) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
      if (doc.assigned_approver_id === context.assigneeId || !(await this.candidates(m, doc, context.assigneeId)).length) {
        throw new BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose a different eligible approver');
      }
      wf.assertLineUpdated(await m.query(`UPDATE gir_workflow_nodes SET assignee_id = $3 WHERE gir_id = $1 AND round = $2
        AND step = 'APPROVAL' AND result IS NULL AND invalidated_at IS NULL`, [id, doc.approval_round, context.assigneeId]), id);
      await wf.setStatus(m, 'GIR', doc, doc.approval_status, ', assigned_approver_id = $3', [context.assigneeId]);
      await wf.record(m, 'GIR', id, 'REASSIGN', user.id, reason, { round: doc.approval_round,
        previousStatus: doc.approval_status, nextStatus: doc.approval_status,
        metadata: { step: 'APPROVAL', from: { id: doc.assigned_approver_id }, to: { id: context.assigneeId } },
      });
      await this.resolveTask(m, id, doc.approval_round);
      if (doc.assigned_approver_id) await this.notify(m, id, doc.assigned_approver_id, 'REASSIGNED_AWAY', doc.approval_round, reason);
      await this.notify(m, id, context.assigneeId, 'REQUEST_APPROVAL', doc.approval_round, reason, true);
    });
  }

  note(user: CurrentUser, id: number, body: string) {
    return this.ds.transaction(async m => {
      await assertCanRead(m, await issueRequestScope(m, await loadDataScope(m, user.id, true)), 'GIR.VIEW', GIR_SCOPE, id);
      if (!body.trim()) throw new BusinessError('NOTE_REQUIRED', 'A note is required');
      await insertNote(m, 'GIR', id, user.id, body.trim());
    });
  }

  dossier(user: CurrentUser, id: number | null) {
    return readSnapshot(this.ds, async m => {
      const scope = await issueRequestScope(m, await loadDataScope(m, user.id));
      if (id === null) {
        const group = await this.projectGroup(m);
        this.assertCreate(scope, user.id, group.id);
        return { ...await dossierTemplate(m, 'GIR'), canManage: matchesDraft(scope, 'GIR.DOSSIER_MANAGE', { creatorId: user.id, warehouseId: group.id }) };
      }
      await assertCanRead(m, scope, 'GIR.VIEW', GIR_SCOPE, id);
      const doc = await this.peek(m, id);
      return this.readDossier(m, id, doc.approval_status !== 'CANCELED' && await inScope(m, scope, 'GIR.DOSSIER_MANAGE', GIR_SCOPE, id));
    });
  }

  saveDossier(user: CurrentUser, id: number, body: DossierUpdate) {
    return this.ds.transaction(async m => {
      const scope = await issueRequestScope(m, await loadDataScope(m, user.id, true));
      await this.assertDossierAccess(m, scope, id);
      const doc = await wf.lockDocument(m, 'GIR', id);
      if (doc.approval_status === 'CANCELED') throw new BusinessError('PO_DOSSIER_CANCELED', 'Canceled documents cannot be changed', HttpStatus.CONFLICT);
      await this.writeDossier(m, id, user.id, body);
      return this.readDossier(m, id, true);
    });
  }

  async stageDossier(user: CurrentUser, id: number | null, typeId: number | null, session: string, file: IncomingDossierFile) {
    const dossier = await this.dossier(user, id);
    if (!dossier.canManage) throw new ForbiddenException('Missing permission: GIR.DOSSIER_MANAGE');
    if (typeId !== null && !dossier.rows.some(row => row.dossierTypeId === typeId)) throw new NotFoundException();
    return this.dossiers.stage(user.id, this.dossierContext(id, session), typeId, file);
  }

  downloadDossier(user: CurrentUser, id: number | null, fileId: number, session?: string) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const scope = await issueRequestScope(m, await loadDataScope(m, user.id));
      let canManage: boolean;
      if (id === null) {
        const group = await this.projectGroup(m);
        this.assertCreate(scope, user.id, group.id);
        canManage = matchesDraft(scope, 'GIR.DOSSIER_MANAGE', { creatorId: user.id, warehouseId: group.id });
        if (!canManage) throw new ForbiddenException('Missing permission: GIR.DOSSIER_MANAGE');
      } else {
        await assertCanRead(m, scope, 'GIR.VIEW', GIR_SCOPE, id);
        const doc = await this.peek(m, id);
        canManage = doc.approval_status !== 'CANCELED' && await inScope(m, scope, 'GIR.DOSSIER_MANAGE', GIR_SCOPE, id);
      }
      return this.dossiers.download(m, 'GIR', id, fileId, session && canManage
        ? { actor: user.id, context: this.dossierContext(id, session) } : undefined);
    });
  }

  private assertDossierAccess(m: EntityManager, scope: DataScope, id: number) {
    return assertCanAct(m, scope, 'GIR.VIEW', 'GIR.DOSSIER_MANAGE', GIR_SCOPE, id);
  }

  private dossierContext(id: number | null, session?: string) { return `GIR:${id ?? 'new'}:${session?.toLowerCase() ?? ''}`; }

  private async readDossier(m: EntityManager, id: number, canManage: boolean) {
    return { rows: await this.dossiers.list(m, 'GIR', id), supplements: await this.dossiers.supplements(m, 'GIR', id), canManage };
  }

  private async writeDossier(m: EntityManager, id: number, actor: number, body: DossierUpdate, creating = false) {
    const context = this.dossierContext(creating ? null : id, body.sessionKey);
    await this.dossiers.save(m, 'GIR', id, actor, context, body.rows, creating);
    if (body.added?.length || body.removed?.length) {
      await this.dossiers.saveSupplements(m, 'GIR', id, actor, context, body.added ?? [], body.removed ?? []);
    }
  }

  private async saveApprover(m: EntityManager, doc: GirHeader, approverId?: number | null) {
    if (approverId === undefined) return;
    if (approverId !== null && !(await this.candidates(m, doc, approverId)).length) {
      throw new BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible approver for the warehouse group');
    }
    await m.query('UPDATE goods_issue_requests SET draft_approver_id = $2 WHERE id = $1', [doc.id, approverId]);
  }

  private async decide(m: EntityManager, doc: GirHeader, userId: number, next: 'APPROVED' | 'REJECTED', reason?: string) {
    const role = (await grantRole(m, userId, 'GIR.APPROVE'))?.role;
    wf.assertLineUpdated(await m.query(`UPDATE gir_workflow_nodes SET result = $3, actor_id = $4, acted_at = now()
      WHERE gir_id = $1 AND round = $2 AND step = 'APPROVAL' AND result IS NULL AND invalidated_at IS NULL`,
    [doc.id, doc.approval_round, next, userId]), doc.id);
    await wf.setStatus(m, 'GIR', doc, next, ', assigned_approver_id = NULL');
    await wf.record(m, 'GIR', doc.id, next === 'APPROVED' ? 'APPROVE' : 'REJECT', userId, reason, {
      round: doc.approval_round, previousStatus: doc.approval_status, nextStatus: next, metadata: role ? { role } : undefined,
    });
    await this.resolveTask(m, doc.id, doc.approval_round);
    await this.notify(m, doc.id, doc.created_by, next === 'APPROVED' ? 'APPROVE' : 'REJECT', doc.approval_round, reason);
  }

  private notify(m: EntityManager, id: number, recipient: number, action: string, round: number, reason?: string, task = false) {
    return m.query(`INSERT INTO gir_notifications (gir_id, recipient_id, action, round, reason, task_step)
      VALUES ($1, $2, $3, $4, $5, $6)`, [id, recipient, action, round, reason?.trim() || null, task ? 'APPROVAL' : null]);
  }

  private resolveTask(m: EntityManager, id: number, round: number) {
    return m.query(`UPDATE gir_notifications SET resolved_at = now() WHERE gir_id = $1 AND round = $2
      AND task_step IS NOT NULL AND resolved_at IS NULL`, [id, round]);
  }

  private async projectGroup(m: EntityManager, lock = false): Promise<{ id: number; code: string; name: string }> {
    const [group] = await m.query(`SELECT id, code, name FROM warehouse_groups WHERE is_project${lock ? ' FOR SHARE' : ''}`);
    if (!group) throw new BusinessError('PROJECT_WAREHOUSE_GROUP_REQUIRED', 'The project warehouse group is not configured');
    return group;
  }

  private assertCreate(scope: DataScope, creatorId: number, warehouseGroupId: number) {
    if (!canAccessDraft(scope, 'GIR.VIEW', 'GIR.CREATE', { creatorId, warehouseId: warehouseGroupId })) throw new ForbiddenException();
  }

  private async assertAction(m: EntityManager, user: CurrentUser, id: number, permission: string) {
    const scope = await issueRequestScope(m, await loadDataScope(m, user.id, true));
    await assertCanAct(m, scope, 'GIR.VIEW', permission, GIR_SCOPE, id);
  }

  private async candidates(m: EntityManager, doc: Pick<GirHeader, 'warehouse_group_id' | 'created_by'>, candidateId?: number, q = '') {
    const options = (await eligibleGroupOptions(m, 'GIR_APPROVE', q, candidateId, doc.warehouse_group_id))
      .filter(candidate => candidate.id !== doc.created_by);
    const scopes = await loadDataScopes(m, options.map(({ id }) => id));
    const matches = await Promise.all(scopes.map(async scope => {
      const draft = { creatorId: doc.created_by, warehouseId: doc.warehouse_group_id, assigneeIds: [scope.userId] };
      return matchesDraft(await issueRequestScope(m, scope), 'GIR.VIEW', draft) && matchesDraft(scope, 'GIR.APPROVE', draft);
    }));
    return Promise.all(options.filter((_, index) => matches[index]).map(async option => ({ ...option,
      role: (await grantRole(m, option.id, 'GIR.APPROVE'))?.role,
    })));
  }

  private async assertDecision(m: EntityManager, doc: GirHeader, user: CurrentUser) {
    wf.assertAssignedApprover(doc, user);
    if (!(await this.candidates(m, doc, user.id)).length) throw new ForbiddenException();
  }

  private reason(value: string) {
    const reason = value.trim();
    if (!reason) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
    return reason;
  }

  /**
   * HĐ-line quota of sales goods (A, 03 §10.1, CT2), at Submit and at approval. Counts the GIRs holding the quota
   * (WAITING/REJECTED/APPROVED; COMPLETED → issued) plus this GIR itself (a DRAFT/REJECTED being submitted counts once).
   * The caller holds FOR UPDATE on those HĐ lines, so concurrent submits on one line are serialized.
   */
  private async checkQuota(m: EntityManager, girId: number) {
    const rows: { id: number; quantity: string; used: string }[] = await m.query(
      `SELECT scl.id, scl.quantity, COALESCE(SUM(${USED_EXPR}), 0) AS used
         FROM sales_contract_lines scl
         JOIN goods_issue_request_lines l ON l.sales_contract_line_id = scl.id
         JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id AND g.category = 'SALES_GOODS'
                                     AND (g.approval_status IN (${HOLDING}) OR g.id = $1)
        WHERE scl.id IN (SELECT sales_contract_line_id FROM goods_issue_request_lines WHERE goods_issue_request_id = $1)
        GROUP BY scl.id, scl.quantity`,
      [girId],
    );
    const over = rows.find((r) => Number(r.used) > Number(r.quantity));
    if (over) throw new BusinessError('SALES_CONTRACT_QUOTA_EXCEEDED', 'Requested quantity exceeds the sales contract line limit');
  }

}

/** Statuses that hold HĐ-line and PR-line quota (CT2); DRAFT and CANCELED never do. */
const HOLDING = `'WAITING_FOR_APPROVE', 'REJECTED', 'APPROVED'`;

/** Quota usage of one GIR line: requested quantity, or only the issued quantity once the GIR is COMPLETED (03 §10.1). */
const USED_EXPR = `CASE WHEN g.execution_status = 'COMPLETED' THEN
    (SELECT COALESCE(SUM(gl.quantity), 0) FROM goods_issue_lines gl JOIN goods_issues gi ON gi.id = gl.goods_issue_id
      WHERE gl.goods_issue_request_line_id = l.id AND gi.approval_status = 'APPROVED')
  ELSE l.quantity END`;

/** Quota used on each PR line by GIRs holding it (CT2), optionally without/with one GIR. */
async function prLineUsage(m: EntityManager, prLineIds: number[], excludeGirId: number | null, includeGirId: number | null = null) {
  const rows: { id: number; used: string }[] = await m.query(
    `SELECT l.purchase_requisition_line_id AS id, COALESCE(SUM(${USED_EXPR}), 0) AS used
       FROM goods_issue_request_lines l JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id
      WHERE l.purchase_requisition_line_id = ANY($1) AND g.id <> COALESCE($2, -1)
        AND (g.approval_status IN (${HOLDING}) OR g.id = COALESCE($3, -1))
      GROUP BY l.purchase_requisition_line_id`,
    [prLineIds, excludeGirId, includeGirId],
  );
  return new Map(rows.map((r) => [r.id, Number(r.used)]));
}

/**
 * PR lines of the HĐs the user may request for issue (A/C picker and BA-C3-09 `canCreateGir`): PO-done lines readable in
 * PR.VIEW scope, with PR-line quota and HĐ-line quota left (CT2, 03 §10.1). `excludeGirId`: an editable GIR whose own hold
 * is not counted. Set-based over `contractIds`.
 */
async function issuableLines(m: EntityManager, scope: DataScope, contractIds: number[], excludeGirId: number | null) {
  const lines = await ProcurementFacade.poDoneLines(m, scope, contractIds);
  if (!lines.length) return [];
  const used = await prLineUsage(m, lines.map(line => line.id), excludeGirId);
  const contract: { id: number; remaining: string }[] = await m.query(`
    SELECT scl.id, scl.quantity - COALESCE(SUM(${USED_EXPR}) FILTER (WHERE g.id IS NOT NULL), 0) AS remaining
      FROM sales_contract_lines scl
      LEFT JOIN goods_issue_request_lines l ON l.sales_contract_line_id = scl.id
      LEFT JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id AND g.category = 'SALES_GOODS'
        AND g.approval_status IN (${HOLDING}) AND g.id <> COALESCE($2, -1)
     WHERE scl.sales_contract_id = ANY($1::int[]) GROUP BY scl.id`, [contractIds, excludeGirId]);
  const remaining = new Map(contract.map(row => [row.id, Number(row.remaining)]));
  return lines.map(line => {
    const usedQuantity = used.get(line.id) ?? 0;
    const prRemaining = (quantityHundredths(line.quantity) - quantityHundredths(usedQuantity)) / 100;
    const remainingQuantity = line.salesContractLineId == null ? prRemaining
      : Math.min(prRemaining, remaining.get(line.salesContractLineId) ?? 0);
    return { ...line, usedQuantity, remainingQuantity };
  });
}
