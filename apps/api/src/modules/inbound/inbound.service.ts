import { EntityManager } from 'typeorm';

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
