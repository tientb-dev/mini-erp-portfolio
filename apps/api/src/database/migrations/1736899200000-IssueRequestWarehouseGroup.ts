import { MigrationInterface, QueryRunner } from 'typeorm';

/** W3 requires an empty GIR chain. Historical warehouse assignments cannot establish GIR group ownership. */
export class IssueRequestWarehouseGroup1736899200000 implements MigrationInterface {
  name = 'IssueRequestWarehouseGroup1736899200000';

  async up(q: QueryRunner) {
    await this.requireEmptyChain(q);
    await q.query(`ALTER TABLE goods_issue_requests
      ADD COLUMN warehouse_group_id int NOT NULL REFERENCES warehouse_groups(id),
      ADD COLUMN approval_round int NOT NULL DEFAULT 0,
      ADD COLUMN draft_approver_id int REFERENCES users(id),
      DROP COLUMN warehouse_id`);
    await q.query('CREATE INDEX idx_gir_warehouse_group ON goods_issue_requests (warehouse_group_id)');
    await q.query(`CREATE TABLE gir_workflow_nodes (
      gir_id int NOT NULL REFERENCES goods_issue_requests(id),
      round int NOT NULL,
      step text NOT NULL CHECK (step = 'APPROVAL'),
      assignee_id int NOT NULL REFERENCES users(id),
      result text CHECK (result IN ('APPROVED', 'REJECTED')),
      actor_id int REFERENCES users(id),
      acted_at timestamptz,
      invalidated_at timestamptz,
      PRIMARY KEY (gir_id, round, step)
    );
    CREATE TABLE gir_notifications (
      id serial PRIMARY KEY,
      gir_id int NOT NULL REFERENCES goods_issue_requests(id),
      recipient_id int NOT NULL REFERENCES users(id),
      action text NOT NULL,
      round int NOT NULL,
      reason text,
      task_step text CHECK (task_step = 'APPROVAL'),
      created_at timestamptz NOT NULL DEFAULT now(),
      read_at timestamptz,
      resolved_at timestamptz
    );
    CREATE INDEX gir_notifications_recipient_idx ON gir_notifications (recipient_id, id DESC);
    CREATE UNIQUE INDEX idx_gir_notification_open_task ON gir_notifications (gir_id)
      WHERE task_step IS NOT NULL AND resolved_at IS NULL`);
  }

  async down(q: QueryRunner) {
    await this.requireEmptyChain(q);
    await q.query('DROP TABLE gir_notifications, gir_workflow_nodes');
    await q.query(`ALTER TABLE goods_issue_requests
      ADD COLUMN warehouse_id int NOT NULL REFERENCES warehouses(id),
      DROP COLUMN approval_round,
      DROP COLUMN draft_approver_id,
      DROP COLUMN warehouse_group_id`);
  }

  private async requireEmptyChain(q: QueryRunner) {
    await q.query('LOCK TABLE goods_issue_requests, goods_issues IN ACCESS EXCLUSIVE MODE');
    const [{ requests, issues }] = await q.query(`SELECT
      (SELECT count(*)::int FROM goods_issue_requests) AS requests,
      (SELECT count(*)::int FROM goods_issues) AS issues`);
    if (requests || issues) {
      throw new Error(`W3 requires an empty outbound chain (${requests} GIR, ${issues} GI). Stop and review with BA.`);
    }
  }
}
