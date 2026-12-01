import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OA6.3c (D01, D11-N): goods bought for a PR line are issued for that PR line.
 * - inventory_lots.purchase_requisition_line_id: the PR line a lot was bought for, stamped at GR approval from the chain
 *   GR line → GRR line → PO line → PR line (immutable; the source HĐ and responsible sales stay as before).
 * - goods_issue_line_lots: lots and quantities the user picked for a bulk GI line (kept on DRAFT/REJECTED like the SN
 *   selection); submit reserves exactly these through goods_issue_line_allocations instead of FIFO.
 * No backfill: lots received before OA6.3c need the approved Clean Reset (OA6 D07).
 */
export class LotPurchaseRequisitionLine1734566400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM inventory_lots) THEN
          RAISE EXCEPTION 'Inventory lots without PR-line provenance exist; run the approved Clean Reset first (OA6 D07)';
        END IF;
      END $$;
      ALTER TABLE inventory_lots ADD COLUMN purchase_requisition_line_id int NOT NULL REFERENCES purchase_requisition_lines(id);
      CREATE INDEX idx_inventory_lots_pr_line ON inventory_lots (warehouse_id, purchase_requisition_line_id);
      CREATE TABLE goods_issue_line_lots (
        id serial PRIMARY KEY,
        goods_issue_line_id int NOT NULL REFERENCES goods_issue_lines(id),
        inventory_lot_id int NOT NULL REFERENCES inventory_lots(id),
        quantity numeric(18,3) NOT NULL CHECK (quantity > 0 AND quantity = trunc(quantity)),
        UNIQUE (goods_issue_line_id, inventory_lot_id));
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      DROP TABLE goods_issue_line_lots;
      DROP INDEX idx_inventory_lots_pr_line;
      ALTER TABLE inventory_lots DROP COLUMN purchase_requisition_line_id;
    `);
  }
}
