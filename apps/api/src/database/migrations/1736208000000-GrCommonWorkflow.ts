import { MigrationInterface, QueryRunner } from 'typeorm';

/** 04 §Quyền ĐNNK và PNK: keys added with the GR Common Workflow (INV2.7). Frozen here, independent of the seed. */
export const GR_COMMON_PERMISSIONS: [string, string, string[]][] = [
  ['GR.REASSIGN', 'Phân công lại phiếu nhập kho', ['ALL', 'CREATOR', 'ASSIGNED']],
  ['GR.DOSSIER_MANAGE', 'Quản lý hồ sơ phiếu nhập kho', ['ALL', 'CREATOR', 'ASSIGNED', 'WAREHOUSE']],
];
/** M5 for GR (DOSSIER-PERM-001): default roles holding GR.CREATE gain GR.DOSSIER_MANAGE CREATOR. Frozen here. */
export const GR_DOSSIER_ROLES = ['PURCHASING', 'WAREHOUSE_STAFF', 'WAREHOUSE_MANAGER', 'CHIEF_ACCOUNTANT', 'COO'];

/**
 * INV2.7 (03 §2b GR-WF-01…03, GR-DOC-01; ADR-0019 §7): the GR follows the GRR round/node/task model on its own tables with
 * two steps REVIEW → APPROVAL and the status WAITING_FOR_REVIEW. No conversion of the legacy one-step workflow (Q10, M6):
 * a GR waiting under the legacy assignment blocks the migration (Dev/Test are reset instead). Draft/Rejected/Approved/
 * Canceled carry over as round 0 (no node: nothing pending; an APPROVED GR keeps its stock effect).
 */
export class GrCommonWorkflow1736208000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM goods_receipts WHERE approval_status = 'WAITING_FOR_APPROVE') THEN
          RAISE EXCEPTION 'GR workflow migration requires no GR in WAITING_FOR_APPROVE (M6, Q10: reset Dev/Test)';
        END IF;
      END $$;
      ALTER TABLE goods_receipts DROP CONSTRAINT goods_receipts_approval_status_check;
      ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_approval_status_check
        CHECK (approval_status IN ('DRAFT', 'WAITING_FOR_REVIEW', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'));
      ALTER TABLE goods_receipts ADD COLUMN approval_round int NOT NULL DEFAULT 0;
      CREATE TABLE gr_workflow_nodes (
        gr_id int NOT NULL REFERENCES goods_receipts(id),
        round int NOT NULL,
        step text NOT NULL CHECK (step IN ('REVIEW', 'APPROVAL')),
        assignee_role_label text NOT NULL,
        assignee_id int NOT NULL REFERENCES users(id),
        result text CHECK (result IN ('APPROVED', 'REJECTED')),
        actor_id int REFERENCES users(id),
        acted_at timestamptz,
        invalidated_at timestamptz,
        PRIMARY KEY (gr_id, round, step)
      );
      CREATE TABLE gr_notifications (
        id serial PRIMARY KEY,
        gr_id int NOT NULL REFERENCES goods_receipts(id),
        recipient_id int NOT NULL REFERENCES users(id),
        action text NOT NULL,
        round int NOT NULL,
        reason text,
        task_step text CHECK (task_step IN ('REVIEW', 'APPROVAL')),
        created_at timestamptz NOT NULL DEFAULT now(),
        read_at timestamptz,
        resolved_at timestamptz
      );
      CREATE INDEX gr_notifications_recipient_idx ON gr_notifications (recipient_id, id DESC);
      CREATE UNIQUE INDEX idx_gr_notification_open_task ON gr_notifications (gr_id) WHERE task_step IS NOT NULL AND resolved_at IS NULL;
    `);
    for (const [code, name, scopes] of GR_COMMON_PERMISSIONS) {
      await q.query(`INSERT INTO permissions (code, module, name, admin_only, supported_scopes, sort_order)
        SELECT $1, module, $2, false, $3, sort_order + 1 FROM permissions WHERE code = 'GR.APPROVE' ON CONFLICT (code) DO NOTHING`,
      [code, name, scopes]);
    }
    // ADMIN gets the new keys with ALL through the catalog trigger; M5 is additive only (Q09), roles bumped for open forms.
    const targets = `SELECT r.id AS role_id, d.id AS permission_id FROM roles r
      JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions c ON c.id = rp.permission_id AND c.code = 'GR.CREATE'
      JOIN permissions d ON d.code = 'GR.DOSSIER_MANAGE' WHERE r.code = ANY($1) AND NOT r.is_system`;
    await q.query(`INSERT INTO role_permissions (role_id, permission_id) ${targets} ON CONFLICT DO NOTHING`, [GR_DOSSIER_ROLES]);
    const changed: { role_id: number }[] = await q.query(`WITH s AS (INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
      SELECT role_id, permission_id, 'CREATOR' FROM (${targets}) t ON CONFLICT DO NOTHING RETURNING role_id)
      SELECT DISTINCT role_id FROM s`, [GR_DOSSIER_ROLES]);
    if (changed.length) await q.query('UPDATE roles SET version = version + 1 WHERE id = ANY($1)', [changed.map(r => r.role_id)]);
  }

  /** Only before any GR used the new workflow; otherwise restore the M0 backup (M9). */
  async down(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM goods_receipts WHERE approval_round > 0 OR approval_status = 'WAITING_FOR_REVIEW') THEN
          RAISE EXCEPTION 'GR workflow data exists: restore the M0 backup instead';
        END IF;
      END $$;
      ALTER TABLE role_permission_scopes DISABLE TRIGGER guard_role_permission_scope_rows;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permission_scopes WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('GR.REASSIGN', 'GR.DOSSIER_MANAGE'));
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('GR.REASSIGN', 'GR.DOSSIER_MANAGE'));
      DELETE FROM permissions WHERE code IN ('GR.REASSIGN', 'GR.DOSSIER_MANAGE');
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes ENABLE TRIGGER guard_role_permission_scope_rows;
      DROP TABLE gr_notifications, gr_workflow_nodes;
      ALTER TABLE goods_receipts DROP COLUMN approval_round;
      ALTER TABLE goods_receipts DROP CONSTRAINT goods_receipts_approval_status_check;
      ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_approval_status_check
        CHECK (approval_status IN ('DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'));
    `);
  }
}
