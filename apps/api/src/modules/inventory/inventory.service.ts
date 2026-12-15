import { HttpStatus } from '@nestjs/common';
import { EntityManager, QueryFailedError } from 'typeorm';
import { BusinessError } from '../workflow/workflow';
import { quantityHundredths as h, sumHundredths } from '../../common/quantity';

/** SN identity: trim both ends, case-insensitive (03 §2). */
export const normalizeSerial = (sn: string) => sn.trim().toUpperCase();

export interface ReceiptLine {
  warehouseId: number;
  productId: number;
  quantity: string;
  sourceDocumentType: string;
  /** GR line id; also the lot key. */
  sourceLineId: number;
  /** PR line the goods were bought for (OA6.3c): GI may only issue the lot for this PR line. */
  purchaseRequisitionLineId: number;
  sourceSalesContractId: number;
  ownerUserId: number;
  serials: { goodsReceiptDetailId: number; serialNumber: string; normalizedSerialNumber: string }[];
}

/**
 * Inventory facade (ADR-0004). Must run inside the caller's transaction so the document status,
 * balances, movements and serials commit or roll back together.
 */
export class InventoryFacade {
  /** Approved GR → increase on-hand, write movements, create one lot per GR line (ADR-0013), register serials. */
  static async receive(m: EntityManager, lines: ReceiptLine[]): Promise<void> {
    // Lock balance rows in a fixed order (warehouse, product) to avoid deadlocks with GI.
    const sorted = [...lines].sort((a, b) => a.warehouseId - b.warehouseId || a.productId - b.productId);
    for (const l of sorted) {
      await m.query(`INSERT INTO inventories (warehouse_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [l.warehouseId, l.productId]);
      await m.query(`SELECT id FROM inventories WHERE warehouse_id = $1 AND product_id = $2 FOR UPDATE`, [l.warehouseId, l.productId]);
    }
    for (const l of sorted) {
      await m.query(`UPDATE inventories SET on_hand_quantity = on_hand_quantity + $3 WHERE warehouse_id = $1 AND product_id = $2`, [
        l.warehouseId, l.productId, l.quantity,
      ]);
      await m.query(
        `INSERT INTO inventory_transactions (warehouse_id, product_id, movement_type, quantity, source_document_type, source_line_id)
         VALUES ($1, $2, 'IN', $3, $4, $5)`,
        [l.warehouseId, l.productId, l.quantity, l.sourceDocumentType, l.sourceLineId],
      );
      // approved_at = now(): same transaction timestamp as goods_receipts.approved_at. Unique GR line guards double counting.
      await m.query(
        `INSERT INTO inventory_lots (warehouse_id, product_id, goods_receipt_line_id, purchase_requisition_line_id, source_sales_contract_id,
           owner_user_id, approved_at, received_quantity, on_hand_quantity)
         VALUES ($1, $2, $3, $4, $5, $6, now(), $7, $7)`,
        [l.warehouseId, l.productId, l.sourceLineId, l.purchaseRequisitionLineId, l.sourceSalesContractId, l.ownerUserId, l.quantity],
      );
      for (const s of l.serials) {
        let serialId: number;
        try {
          [{ id: serialId }] = await m.query(
            `INSERT INTO inventory_serials (product_id, warehouse_id, serial_number, normalized_serial_number, goods_receipt_detail_id)
             VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [l.productId, l.warehouseId, s.serialNumber, s.normalizedSerialNumber, s.goodsReceiptDetailId],
          );
        } catch (e) {
          if (e instanceof QueryFailedError && (e as { constraint?: string }).constraint === 'uq_inventory_serials_product_sn') {
            throw new BusinessError('SN_ALREADY_RECEIVED', `Serial ${s.serialNumber} has already been received`, HttpStatus.CONFLICT);
          }
          throw e;
        }
        await m.query(
          `INSERT INTO inventory_serial_transactions (inventory_serial_id, movement_type, source_document_type, source_line_id)
           VALUES ($1, 'IN', $2, $3)`,
          [serialId, l.sourceDocumentType, l.sourceLineId],
        );
      }
    }
  }

  /**
   * Recall of an APPROVED GR (03 §2.2, CT11, CT14, ADR-0004 §3): undo every inventory effect of that approval, or refuse
   * the whole GR. Locks inventories (product order) → the GR's lots (approved_at, id) → its serials (id), the same order
   * as GI submit/approve, so a concurrent GI either waits and then sees the stock gone, or wins and blocks the recall.
   * Refused (GR_STOCK_IN_USE) when any lot of the GR was reserved, allocated or issued, or any serial is on a GI that is
   * not CANCELED (even DRAFT/REJECTED, B23). Nothing is re-allocated. Goods receipt details are never touched.
   */
  static async reverseReceipt(m: EntityManager, warehouseId: number, goodsReceiptLineIds: number[]): Promise<void> {
    const lots: { id: number; product_id: number; received_quantity: string; on_hand_quantity: string; reserved_quantity: string; goods_receipt_line_id: number }[] =
      await m.query(`SELECT id, product_id, received_quantity, on_hand_quantity, reserved_quantity, goods_receipt_line_id FROM inventory_lots
                      WHERE goods_receipt_line_id = ANY($1)`, [goodsReceiptLineIds]);
    const products = [...new Set(lots.map((l) => l.product_id))].sort((a, b) => a - b);
    await m.query(`SELECT id FROM inventories WHERE warehouse_id = $1 AND product_id = ANY($2) ORDER BY product_id FOR UPDATE`, [warehouseId, products]);
    const locked: typeof lots = await m.query(
      `SELECT id, product_id, received_quantity, on_hand_quantity, reserved_quantity, goods_receipt_line_id FROM inventory_lots
        WHERE goods_receipt_line_id = ANY($1) ORDER BY approved_at, id FOR UPDATE`,
      [goodsReceiptLineIds],
    );
    if (locked.length !== goodsReceiptLineIds.length) {
      throw new BusinessError('GR_STOCK_INCONSISTENT', 'Inventory lots of this receipt are missing; run the inventory reconciliation', HttpStatus.CONFLICT);
    }
    const [used] = await m.query(`SELECT 1 FROM goods_issue_line_allocations WHERE inventory_lot_id = ANY($1) LIMIT 1`, [locked.map((l) => l.id)]);
    const touched = locked.find((l) => Number(l.on_hand_quantity) !== Number(l.received_quantity) || Number(l.reserved_quantity) !== 0);
    if (used || touched) {
      throw new BusinessError('GR_STOCK_IN_USE', 'Stock of this receipt is already reserved, allocated or issued by a goods issue; it cannot be recalled', HttpStatus.CONFLICT);
    }
    const serials: { id: number }[] = await m.query(
      `SELECT s.id FROM inventory_serials s JOIN goods_receipt_details d ON d.id = s.goods_receipt_detail_id
        WHERE d.goods_receipt_line_id = ANY($1) ORDER BY s.id FOR UPDATE OF s`,
      [goodsReceiptLineIds],
    );
    const [onGi] = await m.query(
      `SELECT gi.document_number FROM goods_issue_serials gs
         JOIN goods_receipt_details d ON d.id = gs.goods_receipt_detail_id AND d.goods_receipt_line_id = ANY($1)
         JOIN goods_issue_lines gl ON gl.id = gs.goods_issue_line_id
         JOIN goods_issues gi ON gi.id = gl.goods_issue_id AND gi.approval_status <> 'CANCELED' LIMIT 1`,
      [goodsReceiptLineIds],
    );
    if (onGi) {
      throw new BusinessError('GR_STOCK_IN_USE', `A serial of this receipt is on ${onGi.document_number}; cancel it or remove the serial first`, HttpStatus.CONFLICT);
    }
    // OA6.3c: a lot chosen on a GI that is not canceled blocks the recall like a serial does; canceled GIs drop their choice.
    const lotIds = locked.map((l) => l.id);
    const [lotOnGi] = await m.query(
      `SELECT gi.document_number FROM goods_issue_line_lots x JOIN goods_issue_lines gl ON gl.id = x.goods_issue_line_id
         JOIN goods_issues gi ON gi.id = gl.goods_issue_id AND gi.approval_status <> 'CANCELED'
        WHERE x.inventory_lot_id = ANY($1) LIMIT 1`,
      [lotIds],
    );
    if (lotOnGi) {
      throw new BusinessError('GR_STOCK_IN_USE', `A lot of this receipt is chosen on ${lotOnGi.document_number}; cancel it first`, HttpStatus.CONFLICT);
    }
    await m.query(`DELETE FROM goods_issue_line_lots WHERE inventory_lot_id = ANY($1)`, [lotIds]);
    const ids = serials.map((s) => s.id);
    await m.query(`DELETE FROM inventory_serial_transactions WHERE inventory_serial_id = ANY($1)`, [ids]);
    await m.query(`DELETE FROM inventory_serials WHERE id = ANY($1)`, [ids]);
    for (const l of locked) {
      // CHECK on inventories keeps reserved ≤ on hand: other lots' reservations always fit their own stock.
      await m.query(`UPDATE inventories SET on_hand_quantity = on_hand_quantity - $3 WHERE warehouse_id = $1 AND product_id = $2`, [
        warehouseId, l.product_id, l.received_quantity,
      ]);
    }
    await m.query(
      `DELETE FROM inventory_transactions WHERE source_document_type = 'GR' AND movement_type = 'IN' AND source_line_id = ANY($1)`,
      [goodsReceiptLineIds],
    );
    await m.query(`DELETE FROM inventory_lots WHERE id = ANY($1)`, [locked.map((l) => l.id)]);
  }

  /** Serials (by product + normalized SN) already recorded in inventory, for early checks at submit. */
  static async existingSerials(m: EntityManager, pairs: { productId: number; normalized: string }[]): Promise<string[]> {
    if (!pairs.length) return [];
    const rows: { serial_number: string }[] = await m.query(
      `SELECT s.serial_number FROM inventory_serials s
         JOIN unnest($1::int[], $2::text[]) AS p(product_id, sn) ON p.product_id = s.product_id AND p.sn = s.normalized_serial_number`,
      [pairs.map((p) => p.productId), pairs.map((p) => p.normalized)],
    );
    return rows.map((r) => r.serial_number);
  }

  /** Available = on hand − reserved for one warehouse, keyed by product (no lock: read-only check, GIR does not reserve). */
  static async available(m: EntityManager, warehouseId: number, productIds: number[]): Promise<Map<number, number>> {
    const rows: { product_id: number; available: string }[] = await m.query(
      `SELECT product_id, on_hand_quantity - reserved_quantity AS available FROM inventories WHERE warehouse_id = $1 AND product_id = ANY($2)`,
      [warehouseId, productIds],
    );
    return new Map(productIds.map((p) => [p, Number(rows.find((r) => r.product_id === p)?.available ?? 0)]));
  }

  /** Locks balance rows in (product) order; returns available per product. */
  private static async lockBalances(m: EntityManager, warehouseId: number, productIds: number[]) {
    const ids = [...new Set(productIds)].sort((a, b) => a - b);
    const rows: { product_id: number; on_hand_quantity: string; reserved_quantity: string }[] = await m.query(
      `SELECT product_id, on_hand_quantity, reserved_quantity FROM inventories WHERE warehouse_id = $1 AND product_id = ANY($2) ORDER BY product_id FOR UPDATE`,
      [warehouseId, ids],
    );
    return new Map(ids.map((p) => {
      const r = rows.find((x) => x.product_id === p);
      return [p, r ? (h(r.on_hand_quantity) - h(r.reserved_quantity)) / 100 : 0];
    }));
  }

  /** Serial rows (by GR detail) locked FOR UPDATE in id order. */
  private static lockSerials(m: EntityManager, detailIds: number[]) {
    return m.query(
      `SELECT id, goods_receipt_detail_id, product_id, warehouse_id, status, serial_number FROM inventory_serials
        WHERE goods_receipt_detail_id = ANY($1) ORDER BY id FOR UPDATE`,
      [detailIds],
    ) as Promise<{ id: number; goods_receipt_detail_id: number; product_id: number; warehouse_id: number; status: string; serial_number: string }[]>;
  }

  /**
   * GI submit (03 §4, §7): lock balances, verify available ≥ quantity, reserve quantity; lock serials, verify
   * IN_STOCK at the right warehouse + product, mark RESERVED. All-or-nothing inside the caller's transaction.
   */
  static async reserve(m: EntityManager, warehouseId: number, items: IssueItem[]): Promise<void> {
    const need = sumByProduct(items);
    const available = await this.lockBalances(m, warehouseId, [...need.keys()]);
    for (const [productId, qty] of need) {
      if (h(available.get(productId) ?? 0) < h(qty)) {
        throw lineIssue(new BusinessError('INSUFFICIENT_AVAILABLE_STOCK', `Available stock of product ${productId} is ${available.get(productId) ?? 0}, need ${qty}`, HttpStatus.CONFLICT),
          items.findIndex((i) => i.productId === productId));
      }
    }
    const detailIds = items.flatMap((i) => i.serialDetailIds);
    if (detailIds.length) {
      const serials = await this.lockSerials(m, detailIds);
      for (const [index, i] of items.entries()) {
        for (const d of i.serialDetailIds) {
          const s = serials.find((x) => x.goods_receipt_detail_id === d);
          if (!s || s.status !== 'IN_STOCK' || s.warehouse_id !== warehouseId || s.product_id !== i.productId) {
            throw lineIssue(new BusinessError('SN_NOT_AVAILABLE', `Serial ${s?.serial_number ?? d} is not available in this warehouse for this product`, HttpStatus.CONFLICT), index);
          }
        }
      }
      await m.query(`UPDATE inventory_serials SET status = 'RESERVED' WHERE goods_receipt_detail_id = ANY($1)`, [detailIds]);
    }
    for (const [productId, qty] of need) {
      await m.query(`UPDATE inventories SET reserved_quantity = reserved_quantity + $3 WHERE warehouse_id = $1 AND product_id = $2`, [warehouseId, productId, qty]);
    }
    await this.allocate(m, warehouseId, items);
  }

  /**
   * Reserves the lots of each GI line (ADR-0013 §3, OA6.3c). Bulk lines: exactly the lots and quantities the user picked;
   * serial lines: the lots their serials were received in. Never FIFO, never another lot when one falls short. Every lot
   * must still be in this warehouse, of the line's product and bought for the line's PR line, with enough free quantity.
   * Lots are locked FOR UPDATE in (approved_at, id) order, after the inventories rows (same order as release/issue), so
   * concurrent GIs on one lot are serialized.
   */
  private static async allocate(m: EntityManager, warehouseId: number, items: IssueItem[]) {
    const plan: { lineId: number; lotId: number; qty: number; productId: number; prLine: number; index: number }[] = [];
    for (const [index, i] of items.entries()) {
      if (i.purchaseRequisitionLineId === undefined) throw new Error('Allocation needs the PR line of the GI line');
      const base = { lineId: i.sourceLineId, productId: i.productId, prLine: i.purchaseRequisitionLineId, index };
      if (i.serialDetailIds.length) {
        const bySerial: { lot_id: number; n: string }[] = await m.query(
          `SELECT l.id AS lot_id, COUNT(*) AS n FROM goods_receipt_details d JOIN inventory_lots l ON l.goods_receipt_line_id = d.goods_receipt_line_id
            WHERE d.id = ANY($1) GROUP BY l.id ORDER BY l.id`,
          [i.serialDetailIds],
        );
        for (const r of bySerial) plan.push({ ...base, lotId: r.lot_id, qty: Number(r.n) });
        continue;
      }
      const lots = i.lots ?? [];
      if (!lots.length || sumHundredths(lots.map((l) => l.quantity)) !== h(i.quantity)) {
        throw new BusinessError('GI_LOT_SELECTION_MISMATCH', `GI line ${i.sourceLineId}: the chosen lots must cover exactly ${i.quantity}`);
      }
      for (const l of lots) plan.push({ ...base, lotId: l.lotId, qty: l.quantity });
    }
    const lotIds = [...new Set(plan.map((x) => x.lotId))];
    const rows: { id: number; warehouse_id: number; product_id: number; purchase_requisition_line_id: number; free: string; gr: string }[] = await m.query(
      `SELECT l.id, l.warehouse_id, l.product_id, l.purchase_requisition_line_id, l.on_hand_quantity - l.reserved_quantity AS free, gr.document_number AS gr
         FROM inventory_lots l JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
        WHERE l.id = ANY($1) ORDER BY l.approved_at, l.id FOR UPDATE OF l`,
      [lotIds],
    );
    const free = new Map(rows.map((r) => [r.id, Number(r.free)]));
    for (const x of plan) {
      const lot = rows.find((r) => r.id === x.lotId);
      if (!lot || lot.warehouse_id !== warehouseId || lot.product_id !== x.productId || lot.purchase_requisition_line_id !== x.prLine) {
        throw new BusinessError('STOCK_OUT_OF_SCOPE', `GI line ${x.lineId}: lot #${x.lotId} was not bought for this PR line in this warehouse`, HttpStatus.CONFLICT);
      }
      if (h(free.get(lot.id)!) < h(x.qty)) {
        throw lineIssue(new BusinessError('INSUFFICIENT_AVAILABLE_STOCK', `Lot of ${lot.gr} has ${free.get(lot.id)} available, ${x.qty} chosen`, HttpStatus.CONFLICT), x.index);
      }
      free.set(lot.id, (h(free.get(lot.id)!) - h(x.qty)) / 100);
    }
    for (const x of plan) {
      await m.query(`INSERT INTO goods_issue_line_allocations (goods_issue_line_id, inventory_lot_id, quantity) VALUES ($1, $2, $3)`, [x.lineId, x.lotId, x.qty]);
      await m.query(`UPDATE inventory_lots SET reserved_quantity = reserved_quantity + $2 WHERE id = $1`, [x.lotId, x.qty]);
    }
  }

  /** Allocations of the given GI lines, with their lots locked FOR UPDATE in (approved_at, id) order. */
  private static async lockAllocations(m: EntityManager, items: IssueItem[]) {
    const lineIds = items.map((i) => i.sourceLineId);
    await m.query(
      `SELECT l.id FROM inventory_lots l WHERE l.id IN (SELECT inventory_lot_id FROM goods_issue_line_allocations WHERE goods_issue_line_id = ANY($1))
        ORDER BY l.approved_at, l.id FOR UPDATE`,
      [lineIds],
    );
    const rows: { goods_issue_line_id: number; inventory_lot_id: number; quantity: string }[] = await m.query(
      `SELECT goods_issue_line_id, inventory_lot_id, quantity FROM goods_issue_line_allocations WHERE goods_issue_line_id = ANY($1)`,
      [lineIds],
    );
    for (const i of items) {
      const allocated = sumHundredths(rows.filter((r) => r.goods_issue_line_id === i.sourceLineId).map((r) => r.quantity)) / 100;
      if (h(allocated) !== h(i.quantity)) {
        throw new BusinessError('ALLOCATION_MISMATCH', `GI line ${i.sourceLineId}: allocated ${allocated}, expected ${i.quantity}`, HttpStatus.CONFLICT);
      }
    }
    return rows;
  }

  /** GI reject/recall: undo `reserve`, releasing exactly the allocated lots. */
  static async release(m: EntityManager, warehouseId: number, items: IssueItem[]): Promise<void> {
    const need = sumByProduct(items);
    await this.lockBalances(m, warehouseId, [...need.keys()]);
    for (const a of await this.lockAllocations(m, items)) {
      await m.query(`UPDATE inventory_lots SET reserved_quantity = reserved_quantity - $2 WHERE id = $1`, [a.inventory_lot_id, a.quantity]);
    }
    await m.query(`DELETE FROM goods_issue_line_allocations WHERE goods_issue_line_id = ANY($1)`, [items.map((i) => i.sourceLineId)]);
    const detailIds = items.flatMap((i) => i.serialDetailIds);
    if (detailIds.length) {
      await this.lockSerials(m, detailIds);
      await m.query(`UPDATE inventory_serials SET status = 'IN_STOCK' WHERE goods_receipt_detail_id = ANY($1) AND status = 'RESERVED'`, [detailIds]);
    }
    for (const [productId, qty] of need) {
      await m.query(`UPDATE inventories SET reserved_quantity = reserved_quantity - $3 WHERE warehouse_id = $1 AND product_id = $2`, [warehouseId, productId, qty]);
    }
  }

  /**
   * GI approve: reserved → issued. Decreases on hand and reserved on the balance and on the lots allocated at submit
   * (never recomputed), writes OUT movements; serials become ISSUED (kept forever). Allocations stay as the issue trail.
   */
  static async issue(m: EntityManager, warehouseId: number, items: IssueItem[]): Promise<void> {
    const need = sumByProduct(items);
    await this.lockBalances(m, warehouseId, [...need.keys()]);
    for (const a of await this.lockAllocations(m, items)) {
      await m.query(`UPDATE inventory_lots SET on_hand_quantity = on_hand_quantity - $2, reserved_quantity = reserved_quantity - $2 WHERE id = $1`, [
        a.inventory_lot_id, a.quantity,
      ]);
    }
    const detailIds = items.flatMap((i) => i.serialDetailIds);
    const serials = detailIds.length ? await this.lockSerials(m, detailIds) : [];
    if (serials.some((s) => s.status !== 'RESERVED') || serials.length !== detailIds.length) {
      throw new BusinessError('SN_NOT_RESERVED', 'Selected serials are no longer reserved for this goods issue', HttpStatus.CONFLICT);
    }
    for (const [productId, qty] of need) {
      // CHECK constraints reject negative on hand / reserved and reserved > on hand (last line of defense).
      await m.query(
        `UPDATE inventories SET on_hand_quantity = on_hand_quantity - $3, reserved_quantity = reserved_quantity - $3 WHERE warehouse_id = $1 AND product_id = $2`,
        [warehouseId, productId, qty],
      );
    }
    for (const i of items) {
      await m.query(
        `INSERT INTO inventory_transactions (warehouse_id, product_id, movement_type, quantity, source_document_type, source_line_id)
         VALUES ($1, $2, 'OUT', $3, 'GI', $4)`,
        [warehouseId, i.productId, i.quantity, i.sourceLineId],
      );
    }
    if (serials.length) {
      await m.query(`UPDATE inventory_serials SET status = 'ISSUED' WHERE goods_receipt_detail_id = ANY($1)`, [detailIds]);
      for (const i of items) {
        await m.query(
          `INSERT INTO inventory_serial_transactions (inventory_serial_id, movement_type, source_document_type, source_line_id)
           SELECT id, 'OUT', 'GI', $2 FROM inventory_serials WHERE goods_receipt_detail_id = ANY($1)`,
          [i.serialDetailIds, i.sourceLineId],
        );
      }
    }
  }
}

/**
 * One GI line. `purchaseRequisitionLineId` (of its GIR line) and `lots` (the user's pick for bulk lines) are needed to
 * reserve; release and issue follow the stored allocations.
 */
export interface IssueItem {
  productId: number; quantity: number; sourceLineId: number; serialDetailIds: number[];
  purchaseRequisitionLineId?: number; lots?: { lotId: number; quantity: number }[];
}

function sumByProduct(items: IssueItem[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const i of items) map.set(i.productId, (h(map.get(i.productId) ?? 0) + h(i.quantity)) / 100);
  return map;
}

/** INV5.6 F07: names the caller's line (index into `items`) so the editor can focus it, like the GI save checks. */
function lineIssue(error: BusinessError, index: number) {
  return Object.assign(error, { fieldIssue: { index, field: 'allocation' } });
}
