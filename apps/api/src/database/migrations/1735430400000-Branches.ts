import { MigrationInterface, QueryRunner } from 'typeorm';

const activityTargets = "'PR', 'PO', 'GRR', 'GIR', 'GR', 'GI', 'SALES_CONTRACT', 'USER', 'ROLE', 'JOB_TITLE', 'ORG_UNIT', 'WORKFLOW_CANDIDATE_GROUP'";
const PERMISSIONS: [string, string, number][] = [
  ['BRANCH.VIEW', 'Xem chi nhánh', 51], ['BRANCH.CREATE', 'Tạo chi nhánh', 52], ['BRANCH.UPDATE', 'Sửa chi nhánh', 53],
];

/**
 * INV2.1 M2a (BRANCH-001, ADR-0019 §3): the Branch catalog and a **nullable** `warehouses.branch_id`.
 * Existing warehouses are not mapped here: BA's confirmed file is applied through the UI/API (M2b); NOT NULL is M2d.
 */
export class Branches1735430400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE branches (
        id serial PRIMARY KEY,
        code varchar(50) NOT NULL CHECK (code = btrim(code) AND code <> ''),
        name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
        address text NULL,
        description text NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by int NULL REFERENCES users(id),
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by int NULL REFERENCES users(id)
      );
      CREATE UNIQUE INDEX ux_branches_code ON branches (lower(code));
      ALTER TABLE warehouses ADD COLUMN branch_id int NULL REFERENCES branches(id) ON DELETE RESTRICT;
      CREATE INDEX ix_warehouses_branch ON warehouses (branch_id);
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK
        (document_type IN (${activityTargets}, 'BRANCH', 'WAREHOUSE') AND document_id > 0);
    `);
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    for (const [code, name, order] of PERMISSIONS) {
      await q.query(`INSERT INTO permissions (code, module, name, admin_only, sort_order) VALUES ($1, 'MASTER_DATA', $2, false, $3)`,
        [code, name, order]);
    }
    await q.query(`INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'ADMIN' AND p.code LIKE 'BRANCH.%' ON CONFLICT DO NOTHING`);
  }

  /**
   * M9: the operator exports the warehouse → branch mapping before rolling back (runbook INV2.1 §Rollback); the rollback drops it.
   * Append-only BRANCH activity blocks the rollback: from then on only the M0 backup restores.
   */
  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      SELECT pg_advisory_xact_lock(hashtext('grants'));
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM approval_histories WHERE document_type IN ('BRANCH', 'WAREHOUSE')) THEN
          RAISE EXCEPTION 'BRANCH or WAREHOUSE activity exists; it is append-only and cannot be removed by a rollback';
        END IF;
      END $$;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code LIKE 'BRANCH.%');
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permission_scopes WHERE permission_id IN (SELECT id FROM permissions WHERE code LIKE 'BRANCH.%');
      DELETE FROM permissions WHERE code LIKE 'BRANCH.%';
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK
        (document_type IN (${activityTargets}) AND document_id > 0);
      ALTER TABLE warehouses DROP COLUMN branch_id;
      DROP TABLE branches;
    `);
  }
}
