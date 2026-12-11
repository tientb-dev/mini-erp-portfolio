import { MigrationInterface, QueryRunner } from 'typeorm';

/** GR-WF-02a (BA INV2.7 GR14): planned reviewer/approver saved with a Draft/Rejected PNK, as PR draft_approver_id/draft_receiver_id. */
export class GrDraftAssignees1736380800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE goods_receipts ADD COLUMN draft_reviewer_id int REFERENCES users(id),
      ADD COLUMN draft_approver_id int REFERENCES users(id)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE goods_receipts DROP COLUMN draft_reviewer_id, DROP COLUMN draft_approver_id');
  }
}
