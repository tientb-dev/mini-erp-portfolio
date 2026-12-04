import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * PO3 (po0-ba-specification §2): supplier chosen by Purchasing for a PR line on the purchase needs list. Shared by every
 * PO.CREATE holder and kept apart from the PR (the PR line's own supplier and saved POs never change).
 */
export class PurchaseNeedSupplier1734912000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE purchase_need_suppliers (
      purchase_requisition_line_id int PRIMARY KEY REFERENCES purchase_requisition_lines(id) ON DELETE CASCADE,
      supplier_id int NOT NULL REFERENCES suppliers(id),
      assigned_by int NOT NULL REFERENCES users(id),
      assigned_at timestamptz NOT NULL DEFAULT now())`);
  }

  async down(q: QueryRunner) {
    await q.query('DROP TABLE purchase_need_suppliers');
  }
}
