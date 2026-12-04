/** Effective product for a PO line. A null ID means the original PR item is temporary. */
export const PO_LINE_PRODUCT_ID = 'COALESCE(l.replacement_product_id, prl.product_id, mapping.product_id)';

export const PO_LINE_PRODUCT_JOINS = `
  LEFT JOIN purchase_requisition_line_products mapping ON mapping.purchase_requisition_line_id = prl.id
  LEFT JOIN products p ON p.id = ${PO_LINE_PRODUCT_ID}`;
