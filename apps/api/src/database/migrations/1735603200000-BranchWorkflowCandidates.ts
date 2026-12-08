import { MigrationInterface, QueryRunner } from 'typeorm';

const globalMapping = `('SC_RESPONSIBLE_SALES', 'SALES_CONTRACT', 'SALES_CONTRACT.CREATE', 'SALES_CONTRACT.CONFIGURE', false),
  ('SC_RESPONSIBLE_PM', 'SALES_CONTRACT', 'PR.CREATE', 'SALES_CONTRACT.CONFIGURE', false),
  ('PR_APPROVE_SALES', 'PR', 'PR.APPROVE', 'PR.CONFIGURE', false),
  ('PR_APPROVE_PM', 'PR', 'PR.APPROVE', 'PR.CONFIGURE', false),
  ('PR_RECEIVE', 'PR', 'PR.RECEIVE', 'PR.CONFIGURE', false),
  ('PO_APPROVE', 'PO', 'PO.APPROVE', 'PO.CONFIGURE', false)`;
const branchMapping = `('GRR_APPROVE', 'GRR', 'GRR.APPROVE', 'GRR.CONFIGURE', true),
  ('GR_REVIEW', 'GR', 'GR.REVIEW', 'GR.CONFIGURE', true),
  ('GR_APPROVE', 'GR', 'GR.APPROVE', 'GR.CONFIGURE', true)`;
const branchNames = `('GRR_APPROVE', 'Duyệt đề nghị nhập kho'), ('GR_REVIEW', 'Xem xét phiếu nhập kho'), ('GR_APPROVE', 'Duyệt phiếu nhập kho')`;
/** [code, name, adminOnly]. Catalog keys the INV2.2 groups reference; scopes and role defaults are INV2.5. */
const PERMISSIONS: [string, string, boolean][] = [
  ['GR.REVIEW', 'Xem xét phiếu nhập kho', false], ['GRR.CONFIGURE', 'Cấu hình quy trình đề nghị nhập kho', true],
  ['GR.CONFIGURE', 'Cấu hình quy trình phiếu nhập kho', true],
];
const codes = PERMISSIONS.map(([code]) => `'${code}'`).join(', ');

/**
 * INV2.2 M3 (ADR-0019 §4): branch-scoped candidate groups. Existing groups and members stay global (`branch_id` NULL),
 * unchanged. The three inbound groups start empty: no member is inferred from existing data (Admin configures per branch).
 */
export class BranchWorkflowCandidates1735603200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    for (const [code, name, adminOnly] of PERMISSIONS) {
      // grant_new_permission gives the system role every new catalog key.
      await q.query(`INSERT INTO permissions (code, module, name, admin_only, sort_order)
        VALUES ($1, 'INBOUND', $2, $3, (SELECT coalesce(max(sort_order), 0) + 1 FROM permissions WHERE module = 'INBOUND'))`, [code, name, adminOnly]);
    }
    await q.query(`
      ALTER TABLE workflow_candidate_groups ADD COLUMN branch_scoped boolean NOT NULL DEFAULT false,
        DROP CONSTRAINT chk_workflow_candidate_group_mapping,
        ADD CONSTRAINT chk_workflow_candidate_group_mapping CHECK
          ((code, document_type, process_permission, configure_permission, branch_scoped) IN (${globalMapping}, ${branchMapping}));
      INSERT INTO workflow_candidate_groups (code, document_type, process_permission, configure_permission, branch_scoped, name)
        SELECT code, d, p, c, b, name FROM (VALUES ${branchMapping}) g(code, d, p, c, b) JOIN (VALUES ${branchNames}) n(code, name) USING (code);

      ALTER TABLE workflow_candidate_members ADD COLUMN branch_id int NULL REFERENCES branches(id) ON DELETE RESTRICT;
      DROP INDEX ux_workflow_candidate_members_role, ux_workflow_candidate_members_user;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_role ON workflow_candidate_members (group_id, branch_id, role_id)
        NULLS NOT DISTINCT WHERE role_id IS NOT NULL;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_user ON workflow_candidate_members (group_id, branch_id, user_id)
        NULLS NOT DISTINCT WHERE user_id IS NOT NULL;
      CREATE INDEX ix_workflow_candidate_members_branch ON workflow_candidate_members (branch_id) WHERE branch_id IS NOT NULL;

      -- branch_scoped ⇔ branch_id NOT NULL. Group flags are fixed by the mapping CHECK, so checking members suffices.
      CREATE FUNCTION guard_workflow_candidate_member_branch() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT branch_scoped FROM workflow_candidate_groups WHERE id = NEW.group_id) <> (NEW.branch_id IS NOT NULL) THEN
          RAISE EXCEPTION 'Candidate member branch must match the group branch scope' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER guard_workflow_candidate_member_branch BEFORE INSERT OR UPDATE ON workflow_candidate_members
        FOR EACH ROW EXECUTE FUNCTION guard_workflow_candidate_member_branch();
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      SELECT pg_advisory_xact_lock(hashtext('grants'));
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM workflow_candidate_members WHERE branch_id IS NOT NULL)
          OR EXISTS (SELECT 1 FROM approval_histories h JOIN workflow_candidate_groups g ON g.id = h.document_id
            WHERE h.document_type = 'WORKFLOW_CANDIDATE_GROUP' AND g.branch_scoped) THEN
          RAISE EXCEPTION 'Branch candidate configuration or its append-only activity exists';
        END IF;
      END $$;
      DROP TRIGGER guard_workflow_candidate_member_branch ON workflow_candidate_members;
      DROP FUNCTION guard_workflow_candidate_member_branch();
      DROP INDEX ux_workflow_candidate_members_role, ux_workflow_candidate_members_user, ix_workflow_candidate_members_branch;
      ALTER TABLE workflow_candidate_members DROP COLUMN branch_id;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_role ON workflow_candidate_members (group_id, role_id) WHERE role_id IS NOT NULL;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_user ON workflow_candidate_members (group_id, user_id) WHERE user_id IS NOT NULL;
      DELETE FROM workflow_candidate_groups WHERE branch_scoped;
      ALTER TABLE workflow_candidate_groups DROP CONSTRAINT chk_workflow_candidate_group_mapping, DROP COLUMN branch_scoped,
        ADD CONSTRAINT chk_workflow_candidate_group_mapping CHECK ((code, document_type, process_permission, configure_permission)
          IN (${globalMapping.replace(/, false\)/g, ')')}));
      ALTER TABLE role_permission_scopes DISABLE TRIGGER guard_role_permission_scope_rows;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permission_scopes WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
      DELETE FROM permissions WHERE code IN (${codes});
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes ENABLE TRIGGER guard_role_permission_scope_rows;
    `);
  }
}
