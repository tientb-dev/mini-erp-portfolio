import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { InventoryFacade, IssueItem } from '../inventory/inventory.service';
import { ProductUsage } from '../master-data/product-usage';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import { assertCanRead, canAccessDraft, inScope, DataScope, hasPermission, loadDataScope, loadDataScopes, matchesDraft, scopeFilter } from '../identity/data-scope';
import { eligibleGroupOptions } from '../workflow/candidate-eligibility';
import { GIR_SCOPE, GI_SCOPE, issueRequestScope } from './outbound-read';
import { assertSerialQuantities, isQuantity, quantityHundredths, sumHundredths } from '../../common/quantity';

const GI_SERIAL_LINES = 'FROM goods_issue_lines l JOIN products p ON p.id = l.product_id WHERE l.goods_issue_id = $1';

/**
 * A GI line issues the goods bought for its GIR line's PR line ("mua cho nhu cầu nào xuất đúng nhu cầu đó", OA6.3c):
 * bulk lines name the lots and quantities (`lots`), serial lines name the serials; both must come from lots of that PR
 * line in the selected issue warehouse.
 */
export interface GiLineInput { goodsIssueRequestLineId: number; quantity: number; goodsReceiptDetailIds?: number[]; lots?: { inventoryLotId: number; quantity: number }[] }

/** Lot columns shown when picking or reviewing lots. */
const LOT_COLUMNS = `lot.id AS "inventoryLotId", gr.document_number AS "goodsReceiptNumber", lot.approved_at AS "receivedAt",
  lot.received_quantity AS "receivedQuantity", lot.on_hand_quantity - lot.reserved_quantity AS "availableQuantity"`;
const LOT_JOINS = `JOIN goods_receipt_lines grl ON grl.id = lot.goods_receipt_line_id JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id`;

/**
 * GI (03 §4): from an APPROVED, not completed GIR, in one warehouse belonging to its group. Submit reserves quantity + SNs, approve issues
 * them, reject/recall releases. Every GI write locks the parent GIR row first, then inventory rows.
 */
@Injectable()
export class GiService {
  constructor(private readonly ds: DataSource) {}

  create(user: CurrentUser, girId: number, warehouseId: number, lines: GiLineInput[]) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const gir = await this.lockOpenGir(m, girId, scope);
      this.assertAssignedWarehouse(scope, warehouseId);
      this.assertCreate(scope, user.id, warehouseId);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, warehouseId);
      const number = await wf.nextDocumentNumber(m, 'GI');
      const [gi] = await m.query(
        `INSERT INTO goods_issues (document_number, goods_issue_request_id, warehouse_id, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
        [number, girId, warehouseId, user.id],
      );
      await this.writeLines(m, gi.id, girId, warehouseId, lines);
      await this.checkGirRemaining(m, gi.id, true);
      await assertSerialQuantities(m, GI_SERIAL_LINES, [gi.id]);
      return { id: gi.id as number, documentNumber: number };
    });
  }

  /** Replace lines and SN selection of a DRAFT/REJECTED GI (selection does not reserve; 03 §4). */
  update(user: CurrentUser, id: number, version: number, lines: GiLineInput[]) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      const gir = await this.lockOpenGir(m, head.goods_issue_request_id, scope);
      const doc = await wf.lockDocument(m, 'GI', id);
      this.assertAssignedWarehouse(scope, head.warehouse_id);
      this.assertCreate(scope, doc.created_by, doc.warehouse_id!);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, head.warehouse_id);
      wf.assertVersion(doc, version);
      await m.query(`DELETE FROM goods_issue_serials WHERE goods_issue_line_id IN (SELECT id FROM goods_issue_lines WHERE goods_issue_id = $1)`, [id]);
      await m.query(`DELETE FROM goods_issue_line_lots WHERE goods_issue_line_id IN (SELECT id FROM goods_issue_lines WHERE goods_issue_id = $1)`, [id]);
      await m.query(`DELETE FROM goods_issue_lines WHERE goods_issue_id = $1`, [id]);
      await this.writeLines(m, id, head.goods_issue_request_id, head.warehouse_id, lines);
      await m.query(`UPDATE goods_issues SET version = version + 1, updated_at = now() WHERE id = $1`, [id]);
      await this.checkGirRemaining(m, id, true);
      await assertSerialQuantities(m, GI_SERIAL_LINES, [id]);
    });
  }

  /** Re-checks GIR remaining, available stock and SNs, then reserves — all in one transaction (03 §7, D08). */
  submit(user: CurrentUser, id: number, approverId: number) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      const gir = await this.lockOpenGir(m, head.goods_issue_request_id, scope);
      const doc = await wf.lockDocument(m, 'GI', id);
      this.assertAssignedWarehouse(scope, head.warehouse_id);
      this.assertCreate(scope, doc.created_by, doc.warehouse_id!);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, head.warehouse_id);
      const items = await this.items(m, id);
      if (!items.length) throw new BusinessError('GI_EMPTY', 'The goods issue has no lines');
      for (const i of items) {
        if (i.serialTracked && i.serialDetailIds.length !== i.quantity) {
          throw new BusinessError('GI_SERIAL_COUNT_MISMATCH', `Line ${i.sourceLineId}: select exactly ${i.quantity} serial number(s)`);
        }
      }
      const candidates = await this.approvalCandidates(m, doc.created_by, doc.warehouse_id!, approverId);
      if (!candidates.length) throw new BusinessError('WORKFLOW_NO_ELIGIBLE_CANDIDATE', 'Choose an eligible approver for the warehouse branch');
      await wf.setStatus(m, 'GI', doc, 'WAITING_FOR_APPROVE', ', assigned_approver_id = $3', [approverId]);
      await wf.record(m, 'GI', id, 'SUBMIT', user.id);
      await this.checkGirRemaining(m, id, false);
      await assertSerialQuantities(m, GI_SERIAL_LINES, [id]);
      await InventoryFacade.reserve(m, doc.warehouse_id!, items);
    });
  }

  /** Reservation → issue; GIR becomes IN_PROGRESS. A repeated approve fails on status (no double issue). */
  approve(user: CurrentUser, id: number) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      const gir = await this.lockGir(m, head.goods_issue_request_id);
      const doc = await wf.lockDocument(m, 'GI', id);
      await this.assertIssueWarehouse(m, gir.warehouse_group_id, head.warehouse_id);
      await this.assertApproval(m, scope, doc, user);
      await this.checkGirRemaining(m, id, false);
      await wf.approve(m, 'GI', doc, user);
      await InventoryFacade.issue(m, doc.warehouse_id!, await this.items(m, id));
      await m.query(
        `UPDATE goods_issue_requests SET execution_status = 'IN_PROGRESS' WHERE id = $1 AND execution_status = 'NOT_STARTED'`,
        [head.goods_issue_request_id],
      );
    });
  }

  /** reject (approver) / recall (creator) release the reservation; cancel only for DRAFT/REJECTED (nothing reserved). */
  decide(action: 'reject' | 'recall' | 'cancel', user: CurrentUser, id: number, reason?: string) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      const head = await this.peek(m, id);
      await this.lockGir(m, head.goods_issue_request_id);
      const doc = await wf.lockDocument(m, 'GI', id);
      if (action === 'reject') await this.assertApproval(m, scope, doc, user);
      else this.assertCreate(scope, doc.created_by, doc.warehouse_id!);
      if (action !== 'cancel' && !reason?.trim()) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
      if (action === 'cancel') return wf.cancel(m, 'GI', doc, user);
      if (action === 'reject') await wf.reject(m, 'GI', doc, user, reason!);
      if (action === 'recall') await wf.recallPending(m, 'GI', doc, user, reason!);
      await InventoryFacade.release(m, doc.warehouse_id!, await this.items(m, id));
    });
  }

  async approvers(user: CurrentUser, id: number) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const scope = await loadDataScope(m, user.id);
      const doc = await this.peek(m, id);
      await assertCanRead(m, scope, 'GI.VIEW', GI_SCOPE, id);
      this.assertCreate(scope, doc.created_by, doc.warehouse_id);
      return this.approvalCandidates(m, doc.created_by, doc.warehouse_id);
    });
  }

  /** IN_STOCK serials of lots bought for the GIR line's PR line in the GIR warehouse (selection candidates). */
  async availableSerials(user: CurrentUser, girLineId: number, warehouseId: number) {
    const line = await this.girLine(user, girLineId, warehouseId);
    return this.ds.query(
      `SELECT s.goods_receipt_detail_id AS "goodsReceiptDetailId", s.serial_number AS "serialNumber", lot.id AS "inventoryLotId",
              gr.document_number AS "goodsReceiptNumber"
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
   * (D11-N: the UI pre-fills a single lot, the user confirms). Read-only: submit re-checks under locks.
   */
  async availableLots(user: CurrentUser, girLineId: number, warehouseId: number) {
    const line = await this.girLine(user, girLineId, warehouseId);
    return this.ds.query(
      `SELECT ${LOT_COLUMNS} FROM inventory_lots lot ${LOT_JOINS}
        WHERE lot.warehouse_id = $1 AND lot.product_id = $2 AND lot.purchase_requisition_line_id = $3 AND lot.on_hand_quantity > lot.reserved_quantity
        ORDER BY lot.approved_at, lot.id`,
      [warehouseId, line.product_id, line.purchase_requisition_line_id],
    );
  }

  private async girLine(user: CurrentUser, girLineId: number, warehouseId: number) {
    const [line] = await this.ds.query(
      `SELECT l.product_id, l.purchase_requisition_line_id, g.warehouse_group_id, g.id AS gir_id
         FROM goods_issue_request_lines l JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id WHERE l.id = $1`,
      [girLineId],
    );
    if (!line) throw new NotFoundException();
    const scope = await loadDataScope(this.ds.manager, user.id);
    await this.assertGirReadable(this.ds.manager, scope, line.gir_id);
    this.assertAssignedWarehouse(scope, warehouseId);
    this.assertCreate(scope, user.id, warehouseId);
    await this.assertIssueWarehouse(this.ds.manager, line.warehouse_group_id, warehouseId, false);
    return line as { product_id: number; purchase_requisition_line_id: number };
  }

  async list(user: CurrentUser, assignedToMe: boolean) {
    const scope = await loadDataScope(this.ds.manager, user.id);
    const filter = scopeFilter(scope, 'GI.VIEW', GI_SCOPE.cols, 3);
    if (!filter) return [];
    return this.ds.query(
      `SELECT g.id, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus", r.document_number AS "girNumber",
              w.code AS "warehouseCode", c.full_name AS "createdByName", a.full_name AS "assignedApproverName", g.created_at AS "createdAt"
         FROM goods_issues g
         JOIN goods_issue_requests r ON r.id = g.goods_issue_request_id
         JOIN warehouses w ON w.id = g.warehouse_id
         JOIN users c ON c.id = g.created_by
         LEFT JOIN users a ON a.id = g.assigned_approver_id
        WHERE ${filter.sql}
          AND (NOT $1 OR (g.approval_status = 'WAITING_FOR_APPROVE' AND g.assigned_approver_id = $2))
        ORDER BY g.id DESC`,
      [assignedToMe, user.id, ...filter.params],
    );
  }

  async get(user: CurrentUser, id: number) {
    const scope = await loadDataScope(this.ds.manager, user.id);
    await assertCanRead(this.ds.manager, scope, 'GI.VIEW', GI_SCOPE, id);
    const [gi] = await this.ds.query(
      `SELECT g.id, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus", g.version, g.warehouse_id AS "warehouseId",
              g.goods_issue_request_id AS "goodsIssueRequestId", r.document_number AS "girNumber", r.execution_status AS "girExecutionStatus",
              w.code AS "warehouseCode", g.created_by AS "createdBy", c.full_name AS "createdByName",
              g.assigned_approver_id AS "assignedApproverId", a.full_name AS "assignedApproverName", g.created_at AS "createdAt"
         FROM goods_issues g
         JOIN goods_issue_requests r ON r.id = g.goods_issue_request_id
         JOIN warehouses w ON w.id = g.warehouse_id
         JOIN users c ON c.id = g.created_by
         LEFT JOIN users a ON a.id = g.assigned_approver_id
        WHERE g.id = $1`,
      [id],
    );
    if (!gi) throw new NotFoundException();
    const lines = await this.ds.query(
      `SELECT l.id, l.goods_issue_request_line_id AS "goodsIssueRequestLineId", p.part_number AS "partNumber", p.name AS "productName",
              p.is_serial_tracked AS "isSerialTracked", u.code AS uom, l.quantity,
              COALESCE((SELECT json_agg(json_build_object('goodsReceiptDetailId', s.goods_receipt_detail_id, 'serialNumber', s.serial_number) ORDER BY s.id)
                          FROM goods_issue_serials s WHERE s.goods_issue_line_id = l.id), '[]') AS serials,
              COALESCE((SELECT json_agg(json_build_object('inventoryLotId', lot.id, 'quantity', x.quantity, 'goodsReceiptNumber', gr.document_number,
                                                          'receivedAt', lot.approved_at) ORDER BY lot.approved_at, lot.id)
                          FROM goods_issue_line_lots x JOIN inventory_lots lot ON lot.id = x.inventory_lot_id ${LOT_JOINS}
                         WHERE x.goods_issue_line_id = l.id), '[]') AS lots
         FROM goods_issue_lines l JOIN products p ON p.id = l.product_id JOIN units_of_measure u ON u.id = p.unit_of_measure_id
        WHERE l.goods_issue_id = $1 ORDER BY l.id`,
      [id],
    );
    const canEdit = gi.createdBy === user.id && matchesDraft(scope, 'GI.CREATE', { creatorId: gi.createdBy });
    const canApprove = gi.approvalStatus === 'WAITING_FOR_APPROVE' && gi.assignedApproverId === user.id
      && (await this.approvalCandidates(this.ds.manager, gi.createdBy, gi.warehouseId, user.id)).length > 0;
    return { ...gi, canEdit, canApprove, lines, history: await wf.history(this.ds.manager, 'GI', id) };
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
    return doc as { goods_issue_request_id: number; warehouse_id: number; created_by: number };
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

  private async writeLines(m: EntityManager, giId: number, girId: number, warehouseId: number, lines: GiLineInput[]) {
    for (const l of lines) {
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
        await this.writeLots(m, line.id, gl, warehouseId, l);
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
          throw new BusinessError('SN_NOT_AVAILABLE', `Serial ${s?.serial_number ?? `#${d}`} is not available for this product in this warehouse`, HttpStatus.CONFLICT);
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
   * Bulk line: the chosen lots (distinct, whole quantities adding up to the line) must be lots of this warehouse, product and
   * PR line. Free quantity is only checked at submit, under the lot locks (a DRAFT reserves nothing).
   */
  private async writeLots(m: EntityManager, giLineId: number, gl: { product_id: number; purchase_requisition_line_id: number },
    warehouseId: number, l: GiLineInput) {
    const lots = l.lots ?? [];
    const ids = lots.map((x) => x.inventoryLotId);
    if (l.goodsReceiptDetailIds?.length) throw new BusinessError('SERIAL_NOT_TRACKED', 'This product is not serial tracked');
    if (!lots.length || new Set(ids).size !== ids.length || lots.some((x) => !isQuantity(x.quantity))
      || sumHundredths(lots.map((x) => x.quantity)) !== quantityHundredths(l.quantity)) {
      throw new BusinessError('GI_LOT_SELECTION_MISMATCH', `GIR line ${l.goodsIssueRequestLineId}: choose lots whose quantities add up to ${l.quantity}`);
    }
    const valid: { id: number }[] = await m.query(
      `SELECT id FROM inventory_lots WHERE id = ANY($1) AND warehouse_id = $2 AND product_id = $3 AND purchase_requisition_line_id = $4`,
      [ids, warehouseId, gl.product_id, gl.purchase_requisition_line_id],
    );
    if (valid.length !== ids.length) {
      throw new BusinessError('STOCK_OUT_OF_SCOPE', `GIR line ${l.goodsIssueRequestLineId}: a chosen lot was not bought for this PR line in this warehouse`, HttpStatus.CONFLICT);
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
