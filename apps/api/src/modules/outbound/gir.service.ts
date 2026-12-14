import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { ProductUsage } from '../master-data/product-usage';
import { InboundFacade } from '../inbound/inbound.service';
import { LineCategory, PrLineForIssue, ProcurementFacade } from '../procurement/procurement.service';
import { canAccessDraft, DataScope, hasPermission, loadDataScope, scopeFilter } from '../identity/data-scope';
import { SalesContractFacade, readSnapshot } from '../sales-contracts/sales-contracts.service';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import { canReadIssueRequest, GI_SCOPE } from './outbound-read';
import { assertSerialQuantities, quantityHundredths } from '../../common/quantity';

const GIR_SERIAL_LINES = 'FROM goods_issue_request_lines l JOIN products p ON p.id = l.product_id WHERE l.goods_issue_request_id = $1';

/**
 * Every GIR is issued from the PR that bought the goods for this HĐ (A: sales goods, C: materials; "mua HĐ nào xuất HĐ đó").
 * A line names one PR line (or, when retained on edit, its GIR line id); product, HĐ line and category come from the PR.
 * Issuing stock of another HĐ (former B/D, AVAILABLE_STOCK) is out of MVP and removed in OA6.3b (D01, D09-N).
 */
export interface GirLineInput { id?: number; purchaseRequisitionLineId?: number; productId?: number; quantity: number }
interface ResolvedLine { purchaseRequisitionLineId: number; salesContractLineId: number | null; productId: number; quantity: number }
interface GirHeader extends wf.DocHeader {
  category: LineCategory;
  purpose: string | null;
  sales_contract_id: number;
  warehouse_id: number;
  execution_status: string;
}

/**
 * GIR (03 §3, §10, ADR-0010). Quota per HĐ line id; GIR never reserves inventory.
 * Lock order: HĐ lines → GIR row → (GI) → inventories → serials.
 */
@Injectable()
export class GirService {
  constructor(private readonly ds: DataSource) {}

  create(user: CurrentUser, input: { salesContractId: number; warehouseId: number; lines: GirLineInput[]; purpose?: string }) {
    wf.assertWarehouse(user, input.warehouseId);
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      if (!hasPermission(scope, 'GIR.CREATE')) throw new ForbiddenException();
      await SalesContractFacade.lockReadable(m, scope, [input.salesContractId]);
      await this.assertWarehouseActive(m, input.warehouseId);
      const { lines, category } = await this.resolveLines(m, scope, input.salesContractId, input.lines);
      const purpose = await this.resolvePurpose(m, category, input.purpose, lines);
      const number = await wf.nextDocumentNumber(m, 'GIR');
      const [gir] = await m.query(
        `INSERT INTO goods_issue_requests (document_number, category, sales_contract_id, warehouse_id, purpose, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [number, category, input.salesContractId, input.warehouseId, purpose, user.id],
      );
      // A DRAFT holds no quota (CT2): it is checked at submit and at approval.
      await this.insertLines(m, gir.id, lines);
      await assertSerialQuantities(m, GIR_SERIAL_LINES, [gir.id]);
      return { id: gir.id as number, documentNumber: number };
    });
  }

  /** Replace lines of a DRAFT/REJECTED GIR (submitted GIRs are never edited directly, 03 §3). */
  /** The category follows the PR lines; purpose may change while DRAFT/REJECTED. */
  update(user: CurrentUser, id: number, version: number, lines: GirLineInput[], purpose?: string) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      if (!hasPermission(scope, 'GIR.CREATE')) throw new ForbiddenException();
      const head = await this.peek(m, id);
      wf.assertWarehouse(user, head.warehouse_id);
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
      wf.assertWarehouse(user, doc.warehouse_id);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      await m.query(`DELETE FROM goods_issue_request_lines WHERE goods_issue_request_id = $1`, [id]);
      await this.insertLines(m, id, resolved.lines);
      await assertSerialQuantities(m, GIR_SERIAL_LINES, [id]);
      const newPurpose = await this.resolvePurpose(m, resolved.category, purpose ?? doc.purpose ?? undefined, resolved.lines);
      await m.query(`UPDATE goods_issue_requests SET category = $2, purpose = $3, version = version + 1, updated_at = now() WHERE id = $1`, [
        id, resolved.category, newPurpose,
      ]);
    });
  }

  /** One approver with GIR.APPROVE in the warehouse (03 §6). */
  submit(user: CurrentUser, id: number, approverId: number) {
    return this.ds.transaction(async (m) => {
      const doc = await this.lockForDecision(m, id);
      wf.assertWarehouse(user, doc.warehouse_id);
      await this.checkBeforeApproval(m, doc, 'submit');
      return wf.submit(m, 'GIR', doc, user, approverId);
    });
  }

  /** Re-checks PR-line and HĐ-line quota, then approves. */
  approve(user: CurrentUser, id: number) {
    return this.ds.transaction(async (m) => {
      const doc = await this.lockForDecision(m, id);
      wf.assertAssignedApprover(doc, user);
      if (!user.permissions.includes('GIR.APPROVE')) throw new ForbiddenException('Missing permission: GIR.APPROVE');
      wf.assertWarehouse(user, doc.warehouse_id);
      await this.checkBeforeApproval(m, doc, 'approve');
      await wf.approve(m, 'GIR', doc, user);
    });
  }

  reject(user: CurrentUser, id: number, reason: string) {
    return this.ds.transaction(async (m) => wf.reject(m, 'GIR', (await wf.lockDocument(m, 'GIR', id)) as GirHeader, user, reason));
  }

  /** Back to DRAFT: pending any time; APPROVED only while every GI is CANCELED (03 §10.4). */
  recall(user: CurrentUser, id: number, reason: string) {
    return this.ds.transaction(async (m) => {
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      if (doc.approval_status === 'APPROVED') {
        const [open] = await m.query(`SELECT 1 FROM goods_issues WHERE goods_issue_request_id = $1 AND approval_status <> 'CANCELED'`, [id]);
        if (open || doc.execution_status !== 'NOT_STARTED') {
          throw new BusinessError('GIR_HAS_GOODS_ISSUES', 'Cancel all goods issues of this request before recalling it', HttpStatus.CONFLICT);
        }
      }
      await wf.recallPending(m, 'GIR', doc, user, reason, ['WAITING_FOR_APPROVE', 'APPROVED']);
      await m.query(`UPDATE goods_issue_requests SET assigned_approver_id = NULL WHERE id = $1`, [id]);
    });
  }

  cancel(user: CurrentUser, id: number) {
    return this.ds.transaction(async (m) => wf.cancel(m, 'GIR', await wf.lockDocument(m, 'GIR', id), user));
  }

  /**
   * "Xác nhận hoàn thành xuất" (03 §10.3): no GI may be DRAFT/WAITING/REJECTED; shortfall needs a reason; the
   * unissued part leaves the HĐ quota (quota counts issued quantity for COMPLETED GIRs). GI creation locks the
   * same GIR row, so no new GI can appear concurrently.
   */
  complete(user: CurrentUser, id: number, reason?: string) {
    return this.ds.transaction(async (m) => {
      const doc = (await wf.lockDocument(m, 'GIR', id)) as GirHeader;
      wf.assertWarehouse(user, doc.warehouse_id);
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
    });
  }

  approvers(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const doc = await this.peek(m, id);
      wf.assertWarehouse(user, doc.warehouse_id);
      wf.assertCreator(doc, user);
      return { approvers: await wf.eligibleApprovers(m, 'GIR', doc.created_by, doc.warehouse_id) };
    });
  }

  list(user: CurrentUser, assignedToMe: boolean) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const rows: { salesContractId: number }[] = await m.query(
        `SELECT g.id, g.document_number AS "documentNumber", g.category, g.approval_status AS "approvalStatus",
                g.execution_status AS "executionStatus", g.sales_contract_id AS "salesContractId",
                w.code AS "warehouseCode", c.full_name AS "createdByName", a.full_name AS "assignedApproverName", g.created_at AS "createdAt"
           FROM goods_issue_requests g
           JOIN warehouses w ON w.id = g.warehouse_id
           JOIN users c ON c.id = g.created_by
           LEFT JOIN users a ON a.id = g.assigned_approver_id
          WHERE (g.warehouse_id = ANY($1) OR g.created_by = $2 OR g.assigned_approver_id = $2)
            AND (NOT $3 OR (g.approval_status = 'WAITING_FOR_APPROVE' AND g.assigned_approver_id = $2))
          ORDER BY g.id DESC`,
        [scope.warehouseIds, user.id, assignedToMe],
      );
      const contracts = await SalesContractFacade.summaries(m, scope, rows.map(row => row.salesContractId));
      return rows.map(({ salesContractId, ...row }) => ({ ...row, salesContractNumber: contracts.get(salesContractId)?.documentNumber ?? null }));
    });
  }

  get(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const [gir] = await m.query(
        `SELECT g.id, g.document_number AS "documentNumber", g.approval_status AS "approvalStatus",
                g.execution_status AS "executionStatus", g.version, g.warehouse_id AS "warehouseId",
                g.category, g.sales_contract_id AS "salesContractId", s.document_number AS "salesContractNumber", w.code AS "warehouseCode",
                g.purpose, g.created_by AS "createdBy", c.full_name AS "createdByName", g.assigned_approver_id AS "assignedApproverId",
                a.full_name AS "assignedApproverName", g.completion_reason AS "completionReason",
                g.created_at AS "createdAt"
           FROM goods_issue_requests g
           JOIN sales_contracts s ON s.id = g.sales_contract_id
           JOIN warehouses w ON w.id = g.warehouse_id
           JOIN users c ON c.id = g.created_by
           LEFT JOIN users a ON a.id = g.assigned_approver_id
          WHERE g.id = $1`,
        [id],
      );
      if (!gir) throw new NotFoundException();
      if (!canReadIssueRequest(user.id, user.warehouseIds, gir)) {
        throw new ForbiddenException('Warehouse is outside your scope');
      }
      const lines = await m.query(
        `SELECT l.id, l.purchase_requisition_line_id AS "purchaseRequisitionLineId", pr.document_number AS "prNumber",
                l.sales_contract_line_id AS "salesContractLineId", scl.item_name AS "contractItem", scl.quantity AS "contractQuantity",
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
      const scope = await loadDataScope(m, user.id);
      const targetVisible = await SalesContractFacade.canRead(m, scope, gir.salesContractId);
      if (!targetVisible) {
        gir.salesContractId = null;
        gir.salesContractNumber = null;
      }
      const readable = await ProcurementFacade.readableLines(m, scope, lines.flatMap((line: { purchaseRequisitionLineId?: number | null }) => line.purchaseRequisitionLineId ? [line.purchaseRequisitionLineId] : []));
      let hiddenPr = false;
      for (const line of lines) {
        if (!targetVisible) {
          line.salesContractLineId = null;
          line.contractItem = null;
          line.contractQuantity = null;
        }
        if (line.purchaseRequisitionLineId && !readable.has(line.purchaseRequisitionLineId)) {
          hiddenPr = true;
          line.purchaseRequisitionLineId = null;
          line.prNumber = null;
        }
      }
      if (hiddenPr && gir.category === 'MATERIAL') gir.purpose = null;
      // First approved GR and received quantity of the PR line, for reference only (03 §3a; never a condition).
      const prLineIds: number[] = lines.flatMap((l: { purchaseRequisitionLineId: number | null }) => (l.purchaseRequisitionLineId ? [l.purchaseRequisitionLineId] : []));
      const receipts = await InboundFacade.receiptsByActualProduct(m, prLineIds);
      for (const l of lines as { purchaseRequisitionLineId: number | null; productId: number; firstGoodsReceipt?: unknown; receivedQuantity?: number | null }[]) {
        const receipt = receipts.get(`${l.purchaseRequisitionLineId}:${l.productId}`);
        l.firstGoodsReceipt = receipt?.first ?? null;
        l.receivedQuantity = l.purchaseRequisitionLineId ? receipt?.quantity ?? 0 : null;
      }
      const issueView = scopeFilter(scope, 'GI.VIEW', GI_SCOPE.cols, 2);
      const issues = await m.query(`SELECT CASE WHEN ${issueView?.sql ?? 'FALSE'} THEN g.id END AS id,
        g.document_number AS "documentNumber", g.approval_status AS "approvalStatus"
        FROM goods_issues g WHERE g.goods_issue_request_id = $1 ORDER BY g.id`, [id, ...issueView?.params ?? []]);
      const canCreateGi = gir.warehouseId != null && scope.warehouseIds.includes(gir.warehouseId)
        && canAccessDraft(scope, 'GI.VIEW', 'GI.CREATE', { creatorId: user.id, warehouseId: gir.warehouseId });
      return { ...gir, canCreateGi, lines, goodsIssues: issues, history: await wf.history(m, 'GIR', id) };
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
      await this.assertQuotaExclusion(m, user, salesContractId, excludeGirId);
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
      await this.assertQuotaExclusion(m, user, salesContractId, excludeGirId);
      const lines = await ProcurementFacade.poDoneLines(m, scope, salesContractId);
      if (!lines.length) return [];
      const used = await this.prLineUsage(m, lines.map(line => line.id), excludeGirId ?? null);
      return lines.map(line => ({ ...line, usedQuantity: used.get(line.id) ?? 0, remainingQuantity: (quantityHundredths(line.quantity) - quantityHundredths(used.get(line.id) ?? 0)) / 100 }));
    });
  }

  private async assertQuotaExclusion(m: EntityManager, user: CurrentUser, contractId: number, excludeGirId?: number) {
    if (excludeGirId === undefined) return;
    if (!Number.isSafeInteger(excludeGirId) || excludeGirId <= 0 || excludeGirId > 2147483647) throw new NotFoundException();
    const [row] = await m.query(
      `SELECT 1 FROM goods_issue_requests WHERE id = $1 AND sales_contract_id = $2
        AND created_by = $3 AND warehouse_id = ANY($4) AND approval_status IN ('DRAFT', 'REJECTED')`,
      [excludeGirId, contractId, user.id, user.warehouseIds],
    );
    if (!row) throw new NotFoundException();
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

  /** C: purpose is an optional reference, inherited from the PRs when left empty. A: none. */
  private async resolvePurpose(m: EntityManager, category: LineCategory, purpose: string | undefined, lines: ResolvedLine[]) {
    if (category !== 'MATERIAL') return null;
    const text = purpose?.trim() || null;
    if (text) return text;
    const inherited = await ProcurementFacade.purposesOf(m, lines.map((l) => l.purchaseRequisitionLineId));
    return inherited.length ? inherited.join('; ') : null;
  }

  /** PR-line quota used by GIRs that hold it (03 §10.1, CT2): WAITING/REJECTED/APPROVED (COMPLETED → issued), plus `includeGirId`. */
  private async prLineUsage(m: EntityManager, prLineIds: number[], excludeGirId: number | null, includeGirId: number | null = null) {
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
    return { ...((await wf.lockDocument(m, 'GIR', id)) as GirHeader), prLines };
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
    const used = await this.prLineUsage(m, ids, null, doc.id);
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

  private async assertWarehouseActive(m: EntityManager, warehouseId: number) {
    const [w] = await m.query(`SELECT is_active FROM warehouses WHERE id = $1 FOR SHARE`, [warehouseId]);
    if (!w?.is_active) throw new BusinessError('WAREHOUSE_NOT_FOUND', 'Warehouse not found or inactive');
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
