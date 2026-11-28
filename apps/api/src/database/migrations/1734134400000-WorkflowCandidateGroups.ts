import { MigrationInterface, QueryRunner } from 'typeorm';

const activityTargets = "'PR', 'PO', 'GRR', 'GIR', 'GR', 'GI', 'SALES_CONTRACT', 'USER', 'ROLE', 'JOB_TITLE', 'ORG_UNIT'";
const permissions = "'SALES_CONTRACT.CONFIGURE', 'SALES_CONTRACT.ASSIGN_PM'";

export class WorkflowCandidateGroups1734134400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      SELECT pg_advisory_xact_lock(hashtext('grants'));
      INSERT INTO permissions (code, module, name, admin_only, supported_scopes, sort_order) VALUES
        ('SALES_CONTRACT.CONFIGURE', 'SALES_CONTRACT', 'Cấu hình quy trình hợp đồng bán', true, '{}', 212),
        ('SALES_CONTRACT.ASSIGN_PM', 'SALES_CONTRACT', 'Chỉ định PM phụ trách hợp đồng', false,
          ARRAY['ALL','CREATOR','RESPONSIBLE','ORG_UNIT','ORG_UNIT_TREE'], 211);

      -- SALES may already exist at upgrade time. Add only the new permission and its approved defaults.
      INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
        WHERE r.code = 'SALES' AND p.code = 'SALES_CONTRACT.ASSIGN_PM';
      INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
        SELECT r.id, p.id, s.scope_type FROM roles r CROSS JOIN permissions p
        CROSS JOIN (VALUES ('CREATOR'), ('RESPONSIBLE')) s(scope_type)
        WHERE r.code = 'SALES' AND p.code = 'SALES_CONTRACT.ASSIGN_PM';

      CREATE TABLE workflow_candidate_groups (
        id serial PRIMARY KEY,
        code text NOT NULL UNIQUE,
        document_type text NOT NULL,
        process_permission text NOT NULL REFERENCES permissions(code),
        configure_permission text NOT NULL REFERENCES permissions(code),
        name text NOT NULL CHECK (length(btrim(name)) > 0),
        version int NOT NULL DEFAULT 1 CHECK (version > 0),
        CONSTRAINT chk_workflow_candidate_group_mapping CHECK (
          (code, document_type, process_permission, configure_permission) IN (
            ('SC_RESPONSIBLE_SALES', 'SALES_CONTRACT', 'SALES_CONTRACT.CREATE', 'SALES_CONTRACT.CONFIGURE'),
            ('SC_RESPONSIBLE_PM', 'SALES_CONTRACT', 'PR.CREATE', 'SALES_CONTRACT.CONFIGURE'),
            ('PR_APPROVE_SALES', 'PR', 'PR.APPROVE', 'PR.CONFIGURE'),
            ('PR_APPROVE_PM', 'PR', 'PR.APPROVE', 'PR.CONFIGURE'),
            ('PR_RECEIVE', 'PR', 'PR.RECEIVE', 'PR.CONFIGURE')
          )
        )
      );
      CREATE TABLE workflow_candidate_members (
        id serial PRIMARY KEY,
        group_id int NOT NULL REFERENCES workflow_candidate_groups(id),
        role_id int REFERENCES roles(id),
        user_id int REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by int NOT NULL REFERENCES users(id),
        CHECK ((role_id IS NULL) <> (user_id IS NULL))
      );
      CREATE UNIQUE INDEX ux_workflow_candidate_members_role ON workflow_candidate_members (group_id, role_id)
        WHERE role_id IS NOT NULL;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_user ON workflow_candidate_members (group_id, user_id)
        WHERE user_id IS NOT NULL;

      INSERT INTO workflow_candidate_groups (code, document_type, process_permission, configure_permission, name) VALUES
        ('SC_RESPONSIBLE_SALES', 'SALES_CONTRACT', 'SALES_CONTRACT.CREATE', 'SALES_CONTRACT.CONFIGURE', 'Sales phụ trách hợp đồng'),
        ('SC_RESPONSIBLE_PM', 'SALES_CONTRACT', 'PR.CREATE', 'SALES_CONTRACT.CONFIGURE', 'PM phụ trách hợp đồng'),
        ('PR_APPROVE_SALES', 'PR', 'PR.APPROVE', 'PR.CONFIGURE', 'Duyệt PR luồng Sales'),
        ('PR_APPROVE_PM', 'PR', 'PR.APPROVE', 'PR.CONFIGURE', 'Duyệt PR luồng PM'),
        ('PR_RECEIVE', 'PR', 'PR.RECEIVE', 'PR.CONFIGURE', 'Tiếp nhận PR');

      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK
        (document_type IN (${activityTargets}, 'WORKFLOW_CANDIDATE_GROUP') AND document_id > 0);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      SELECT pg_advisory_xact_lock(hashtext('grants'));
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM approval_histories WHERE document_type = 'WORKFLOW_CANDIDATE_GROUP')
          OR EXISTS (SELECT 1 FROM workflow_candidate_members) THEN
          RAISE EXCEPTION 'Workflow candidate configuration or append-only activity exists';
        END IF;
      END $$;
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK
        (document_type IN (${activityTargets}) AND document_id > 0);
      DROP TABLE workflow_candidate_members, workflow_candidate_groups;

      ALTER TABLE role_permission_scopes DISABLE TRIGGER guard_role_permission_scope_rows;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${permissions}));
      DELETE FROM permissions WHERE code IN (${permissions});
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes ENABLE TRIGGER guard_role_permission_scope_rows;
    `);
  }
}
