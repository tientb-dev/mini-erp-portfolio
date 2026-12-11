import { MigrationInterface, QueryRunner } from 'typeorm';

export class DocumentDraftApprovers1736467200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE purchase_orders ADD COLUMN draft_approver_id int REFERENCES users(id)');
    await q.query('ALTER TABLE goods_receipt_requests ADD COLUMN draft_approver_id int REFERENCES users(id)');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE goods_receipt_requests DROP COLUMN draft_approver_id');
    await q.query('ALTER TABLE purchase_orders DROP COLUMN draft_approver_id');
  }
}
