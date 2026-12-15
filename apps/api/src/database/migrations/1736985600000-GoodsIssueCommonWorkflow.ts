import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GoodsIssueCommonWorkflow1736985600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await this.requireEmptyIssues(q);
    await q.query(`ALTER TABLE goods_issues
      ADD COLUMN approval_round int NOT NULL DEFAULT 0,
      ADD COLUMN draft_approver_id int REFERENCES users(id)`);
    await q.query(`CREATE TABLE gi_workflow_nodes (
      gi_id int NOT NULL REFERENCES goods_issues(id),
      round int NOT NULL,
      assignee_id int NOT NULL REFERENCES users(id),
      result text CHECK (result IN ('APPROVED', 'REJECTED')),
      actor_id int REFERENCES users(id),
      acted_at timestamptz,
      invalidated_at timestamptz,
      PRIMARY KEY (gi_id, round)
    );
    CREATE TABLE gi_notifications (
      id serial PRIMARY KEY,
      gi_id int NOT NULL REFERENCES goods_issues(id),
      recipient_id int NOT NULL REFERENCES users(id),
      action text NOT NULL,
      round int NOT NULL,
      reason text,
      task_step text CHECK (task_step = 'APPROVAL'),
      created_at timestamptz NOT NULL DEFAULT now(),
      read_at timestamptz,
      resolved_at timestamptz
    );
    CREATE INDEX gi_notifications_recipient_idx ON gi_notifications (recipient_id, id DESC);
    CREATE UNIQUE INDEX idx_gi_notification_open_task ON gi_notifications (gi_id)
      WHERE task_step IS NOT NULL AND resolved_at IS NULL`);
  }

  async down(q: QueryRunner) {
    await this.requireEmptyIssues(q);
    await q.query('DROP TABLE gi_notifications, gi_workflow_nodes');
    await q.query('ALTER TABLE goods_issues DROP COLUMN approval_round, DROP COLUMN draft_approver_id');
  }

  private async requireEmptyIssues(q: QueryRunner) {
    await q.query('LOCK TABLE goods_issues IN ACCESS EXCLUSIVE MODE');
    const [existing] = await q.query('SELECT 1 FROM goods_issues LIMIT 1');
    if (existing) throw new Error('Goods Issue Common Workflow requires an empty goods_issues table. Stop and consult BA.');
  }
}
