import { EntityManager } from 'typeorm';

/** First approved GR of a PR line (reference shown on GIR A/C lines, 03 §3a). */
export interface FirstReceipt { goodsReceiptId: number; documentNumber: string; warehouseId: number; warehouseCode: string; approvedAt: Date }
interface ReceiptProgress {
  first: FirstReceipt;
  quantity: number;
  warehouses: { warehouseId: number; warehouseCode: string; receivedQuantity: number }[];
}

/**
 * Read facade for Outbound and Inventory. Computed from the documents:
 * only GRs APPROVED now count, so a recalled GR disappears and the next one takes its place.
 */
export class InboundFacade {
  /**
   * INV-FIN-01/06. The caller supplies its receipt-line SQL reference and enforces Inventory VIEW_PRICE.
   * Keep the apportioned duty at high precision until Inventory rounds the displayed values.
   */
  static inventoryLotCostSql(receiptLine: string) {
    return `SELECT po.currency_code, trim_scale(pol.unit_price) AS unit_price, trim_scale(grr.exchange_rate) AS exchange_rate,
        pol.unit_price * grr.exchange_rate +
          CASE WHEN po.purchase_type = 'IMPORT'
            THEN (rl.import_duty_amount + 0.0000000000000000000000000000000000000000) / rl.quantity
            ELSE 0 END AS unit_cost
      FROM goods_receipt_lines grl
      JOIN goods_receipt_request_lines rl ON rl.id = grl.goods_receipt_request_line_id
      JOIN goods_receipt_requests grr ON grr.id = rl.goods_receipt_request_id
      JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
      JOIN purchase_orders po ON po.id = grr.purchase_order_id
      WHERE grl.id = ${receiptLine}`;
  }

  static async receiptsByActualProduct(m: EntityManager, prLineIds: number[]) {
    const progress = new Map<string, ReceiptProgress>();
    if (!prLineIds.length) return progress;
    const rows: (FirstReceipt & { prLineId: number; productId: number; quantity: string })[] = await m.query(`
      SELECT * FROM (SELECT DISTINCT ON (pol.purchase_requisition_line_id, grl.product_id, gr.warehouse_id)
             pol.purchase_requisition_line_id AS "prLineId", grl.product_id AS "productId",
             gr.id AS "goodsReceiptId", gr.document_number AS "documentNumber", gr.warehouse_id AS "warehouseId",
             w.code AS "warehouseCode", gr.approved_at AS "approvedAt",
             SUM(grl.quantity) OVER (PARTITION BY pol.purchase_requisition_line_id, grl.product_id, gr.warehouse_id) AS quantity
        FROM goods_receipt_lines grl JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
        JOIN goods_receipt_request_lines gl ON gl.id = grl.goods_receipt_request_line_id
        JOIN purchase_order_lines pol ON pol.id = gl.purchase_order_line_id
        JOIN warehouses w ON w.id = gr.warehouse_id
       WHERE gr.approval_status = 'APPROVED' AND pol.purchase_requisition_line_id = ANY($1)
       ORDER BY pol.purchase_requisition_line_id, grl.product_id, gr.warehouse_id, gr.approved_at, gr.id) by_warehouse
       ORDER BY "approvedAt", "goodsReceiptId"`, [prLineIds]);
    for (const { prLineId, productId, quantity, ...receipt } of rows) {
      const key = `${prLineId}:${productId}`;
      const entry = progress.get(key) ?? { first: receipt, quantity: 0, warehouses: [] };
      entry.quantity += Math.round(Number(quantity) * 100);
      entry.warehouses.push({ warehouseId: receipt.warehouseId, warehouseCode: receipt.warehouseCode, receivedQuantity: Number(quantity) });
      progress.set(key, entry);
    }
    for (const entry of progress.values()) entry.quantity /= 100;
    return progress;
  }

}
