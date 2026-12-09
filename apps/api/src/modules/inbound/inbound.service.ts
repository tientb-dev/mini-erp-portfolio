import { DataScope, ScopeSource, assertCanAct, assertCanRead, canAccessDraft, inScope, loadDataScope, scopeFilter } from '../identity/data-scope';
import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { InventoryFacade, normalizeSerial } from '../inventory/inventory.service';
import { ProcurementFacade } from '../procurement/procurement.service';
import { SalesContractFacade, readSnapshot } from '../sales-contracts/sales-contracts.service';
import { CatalogFacade } from '../master-data/catalog.facade';
import { ProductUsage } from '../master-data/product-usage';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';

import type { ProductChangeDto } from '../../common/dto';
import { assertSerialQuantities } from '../../common/quantity';

/** QTY-001 on the GRR line's main product (set from the PO or by the mapping on this GRR). */
const GRR_SERIAL_LINES = 'FROM goods_receipt_request_lines l JOIN products p ON p.id = l.product_id WHERE l.goods_receipt_request_id = $1';

/**
 * Data Scope of GRR/GR (04 §Quyền ĐNNK và PNK, INV2.5): A/C/W columns and ASSIGNED = current assignee of a pending step or
 * anyone who approved/rejected it in any round (PO4 Refinement on the legacy one-level workflow).
 */
const inboundSource = (type: 'GRR' | 'GR', table: string, alias = 'd'): ScopeSource => ({
  from: `${table} ${alias}`, id: `${alias}.id`,
  cols: {
    creator: `${alias}.created_by`, warehouse: `${alias}.warehouse_id`,
    assigned: `(${alias}.approval_status = 'WAITING_FOR_APPROVE' AND ${alias}.assigned_approver_id = :uid) OR EXISTS (SELECT 1 FROM approval_histories h
      WHERE h.document_type = '${type}' AND h.document_id = ${alias}.id AND h.actor_id = :uid AND h.action IN ('APPROVE', 'REJECT'))`,
  },
});
const GRR_SOURCE = inboundSource('GRR', 'goods_receipt_requests');
const GR_SOURCE = inboundSource('GR', 'goods_receipts');
const GRR_VIEW = 'GRR.VIEW';
const GR_VIEW = 'GR.VIEW';
/** Source documents not readable are reported as missing (03 GRR-AUTH-01, GR-AUTH-01): 404, nothing leaked. */
async function assertReadablePo(m: EntityManager, s: DataScope, poId: number) {
  if (!(await ProcurementFacade.readablePoIds(m, s, [poId])).has(poId)) throw new NotFoundException('PO not found');
}

export interface SourceLineInput { id?: number; sourceLineId: number; quantity: number; productChange?: ProductChangeDto }

/** First approved GR of a PR line (reference shown on GIR A/C lines, 03 §3a). */
export interface FirstReceipt { goodsReceiptId: number; documentNumber: string; warehouseId: number; warehouseCode: string; approvedAt: Date }

/**
 * Facade for Outbound (read only; Inbound never depends on Outbound). Computed from the documents, nothing stored:
 * only GRs APPROVED now count, so a recalled GR disappears and the next one takes its place.
 */
export class InboundFacade {
  static async receiptsByActualProduct(m: EntityManager, prLineIds: number[]) {
    if (!prLineIds.length) return new Map<string, { first: FirstReceipt; quantity: number }>();
    const rows: (FirstReceipt & { prLineId: number; productId: number; quantity: string })[] = await m.query(`
      SELECT DISTINCT ON (pol.purchase_requisition_line_id, grl.product_id)
             pol.purchase_requisition_line_id AS "prLineId", grl.product_id AS "productId",
             gr.id AS "goodsReceiptId", gr.document_number AS "documentNumber", gr.warehouse_id AS "warehouseId",
             w.code AS "warehouseCode", gr.approved_at AS "approvedAt",
             SUM(grl.quantity) OVER (PARTITION BY pol.purchase_requisition_line_id, grl.product_id) AS quantity
        FROM goods_receipt_lines grl JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
        JOIN goods_receipt_request_lines gl ON gl.id = grl.goods_receipt_request_line_id
        JOIN purchase_order_lines pol ON pol.id = gl.purchase_order_line_id
        JOIN warehouses w ON w.id = gr.warehouse_id
       WHERE gr.approval_status = 'APPROVED' AND pol.purchase_requisition_line_id = ANY($1)
       ORDER BY pol.purchase_requisition_line_id, grl.product_id, gr.approved_at, gr.id`, [prLineIds]);
    return new Map(rows.map(({ prLineId, productId, quantity, ...first }) =>
      [`${prLineId}:${productId}`, { first, quantity: Number(quantity) }]));
  }

}
export interface DetailInput { id: number; serialNumber?: string | null; location?: string | null; warrantyInfo?: string | null }

/** GRR and GR (03 §1, §2). */
@Injectable()
export class InboundService {
  constructor(private readonly ds: DataSource) {}

  // ---------- GRR ----------

  /** GRR from one DONE PO (spec §8) and one warehouse; lines inherit PO line UoM (T7). */
  createGrr(user: CurrentUser, purchaseOrderId: number, warehouseId: number, lines: SourceLineInput[]) {
    wf.assertUniqueSourceLines(lines.map(line => line.sourceLineId));
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      await assertReadablePo(m, s, purchaseOrderId);
      // Creator need not belong to the warehouse (BA-01); the new GRR must be in their CREATE and VIEW scope.
      if (!canAccessDraft(s, GRR_VIEW, 'GRR.CREATE', { creatorId: user.id, warehouseId })) throw new ForbiddenException('Missing permission: GRR.CREATE');
      await CatalogFacade.assertActiveWarehouse(m, warehouseId);
      const [po] = await m.query(`SELECT approval_status FROM purchase_orders WHERE id = $1 FOR SHARE`, [purchaseOrderId]);
      if (!po) throw new NotFoundException('PO not found');
      if (po.approval_status !== 'DONE') throw new BusinessError('PO_SOURCE_NOT_DONE', 'GRR requires a DONE PO');
      const number = await wf.nextDocumentNumber(m, 'GRR');
      const [grr] = await m.query(
        `INSERT INTO goods_receipt_requests (document_number, purchase_order_id, warehouse_id, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
        [number, purchaseOrderId, warehouseId, user.id],
      );
      const sources = await this.lockGrrProductSources(m, purchaseOrderId);
      for (const l of lines) await this.writeGrrLine(m, grr.id, sources, l, user.id);
      await this.checkGrrLimits(m, grr.id, true);
      await assertSerialQuantities(m, GRR_SERIAL_LINES, [grr.id]);
      return { id: grr.id as number, documentNumber: number };
    });
  }

  /** New line: must be a line of the GRR PO, UoM inherited (T7). Existing line: only the quantity changes. */
  private async lockGrrProductSources(m: EntityManager, purchaseOrderId: number) {
    const lines = await ProcurementFacade.poProductsForReceipt(m, purchaseOrderId, true);
    return new Map(lines.map(line => [line.id, line]));
  }

  private async writeGrrLine(m: EntityManager, grrId: number, sources: Awaited<ReturnType<InboundService['lockGrrProductSources']>>,
    l: SourceLineInput, userId: number) {
    const source = sources.get(l.sourceLineId);
    if (!source) throw new BusinessError('SOURCE_LINE_MISMATCH', `PO line ${l.sourceLineId} does not belong to the PO`);
    let lineId: number;
    let before: { productId: number | null; partNumber: string };
    if (l.id) {
      wf.assertLineUpdated(await m.query(
        `UPDATE goods_receipt_request_lines SET quantity = $4 WHERE id = $1 AND goods_receipt_request_id = $2 AND purchase_order_line_id = $3`,
        [l.id, grrId, l.sourceLineId, l.quantity],
      ), l.id);
      const [saved] = await m.query(`SELECT product_id AS "productId", product_snapshot->>'partNumber' AS "partNumber"
        FROM goods_receipt_request_lines WHERE id = $1`, [l.id]);
      lineId = l.id;
      before = saved;
    } else {
      if (source.productId !== null) await ProductUsage.markUsed(m, source.productId, { stock: true, existingReference: true });
      const [{ id }] = await m.query(
        `INSERT INTO goods_receipt_request_lines (goods_receipt_request_id, purchase_order_line_id, unit_of_measure_id, quantity,
          product_id, product_snapshot, product_change_reason) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [grrId, l.sourceLineId, source.uomId, l.quantity, source.productId,
          { partNumber: source.partNumber, productName: source.productName }, source.productChangeReason],
      );
      lineId = id;
      before = { productId: source.productId, partNumber: source.partNumber };
    }
    if (l.productChange) {
      const snapshot = await ProcurementFacade.saveProductChange(m, { type: 'GRR', id: grrId, lineId,
        prLineId: source.prLineId, uomId: source.uomId, before, userId }, l.productChange);
      await m.query(`UPDATE goods_receipt_request_lines SET product_id = $2, product_snapshot = $3,
        product_change_reason = $4 WHERE id = $1`, [lineId, snapshot.productId, snapshot, snapshot.productChangeReason]);
    }
  }

  /**
   * Edit a DRAFT/REJECTED GRR by its creator: line quantities, add/remove PO lines. PO and warehouse stay the same.
   * Σ GRR ≤ PO is re-checked under the PO line locks (03 §1); the PO must still be DONE (source re-check).
   */
  updateGrr(user: CurrentUser, id: number, version: number, lines: SourceLineInput[]) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, "GRR", id);
      await assertCanAct(m, s, GRR_VIEW, 'GRR.CREATE', GRR_SOURCE, id);
      wf.assertEditable(doc, user, version);
      wf.assertUniqueSourceLines(lines.map(line => line.sourceLineId));
      const [{ purchase_order_id: poId }] = await m.query(`SELECT purchase_order_id FROM goods_receipt_requests WHERE id = $1`, [id]);
      await assertReadablePo(m, s, poId);
      await this.checkGrrSource(m, id);
      const sources = await this.lockGrrProductSources(m, poId);
      await wf.deleteOmittedLines(m, "goods_receipt_request_lines", "goods_receipt_request_id", id, lines.flatMap((l) => (l.id ? [l.id] : [])));
      for (const l of lines) await this.writeGrrLine(m, id, sources, l, user.id);
      await ProcurementFacade.releaseUnusedMappings(m, [...sources.values()].map(source => source.prLineId));
      await this.checkGrrLimits(m, id, true);
      await assertSerialQuantities(m, GRR_SERIAL_LINES, [id]);
      await wf.markEdited(m, "GRR", id, user.id);
    });
  }

  /** Σ GRR (WAITING + APPROVED) per PO line ≤ PO line quantity, PO lines locked in id order (03 §1, ADR-0003). */
  private async checkGrrLimits(m: EntityManager, grrId: number, includeThis: boolean) {
    const rows: { id: number; quantity: string; used: string }[] = await m.query(
      `WITH locked AS (
         SELECT pol.id, pol.quantity FROM purchase_order_lines pol
          WHERE pol.id IN (SELECT purchase_order_line_id FROM goods_receipt_request_lines WHERE goods_receipt_request_id = $1)
          ORDER BY pol.id FOR UPDATE)
       SELECT l.id, l.quantity, COALESCE(SUM(gl.quantity) FILTER (
                WHERE g.approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED') OR ($2 AND g.id = $1)), 0) AS used
         FROM locked l
         LEFT JOIN goods_receipt_request_lines gl ON gl.purchase_order_line_id = l.id
         LEFT JOIN goods_receipt_requests g ON g.id = gl.goods_receipt_request_id
        GROUP BY l.id, l.quantity`,
      [grrId, includeThis],
    );
    const over = rows.find((r) => Number(r.used) > Number(r.quantity));
    if (over) throw new BusinessError('QUANTITY_LIMIT_EXCEEDED', `GRR quantity exceeds PO line ${over.id} (${over.used} > ${over.quantity})`);
  }

  /** Every GRR line needs a main product whose UoM equals the line UoM (T1, T8). */
  private async checkGrrProducts(m: EntityManager, grrId: number) {
    const [bad] = await m.query(
      `SELECT gl.id, gl.product_id FROM goods_receipt_request_lines gl
         LEFT JOIN products p ON p.id = gl.product_id
        WHERE gl.goods_receipt_request_id = $1 AND (p.id IS NULL OR p.unit_of_measure_id <> gl.unit_of_measure_id)
        ORDER BY gl.id LIMIT 1`,
      [grrId],
    );
    if (bad?.product_id === null) throw new BusinessError('GRR_LINE_NOT_MAPPED', `GRR line ${bad.id} requires a main product`);
    if (bad) throw new BusinessError('GRR_LINE_UOM_MISMATCH', `GRR line ${bad.id}: UoM differs from the product UoM`);
  }

  submitGrr(id: number, user: CurrentUser, approverId: number) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GRR', id);
      await assertCanAct(m, s, GRR_VIEW, 'GRR.CREATE', GRR_SOURCE, id);
      await this.checkGrrSource(m, id);
      await this.checkGrrLimits(m, id, true);
      await assertSerialQuantities(m, GRR_SERIAL_LINES, [id]);
      await this.checkGrrProducts(m, id);
      await wf.submit(m, 'GRR', doc, user, approverId);
    });
  }

  approveGrr(id: number, user: CurrentUser) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GRR', id);
      await assertCanAct(m, s, GRR_VIEW, 'GRR.APPROVE', GRR_SOURCE, id);
      await this.checkGrrSource(m, id);
      await this.checkGrrLimits(m, id, false);
      await assertSerialQuantities(m, GRR_SERIAL_LINES, [id]);
      await this.checkGrrProducts(m, id);
      await wf.approve(m, 'GRR', doc, user);
    });
  }

  /** APPROVED GRRs readable in GRR.VIEW scope that have no non-canceled GR yet (03 GR-AUTH-01). */
  grrsAvailableForGr(user: CurrentUser) {
    return readSnapshot(this.ds, async m => {
      const f = scopeFilter(await loadDataScope(m, user.id), GRR_VIEW, inboundSource('GRR', '', 'g').cols);
      if (!f) return [];
      return m.query(
        `SELECT g.id, g.document_number AS "documentNumber", w.code AS "warehouseCode", po.document_number AS "poNumber"
           FROM goods_receipt_requests g
           JOIN warehouses w ON w.id = g.warehouse_id
           JOIN purchase_orders po ON po.id = g.purchase_order_id
          WHERE g.approval_status = 'APPROVED' AND ${f.sql}
            AND NOT EXISTS (SELECT 1 FROM goods_receipts r WHERE r.goods_receipt_request_id = g.id AND r.approval_status <> 'CANCELED')
          ORDER BY g.id DESC`,
        f.params,
      );
    });
  }

  // ---------- GR ----------

  /** GR inherits lines, product, quantity and warehouse from an APPROVED GRR; details are split per 03 §2. */
  createGr(user: CurrentUser, grrId: number) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const [grr] = await m.query(`SELECT approval_status, warehouse_id FROM goods_receipt_requests WHERE id = $1 FOR SHARE`, [grrId]);
      if (!grr || !(await inScope(m, s, GRR_VIEW, GRR_SOURCE, grrId))) throw new NotFoundException('GRR not found');
      if (!canAccessDraft(s, GR_VIEW, 'GR.CREATE', { creatorId: user.id, warehouseId: grr.warehouse_id })) throw new ForbiddenException('Missing permission: GR.CREATE');
      if (grr.approval_status !== 'APPROVED') throw new BusinessError('SOURCE_NOT_APPROVED', 'GR requires an APPROVED GRR');
      await this.checkGrrProducts(m, grrId);
      const [active] = await m.query(`SELECT 1 FROM goods_receipts WHERE goods_receipt_request_id = $1 AND approval_status <> 'CANCELED'`, [grrId]);
      if (active) throw new BusinessError('GR_ALREADY_EXISTS', 'This GRR already has a non-canceled GR', HttpStatus.CONFLICT);

      const number = await wf.nextDocumentNumber(m, 'GR');
      const [gr] = await m.query(
        `INSERT INTO goods_receipts (document_number, goods_receipt_request_id, warehouse_id, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
        [number, grrId, grr.warehouse_id, user.id],
      );
      const lines: { id: number; product_id: number; unit_of_measure_id: number; quantity: string; is_serial_tracked: boolean }[] = await m.query(
        `SELECT gl.id, gl.product_id, gl.unit_of_measure_id, gl.quantity, p.is_serial_tracked
           FROM goods_receipt_request_lines gl
           JOIN products p ON p.id = gl.product_id
          WHERE gl.goods_receipt_request_id = $1 ORDER BY gl.id`,
        [grrId],
      );
      for (const l of lines) {
        await ProductUsage.markUsed(m, l.product_id, { stock: true, existingReference: true });
        const [grl] = await m.query(
          `INSERT INTO goods_receipt_lines (goods_receipt_id, goods_receipt_request_line_id, product_id, unit_of_measure_id, quantity)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [gr.id, l.id, l.product_id, l.unit_of_measure_id, l.quantity],
        );
        if (l.is_serial_tracked) {
          const units = Number(l.quantity);
          if (!Number.isInteger(units)) throw new BusinessError('SERIAL_QUANTITY_NOT_INTEGER', 'Serial-tracked quantity must be a whole number');
          // N units = N detail rows with quantity 1; SNs are declared later.
          await m.query(`INSERT INTO goods_receipt_details (goods_receipt_line_id, quantity) SELECT $1, 1 FROM generate_series(1, $2)`, [grl.id, units]);
        } else {
          await m.query(`INSERT INTO goods_receipt_details (goods_receipt_line_id, quantity) VALUES ($1, $2)`, [grl.id, l.quantity]);
        }
      }
      return { id: gr.id as number, documentNumber: number };
    });
  }

  /**
   * Readable GR (GR.VIEW + scope); then the creator with GR.CREATE in scope, or GR.DECLARE_DETAILS with the GR warehouse in
   * user_warehouses (04 bảng quyền), may edit details of DRAFT/REJECTED GRs. Per-status rules: INV2.7.
   */
  updateGrDetails(id: number, user: CurrentUser, version: number, details: DetailInput[]) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GR', id);
      await assertCanRead(m, s, GR_VIEW, GR_SOURCE, id);
      const declarer = 'GR.DECLARE_DETAILS' in s.grants && s.warehouseIds.includes(doc.warehouse_id!);
      if (!(doc.created_by === user.id && await inScope(m, s, 'GR.CREATE', GR_SOURCE, id)) && !declarer) {
        throw new ForbiddenException('Only the creator or a GR detail declarer may edit details');
      }
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      for (const d of details) {
        const [row] = await m.query(
          `SELECT p.is_serial_tracked FROM goods_receipt_details d
             JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id
             JOIN products p ON p.id = l.product_id
            WHERE d.id = $1 AND l.goods_receipt_id = $2`,
          [d.id, id],
        );
        if (!row) throw new BusinessError('DETAIL_NOT_FOUND', `Detail ${d.id} does not belong to this GR`);
        const sn = row.is_serial_tracked && d.serialNumber?.trim() ? d.serialNumber.trim() : null;
        await m.query(
          `UPDATE goods_receipt_details SET serial_number = $2, normalized_serial_number = $3, location = $4, warranty_info = $5,
             updated_by = $6, updated_at = now() WHERE id = $1`,
          [d.id, sn, sn && normalizeSerial(sn), d.location ?? null, d.warrantyInfo ?? null, user.id],
        );
      }
      await m.query(`UPDATE goods_receipts SET version = version + 1, updated_at = now() WHERE id = $1`, [id]);
    });
  }

  /** Whole-document SN check: complete, unique within the GR, not already in inventory (03 §2, R5). */
  private async checkGrSerials(m: EntityManager, id: number) {
    const rows: { product_id: number; is_serial_tracked: boolean; serial_number: string | null; normalized_serial_number: string | null }[] = await m.query(
      `SELECT l.product_id, p.is_serial_tracked, d.serial_number, d.normalized_serial_number
         FROM goods_receipt_details d
         JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id
         JOIN products p ON p.id = l.product_id
        WHERE l.goods_receipt_id = $1`,
      [id],
    );
    const tracked = rows.filter((r) => r.is_serial_tracked);
    if (tracked.some((r) => !r.normalized_serial_number)) throw new BusinessError('GR_SERIAL_MISSING', 'Every serial-tracked unit needs a serial number');
    const keys = tracked.map((r) => `${r.product_id}|${r.normalized_serial_number}`);
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    if (dup) throw new BusinessError('GR_SERIAL_DUPLICATE', `Serial ${dup.split('|')[1]} appears more than once in this GR`);
    const existing = await InventoryFacade.existingSerials(m, tracked.map((r) => ({ productId: r.product_id, normalized: r.normalized_serial_number! })));
    if (existing.length) throw new BusinessError('SN_ALREADY_RECEIVED', `Serial(s) already received: ${existing.join(', ')}`, HttpStatus.CONFLICT);
  }

  submitGr(id: number, user: CurrentUser, approverId: number) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GR', id);
      await assertCanAct(m, s, GR_VIEW, 'GR.CREATE', GR_SOURCE, id);
      await this.checkGrSerials(m, id);
      await wf.submit(m, 'GR', doc, user, approverId);
    });
  }

  /**
   * Approve GR: status, inventory balances, movements and serials in ONE transaction. A duplicate SN
   * (e.g. another GR approved first, R3) throws and rolls everything back; the GR stays WAITING_FOR_APPROVE.
   */
  approveGr(id: number, user: CurrentUser) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GR', id);
      await assertCanAct(m, s, GR_VIEW, 'GR.APPROVE', GR_SOURCE, id);
      // Validates WAITING_FOR_APPROVE + assigned approver first; approved_at (FIFO key, ADR-0013) is set in the same UPDATE.
      await wf.approve(m, 'GR', doc, user, ', approved_at = now()');
      await this.checkGrSerials(m, id);
      const lines: { id: number; product_id: number; quantity: string; purchase_order_line_id: number }[] = await m.query(
        `SELECT l.id, l.product_id, l.quantity, rl.purchase_order_line_id FROM goods_receipt_lines l
           JOIN goods_receipt_request_lines rl ON rl.id = l.goods_receipt_request_line_id WHERE l.goods_receipt_id = $1 ORDER BY l.id`,
        [id],
      );
      await ProcurementFacade.applyReceipt(m, lines.map((l) => ({ purchaseOrderLineId: l.purchase_order_line_id, quantity: l.quantity })), 1);
      // Lot provenance (ADR-0013, OA6.3c): the PR line and its HĐ via the PO line, responsible sales captured now; all immutable.
      const source = await ProcurementFacade.sourceLines(m, lines.map((l) => l.purchase_order_line_id));
      const owner = await SalesContractFacade.responsibleSales(m, [...source.values()].map((x) => x.salesContractId));
      const details: { id: number; goods_receipt_line_id: number; serial_number: string | null; normalized_serial_number: string | null }[] =
        await m.query(
          `SELECT d.id, d.goods_receipt_line_id, d.serial_number, d.normalized_serial_number FROM goods_receipt_details d
             JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1`,
          [id],
        );
      await InventoryFacade.receive(
        m,
        lines.map((l) => ({
          warehouseId: doc.warehouse_id!,
          productId: l.product_id,
          quantity: l.quantity,
          sourceDocumentType: 'GR',
          sourceLineId: l.id,
          purchaseRequisitionLineId: source.get(l.purchase_order_line_id)!.purchaseRequisitionLineId,
          sourceSalesContractId: source.get(l.purchase_order_line_id)!.salesContractId,
          ownerUserId: owner.get(source.get(l.purchase_order_line_id)!.salesContractId)!,
          serials: details
            .filter((d) => d.goods_receipt_line_id === l.id && d.serial_number)
            .map((d) => ({ goodsReceiptDetailId: d.id, serialNumber: d.serial_number!, normalizedSerialNumber: d.normalized_serial_number! })),
        })),
      );
    });
  }

  decideGr(action: 'reject' | 'recall' | 'cancel', id: number, user: CurrentUser, reason?: string) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GR', id);
      await assertCanAct(m, s, GR_VIEW, action === 'reject' ? 'GR.APPROVE' : 'GR.CREATE', GR_SOURCE, id);
      if (action !== 'cancel' && !reason?.trim()) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
      if (action === 'reject') await wf.reject(m, 'GR', doc, user, reason!);
      if (action === 'recall' && doc.approval_status === 'APPROVED') return this.recallApprovedGr(m, doc, user, reason!);
      if (action === 'recall') await wf.recallPending(m, 'GR', doc, user, reason!);
      if (action === 'cancel') await wf.cancel(m, 'GR', doc, user);
    });
  }

  /**
   * APPROVED → DRAFT (03 §2.2) by the creator, inside the caller's transaction that already holds the GR row.
   * Order: PR lines (FOR UPDATE, serializes with GIR create/submit on them) → GIR reference check (CT11) → PO lines
   * (receipt progress) → inventory (lots/serials, CT14). The approval history stays; approved_at is cleared in the same
   * UPDATE as the status. GIR lines are never changed: their first-GR / received references are computed on read.
   */
  private async recallApprovedGr(m: EntityManager, doc: wf.DocHeader, user: CurrentUser, reason: string) {
    wf.assertCreator(doc, user);
    const lines: { id: number; quantity: string; purchase_order_line_id: number; purchase_requisition_line_id: number }[] = await m.query(
      `SELECT l.id, l.quantity, rl.purchase_order_line_id, pol.purchase_requisition_line_id FROM goods_receipt_lines l
         JOIN goods_receipt_request_lines rl ON rl.id = l.goods_receipt_request_line_id
         JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
        WHERE l.goods_receipt_id = $1 ORDER BY l.id`,
      [doc.id],
    );
    const prLines = [...new Set(lines.map((l) => l.purchase_requisition_line_id))];
    await ProcurementFacade.lockLinesForIssue(m, prLines);
    // GIR rules (CT11, final rule 2026-11-14), on live GIRs (not CANCELED) with a line on one of this GR's PR lines —
    //  - a live GI blocks every GR of its PR lines (GR_LINKED_TO_GOODS_ISSUE);
    //  - otherwise the first GR shown on the actual PR line/product is blocked (GR_REFERENCED_BY_GIR).
    // The GIR rows are locked FOR UPDATE (after the PR lines, the GIR lock order) so a GI cannot be created or submitted
    // for them meanwhile: GI create/submit lock the GIR row first.
    // shortcut: reads Outbound's GIR/GI tables directly (Outbound → Inbound already exists, so a facade call back would
    // create a cycle); replace with a usage count kept by Outbound if this check grows.
    const girs: { id: number; document_number: string; source_products: string[] }[] = await m.query(
      `SELECT g.id, g.document_number, array_agg(l.purchase_requisition_line_id || ':' || l.product_id) AS source_products
         FROM goods_issue_request_lines l JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id
        WHERE l.purchase_requisition_line_id = ANY($1) AND g.approval_status <> 'CANCELED'
        GROUP BY g.id, g.document_number ORDER BY g.id`,
      [prLines],
    );
    if (girs.length) {
      await m.query(`SELECT id FROM goods_issue_requests WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [girs.map((g) => g.id)]);
      const [withGi] = await m.query(
        `SELECT g.document_number AS gir, gi.document_number AS gi FROM goods_issue_requests g
           JOIN goods_issues gi ON gi.goods_issue_request_id = g.id AND gi.approval_status <> 'CANCELED'
          WHERE g.id = ANY($1) AND g.approval_status <> 'CANCELED' ORDER BY g.id, gi.id LIMIT 1`,
        [girs.map((g) => g.id)],
      );
      if (withGi) {
        throw new BusinessError('GR_LINKED_TO_GOODS_ISSUE',
          `${withGi.gir} already has goods issue ${withGi.gi} on this receipt's PR line; cancel the goods issues first`, HttpStatus.CONFLICT);
      }
      const first = await InboundFacade.receiptsByActualProduct(m, prLines);
      const shownOn = girs.find(g => g.source_products.some(key => first.get(key)?.first.goodsReceiptId === doc.id));
      if (shownOn) {
        throw new BusinessError('GR_REFERENCED_BY_GIR', `This receipt is the first receipt shown on ${shownOn.document_number}; cancel that request first`, HttpStatus.CONFLICT);
      }
    }
    await ProcurementFacade.applyReceipt(m, lines.map((l) => ({ purchaseOrderLineId: l.purchase_order_line_id, quantity: l.quantity })), -1);
    await InventoryFacade.reverseReceipt(m, doc.warehouse_id!, lines.map((l) => l.id));
    await wf.setStatus(m, 'GR', doc, 'DRAFT', ', approved_at = NULL, assigned_approver_id = NULL');
    await wf.record(m, 'GR', doc.id, 'RECALL', user.id, reason);
  }

  grApprovers(id: number, user: CurrentUser) {
    return this.ds.transaction(async (m) => {
      await assertCanAct(m, await loadDataScope(m, user.id), GR_VIEW, 'GR.CREATE', GR_SOURCE, id);
      const [doc] = await m.query(`SELECT created_by, warehouse_id FROM goods_receipts WHERE id = $1`, [id]);
      return wf.eligibleApprovers(m, 'GR', doc.created_by, doc.warehouse_id);
    });
  }

  grrApprovers(id: number, user: CurrentUser) {
    return this.ds.transaction(async (m) => {
      await assertCanAct(m, await loadDataScope(m, user.id), GRR_VIEW, 'GRR.CREATE', GRR_SOURCE, id);
      const [doc] = await m.query(`SELECT created_by, warehouse_id FROM goods_receipt_requests WHERE id = $1`, [id]);
      return wf.eligibleApprovers(m, 'GRR', doc.created_by, doc.warehouse_id);
    });
  }

  /** GRs in GR.VIEW scope; `assignedToMe` = "Chờ tôi duyệt" (P3). */
  listGrs(user: CurrentUser, assignedToMe: boolean) {
    return readSnapshot(this.ds, async m => {
      const f = scopeFilter(await loadDataScope(m, user.id), GR_VIEW, inboundSource('GR', '', 'r').cols, 3);
      if (!f) return [];
      return m.query(
        `SELECT r.id, r.document_number AS "documentNumber", r.approval_status AS "approvalStatus", r.version,
                g.document_number AS "grrNumber", w.code AS "warehouseCode", c.full_name AS "createdByName",
                a.full_name AS "assignedApproverName", r.created_at AS "createdAt"
           FROM goods_receipts r
           JOIN goods_receipt_requests g ON g.id = r.goods_receipt_request_id
           JOIN warehouses w ON w.id = r.warehouse_id
           JOIN users c ON c.id = r.created_by
           LEFT JOIN users a ON a.id = r.assigned_approver_id
          WHERE ${f.sql}
            AND (NOT $2 OR (r.approval_status = 'WAITING_FOR_APPROVE' AND r.assigned_approver_id = $1))
          ORDER BY r.id DESC`,
        [user.id, assignedToMe, ...f.params],
      );
    });
  }

  async getGr(id: number, user: CurrentUser) {
    const [gr] = await this.ds.query(
      `SELECT r.id, r.document_number AS "documentNumber", r.approval_status AS "approvalStatus", r.version, r.warehouse_id AS "warehouseId",
              r.created_by AS "createdBy", r.assigned_approver_id AS "assignedApproverId",
              g.document_number AS "grrNumber", po.document_number AS "poNumber", w.code AS "warehouseCode",
              c.full_name AS "createdByName", a.full_name AS "assignedApproverName", r.created_at AS "createdAt"
         FROM goods_receipts r
         JOIN goods_receipt_requests g ON g.id = r.goods_receipt_request_id
         JOIN purchase_orders po ON po.id = g.purchase_order_id
         JOIN warehouses w ON w.id = r.warehouse_id
         JOIN users c ON c.id = r.created_by
         LEFT JOIN users a ON a.id = r.assigned_approver_id
        WHERE r.id = $1`,
      [id],
    );
    if (!gr) throw new NotFoundException();
    await assertCanRead(this.ds.manager, await loadDataScope(this.ds.manager, user.id), GR_VIEW, GR_SOURCE, id);
    const lines = await this.ds.query(
      `SELECT l.id, p.part_number AS "partNumber", p.name AS "productName", p.is_serial_tracked AS "isSerialTracked",
              u.code AS "uom", l.quantity
         FROM goods_receipt_lines l JOIN products p ON p.id = l.product_id JOIN units_of_measure u ON u.id = l.unit_of_measure_id
        WHERE l.goods_receipt_id = $1 ORDER BY l.id`,
      [id],
    );
    const details = await this.ds.query(
      `SELECT d.id, d.goods_receipt_line_id AS "lineId", d.quantity, d.serial_number AS "serialNumber", d.location,
              d.warranty_info AS "warrantyInfo"
         FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id
        WHERE l.goods_receipt_id = $1 ORDER BY d.id`,
      [id],
    );
    const histories = await wf.history(this.ds.manager, 'GR', id);
    return { ...gr, lines, details, history: histories };
  }

  /** GRR source re-check (03 §7): the PO must still be DONE; locked for share against a concurrent PO recall/cancel. */
  private async checkGrrSource(m: EntityManager, grrId: number) {
    const [po] = await m.query(
      `SELECT document_number, approval_status FROM purchase_orders
        WHERE id = (SELECT purchase_order_id FROM goods_receipt_requests WHERE id = $1) FOR SHARE`,
      [grrId],
    );
    if (po.approval_status !== 'DONE') throw new BusinessError('PO_SOURCE_NOT_DONE', `PO ${po.document_number} is no longer DONE`);
  }

  /** Reject / recall / cancel GRR; an APPROVED GRR needs no non-canceled GR (03 §6). */
  decideGrr(action: 'reject' | 'recall' | 'cancel', id: number, user: CurrentUser, reason?: string) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await wf.lockDocument(m, 'GRR', id);
      await assertCanAct(m, s, GRR_VIEW, action === 'reject' ? 'GRR.APPROVE' : 'GRR.CREATE', GRR_SOURCE, id);
      const sourceIds = action === 'cancel' ? (await m.query(`
        SELECT pol.purchase_requisition_line_id AS id FROM goods_receipt_request_lines l
        JOIN purchase_order_lines pol ON pol.id = l.purchase_order_line_id WHERE l.goods_receipt_request_id = $1`, [id]))
        .map((line: { id: number }) => line.id) : [];
      if (sourceIds.length) await ProcurementFacade.lockProductSources(m, sourceIds);
      await wf.decide(m, 'GRR', doc, user, action, reason, async () =>
        (await m.query(`SELECT 1 FROM goods_receipts WHERE goods_receipt_request_id = $1 AND approval_status <> 'CANCELED' LIMIT 1`, [id])).length > 0);
      if (action === 'cancel') await ProcurementFacade.releaseUnusedMappings(m, sourceIds);
    });
  }

  /** GRRs in GRR.VIEW scope, no implicit read as creator or assignee (03 GRR-AUTH-02). */
  listGrrs(user: CurrentUser, assignedToMe: boolean) {
    return readSnapshot(this.ds, async m => {
      const f = scopeFilter(await loadDataScope(m, user.id), GRR_VIEW, GRR_SOURCE.cols, 3);
      if (!f) return [];
      return m.query(
        `SELECT ${wf.DOC_COLUMNS}, po.document_number AS "poNumber", w.code AS "warehouseCode"
           FROM goods_receipt_requests d JOIN purchase_orders po ON po.id = d.purchase_order_id JOIN warehouses w ON w.id = d.warehouse_id
          WHERE ${f.sql}
            AND (NOT $2 OR (d.approval_status = 'WAITING_FOR_APPROVE' AND d.assigned_approver_id = $1))
          ORDER BY d.id DESC`,
        [user.id, assignedToMe, ...f.params],
      );
    });
  }

  getGrr(id: number, user: CurrentUser) {
    return readSnapshot(this.ds, async m => {
      const [grr] = await m.query(
        `SELECT ${wf.DOC_COLUMNS}, d.warehouse_id AS "warehouseId", d.purchase_order_id AS "purchaseOrderId", po.document_number AS "poNumber", sp.name AS "supplierName", w.code AS "warehouseCode"
           FROM goods_receipt_requests d JOIN purchase_orders po ON po.id = d.purchase_order_id
           JOIN suppliers sp ON sp.id = po.supplier_id JOIN warehouses w ON w.id = d.warehouse_id
          WHERE d.id = $1`,
        [id],
      );
      if (!grr) throw new NotFoundException();
      await assertCanRead(m, await loadDataScope(m, user.id), GRR_VIEW, GRR_SOURCE, id);
      const lines = await m.query(
        `SELECT l.id, l.purchase_order_line_id AS "sourceLineId", pr.document_number AS "ref", prl.id AS "prLineId",
                l.product_id AS "productId", l.unit_of_measure_id AS "uomId", l.product_change_reason AS "productChangeReason",
                l.product_snapshot->>'partNumber' AS "partNumber", l.product_snapshot->>'productName' AS "productName", u.code AS uom, l.quantity
           FROM goods_receipt_request_lines l
           JOIN purchase_order_lines pol ON pol.id = l.purchase_order_line_id
           JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
           JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
           JOIN units_of_measure u ON u.id = l.unit_of_measure_id
          WHERE l.goods_receipt_request_id = $1 ORDER BY l.id`,
        [id],
      );
      const children = await m.query(
        `SELECT id, document_number AS "documentNumber", approval_status AS "approvalStatus" FROM goods_receipts WHERE goods_receipt_request_id = $1 ORDER BY id`,
        [id],
      );
      const visibleLines = await this.withVisiblePrReferences(m, user, lines, 'ref');
      return { ...grr, lines: visibleLines, children, history: await wf.history(m, 'GRR', id) };
    });
  }

  /** PO lines with quantity not yet covered by WAITING/APPROVED GRRs, for the GRR form (DONE POs only). */
  poLinesAvailableForGrr(user: CurrentUser, purchaseOrderId: number) {
    return readSnapshot(this.ds, async m => {
      await assertReadablePo(m, await loadDataScope(m, user.id), purchaseOrderId);
      const source = await ProcurementFacade.poProductsForReceipt(m, purchaseOrderId);
      const quantities: { id: number; remaining: string }[] = await m.query(`
        SELECT l.id, balance.remaining FROM purchase_order_lines l
        CROSS JOIN LATERAL (
          SELECT l.quantity - COALESCE(SUM(gl.quantity), 0) AS remaining FROM goods_receipt_request_lines gl
          JOIN goods_receipt_requests g ON g.id = gl.goods_receipt_request_id
          WHERE gl.purchase_order_line_id = l.id AND g.approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED')
        ) balance
        WHERE l.purchase_order_id = $1 AND balance.remaining > 0`, [purchaseOrderId]);
      const remaining = new Map(quantities.map(row => [row.id, row.remaining]));
      const lines = source.flatMap(line =>
        remaining.has(line.id) ? [{ ...line, remaining: remaining.get(line.id)! }] : []);
      return this.withVisiblePrReferences(m, user, lines, 'prNumber');
    });
  }

  private async withVisiblePrReferences<T extends { prLineId: number }>(m: EntityManager, user: CurrentUser, lines: T[], key: 'ref' | 'prNumber') {
    const scope = await loadDataScope(m, user.id);
    const readable = await ProcurementFacade.readableLines(m, scope, lines.map(line => line.prLineId));
    return lines.map(({ prLineId, ...line }) => readable.has(prLineId) ? line : { ...line, [key]: null });
  }
}
