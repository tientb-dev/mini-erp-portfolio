import { MigrationInterface, QueryRunner } from 'typeorm';

const TARGETS = "'PR', 'PO', 'GRR', 'GIR', 'GR', 'GI', 'SALES_CONTRACT', 'USER', 'ROLE', 'JOB_TITLE', 'ORG_UNIT', 'WORKFLOW_CANDIDATE_GROUP', 'BRANCH', 'WAREHOUSE', 'STORAGE_LOCATION'";
const PERMISSIONS: [string, string, number][] = [
  ['WAREHOUSE_GROUP.VIEW', 'Xem nhóm kho', 54], ['WAREHOUSE_GROUP.CREATE', 'Tạo nhóm kho', 55], ['WAREHOUSE_GROUP.UPDATE', 'Sửa nhóm kho', 56],
];

/**
 * INV5.1a W2a (WH-GROUP-001…003, ADR-0021 §1, §2, §11): the Warehouse Group catalog, a **nullable** `warehouses.warehouse_group_id`
 * and the single Project Warehouse Group (`is_project`, at most one row). No mapping by code/name: the Admin assigns each
 * warehouse through the UI (W2b); NOT NULL comes in a later release (W2c/W2d). Grants are only added (ADMIN).
 */
export class WarehouseGroups1736726400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE warehouse_groups (
        id serial PRIMARY KEY,
        code varchar(50) NOT NULL CHECK (code = btrim(code) AND code <> ''),
        name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
        description text NULL,
        is_active boolean NOT NULL DEFAULT true,
        is_project boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by int NULL REFERENCES users(id),
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by int NULL REFERENCES users(id),
        CONSTRAINT chk_warehouse_group_project_active CHECK (NOT is_project OR is_active)
      );
      CREATE UNIQUE INDEX ux_warehouse_groups_code ON warehouse_groups (lower(code));
      CREATE UNIQUE INDEX ux_warehouse_groups_project ON warehouse_groups (is_project) WHERE is_project;
      ALTER TABLE warehouses ADD COLUMN warehouse_group_id int NULL REFERENCES warehouse_groups(id) ON DELETE RESTRICT;
      CREATE INDEX ix_warehouses_warehouse_group ON warehouses (warehouse_group_id);
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK
        (document_type IN (${TARGETS}, 'WAREHOUSE_GROUP') AND document_id > 0);
    `);
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    for (const [code, name, order] of PERMISSIONS) {
      await q.query(`INSERT INTO permissions (code, module, name, admin_only, sort_order) VALUES ($1, 'MASTER_DATA', $2, false, $3)`,
        [code, name, order]);
    }
    await q.query(`INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'ADMIN' AND p.code LIKE 'WAREHOUSE\\_GROUP.%' ON CONFLICT DO NOTHING`);
  }

  /** Append-only WAREHOUSE_GROUP activity blocks the rollback (as Branches M9): from then on only the backup restores. */
  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      SELECT pg_advisory_xact_lock(hashtext('grants'));
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM approval_histories WHERE document_type = 'WAREHOUSE_GROUP') THEN
          RAISE EXCEPTION 'WAREHOUSE_GROUP activity exists; it is append-only and cannot be removed by a rollback';
        END IF;
      END $$;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code LIKE 'WAREHOUSE\\_GROUP.%');
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permission_scopes WHERE permission_id IN (SELECT id FROM permissions WHERE code LIKE 'WAREHOUSE\\_GROUP.%');
      DELETE FROM permissions WHERE code LIKE 'WAREHOUSE\\_GROUP.%';
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK (document_type IN (${TARGETS}) AND document_id > 0);
      ALTER TABLE warehouses DROP COLUMN warehouse_group_id;
      DROP TABLE warehouse_groups;
    `);
  }
}
