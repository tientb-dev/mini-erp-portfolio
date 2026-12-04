import { MigrationInterface, QueryRunner } from 'typeorm';

const groupMapping = `('SC_RESPONSIBLE_SALES', 'SALES_CONTRACT', 'SALES_CONTRACT.CREATE', 'SALES_CONTRACT.CONFIGURE'),
  ('SC_RESPONSIBLE_PM', 'SALES_CONTRACT', 'PR.CREATE', 'SALES_CONTRACT.CONFIGURE'),
  ('PR_APPROVE_SALES', 'PR', 'PR.APPROVE', 'PR.CONFIGURE'),
  ('PR_APPROVE_PM', 'PR', 'PR.APPROVE', 'PR.CONFIGURE'),
  ('PR_RECEIVE', 'PR', 'PR.RECEIVE', 'PR.CONFIGURE')`;

/**
 * PO4 (po0-ba-specification §8): DRAFT → WAITING_FOR_APPROVE → WAITING_FOR_CONFIRMATION → DONE with rounds, workflow
 * nodes and tasks like the PR (separate tables, PR untouched), and the PO_APPROVE candidate group. No backfill (Q7):
 * a PO still waiting or APPROVED under the old one-step workflow blocks the migration; Draft/Rejected/Canceled carry over.
 */
export class PurchaseOrderWorkflow1735084800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM purchase_orders WHERE approval_status IN ('WAITING_FOR_APPROVE', 'APPROVED')) THEN
          RAISE EXCEPTION 'PO workflow migration requires no PO in WAITING_FOR_APPROVE or APPROVED (clean reset, Q7)';
        END IF;
      END $$;
      ALTER TABLE purchase_orders DROP CONSTRAINT purchase_orders_approval_status_check,
        ADD COLUMN approval_round int NOT NULL DEFAULT 0,
        ADD CONSTRAINT purchase_orders_approval_status_check CHECK (approval_status IN
          ('DRAFT', 'WAITING_FOR_APPROVE', 'WAITING_FOR_CONFIRMATION', 'DONE', 'REJECTED', 'CANCELED'));
      CREATE TABLE po_workflow_nodes (
        po_id int NOT NULL REFERENCES purchase_orders(id),
        round int NOT NULL,
        step text NOT NULL CHECK (step IN ('APPROVAL', 'CONFIRMATION')),
        assignee_role_label text NOT NULL,
        assignee_id int NOT NULL REFERENCES users(id),
        result text CHECK (result IN ('APPROVED', 'REJECTED')),
        actor_id int REFERENCES users(id),
        acted_at timestamptz,
        invalidated_at timestamptz,
        PRIMARY KEY (po_id, round, step)
      );
      CREATE TABLE po_notifications (
        id serial PRIMARY KEY,
        po_id int NOT NULL REFERENCES purchase_orders(id),
        recipient_id int NOT NULL REFERENCES users(id),
        action text NOT NULL,
        round int NOT NULL,
        reason text,
        task_step text CHECK (task_step IN ('APPROVAL', 'CONFIRMATION')),
        created_at timestamptz NOT NULL DEFAULT now(),
        read_at timestamptz,
        resolved_at timestamptz
      );
      CREATE INDEX po_notifications_recipient_idx ON po_notifications (recipient_id, id DESC);
      CREATE UNIQUE INDEX idx_po_notification_open_task ON po_notifications (po_id) WHERE task_step IS NOT NULL AND resolved_at IS NULL;

      ALTER TABLE workflow_candidate_groups DROP CONSTRAINT chk_workflow_candidate_group_mapping,
        ADD CONSTRAINT chk_workflow_candidate_group_mapping CHECK ((code, document_type, process_permission, configure_permission)
          IN (${groupMapping}, ('PO_APPROVE', 'PO', 'PO.APPROVE', 'PO.CONFIGURE')));
      INSERT INTO workflow_candidate_groups (code, document_type, process_permission, configure_permission, name)
        VALUES ('PO_APPROVE', 'PO', 'PO.APPROVE', 'PO.CONFIGURE', 'Duyệt đơn đặt hàng');
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM purchase_orders WHERE approval_round > 0)
          OR EXISTS (SELECT 1 FROM workflow_candidate_members m JOIN workflow_candidate_groups g ON g.id = m.group_id WHERE g.code = 'PO_APPROVE')
          OR EXISTS (SELECT 1 FROM approval_histories h JOIN workflow_candidate_groups g ON g.id = h.document_id
            WHERE h.document_type = 'WORKFLOW_CANDIDATE_GROUP' AND g.code = 'PO_APPROVE') THEN
          RAISE EXCEPTION 'PO workflow data or PO_APPROVE configuration exists';
        END IF;
      END $$;
      DELETE FROM workflow_candidate_groups WHERE code = 'PO_APPROVE';
      ALTER TABLE workflow_candidate_groups DROP CONSTRAINT chk_workflow_candidate_group_mapping,
        ADD CONSTRAINT chk_workflow_candidate_group_mapping CHECK ((code, document_type, process_permission, configure_permission)
          IN (${groupMapping}));
      DROP TABLE po_notifications, po_workflow_nodes;
      ALTER TABLE purchase_orders DROP CONSTRAINT purchase_orders_approval_status_check, DROP COLUMN approval_round,
        ADD CONSTRAINT purchase_orders_approval_status_check CHECK
          (approval_status IN ('DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'));
    `);
  }
}
