import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { InventoryFacade, IssueItem } from '../inventory/inventory.service';
import { ProductUsage } from '../master-data/product-usage';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import { assertCanAct, assertCanRead, canAccessDraft, inScope, DataScope, hasPermission, loadDataScope, loadDataScopes, matchesDraft, scopeFilter } from '../identity/data-scope';
import { type CandidatePage, eligibleGroupOptions } from '../workflow/candidate-eligibility';
import { type ActionContext, assertActionContext, type WorkflowStep } from '../workflow/action-context';
import { GIR_SCOPE, GI_SCOPE, issueRequestScope } from './outbound-read';
import { assertSerialQuantities, isQuantity, quantityHundredths, sumHundredths } from '../../common/quantity';
import { documentPage, insertNote } from '../document-records/document-records';
import { ProcurementFacade } from '../procurement/procurement.service';
import { SalesContractFacade } from '../sales-contracts/sales-contracts.service';
import { canViewPrice, grantRole } from '../identity/authorization';
import { InboundFacade } from '../inbound/inbound.service';
import { DossierDocuments } from '../document-dossier/dossier-documents';
import { dossierTemplate, snapshotDocumentDossier } from '../document-dossier/dossier-snapshot';
import type { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';

const GI_SERIAL_LINES = 'FROM goods_issue_lines l JOIN products p ON p.id = l.product_id WHERE l.goods_issue_id = $1';
const editableStatuses = ['DRAFT', 'REJECTED'];
/** Thu hồi/Hủy availability, shared by the list and the detail (DOC-LIST-ACT-01); `act` re-checks on write. */
export const giLeaveFlags = (status: string, owner: boolean) => ({
  canCancel: owner && editableStatuses.includes(status), canRecall: owner && status === 'WAITING_FOR_APPROVE',
});
const stepOf = (status: string): WorkflowStep =>
  status === 'WAITING_FOR_APPROVE' ? 'APPROVAL' : editableStatuses.includes(status) ? 'CREATE' : 'CLOSED';
type GiHeader = wf.DocHeader & { approval_round: number };
type GiDraft = { draftApproverId?: number | null; submitApproverId?: number; description?: string };

/**
 * A GI line issues the goods bought for its GIR line's PR line ("mua cho nhu cầu nào xuất đúng nhu cầu đó", OA6.3c):
 * bulk lines name the lots and quantities (`lots`), serial lines name the serials; both must come from lots of that PR
 * line in the selected issue warehouse.
 */
export interface GiLineInput { goodsIssueRequestLineId: number; quantity: number; goodsReceiptDetailIds?: number[]; lots?: { inventoryLotId: number; quantity: number }[] }
export interface GiListOptions { warehouseId?: number; assignedToMe?: string; status?: string; q?: string; page?: number; size?: number; sort?: string; dir?: string }
const giListSort = new Map([
  ['documentNumber', 'g.document_number'], ['approvalStatus', 'g.approval_status'], ['girNumber', 'r.document_number'],
  ['warehouseCode', 'w.code'], ['createdByName', 'c.full_name'], ['assignedApproverName', 'COALESCE(a.full_name, acted.full_name, draft.full_name)'],
  ['createdAt', 'g.created_at'],
]);

/** Lot columns shown when picking or reviewing lots. */
const LOT_COLUMNS = `lot.id AS "inventoryLotId", gr.id AS "goodsReceiptId", gr.document_number AS "goodsReceiptNumber", lot.approved_at AS "receivedAt",
  lot.received_quantity AS "receivedQuantity", lot.on_hand_quantity - lot.reserved_quantity AS "availableQuantity"`;
const LOT_JOINS = `JOIN goods_receipt_lines grl ON grl.id = lot.goods_receipt_line_id JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id`;
/** INV5.5 F01/F02: exact unit cost (INV-FIN-01) of a lot's receipt line, never rounded; select it only for a GI.VIEW_PRICE reader. */
const lotUnitCost = (receiptLine = 'lot.goods_receipt_line_id') =>
  `(SELECT trim_scale(c.unit_cost)::text FROM (${InboundFacade.inventoryLotCostSql(receiptLine)}) c)`;

/**
 * GI (03 §4): from an APPROVED, not completed GIR, in one warehouse belonging to its group. Submit reserves quantity + SNs, approve issues
 * them, reject/recall releases. Every GI write locks the parent GIR row first, then inventory rows.
 */
@Injectable()
export class GiService {
  constructor(private readonly ds: DataSource, private readonly dossiers: DossierDocuments) {}

  /**
   * OUT-GI-01–03: eligible request/warehouse pairs and their prefills, filtered by both document scopes.
   * UAT-F03: `includeUnstocked` (one GIR) also returns open lines with no available stock, so the warehouse picker can show every
   * warehouse in scope; a warehouse stays eligible only with a line where `availableQuantity` > 0.
   */
  async sources(user: CurrentUser, girId?: number, includeUnstocked = false) {
    const manager = this.ds.manager;
    const scope = await loadDataScope(manager, user.id);
    if (!scope.warehouseIds.length) return [];
    const requestScope = await issueRequestScope(manager, scope);
    const filter = scopeFilter(requestScope, 'GIR.VIEW', GIR_SCOPE.cols, 4);
    if (!filter) return [];
    const rows = await manager.query(
      `SELECT g.id AS "requestId", g.document_number AS "requestNumber",
              g.category, wg.name AS "warehouseGroupName", g.sales_contract_id AS "salesContractId",
              sc.document_number AS "salesContractNumber", customer.name AS "customerName",
              l.purchase_requisition_line_id AS "prLineId", pr.id AS "prId", pr.document_number AS "prNumber",
              w.id AS "warehouseId", w.code AS "warehouseCode", w.name AS "warehouseName", branch.name AS "branchName",
              l.id AS "lineId", p.part_number AS "partNumber", p.name AS "productName", u.code AS uom,
              (SELECT COUNT(*)::int FROM goods_issue_request_lines earlier
                WHERE earlier.goods_issue_request_id = g.id AND earlier.id <= l.id) AS "requestLineNumber",
              p.is_serial_tracked AS "isSerialTracked",
              stock.available AS "availableQuantity", quota.remaining AS "remainingQuantity",
              LEAST(stock.available, quota.remaining) AS "defaultQuantity"
         FROM goods_issue_requests g
         JOIN goods_issue_request_lines l ON l.goods_issue_request_id = g.id
         JOIN warehouse_groups wg ON wg.id = g.warehouse_group_id
         JOIN sales_contracts sc ON sc.id = g.sales_contract_id JOIN customers customer ON customer.id = sc.customer_id
         JOIN purchase_requisition_lines pl ON pl.id = l.purchase_requisition_line_id
         JOIN purchase_requisitions pr ON pr.id = pl.purchase_requisition_id
         JOIN products p ON p.id = l.product_id
         JOIN units_of_measure u ON u.id = p.unit_of_measure_id
         JOIN warehouses w ON w.warehouse_group_id = g.warehouse_group_id
         LEFT JOIN branches branch ON branch.id = w.branch_id
         CROSS JOIN LATERAL (
           SELECT l.quantity - COALESCE(SUM(il.quantity), 0) AS remaining
             FROM goods_issue_lines il JOIN goods_issues i ON i.id = il.goods_issue_id
            WHERE il.goods_issue_request_line_id = l.id
              AND i.approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED')
         ) quota
         CROSS JOIN LATERAL (
           SELECT COALESCE(SUM(lot.on_hand_quantity - lot.reserved_quantity), 0) AS available
             FROM inventory_lots lot
            WHERE lot.warehouse_id = w.id AND lot.product_id = l.product_id
              AND lot.purchase_requisition_line_id = l.purchase_requisition_line_id
         ) stock
        WHERE w.is_active AND w.id = ANY($1::int[])
          AND ($2::int IS NULL OR g.id = $2)
          AND g.approval_status = 'APPROVED' AND g.execution_status <> 'COMPLETED'
          AND quota.remaining > 0 AND (stock.available > 0 OR $3) AND ${filter.sql}
        ORDER BY g.id DESC, w.code, l.id`,
      [scope.warehouseIds, girId ?? null, includeUnstocked && girId !== undefined, ...filter.params],
    );
    const permitted = rows.filter(({ warehouseId }: { warehouseId: number }) =>
      canAccessDraft(scope, 'GI.VIEW', 'GI.CREATE', { creatorId: user.id, warehouseId }));
    if (girId === undefined) return permitted.map(({ requestId }: { requestId: number }) => ({ requestId }));
    await this.redactPr(manager, scope, permitted);
    if (permitted.length && !await SalesContractFacade.canRead(manager, scope, permitted[0].salesContractId)) {
      for (const row of permitted) this.redactContract(row);
    }
    return permitted;
  }

  private redactContract(row: { salesContractId: number | null; salesContractNumber: string | null; customerName: string | null }) {
    row.salesContractId = null;
    row.salesContractNumber = null;
    row.customerName = null;
  }

  private async redactPr(manager: EntityManager, scope: DataScope, rows: { prLineId: number | null; prId: number | null; prNumber: string | null }[]) {
    const readable = await ProcurementFacade.readableLines(manager, scope, [...new Set(rows.flatMap(row => row.prLineId ? [row.prLineId] : []))]);
    for (const row of rows) {
      if (row.prLineId && readable.has(row.prLineId)) continue;
      row.prLineId = null;
      row.prId = null;
      row.prNumber = null;
    }
  }

  create(user: CurrentUser, girId: number, warehouseId: number, lines: GiLineInput[], input: GiDraft & { dossier?: NewDossierUpdate }) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const gir = await this.lockOpenGir(m, girId, scope);
      this.assertAssignedWarehouse(scope, warehouseId);
      this.assertCreate(scope, user.id, warehouseId);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, warehouseId);
      const number = await wf.nextDocumentNumber(m, 'GI');
      const [gi] = await m.query(
        `INSERT INTO goods_issues (document_number, goods_issue_request_id, warehouse_id, created_by, description) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [number, girId, warehouseId, user.id, input.description?.trim() || null],
      );
      await this.writeLines(m, gi.id, girId, warehouseId, lines);
      await this.checkGirRemaining(m, gi.id, true);
      await this.assertNewLinesHaveStock(m, gi.id, warehouseId);
      await assertSerialQuantities(m, GI_SERIAL_LINES, [gi.id]);
      const { dossier } = input;
      const template = await dossierTemplate(m, 'GI');
      if (dossier && dossier.revision !== template.revision) {
        throw new BusinessError('PR_DOSSIER_TEMPLATE_CHANGED', 'The dossier template has changed', HttpStatus.CONFLICT);
      }
      await snapshotDocumentDossier(m, 'GI', gi.id, user.id, template.rows);
      if (dossier) {
        await this.assertDossierAccess(m, scope, gi.id);
        await this.writeDossier(m, gi.id, user.id, dossier, warehouseId);
      }
      const role = (await grantRole(m, user.id, 'GI.CREATE'))?.role;
      await wf.record(m, 'GI', gi.id, 'CREATE', user.id, undefined, { nextStatus: 'DRAFT', round: 0, metadata: role ? { role } : undefined });
      const doc = await this.lockIssue(m, gi.id);
      await this.saveDraftApprover(m, doc, input.draftApproverId);
      if (input.submitApproverId !== undefined) await this.submitLocked(m, doc, user, input.submitApproverId);
      return { id: gi.id as number, documentNumber: number };
    });
  }

  /** Replace lines and SN selection of a DRAFT/REJECTED GI (selection does not reserve; 03 §4). */
  update(user: CurrentUser, id: number, version: number, lines: GiLineInput[], input: GiDraft & { dossier?: DossierUpdate }) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      const gir = await this.lockOpenGir(m, head.goods_issue_request_id, scope);
      const doc = await this.lockIssue(m, id);
      this.assertAssignedWarehouse(scope, head.warehouse_id);
      this.assertCreate(scope, doc.created_by, doc.warehouse_id!);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, head.warehouse_id);
      wf.assertVersion(doc, version);
      const previousLines = await m.query(`SELECT goods_issue_request_line_id AS "lineId", quantity FROM goods_issue_lines WHERE goods_issue_id = $1`, [id]);
      await m.query(`DELETE FROM goods_issue_serials WHERE goods_issue_line_id IN (SELECT id FROM goods_issue_lines WHERE goods_issue_id = $1)`, [id]);
      await m.query(`DELETE FROM goods_issue_line_lots WHERE goods_issue_line_id IN (SELECT id FROM goods_issue_lines WHERE goods_issue_id = $1)`, [id]);
      await m.query(`DELETE FROM goods_issue_lines WHERE goods_issue_id = $1`, [id]);
      await this.writeLines(m, id, head.goods_issue_request_id, head.warehouse_id, lines);
      await this.saveDraftApprover(m, doc, input.draftApproverId);
      await this.checkGirRemaining(m, id, true);
      await this.assertNewLinesHaveStock(m, id, head.warehouse_id, previousLines);
      await assertSerialQuantities(m, GI_SERIAL_LINES, [id]);
      if (input.dossier) {
        await this.assertDossierAccess(m, scope, id);
        await this.writeDossier(m, id, user.id, input.dossier);
      }
      if (input.description !== undefined) await m.query('UPDATE goods_issues SET description = $2 WHERE id = $1', [id, input.description.trim() || null]);
      if (input.submitApproverId !== undefined) await this.submitLocked(m, doc, user, input.submitApproverId);
      else await m.query(`UPDATE goods_issues SET version = version + 1, updated_at = now() WHERE id = $1`, [id]);
      await wf.record(m, 'GI', id, 'UPDATE', user.id, undefined, { round: doc.approval_round });
    });
  }

  /** Re-checks GIR remaining, available stock and SNs, then reserves — all in one transaction (03 §7, D08). */
  submit(user: CurrentUser, id: number, context: ActionContext & { approverId: number }) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      const gir = await this.lockOpenGir(m, head.goods_issue_request_id, scope);
      const doc = await this.lockIssue(m, id);
      this.assertAssignedWarehouse(scope, head.warehouse_id);
      this.assertCreate(scope, doc.created_by, doc.warehouse_id!);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, head.warehouse_id);
      this.assertContext(doc, context);
      await this.submitLocked(m, doc, user, context.approverId);
    });
  }

  private async submitLocked(m: EntityManager, doc: GiHeader, user: CurrentUser, approverId: number) {
    wf.assertCreator(doc, user);
    wf.assertStatus(doc, editableStatuses);
    const items = await this.items(m, doc.id);
    if (!items.length) throw new BusinessError('GI_EMPTY', 'The goods issue has no lines');
    for (const [index, item] of items.entries()) {
      if (item.serialTracked && item.serialDetailIds.length !== item.quantity) {
        throw Object.assign(new BusinessError('GI_SERIAL_COUNT_MISMATCH', 'Select the required serial numbers'),
          { fieldIssue: { index, field: 'allocation' } });
      }
      if (!item.serialTracked && sumHundredths((item.lots ?? []).map(lot => lot.quantity)) !== quantityHundredths(item.quantity)) {
        throw Object.assign(new BusinessError('GI_LOT_SELECTION_MISMATCH', 'Allocate the required lot quantities'),
          { fieldIssue: { index, field: 'allocation' } });
      }
    }
    await this.saveDraftApprover(m, doc, approverId);
    const round = doc.approval_round + 1;
    await m.query('INSERT INTO gi_workflow_nodes (gi_id, round, assignee_id) VALUES ($1, $2, $3)', [doc.id, round, approverId]);
    await wf.setStatus(m, 'GI', doc, 'WAITING_FOR_APPROVE', ', assigned_approver_id = $3, approval_round = $4', [approverId, round]);
    await wf.record(m, 'GI', doc.id, round === 1 ? 'SUBMIT' : 'RESUBMIT', user.id, undefined,
      { round, previousStatus: doc.approval_status, nextStatus: 'WAITING_FOR_APPROVE' });
    await this.checkGirRemaining(m, doc.id, false);
    await assertSerialQuantities(m, GI_SERIAL_LINES, [doc.id]);
    await InventoryFacade.reserve(m, doc.warehouse_id!, items);
    await this.notify(m, doc.id, approverId, 'REQUEST_APPROVAL', round, undefined, true);
  }

  /** Reservation → issue; GIR becomes IN_PROGRESS. A repeated approve fails on status (no double issue). */
  approve(user: CurrentUser, id: number, context: ActionContext) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      const gir = await this.lockGir(m, head.goods_issue_request_id);
      const doc = await this.lockIssue(m, id);
      this.assertContext(doc, context);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, head.warehouse_id);
      await this.assertApproval(m, scope, doc, user);
      await this.checkGirRemaining(m, id, false);
      await this.finishApproval(m, doc, user, 'APPROVED');
      await InventoryFacade.issue(m, doc.warehouse_id!, await this.items(m, id));
      await m.query(
        `UPDATE goods_issue_requests SET execution_status = 'IN_PROGRESS' WHERE id = $1 AND execution_status = 'NOT_STARTED'`,
        [head.goods_issue_request_id],
      );
    });
  }

  /** reject (approver) / recall (creator) release the reservation; cancel only for DRAFT/REJECTED (nothing reserved). */
  decide(action: 'reject' | 'recall' | 'cancel', user: CurrentUser, id: number, context: ActionContext & { reason: string }) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      await this.lockGir(m, head.goods_issue_request_id);
      const doc = await this.lockIssue(m, id);
      this.assertContext(doc, context);
      if (action === 'reject') await this.assertApproval(m, scope, doc, user);
      else this.assertCreate(scope, doc.created_by, doc.warehouse_id!);
      const reason = context.reason.trim();
      if (!reason) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
      if (action === 'cancel') return wf.cancel(m, 'GI', doc, user, editableStatuses, reason);
      if (action === 'reject') await this.finishApproval(m, doc, user, 'REJECTED', reason);
      if (action === 'recall') {
        wf.assertCreator(doc, user);
        wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
        await m.query('UPDATE gi_workflow_nodes SET invalidated_at = now() WHERE gi_id = $1 AND round = $2', [id, doc.approval_round]);
        await wf.setStatus(m, 'GI', doc, 'DRAFT', ', assigned_approver_id = NULL');
        await wf.record(m, 'GI', id, 'RECALL', user.id, reason, { round: doc.approval_round,
          previousStatus: doc.approval_status, nextStatus: 'DRAFT' });
        await this.resolveTask(m, id, doc.approval_round);
        if (doc.assigned_approver_id) await this.notify(m, id, doc.assigned_approver_id, 'RECALL', doc.approval_round, reason);
      }
      await InventoryFacade.release(m, doc.warehouse_id!, await this.items(m, id));
    });
  }

  private async saveDraftApprover(m: EntityManager, doc: GiHeader, approverId?: number | null) {
    if (approverId === undefined) return;
    if (approverId !== null && !(await this.approvalCandidates(m, doc.created_by, doc.warehouse_id!, approverId)).length) {
      throw new BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible approver for the warehouse branch');
    }
    await m.query('UPDATE goods_issues SET draft_approver_id = $2 WHERE id = $1', [doc.id, approverId]);
  }

  private async finishApproval(m: EntityManager, doc: GiHeader, user: CurrentUser, status: 'APPROVED' | 'REJECTED', reason?: string) {
    wf.assertLineUpdated(await m.query(`UPDATE gi_workflow_nodes SET result = $3, actor_id = $4, acted_at = now()
      WHERE gi_id = $1 AND round = $2 AND result IS NULL AND invalidated_at IS NULL`, [doc.id, doc.approval_round, status, user.id]), doc.id);
    await wf.setStatus(m, 'GI', doc, status, ', assigned_approver_id = NULL');
    const action = status === 'APPROVED' ? 'APPROVE' : 'REJECT';
    const role = (await grantRole(m, user.id, 'GI.APPROVE'))?.role;
    await wf.record(m, 'GI', doc.id, action, user.id, reason, { round: doc.approval_round,
      previousStatus: doc.approval_status, nextStatus: status, metadata: role ? { role } : undefined });
    await this.resolveTask(m, doc.id, doc.approval_round);
    await this.notify(m, doc.id, doc.created_by, action, doc.approval_round, reason);
  }

  private notify(m: EntityManager, id: number, recipient: number, action: string, round: number, reason?: string, task = false) {
    return m.query(`INSERT INTO gi_notifications (gi_id, recipient_id, action, round, reason, task_step)
      VALUES ($1, $2, $3, $4, $5, $6)`, [id, recipient, action, round, reason ?? null, task ? 'APPROVAL' : null]);
  }

  private resolveTask(m: EntityManager, id: number, round: number) {
    return m.query(`UPDATE gi_notifications SET resolved_at = now() WHERE gi_id = $1 AND round = $2
      AND task_step IS NOT NULL AND resolved_at IS NULL`, [id, round]);
  }

  private async lockIssue(m: EntityManager, id: number) {
    return await wf.lockDocument(m, 'GI', id) as GiHeader;
  }

  private assertContext(doc: GiHeader, context: ActionContext) {
    assertActionContext(doc, doc.approval_round, stepOf(doc.approval_status), context);
  }

  approvers(user: CurrentUser, query: CandidatePage & { candidateId?: number }, source: { id: number; version?: number } | { warehouseId: number }) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const scope = await loadDataScope(m, user.id);
      const doc = 'id' in source ? await this.peek(m, source.id) : { created_by: user.id, warehouse_id: source.warehouseId };
      if ('id' in source) {
        await assertCanRead(m, scope, 'GI.VIEW', GI_SCOPE, source.id);
        if (source.version !== undefined && 'version' in doc) wf.assertVersion(doc, source.version);
      }
      if (doc.created_by !== user.id) throw new ForbiddenException();
      this.assertAssignedWarehouse(scope, doc.warehouse_id);
      this.assertCreate(scope, doc.created_by, doc.warehouse_id);
      const candidates = await this.approvalCandidates(m, doc.created_by, doc.warehouse_id, query.candidateId);
      const page = this.candidatePage(candidates, query);
      const approvers = await Promise.all(page.candidates.map(async person => ({
        ...person, role: (await grantRole(m, person.id, 'GI.APPROVE'))?.role,
      })));
      return { approvers, total: page.total };
    });
  }

  reassignmentCandidates(user: CurrentUser, id: number, context: ActionContext, query: CandidatePage & { candidateId?: number }) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      await assertCanAct(m, await loadDataScope(m, user.id), 'GI.VIEW', 'GI.REASSIGN', GI_SCOPE, id);
      const doc = await this.peek(m, id);
      wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
      this.assertContext(doc, context);
      const [current] = await m.query('SELECT id, full_name AS "fullName" FROM users WHERE id = $1', [doc.assigned_approver_id]);
      const candidates = await this.approvalCandidates(m, doc.created_by, doc.warehouse_id, query.candidateId);
      return { current, ...this.candidatePage(candidates.filter(person => person.id !== doc.assigned_approver_id), query) };
    });
  }

  reassign(user: CurrentUser, id: number, context: ActionContext & { assigneeId: number; reason: string }) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), 'GI.VIEW', 'GI.REASSIGN', GI_SCOPE, id);
      const doc = await this.lockIssue(m, id);
      wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
      this.assertContext(doc, context);
      const reason = context.reason.trim();
      if (!reason) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
      if (doc.assigned_approver_id === context.assigneeId
        || !(await this.approvalCandidates(m, doc.created_by, doc.warehouse_id!, context.assigneeId)).length) {
        throw new BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose a different eligible approver');
      }
      wf.assertLineUpdated(await m.query(`UPDATE gi_workflow_nodes SET assignee_id = $3 WHERE gi_id = $1 AND round = $2
        AND result IS NULL AND invalidated_at IS NULL`, [id, doc.approval_round, context.assigneeId]), id);
      await wf.setStatus(m, 'GI', doc, doc.approval_status, ', assigned_approver_id = $3', [context.assigneeId]);
      await wf.record(m, 'GI', id, 'REASSIGN', user.id, reason, { round: doc.approval_round,
        previousStatus: doc.approval_status, nextStatus: doc.approval_status,
        metadata: { step: 'APPROVAL', from: { id: doc.assigned_approver_id }, to: { id: context.assigneeId } } });
      await this.resolveTask(m, id, doc.approval_round);
      if (doc.assigned_approver_id) await this.notify(m, id, doc.assigned_approver_id, 'REASSIGNED_AWAY', doc.approval_round, reason);
      await this.notify(m, id, context.assigneeId, 'REQUEST_APPROVAL', doc.approval_round, reason, true);
    });
  }

  async notifications(user: CurrentUser) {
    const scope = scopeFilter(await loadDataScope(this.ds.manager, user.id), 'GI.VIEW', GI_SCOPE.cols, 2);
    if (!scope) return [];
    return this.ds.query(`SELECT n.id, g.id AS "giId", g.document_number AS "documentNumber", n.action, n.round, n.reason,
      n.created_at AS "createdAt", n.read_at AS "readAt", n.task_step AS "taskStep", n.resolved_at AS "resolvedAt"
      FROM gi_notifications n JOIN goods_issues g ON g.id = n.gi_id
      WHERE n.recipient_id = $1 AND ${scope.sql} ORDER BY n.id DESC LIMIT 100`, [user.id, ...scope.params]);
  }

  async readNotification(user: CurrentUser, id: number) {
    await this.ds.query('UPDATE gi_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2', [id, user.id]);
  }

  private candidatePage<T extends { employeeCode: string; fullName: string }>(people: T[], query: CandidatePage) {
    const needle = query.q?.trim().toLowerCase();
    const matches = people.filter(person => !needle || `${person.employeeCode} ${person.fullName}`.toLowerCase().includes(needle));
    const size = query.pageSize ?? 25;
    const start = ((query.page ?? 1) - 1) * size;
    return { candidates: matches.slice(start, start + size), total: matches.length };
  }

  /** IN_STOCK serials of lots bought for the GIR line's PR line in the GIR warehouse (selection candidates). */
  async availableSerials(user: CurrentUser, girLineId: number, warehouseId: number) {
    const line = await this.girLine(user, girLineId, warehouseId);
    return this.ds.query(
      `SELECT s.goods_receipt_detail_id AS "goodsReceiptDetailId", s.serial_number AS "serialNumber", lot.id AS "inventoryLotId",
              gr.id AS "goodsReceiptId", gr.document_number AS "goodsReceiptNumber"${canViewPrice(user, 'GI') ? `, ${lotUnitCost()} AS "unitCost"` : ''}
         FROM inventory_serials s
         JOIN goods_receipt_details d ON d.id = s.goods_receipt_detail_id
         JOIN inventory_lots lot ON lot.goods_receipt_line_id = d.goods_receipt_line_id ${LOT_JOINS}
        WHERE s.product_id = $1 AND s.warehouse_id = $2 AND s.status = 'IN_STOCK' AND lot.purchase_requisition_line_id = $3
        ORDER BY s.serial_number`,
      [line.product_id, warehouseId, line.purchase_requisition_line_id],
    );
  }

  /**
   * Lots bought for the GIR line's PR line in the GIR warehouse with free quantity (on hand − reserved), oldest first
   * OUT-GI-03: the user selects lots. Submit re-checks availability under locks.
   */
  async availableLots(user: CurrentUser, girLineId: number, warehouseId: number) {
    const line = await this.girLine(user, girLineId, warehouseId);
    return this.ds.query(
      `SELECT ${LOT_COLUMNS}${canViewPrice(user, 'GI') ? `, ${lotUnitCost()} AS "unitCost"` : ''} FROM inventory_lots lot ${LOT_JOINS}
        WHERE lot.warehouse_id = $1 AND lot.product_id = $2 AND lot.purchase_requisition_line_id = $3 AND lot.on_hand_quantity > lot.reserved_quantity
        ORDER BY lot.approved_at, lot.id`,
      [warehouseId, line.product_id, line.purchase_requisition_line_id],
    );
  }

  private async girLine(user: CurrentUser, girLineId: number, warehouseId: number) {
    const [line] = await this.ds.query(
      `SELECT l.product_id, l.purchase_requisition_line_id, g.warehouse_group_id, g.id AS gir_id, g.approval_status, g.execution_status
         FROM goods_issue_request_lines l JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id WHERE l.id = $1`,
      [girLineId],
    );
    if (!line) throw new NotFoundException();
    const scope = await loadDataScope(this.ds.manager, user.id);
    await this.assertGirReadable(this.ds.manager, scope, line.gir_id);
    this.assertAssignedWarehouse(scope, warehouseId);
    this.assertCreate(scope, user.id, warehouseId);
    await this.assertIssueWarehouse(this.ds.manager, line.warehouse_group_id, warehouseId, false);
    if (line.approval_status !== 'APPROVED' || line.execution_status === 'COMPLETED') {
      throw new BusinessError('SOURCE_NOT_APPROVED', 'The request is not open for goods issues', HttpStatus.CONFLICT);
    }
    return line as { product_id: number; purchase_requisition_line_id: number };
  }

  list(user: CurrentUser, options: GiListOptions) {
    return this.ds.transaction('REPEATABLE READ', async manager => {
      const scope = await loadDataScope(manager, user.id);
      const filter = scopeFilter(scope, 'GI.VIEW', GI_SCOPE.cols, 6);
      if (!filter) return { items: [], total: 0, warehouses: [] };
      const warehouseScope = scopeFilter(scope, 'GI.VIEW', GI_SCOPE.cols, 1)!;
      const warehouses = await manager.query(`SELECT DISTINCT w.id, w.code, w.name
        FROM goods_issues g JOIN warehouses w ON w.id = g.warehouse_id WHERE ${warehouseScope.sql} ORDER BY w.code`, warehouseScope.params);
      const from = `FROM goods_issues g
         JOIN goods_issue_requests r ON r.id = g.goods_issue_request_id
         JOIN warehouses w ON w.id = g.warehouse_id
         JOIN users c ON c.id = g.created_by LEFT JOIN users a ON a.id = g.assigned_approver_id
         LEFT JOIN users draft ON draft.id = g.draft_approver_id
         LEFT JOIN gi_workflow_nodes node ON node.gi_id = g.id AND node.round = g.approval_round
         LEFT JOIN users acted ON acted.id = node.actor_id
        WHERE ${filter.sql}
          AND (NOT $1::boolean OR (g.approval_status = 'WAITING_FOR_APPROVE' AND g.assigned_approver_id = $2))
          AND ($3::text IS NULL OR g.approval_status = $3)
          AND ($5::int IS NULL OR g.warehouse_id = $5)
          AND ($4::text IS NULL OR strpos(lower(g.document_number), $4) > 0
            OR strpos(lower(r.document_number), $4) > 0 OR strpos(lower(w.code), $4) > 0)`;
      const params = [options.assignedToMe === 'true', user.id, options.status ?? null, options.q?.trim().toLowerCase() || null,
        options.warehouseId ?? null, ...filter.params];
      const [count] = await manager.query(`SELECT COUNT(*)::int AS total ${from}`, params);
      const size = options.size ?? 25;
      const sort = options.sort && giListSort.get(options.sort);
      const order = sort ? `${sort} ${options.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, g.id DESC` : 'g.id DESC';
      const rows: { createdBy: number; approvalStatus: string }[] = await manager.query(
        `SELECT g.id, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus", r.document_number AS "girNumber",
                g.created_by AS "createdBy", g.version, g.approval_round AS "approvalRound",
                g.goods_issue_request_id AS "goodsIssueRequestId", w.code AS "warehouseCode", c.full_name AS "createdByName",
                COALESCE(a.full_name, acted.full_name, draft.full_name) AS "assignedApproverName", g.created_at AS "createdAt"
         ${from} ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, size, ((options.page ?? 1) - 1) * size],
      );
      // COMMON-ROW-ACTION-001 flags from the loaded scope (no extra query), with the detail's rule.
      const items = rows.map(({ createdBy, ...row }) => ({ ...row, step: stepOf(row.approvalStatus),
        ...giLeaveFlags(row.approvalStatus, createdBy === user.id && matchesDraft(scope, 'GI.CREATE', { creatorId: createdBy })) }));
      return { items, total: count.total, warehouses };
    });
  }

  /**
   * INV-FIN-04 (INV5.5, BA A): value of the lots behind each GI line, from the lot cost of INV-FIN-01, unrounded until the result.
   * Draft/Rejected: the chosen lots and SNs (estimated). Waiting: the reserved allocations (estimated). Approved: the issued
   * allocations (actual). A line whose lots do not cover its quantity has no value, and then neither has the document.
   */
  private async valuation(id: number, status: string, warehouseId: number, lines: { id: number; issueValue?: string | null }[]) {
    const allocated = status === 'WAITING_FOR_APPROVE' || status === 'APPROVED';
    const rows: { id: number; value: string | null; total: string | null }[] = await this.ds.query(
      `WITH own AS (SELECT id, quantity FROM goods_issue_lines WHERE goods_issue_id = $1),
       picked AS (
         SELECT a.goods_issue_line_id AS line_id, a.inventory_lot_id AS lot_id, a.quantity
           FROM goods_issue_line_allocations a JOIN own ON own.id = a.goods_issue_line_id WHERE $2
         UNION ALL
         SELECT x.goods_issue_line_id, x.inventory_lot_id, x.quantity
           FROM goods_issue_line_lots x JOIN own ON own.id = x.goods_issue_line_id
           -- INV5.6 F07: a lot whose free quantity fell below the draft's pick leaves the line unvalued, like an SN (F03).
           JOIN inventory_lots free ON free.id = x.inventory_lot_id AND free.on_hand_quantity - free.reserved_quantity >= x.quantity
          WHERE NOT $2
         UNION ALL
         SELECT s.goods_issue_line_id, lot.id, 1 FROM goods_issue_serials s JOIN own ON own.id = s.goods_issue_line_id
           JOIN goods_receipt_details d ON d.id = s.goods_receipt_detail_id
           JOIN inventory_lots lot ON lot.goods_receipt_line_id = d.goods_receipt_line_id AND lot.warehouse_id = $3
           -- F03: an SN issued or reserved elsewhere since the draft was saved leaves the line unvalued.
           JOIN inventory_serials ins ON ins.goods_receipt_detail_id = s.goods_receipt_detail_id
            AND ins.status = 'IN_STOCK' AND ins.warehouse_id = $3
          WHERE NOT $2),
       valued AS (
         SELECT own.id, CASE WHEN coalesce(sum(p.quantity), 0) = own.quantity
                  AND count(*) FILTER (WHERE p.lot_id IS NOT NULL AND cost.unit_cost IS NULL) = 0
                THEN sum(p.quantity * cost.unit_cost) END AS value
           FROM own
           LEFT JOIN picked p ON p.line_id = own.id
           LEFT JOIN inventory_lots l ON l.id = p.lot_id
           LEFT JOIN LATERAL (${InboundFacade.inventoryLotCostSql('l.goods_receipt_line_id')}) cost ON true
          GROUP BY own.id, own.quantity)
       SELECT id, round(value) AS value,
              CASE WHEN bool_and(value IS NOT NULL) OVER () THEN round(sum(value) OVER ()) END AS total FROM valued`,
      [id, allocated, warehouseId],
    );
    const values = new Map(rows.map(r => [r.id, r.value]));
    for (const line of lines) line.issueValue = values.get(line.id) ?? null;
    const total = rows[0]?.total ?? null;
    return { issueValueKind: status === 'APPROVED' ? 'ACTUAL' : 'ESTIMATED', issueValueComplete: total !== null, issueValue: total };
  }

  async get(user: CurrentUser, id: number) {
    const scope = await loadDataScope(this.ds.manager, user.id);
    await assertCanRead(this.ds.manager, scope, 'GI.VIEW', GI_SCOPE, id);
    const [gi] = await this.ds.query(
      `SELECT g.id, g.description, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus", g.version, g.warehouse_id AS "warehouseId",
              g.goods_issue_request_id AS "goodsIssueRequestId", r.document_number AS "girNumber", r.execution_status AS "girExecutionStatus",
              w.code AS "warehouseCode", w.name AS "warehouseName", wg.name AS "warehouseGroupName", r.category,
              r.sales_contract_id AS "salesContractId", sc.document_number AS "salesContractNumber", customer.name AS "customerName",
              g.created_by AS "createdBy", c.full_name AS "createdByName",
              g.assigned_approver_id AS "assignedApproverId", a.full_name AS "assignedApproverName", g.created_at AS "createdAt",
              g.approval_round AS "approvalRound", g.draft_approver_id AS "draftApproverId", draft.full_name AS "draftApproverName",
              acted.full_name AS "processedByName", node.acted_at AS "processedAt",
              (SELECT h.metadata->>'role' FROM approval_histories h WHERE h.document_type = 'GI'
                AND h.document_id = g.id AND h.action = 'CREATE' ORDER BY h.id LIMIT 1) AS "creatorRole",
              (SELECT h.metadata->>'role' FROM approval_histories h WHERE h.document_type = 'GI'
                AND h.document_id = g.id AND h.approval_round = g.approval_round
                AND h.action IN ('APPROVE', 'REJECT') ORDER BY h.id DESC LIMIT 1) AS "processedRole"
         FROM goods_issues g
         JOIN goods_issue_requests r ON r.id = g.goods_issue_request_id
         JOIN warehouses w ON w.id = g.warehouse_id
         JOIN warehouse_groups wg ON wg.id = r.warehouse_group_id
         JOIN sales_contracts sc ON sc.id = r.sales_contract_id JOIN customers customer ON customer.id = sc.customer_id
         JOIN users c ON c.id = g.created_by
         LEFT JOIN users a ON a.id = g.assigned_approver_id
         LEFT JOIN users draft ON draft.id = g.draft_approver_id
         LEFT JOIN gi_workflow_nodes node ON node.gi_id = g.id AND node.round = g.approval_round
         LEFT JOIN users acted ON acted.id = node.actor_id
        WHERE g.id = $1`,
      [id],
    );
    if (!gi) throw new NotFoundException();
    const priced = canViewPrice(user, 'GI');
    const costed = priced && gi.approvalStatus !== 'CANCELED'; // BA A: a canceled GI carries no value
    // F03/F07: a draft keeps its chosen SNs and lots without reserving them; flag those no longer available here.
    const editable = editableStatuses.includes(gi.approvalStatus);
    if (!await SalesContractFacade.canRead(this.ds.manager, scope, gi.salesContractId)) this.redactContract(gi);
    if (!await inScope(this.ds.manager, await issueRequestScope(this.ds.manager, scope), 'GIR.VIEW', GIR_SCOPE, gi.goodsIssueRequestId)) {
      gi.warehouseGroupName = null;
      gi.category = null;
    }
    const lines = await this.ds.query(
      `SELECT l.id, l.goods_issue_request_line_id AS "goodsIssueRequestLineId", p.part_number AS "partNumber", p.name AS "productName",
              rl.purchase_requisition_line_id AS "prLineId", pr.id AS "prId", pr.document_number AS "prNumber",
              (SELECT COUNT(*)::int FROM goods_issue_request_lines earlier
                WHERE earlier.goods_issue_request_id = $2 AND earlier.id <= l.goods_issue_request_line_id) AS "requestLineNumber",
              p.is_serial_tracked AS "isSerialTracked", u.code AS uom, l.quantity,
              COALESCE((SELECT json_agg(json_build_object('goodsReceiptDetailId', s.goods_receipt_detail_id, 'serialNumber', s.serial_number,
                          'goodsReceiptId', gr.id, 'goodsReceiptNumber', gr.document_number${costed ? `, 'unitCost', ${lotUnitCost('gl.id')}` : ''}${editable ? `,
                          'unavailable', NOT EXISTS (SELECT 1 FROM inventory_serials ins WHERE ins.goods_receipt_detail_id = s.goods_receipt_detail_id
                            AND ins.status = 'IN_STOCK' AND ins.warehouse_id = $3)` : ''}) ORDER BY s.id)
                          FROM goods_issue_serials s JOIN goods_receipt_details gd ON gd.id = s.goods_receipt_detail_id
                          JOIN goods_receipt_lines gl ON gl.id = gd.goods_receipt_line_id
                          JOIN goods_receipts gr ON gr.id = gl.goods_receipt_id WHERE s.goods_issue_line_id = l.id), '[]') AS serials,
              COALESCE((SELECT json_agg(json_build_object('inventoryLotId', lot.id, 'quantity', x.quantity, 'goodsReceiptNumber', gr.document_number,
                                                          'goodsReceiptId', gr.id, 'receivedAt', lot.approved_at${costed ? `, 'unitCost', ${lotUnitCost()}` : ''}${editable ? `,
                                                          'availableQuantity', trim_scale(lot.on_hand_quantity - lot.reserved_quantity)::text,
                                                          'unavailable', lot.on_hand_quantity - lot.reserved_quantity < x.quantity` : ''}) ORDER BY lot.approved_at, lot.id)
                          FROM goods_issue_line_lots x JOIN inventory_lots lot ON lot.id = x.inventory_lot_id ${LOT_JOINS}
                         WHERE x.goods_issue_line_id = l.id), '[]') AS lots
         FROM goods_issue_lines l JOIN products p ON p.id = l.product_id JOIN units_of_measure u ON u.id = p.unit_of_measure_id
         JOIN goods_issue_request_lines rl ON rl.id = l.goods_issue_request_line_id
         JOIN purchase_requisition_lines pl ON pl.id = rl.purchase_requisition_line_id
         JOIN purchase_requisitions pr ON pr.id = pl.purchase_requisition_id
        WHERE l.goods_issue_id = $1 ORDER BY l.id`,
      editable ? [id, gi.goodsIssueRequestId, gi.warehouseId] : [id, gi.goodsIssueRequestId],
    );
    await this.redactPr(this.ds.manager, scope, lines);
    const valuation = costed
      ? await this.valuation(id, gi.approvalStatus, gi.warehouseId, lines) : undefined;
    const canOwn = gi.createdBy === user.id && matchesDraft(scope, 'GI.CREATE', { creatorId: gi.createdBy });
    const canEdit = canOwn && scope.warehouseIds.includes(gi.warehouseId) && editableStatuses.includes(gi.approvalStatus);
    const { canCancel, canRecall } = giLeaveFlags(gi.approvalStatus, canOwn);
    const canApprove = gi.approvalStatus === 'WAITING_FOR_APPROVE' && gi.assignedApproverId === user.id
      && (await this.approvalCandidates(this.ds.manager, gi.createdBy, gi.warehouseId, user.id)).length > 0;
    const currentApprover = gi.assignedApproverId ?? (editableStatuses.includes(gi.approvalStatus) ? gi.draftApproverId : null);
    const approverRole = currentApprover ? (await grantRole(this.ds.manager, currentApprover, 'GI.APPROVE'))?.role : undefined;
    const [notes, history] = await Promise.all([
      documentPage(this.ds.manager, 'GI', id, 'notes'),
      documentPage(this.ds.manager, 'GI', id, 'history'),
    ]);
    const canReassign = gi.approvalStatus === 'WAITING_FOR_APPROVE' && await inScope(this.ds.manager, scope, 'GI.REASSIGN', GI_SCOPE, id);
    return { ...gi, ...valuation, canViewPrice: priced, approverRole, step: stepOf(gi.approvalStatus), canEdit, canCancel, canRecall, canApprove, canReassign, lines, notes: notes.items, notesCursor: notes.nextCursor,
      history: history.items, historyCursor: history.nextCursor };
  }

  async records(user: CurrentUser, id: number, kind: 'notes' | 'history', before?: number) {
    const manager = this.ds.manager;
    await assertCanRead(manager, await loadDataScope(manager, user.id), 'GI.VIEW', GI_SCOPE, id);
    return documentPage(manager, 'GI', id, kind, before);
  }

  note(user: CurrentUser, id: number, body: string) {
    return this.ds.transaction(async manager => {
      await assertCanRead(manager, await loadDataScope(manager, user.id, true), 'GI.VIEW', GI_SCOPE, id);
      if (!body.trim()) throw new BusinessError('NOTE_REQUIRED', 'A note is required');
      await insertNote(manager, 'GI', id, user.id, body.trim());
    });
  }

  dossier(user: CurrentUser, id: number | null, warehouseId?: number) {
    return this.ds.transaction('REPEATABLE READ', async manager => {
      const canManage = await this.dossierAccess(manager, user, id, warehouseId);
      return id === null ? { ...await dossierTemplate(manager, 'GI'), canManage } : this.readDossier(manager, id, canManage);
    });
  }

  saveDossier(user: CurrentUser, id: number, body: DossierUpdate) {
    return this.ds.transaction(async manager => {
      await this.assertDossierAccess(manager, await loadDataScope(manager, user.id, true), id);
      const doc = await wf.lockDocument(manager, 'GI', id);
      if (doc.approval_status === 'CANCELED') {
        throw new BusinessError('PO_DOSSIER_CANCELED', 'Canceled documents cannot be changed', HttpStatus.CONFLICT);
      }
      await this.writeDossier(manager, id, user.id, body);
      return this.readDossier(manager, id, true);
    });
  }

  async stageDossier(user: CurrentUser, id: number | null, typeId: number | null, session: string,
    file: IncomingDossierFile, warehouseId?: number) {
    const dossier = await this.dossier(user, id, warehouseId);
    if (!dossier.canManage) throw new ForbiddenException('Missing permission: GI.DOSSIER_MANAGE');
    if (typeId !== null && !dossier.rows.some(row => row.dossierTypeId === typeId)) throw new NotFoundException();
    return this.dossiers.stage(user.id, this.dossierContext(id, session, warehouseId), typeId, file);
  }

  downloadDossier(user: CurrentUser, id: number | null, fileId: number, session?: string, warehouseId?: number) {
    return this.ds.transaction('REPEATABLE READ', async manager => {
      const canManage = await this.dossierAccess(manager, user, id, warehouseId);
      if (id === null && !canManage) throw new ForbiddenException('Missing permission: GI.DOSSIER_MANAGE');
      return this.dossiers.download(manager, 'GI', id, fileId, session && canManage
        ? { actor: user.id, context: this.dossierContext(id, session, warehouseId) } : undefined);
    });
  }

  private async dossierAccess(manager: EntityManager, user: CurrentUser, id: number | null, warehouseId?: number) {
    const scope = await loadDataScope(manager, user.id);
    if (id === null) {
      if (warehouseId === undefined) throw new ForbiddenException();
      this.assertAssignedWarehouse(scope, warehouseId);
      this.assertCreate(scope, user.id, warehouseId);
      return matchesDraft(scope, 'GI.DOSSIER_MANAGE', { creatorId: user.id, warehouseId });
    }
    await assertCanRead(manager, scope, 'GI.VIEW', GI_SCOPE, id);
    const doc = await this.peek(manager, id);
    return doc.approval_status !== 'CANCELED' && await inScope(manager, scope, 'GI.DOSSIER_MANAGE', GI_SCOPE, id);
  }

  private assertDossierAccess(manager: EntityManager, scope: DataScope, id: number) {
    return assertCanAct(manager, scope, 'GI.VIEW', 'GI.DOSSIER_MANAGE', GI_SCOPE, id);
  }

  private dossierContext(id: number | null, session?: string, warehouseId?: number) {
    return `GI:${id ?? `new:${warehouseId}`}:${session?.toLowerCase() ?? ''}`;
  }

  private async readDossier(manager: EntityManager, id: number, canManage: boolean) {
    return { rows: await this.dossiers.list(manager, 'GI', id), supplements: await this.dossiers.supplements(manager, 'GI', id), canManage };
  }

  private async writeDossier(manager: EntityManager, id: number, actor: number, body: DossierUpdate, newWarehouseId?: number) {
    const creating = newWarehouseId !== undefined;
    const context = this.dossierContext(creating ? null : id, body.sessionKey, newWarehouseId);
    await this.dossiers.save(manager, 'GI', id, actor, context, body.rows, creating);
    if (body.added?.length || body.removed?.length) {
      await this.dossiers.saveSupplements(manager, 'GI', id, actor, context, body.added ?? [], body.removed ?? []);
    }
  }

  private assertCreate(scope: DataScope, creatorId: number, warehouseId: number) {
    if (!canAccessDraft(scope, 'GI.VIEW', 'GI.CREATE', { creatorId, warehouseId })) {
      throw new ForbiddenException('Out of scope: GI.CREATE');
    }
  }

  private assertAssignedWarehouse(scope: DataScope, warehouseId: number) {
    if (!scope.warehouseIds.includes(warehouseId)) throw new ForbiddenException('Warehouse is outside your scope');
  }

  private async approvalCandidates(m: EntityManager, creatorId: number, warehouseId: number, candidateId?: number) {
    const [warehouse] = await m.query('SELECT branch_id FROM warehouses WHERE id = $1', [warehouseId]);
    if (!warehouse?.branch_id) return [];
    const candidates = (await eligibleGroupOptions(m, 'GI_APPROVE', '', candidateId, warehouse.branch_id))
      .filter(candidate => candidate.id !== creatorId);
    const grants = await loadDataScopes(m, candidates.map(candidate => candidate.id));
    return candidates.filter((candidate, index) => {
      const projected = { creatorId, warehouseId, assigneeIds: [candidate.id] };
      return matchesDraft(grants[index], 'GI.APPROVE', projected) && matchesDraft(grants[index], 'GI.VIEW', projected);
    });
  }

  private async assertApproval(m: EntityManager, scope: DataScope, doc: wf.DocHeader, user: CurrentUser) {
    wf.assertAssignedApprover(doc, user);
    await assertCanRead(m, scope, 'GI.VIEW', GI_SCOPE, doc.id);
    const candidates = await this.approvalCandidates(m, doc.created_by, doc.warehouse_id!, user.id);
    if (!candidates.length) throw new ForbiddenException('Approver is no longer eligible for this goods issue');
  }

  // ---------- internals ----------

  private async peek(m: EntityManager, id: number) {
    const [doc] = await m.query(`SELECT * FROM goods_issues WHERE id = $1`, [id]);
    if (!doc) throw new NotFoundException(`GI ${id} not found`);
    return doc as GiHeader & { goods_issue_request_id: number; warehouse_id: number };
  }

  private async lockGir(m: EntityManager, girId: number) {
    const [gir] = await m.query(
      `SELECT approval_status, execution_status, warehouse_group_id, sales_contract_id
         FROM goods_issue_requests WHERE id = $1 FOR UPDATE`,
      [girId],
    );
    if (!gir) throw new NotFoundException('GIR not found');
    return gir as { approval_status: string; execution_status: string; warehouse_group_id: number; sales_contract_id: number };
  }

  /** GIR must be APPROVED and not COMPLETED to create/edit/submit GIs (03 §10.3). */
  private async lockOpenGir(m: EntityManager, girId: number, scope: DataScope) {
    const gir = await this.lockGir(m, girId);
    await this.assertGirReadable(m, scope, girId);
    if (gir.approval_status !== 'APPROVED') throw new BusinessError('SOURCE_NOT_APPROVED', 'Goods issues need an APPROVED request');
    if (gir.execution_status === 'COMPLETED') throw new BusinessError('GIR_COMPLETED', 'The request is completed; no new goods issues', HttpStatus.CONFLICT);
    return gir;
  }

  private async assertGirReadable(m: EntityManager, scope: DataScope, girId: number) {
    if (!(await inScope(m, await issueRequestScope(m, scope), 'GIR.VIEW', GIR_SCOPE, girId))) {
      throw new ForbiddenException('Out of scope: GIR.VIEW');
    }
  }

  private async assertIssueWarehouse(m: EntityManager, groupId: number, warehouseId: number, lock = true) {
    const [warehouse] = await m.query('SELECT warehouse_group_id, is_active FROM warehouses WHERE id = $1' + (lock ? ' FOR SHARE' : ''), [warehouseId]);
    if (!warehouse?.is_active || warehouse.warehouse_group_id !== groupId) {
      throw new BusinessError('WAREHOUSE_NOT_IN_PROJECT_GROUP', 'Choose an active warehouse from the request warehouse group');
    }
  }

  private async assertNewLinesHaveStock(m: EntityManager, giId: number, warehouseId: number,
    previous: { lineId: number; quantity: string }[] = []) {
    const [line] = await m.query(
      `SELECT il.goods_issue_request_line_id AS id
         FROM goods_issue_lines il
         JOIN goods_issue_request_lines rl ON rl.id = il.goods_issue_request_line_id
         LEFT JOIN jsonb_to_recordset($3::jsonb) AS old("lineId" int, quantity numeric) ON old."lineId" = rl.id
        WHERE il.goods_issue_id = $1 AND il.quantity > COALESCE(old.quantity, 0)
          AND il.quantity > (
          SELECT COALESCE(SUM(lot.on_hand_quantity - lot.reserved_quantity), 0) FROM inventory_lots lot
           WHERE lot.warehouse_id = $2 AND lot.product_id = il.product_id
             AND lot.purchase_requisition_line_id = rl.purchase_requisition_line_id
        )
        LIMIT 1`,
      [giId, warehouseId, JSON.stringify(previous)],
    );
    if (line) throw new BusinessError('INSUFFICIENT_AVAILABLE_STOCK', `GIR line ${line.id}: issue quantity exceeds stock available from this source`, HttpStatus.CONFLICT);
  }

  private async writeLines(m: EntityManager, giId: number, girId: number, warehouseId: number, lines: GiLineInput[]) {
    if (lines.length === 0) throw new BusinessError('GI_EMPTY', 'The goods issue has no lines');
    if (new Set(lines.map(line => line.goodsIssueRequestLineId)).size !== lines.length) {
      throw new BusinessError('GI_DUPLICATE_SOURCE_LINE', 'Each goods issue request line can be selected only once');
    }
    for (const [index, l] of lines.entries()) {
      if (!isQuantity(l.quantity)) throw new BusinessError('INVALID_QUANTITY', 'Issue quantity must be from 0.01 to 999999999.99 with at most 2 decimal places');
      const [gl] = await m.query(
        `SELECT l.product_id, l.purchase_requisition_line_id, p.is_serial_tracked FROM goods_issue_request_lines l JOIN products p ON p.id = l.product_id
          WHERE l.id = $1 AND l.goods_issue_request_id = $2`,
        [l.goodsIssueRequestLineId, girId],
      );
      if (!gl) throw new BusinessError('SOURCE_LINE_MISMATCH', `GIR line ${l.goodsIssueRequestLineId} does not belong to the request`);
      await ProductUsage.markUsed(m, gl.product_id, { stock: true, existingReference: true });
      const [line] = await m.query(
        `INSERT INTO goods_issue_lines (goods_issue_id, goods_issue_request_line_id, product_id, quantity) VALUES ($1, $2, $3, $4) RETURNING id`,
        [giId, l.goodsIssueRequestLineId, gl.product_id, l.quantity],
      );
      if (!gl.is_serial_tracked) {
        await this.writeLots(m, line.id, gl, warehouseId, l, index);
        continue;
      }
      if (l.lots?.length) throw new BusinessError('GI_LOT_SELECTION_MISMATCH', 'Serial-tracked lines take their lots from the chosen serials');
      const detailIds = [...new Set(l.goodsReceiptDetailIds ?? [])];
      if (detailIds.length > l.quantity) throw new BusinessError('GI_SERIAL_COUNT_MISMATCH', 'More serial numbers selected than the quantity');
      if (!detailIds.length) continue;
      // FOR SHARE on the serials: serializes with GR recall and with other GIs reserving them (B26).
      const serials: { goods_receipt_detail_id: number; serial_number: string; product_id: number; warehouse_id: number; status: string; pr_line: number }[] = await m.query(
        `SELECT s.goods_receipt_detail_id, s.serial_number, s.product_id, s.warehouse_id, s.status, lot.purchase_requisition_line_id AS pr_line
           FROM inventory_serials s JOIN goods_receipt_details d ON d.id = s.goods_receipt_detail_id
           JOIN inventory_lots lot ON lot.goods_receipt_line_id = d.goods_receipt_line_id
          WHERE s.goods_receipt_detail_id = ANY($1) ORDER BY s.id FOR SHARE OF s`,
        [detailIds],
      );
      for (const d of detailIds) {
        const s = serials.find((x) => x.goods_receipt_detail_id === d);
        // An SN only on a GR detail (pending/recalled GR) is not available (03 §4, D10).
        if (!s || s.product_id !== gl.product_id || s.warehouse_id !== warehouseId || s.status !== 'IN_STOCK') {
          throw Object.assign(new BusinessError('SN_NOT_AVAILABLE', `Serial ${s?.serial_number ?? `#${d}`} is not available for this product in this warehouse`, HttpStatus.CONFLICT),
            { fieldIssue: { index, field: 'allocation' } });
        }
        if (s.pr_line !== gl.purchase_requisition_line_id) {
          throw new BusinessError('STOCK_OUT_OF_SCOPE', `Serial ${s.serial_number} was not bought for this PR line`, HttpStatus.CONFLICT);
        }
        await m.query(`INSERT INTO goods_issue_serials (goods_issue_line_id, goods_receipt_detail_id, serial_number) VALUES ($1, $2, $3)`, [
          line.id, d, s.serial_number,
        ]);
      }
    }
  }

  /**
   * A draft can save a partial lot selection. Submit checks that the selected quantities
   * add up to the line and verifies free stock under the lot locks.
   */
  private async writeLots(m: EntityManager, giLineId: number, gl: { product_id: number; purchase_requisition_line_id: number },
    warehouseId: number, l: GiLineInput, index: number) {
    const lots = l.lots ?? [];
    const ids = lots.map((x) => x.inventoryLotId);
    if (l.goodsReceiptDetailIds?.length) throw new BusinessError('SERIAL_NOT_TRACKED', 'This product is not serial tracked');
    if (new Set(ids).size !== ids.length || lots.some((x) => !isQuantity(x.quantity))
      || sumHundredths(lots.map((x) => x.quantity)) > quantityHundredths(l.quantity)) {
      throw new BusinessError('GI_LOT_SELECTION_MISMATCH', `GIR line ${l.goodsIssueRequestLineId}: choose distinct lots up to ${l.quantity}`);
    }
    if (!lots.length) return;
    // FOR SHARE: serializes with a concurrent submit reserving the same lot (same lock as the SN check above).
    const valid: { id: number; free: string; gr: string }[] = await m.query(
      `SELECT l.id, l.on_hand_quantity - l.reserved_quantity AS free, gr.document_number AS gr
         FROM inventory_lots l JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
        WHERE l.id = ANY($1) AND l.warehouse_id = $2 AND l.product_id = $3 AND l.purchase_requisition_line_id = $4 FOR SHARE OF l`,
      [ids, warehouseId, gl.product_id, gl.purchase_requisition_line_id],
    );
    if (valid.length !== ids.length) {
      throw new BusinessError('STOCK_OUT_OF_SCOPE', `GIR line ${l.goodsIssueRequestLineId}: a chosen lot was not bought for this PR line in this warehouse`, HttpStatus.CONFLICT);
    }
    // INV5.6 D1: a draft never holds more of a lot than it has free now, like an SN no longer in stock (F03). Nothing is reserved.
    const short = valid.find(lot => quantityHundredths(lots.find(x => x.inventoryLotId === lot.id)!.quantity) > quantityHundredths(lot.free));
    if (short) {
      throw Object.assign(new BusinessError('INSUFFICIENT_AVAILABLE_STOCK', `Lot of ${short.gr} has ${Number(short.free)} available`, HttpStatus.CONFLICT),
        { fieldIssue: { index, field: 'allocation' } });
    }
    for (const x of lots) {
      await m.query(`INSERT INTO goods_issue_line_lots (goods_issue_line_id, inventory_lot_id, quantity) VALUES ($1, $2, $3)`, [giLineId, x.inventoryLotId, x.quantity]);
    }
  }

  /** Σ GI (WAITING + APPROVED, plus this GI when `includeThis`) per GIR line ≤ GIR line quantity (03 §4). */
  private async checkGirRemaining(m: EntityManager, giId: number, includeThis: boolean) {
    const rows: { id: number; quantity: string; used: string }[] = await m.query(
      `SELECT rl.id, rl.quantity, COALESCE(SUM(gl.quantity) FILTER (
                WHERE g.approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED') OR ($2 AND g.id = $1)), 0) AS used
         FROM goods_issue_request_lines rl
         LEFT JOIN goods_issue_lines gl ON gl.goods_issue_request_line_id = rl.id
         LEFT JOIN goods_issues g ON g.id = gl.goods_issue_id
        WHERE rl.id IN (SELECT goods_issue_request_line_id FROM goods_issue_lines WHERE goods_issue_id = $1)
        GROUP BY rl.id, rl.quantity`,
      [giId, includeThis],
    );
    const over = rows.find((r) => Number(r.used) > Number(r.quantity));
    if (over) throw new BusinessError('GIR_QUANTITY_EXCEEDED', `GIR line ${over.id}: ${Number(over.used)} > requested ${Number(over.quantity)}`);
  }

  private async items(m: EntityManager, giId: number): Promise<(IssueItem & { serialTracked: boolean })[]> {
    const rows: { id: number; product_id: number; quantity: string; is_serial_tracked: boolean; details: number[] | null; pr_line: number;
      lots: { lotId: number; quantity: number }[] | null }[] = await m.query(
      `SELECT l.id, l.product_id, l.quantity, p.is_serial_tracked, rl.purchase_requisition_line_id AS pr_line,
              (SELECT array_agg(s.goods_receipt_detail_id ORDER BY s.goods_receipt_detail_id) FROM goods_issue_serials s WHERE s.goods_issue_line_id = l.id) AS details,
              (SELECT json_agg(json_build_object('lotId', x.inventory_lot_id, 'quantity', x.quantity) ORDER BY x.inventory_lot_id)
                 FROM goods_issue_line_lots x WHERE x.goods_issue_line_id = l.id) AS lots
         FROM goods_issue_lines l JOIN products p ON p.id = l.product_id
         JOIN goods_issue_request_lines rl ON rl.id = l.goods_issue_request_line_id
        WHERE l.goods_issue_id = $1 ORDER BY l.id`,
      [giId],
    );
    return rows.map((r) => ({
      productId: r.product_id, quantity: Number(r.quantity), sourceLineId: r.id, serialTracked: r.is_serial_tracked, serialDetailIds: r.details ?? [],
      purchaseRequisitionLineId: r.pr_line, lots: r.lots ?? [],
    }));
  }
}
