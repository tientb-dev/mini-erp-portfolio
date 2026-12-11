/** Σ quantity of GRR lines that are not canceled on PO line `line` (GRR-LIMIT-01: every status but CANCELED holds). */
export const heldSql = (line: string) => `(SELECT COALESCE(SUM(gl.quantity), 0) FROM goods_receipt_request_lines gl
  JOIN goods_receipt_requests g ON g.id = gl.goods_receipt_request_id
  WHERE gl.purchase_order_line_id = ${line} AND g.approval_status <> 'CANCELED')`;

/**
 * GRR-SRC-01: PO `d` is a GRR source (DONE, Còn được lập > 0 on some line). One expression for the List PO filter
 * `eligibleFor=GRR`, the `canCreateGrr` flag and the GRR source checks, so they cannot drift apart.
 */
export const OPEN_PO = `d.approval_status = 'DONE' AND EXISTS (SELECT 1 FROM purchase_order_lines pl
  WHERE pl.purchase_order_id = d.id AND pl.quantity > ${heldSql('pl.id')})`;
