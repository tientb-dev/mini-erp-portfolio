import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OA6.4 (D04): pr_workflow_nodes.department never held a department; it is the snapshot of the Role name that gave the
 * assignee the step permission when the step was assigned (submit/reassign). Renamed to say so; values are kept.
 */
export class PrWorkflowAssigneeRoleLabel1734652800000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE pr_workflow_nodes RENAME COLUMN department TO assignee_role_label');
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE pr_workflow_nodes RENAME COLUMN assignee_role_label TO department');
  }
}
