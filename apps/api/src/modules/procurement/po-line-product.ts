import { EntityManager } from 'typeorm';
import { ProductUsage } from '../master-data/product-usage';
import { BusinessError, record } from '../workflow/workflow';
import type { ProductChangeDto } from '../../common/dto';

/** Effective product for a PO line. A null ID means the original PR item is temporary. */
const PO_LINE_PRODUCT_ID = 'COALESCE(l.replacement_product_id, prl.product_id, mapping.product_id)';

export const PO_LINE_PRODUCT_JOINS = `
  LEFT JOIN purchase_requisition_line_products mapping ON mapping.purchase_requisition_line_id = prl.id
  LEFT JOIN products p ON p.id = ${PO_LINE_PRODUCT_ID}`;

export const PO_PRODUCT_HISTORY_JOIN = `
  LEFT JOIN LATERAL (
    SELECT item
      FROM approval_histories h CROSS JOIN LATERAL jsonb_array_elements(h.metadata->'products') item
     WHERE h.document_type = 'PO' AND h.document_id = l.purchase_order_id
       AND (item->>'lineId')::int = l.id AND (
        (d.approval_status = 'DONE' AND h.action = 'CONFIRM_ORDER' AND h.approval_round = d.approval_round)
        OR (d.approval_status = 'CANCELED' AND h.action = 'CANCEL')
       ) ORDER BY h.id DESC LIMIT 1
  ) frozen ON true`;

const usesMapping = 'l.replacement_product_id IS NULL AND prl.product_id IS NULL AND mapping.product_id IS NOT NULL';
const useFrozen = "(d.approval_status = 'CANCELED' OR frozen.item->>'productId' IS NOT NULL OR p.id IS NULL)";
function displayField(field: string, live: string) {
  return `CASE WHEN frozen.item IS NOT NULL AND ${useFrozen} THEN frozen.item->>'${field}'
    WHEN ${usesMapping} THEN mapping.product_snapshot->>'${field}' ELSE ${live} END`;
}
export const PO_PRODUCT_ID = `CASE WHEN frozen.item IS NOT NULL AND ${useFrozen}
  THEN (frozen.item->>'productId')::int ELSE p.id END`;
export const PO_PRODUCT_CODE = displayField('partNumber', 'COALESCE(p.part_number, prl.snapshot_code)');
export const PO_PRODUCT_NAME = displayField('productName', 'COALESCE(p.name, prl.snapshot_name)');
export const PO_PRODUCT_UOM = displayField('uom', 'u.code');
export const PO_PRODUCT_BRAND = displayField('brandName', 'brand.name');
export const PO_PRODUCT_REASON = displayField('productChangeReason',
  'CASE WHEN l.replacement_product_id IS NOT NULL THEN l.replacement_reason END');
// Mapping reason is stored on the mapping row and also captured in the mapping snapshot.

export function poProductSnapshots(m: EntityManager, poId: number) {
  return m.query(`SELECT l.id AS "lineId", ${PO_PRODUCT_ID} AS "productId",
       ${PO_PRODUCT_CODE} AS "partNumber", ${PO_PRODUCT_NAME} AS "productName",
       ${PO_PRODUCT_BRAND} AS "brandName", ${PO_PRODUCT_UOM} AS uom,
       ${PO_PRODUCT_REASON} AS "productChangeReason"
     FROM purchase_order_lines l JOIN purchase_orders d ON d.id = l.purchase_order_id
     JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
     ${PO_LINE_PRODUCT_JOINS} ${PO_PRODUCT_HISTORY_JOIN}
     LEFT JOIN brands brand ON brand.id = CASE WHEN p.id IS NULL THEN prl.brand_id ELSE p.brand_id END
     JOIN units_of_measure u ON u.id = l.unit_of_measure_id
     WHERE l.purchase_order_id = $1 ORDER BY l.id`, [poId]);
}

async function productSnapshot(m: EntityManager, productId: number) {
  const [product]: { productId: number; partNumber: string; productName: string; brandName: string | null; uom: string }[] =
    await m.query(`SELECT p.id AS "productId", p.part_number AS "partNumber", p.name AS "productName",
      b.name AS "brandName", u.code AS uom FROM products p JOIN units_of_measure u ON u.id = p.unit_of_measure_id
      LEFT JOIN brands b ON b.id = p.brand_id WHERE p.id = $1`, [productId]);
  return product;
}

/** All writers and release operations serialize on their source PR lines in ID order. */
export function lockProductSources(m: EntityManager, ids: number[]) {
  return m.query('SELECT id FROM purchase_requisition_lines WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids]);
}

export async function releaseUnusedMappings(m: EntityManager, ids: number[]) {
  await m.query(`DELETE FROM purchase_requisition_line_products map
    WHERE map.purchase_requisition_line_id = ANY($1)
      AND NOT EXISTS (
        SELECT 1 FROM purchase_order_lines l JOIN purchase_orders d ON d.id = l.purchase_order_id
        WHERE l.purchase_requisition_line_id = map.purchase_requisition_line_id
          AND l.replacement_product_id IS NULL AND d.approval_status <> 'CANCELED')
      AND NOT EXISTS (
        SELECT 1 FROM goods_receipt_request_lines g JOIN goods_receipt_requests d ON d.id = g.goods_receipt_request_id
        JOIN purchase_order_lines l ON l.id = g.purchase_order_line_id
        WHERE l.purchase_requisition_line_id = map.purchase_requisition_line_id
          AND g.product_id = map.product_id AND l.replacement_product_id IS NULL AND d.approval_status <> 'CANCELED')`, [ids]);
}

interface ChangeContext {
  type: 'PO' | 'GRR'; id: number; lineId: number; prLineId: number; uomId: number; userId: number;
  before: { productId: number | null; partNumber: string };
}

export async function saveProductChange(m: EntityManager, ctx: ChangeContext, change: ProductChangeDto) {
  if (ctx.before.productId !== change.fromProductId) {
    throw new BusinessError('PRODUCT_CHANGED', 'The current product has changed. Reload the document.', 409);
  }
  if (ctx.before.productId === change.productId || (ctx.type === 'GRR' && ctx.before.productId !== null)) {
    throw new BusinessError('PRODUCT_CHANGE_INVALID', 'Choose a different permitted product');
  }
  const reason = change.reason.trim();
  if (!reason) throw new BusinessError('REASON_REQUIRED', 'A reason is required');
  const { unitOfMeasureId } = await ProductUsage.markUsed(m, change.productId, { stock: ctx.type === 'GRR' });
  if (unitOfMeasureId !== ctx.uomId) throw new BusinessError('PRODUCT_UOM_MISMATCH', 'The selected product must use the same unit of measure');
  let snapshot = { ...await productSnapshot(m, change.productId), productChangeReason: reason };
  if (ctx.before.productId === null) {
    const existing = await m.query(`SELECT product_id, product_snapshot FROM purchase_requisition_line_products
      WHERE purchase_requisition_line_id = $1`, [ctx.prLineId]);
    if (existing.length && existing[0].product_id !== change.productId) {
      throw new BusinessError('PRODUCT_CHANGED', 'The current mapping has changed. Reload the document.', 409);
    }
    if (existing.length) snapshot = { ...existing[0].product_snapshot, productChangeReason: reason };
    if (!existing.length) {
      await m.query(`INSERT INTO purchase_requisition_line_products
        (purchase_requisition_line_id, product_id, reason, source_type, source_id, determined_by, product_snapshot)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [ctx.prLineId, change.productId, reason, ctx.type, ctx.id, ctx.userId, snapshot]);
    }
  } else {
    await m.query('UPDATE purchase_order_lines SET replacement_product_id = $2, replacement_reason = $3 WHERE id = $1',
      [ctx.lineId, change.productId, reason]);
  }
  await record(m, ctx.type, ctx.id, 'CHANGE_PRODUCT', ctx.userId, reason,
    { metadata: { lineId: ctx.lineId, productChange: { before: ctx.before, after: snapshot } } });
  return snapshot;
}
