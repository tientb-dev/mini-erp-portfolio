import { MigrationInterface, QueryRunner } from 'typeorm';

export class PurchaseOrderProductIntegration1735171200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      ALTER TABLE purchase_requisition_line_products ADD COLUMN product_snapshot jsonb NOT NULL;
      ALTER TABLE goods_receipt_request_lines
        ADD COLUMN product_id int REFERENCES products(id),
        ADD COLUMN product_snapshot jsonb NOT NULL,
        ADD COLUMN product_change_reason text;
      ALTER TABLE goods_issue_request_lines DROP CONSTRAINT uq_goods_issue_request_lines_pr_line,
        ADD CONSTRAINT uq_goods_issue_request_lines_pr_product UNIQUE (goods_issue_request_id, purchase_requisition_line_id, product_id);
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM goods_receipt_request_lines)
          OR EXISTS (SELECT 1 FROM purchase_requisition_line_products) THEN
          RAISE EXCEPTION 'Rollback would discard saved product resolutions and receipt snapshots';
        END IF;
      END $$;
      ALTER TABLE goods_issue_request_lines DROP CONSTRAINT uq_goods_issue_request_lines_pr_product,
        ADD CONSTRAINT uq_goods_issue_request_lines_pr_line UNIQUE (goods_issue_request_id, purchase_requisition_line_id);
      ALTER TABLE goods_receipt_request_lines DROP COLUMN product_change_reason, DROP COLUMN product_snapshot, DROP COLUMN product_id;
      ALTER TABLE purchase_requisition_line_products DROP COLUMN product_snapshot;
    `);
  }
}
