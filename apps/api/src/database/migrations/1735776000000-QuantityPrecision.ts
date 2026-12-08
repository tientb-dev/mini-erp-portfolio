import { MigrationInterface, QueryRunner } from 'typeorm';

/** Document-line quantities, HĐ → PXK (03 QTY-001): positive (existing CHECKs), ≤ 2 decimals, ≤ 999999999.99 (BA02). */
export const LINE_QUANTITY_COLUMNS: [table: string, column: string][] = [
  ['sales_contract_lines', 'quantity'], ['purchase_requisition_lines', 'quantity'], ['purchase_order_lines', 'quantity'],
  ['goods_receipt_request_lines', 'quantity'], ['goods_receipt_lines', 'quantity'], ['goods_receipt_details', 'quantity'],
  ['goods_issue_request_lines', 'quantity'], ['goods_issue_lines', 'quantity'],
  ['goods_issue_line_lots', 'quantity'], ['goods_issue_line_allocations', 'quantity'],
];
/** Balances and aggregates derived from the lines: ≤ 2 decimals only; their sign rules stay as they are, no upper bound. */
export const AGGREGATE_QUANTITY_COLUMNS: [table: string, column: string][] = [
  ['purchase_order_lines', 'received_quantity'],
  ['inventories', 'on_hand_quantity'], ['inventories', 'reserved_quantity'],
  ['inventory_lots', 'received_quantity'], ['inventory_lots', 'on_hand_quantity'], ['inventory_lots', 'reserved_quantity'],
  ['inventory_transactions', 'quantity'],
];
export const QUANTITY_COLUMNS = [...LINE_QUANTITY_COLUMNS, ...AGGREGATE_QUANTITY_COLUMNS];
export const QUANTITY_MAX = '999999999.99';

/** Document lines whose product is serial tracked (PO: replacement, PR product or temporary mapping, as at INV2.4). */
const SERIAL_LINES: [table: string, from: string][] = [
  ['purchase_requisition_lines', 'purchase_requisition_lines l JOIN products p ON p.id = l.product_id'],
  ['purchase_order_lines', `purchase_order_lines l JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
    LEFT JOIN purchase_requisition_line_products map ON map.purchase_requisition_line_id = prl.id
    JOIN products p ON p.id = COALESCE(l.replacement_product_id, prl.product_id, map.product_id)`],
  ['goods_receipt_request_lines', 'goods_receipt_request_lines l JOIN products p ON p.id = l.product_id'],
  ['goods_receipt_lines', 'goods_receipt_lines l JOIN products p ON p.id = l.product_id'],
  ['goods_issue_request_lines', 'goods_issue_request_lines l JOIN products p ON p.id = l.product_id'],
  ['goods_issue_lines', 'goods_issue_lines l JOIN products p ON p.id = l.product_id'],
];

/** CHECKs that allowed whole issue quantities only; QTY-001 moves the SN rule to the services (flag lives on products). */
const WHOLE_CHECKS = [['goods_issue_lines', 'goods_issue_lines_quantity_check'], ['goods_issue_line_lots', 'goods_issue_line_lots_quantity_check']];

const tables = () => [...new Set(QUANTITY_COLUMNS.map(([table]) => table))];
export const qtyCheckName = (table: string, column: string) => `chk_${table}_${column}_qty001`;
const isLine = (table: string, column: string) => LINE_QUANTITY_COLUMNS.some(([t, c]) => t === table && c === column);

/**
 * INV2.4 M7 (03 QTY-001, ADR-0019 §5, I-QT-03/05, BA01/BA02). A column with a fixed scale makes PostgreSQL round before any
 * CHECK runs, so the quantity columns become unconstrained `numeric` and a CHECK rejects a third decimal (and, on document
 * lines, anything above 999999999.99). The tables are locked and checked first: a value with a third decimal, a line above
 * the maximum or a fractional quantity on a serial-tracked line stops the migration with the rows listed. Nothing is corrected.
 */
export class QuantityPrecision1735776000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`LOCK TABLE ${tables().join(', ')}, products, purchase_requisition_line_products IN SHARE MODE`);
    const found: string[] = [];
    for (const [table, column] of QUANTITY_COLUMNS) {
      const rows: { id: number; value: string }[] = await q.query(
        `SELECT id, ${column}::text AS value FROM ${table} WHERE ${column} <> round(${column}, 2) ORDER BY id`);
      found.push(...rows.map(r => `${table}.${column} id=${r.id} value=${r.value} (more than 2 decimals)`));
      if (!isLine(table, column)) continue;
      const over: { id: number; value: string }[] = await q.query(
        `SELECT id, ${column}::text AS value FROM ${table} WHERE ${column} > ${QUANTITY_MAX} ORDER BY id`);
      found.push(...over.map(r => `${table}.${column} id=${r.id} value=${r.value} (above ${QUANTITY_MAX})`));
    }
    for (const [table, from] of SERIAL_LINES) {
      const rows: { id: number; value: string; part: string }[] = await q.query(
        `SELECT l.id, l.quantity::text AS value, p.part_number AS part FROM ${from}
          WHERE p.is_serial_tracked AND l.quantity <> trunc(l.quantity) ORDER BY l.id`);
      found.push(...rows.map(r => `${table}.quantity id=${r.id} value=${r.value} product=${r.part} (serial tracked, not whole)`));
    }
    if (found.length) {
      throw new Error(`QTY-001 preflight failed: ${found.length} value(s) need a business decision; nothing was changed.\n`
        + found.slice(0, 200).join('\n') + (found.length > 200 ? `\n… ${found.length - 200} more` : ''));
    }
    for (const [table, column] of QUANTITY_COLUMNS) {
      const rule = `${column} = round(${column}, 2)` + (isLine(table, column) ? ` AND ${column} <= ${QUANTITY_MAX}` : '');
      // round() is exact here (preflight: no third decimal); it only drops the trailing zero of the old scale 3.
      await q.query(`ALTER TABLE ${table} ALTER COLUMN ${column} TYPE numeric USING round(${column}, 2),
        ADD CONSTRAINT ${qtyCheckName(table, column)} CHECK (${rule})`);
    }
    for (const [table, name] of WHOLE_CHECKS) {
      await q.query(`ALTER TABLE ${table} DROP CONSTRAINT ${name}, ADD CONSTRAINT ${name} CHECK (quantity > 0)`);
    }
  }

  /**
   * Back to numeric(18,3): every stored value has ≤ 2 decimals (CHECK), so nothing is rounded; a value too large for it
   * fails the ALTER instead. The whole-number CHECKs return only if no fractional issue exists.
   */
  async down(q: QueryRunner): Promise<void> {
    // Aggregates have no upper bound here; numeric(18,3) holds 15 integer digits. Stop and name the row, change nothing.
    for (const [table, column] of QUANTITY_COLUMNS) {
      const [row] = await q.query(`SELECT id, ${column}::text AS value FROM ${table} WHERE abs(${column}) >= 1e15 ORDER BY id LIMIT 1`);
      if (row) throw new Error(`Cannot narrow ${table}.${column} to numeric(18,3): id=${row.id} has ${row.value}; nothing was changed`);
    }
    for (const [table, name] of WHOLE_CHECKS) {
      const [row] = await q.query(`SELECT id, quantity::text AS value FROM ${table} WHERE quantity <> trunc(quantity) ORDER BY id LIMIT 1`);
      if (row) throw new Error(`Cannot restore ${name}: ${table} id=${row.id} has quantity ${row.value}; nothing was changed`);
    }
    for (const [table, column] of QUANTITY_COLUMNS) {
      await q.query(`ALTER TABLE ${table} DROP CONSTRAINT ${qtyCheckName(table, column)}, ALTER COLUMN ${column} TYPE numeric(18,3)`);
    }
    for (const [table, name] of WHOLE_CHECKS) {
      await q.query(`ALTER TABLE ${table} DROP CONSTRAINT ${name}, ADD CONSTRAINT ${name} CHECK (quantity > 0 AND quantity = trunc(quantity))`);
    }
  }
}
