import { MigrationInterface, QueryRunner } from 'typeorm';

const scopes = {
  VIEW: ['ALL', 'CREATOR', 'ASSIGNED', 'WAREHOUSE'],
  CREATE: ['ALL', 'CREATOR'],
  APPROVE: ['ALL', 'ASSIGNED'],
  COMPLETE: ['ALL', 'ASSIGNED'],
  REASSIGN: ['ALL', 'CREATOR', 'ASSIGNED'],
  DOSSIER_MANAGE: ['ALL', 'CREATOR', 'ASSIGNED', 'WAREHOUSE'],
  CONFIGURE: [],
};

const groupMapping = `('SC_RESPONSIBLE_SALES', 'SALES_CONTRACT', 'SALES_CONTRACT.CREATE', 'SALES_CONTRACT.CONFIGURE', false),
  ('SC_RESPONSIBLE_PM', 'SALES_CONTRACT', 'PR.CREATE', 'SALES_CONTRACT.CONFIGURE', false),
  ('PR_APPROVE_SALES', 'PR', 'PR.APPROVE', 'PR.CONFIGURE', false),
  ('PR_APPROVE_PM', 'PR', 'PR.APPROVE', 'PR.CONFIGURE', false),
  ('PR_RECEIVE', 'PR', 'PR.RECEIVE', 'PR.CONFIGURE', false),
  ('PO_APPROVE', 'PO', 'PO.APPROVE', 'PO.CONFIGURE', false),
  ('GRR_APPROVE', 'GRR', 'GRR.APPROVE', 'GRR.CONFIGURE', true),
  ('GR_REVIEW', 'GR', 'GR.REVIEW', 'GR.CONFIGURE', true),
  ('GR_APPROVE', 'GR', 'GR.APPROVE', 'GR.CONFIGURE', true)`;

const defaultGrants: Record<string, Record<string, string[]>> = {
  PM: { 'GIR.CREATE': ['CREATOR'], 'GIR.VIEW': ['CREATOR'], 'GIR.DOSSIER_MANAGE': ['CREATOR'] },
  WAREHOUSE_STAFF: { 'GIR.VIEW': ['WAREHOUSE'], 'GI.VIEW': ['WAREHOUSE'], 'GI.CREATE': ['CREATOR'], 'GI.DOSSIER_MANAGE': ['CREATOR'] },
  WAREHOUSE_MANAGER: {
    'GIR.VIEW': ['WAREHOUSE', 'ASSIGNED'], 'GIR.APPROVE': ['ASSIGNED'], 'GIR.COMPLETE': ['ASSIGNED'],
    'GI.VIEW': ['WAREHOUSE', 'ASSIGNED'], 'GI.APPROVE': ['ASSIGNED'],
  },
};
const legacy = ['GIR.VIEW', 'GIR.CREATE', 'GIR.APPROVE', 'GIR.COMPLETE', 'GI.VIEW', 'GI.CREATE', 'GI.APPROVE'];
const added = ['GIR.REASSIGN', 'GIR.DOSSIER_MANAGE', 'GIR.CONFIGURE', 'GI.REASSIGN', 'GI.DOSSIER_MANAGE', 'GI.CONFIGURE'];

export class OutboundAuthorization1736812800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('grants'))");
    await q.query(`CREATE TABLE outbound_w4_grants (
      role_id int NOT NULL, permission_id int NOT NULL, PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id, permission_id) REFERENCES role_permissions(role_id, permission_id) ON DELETE CASCADE
    )`);
    for (const [type, label] of [['GIR', 'đề nghị xuất kho'], ['GI', 'phiếu xuất kho']]) {
      for (const [action, name] of [['REASSIGN', 'Chuyển giao'], ['DOSSIER_MANAGE', 'Quản lý hồ sơ'], ['CONFIGURE', 'Cấu hình quy trình']]) {
        await q.query(`INSERT INTO permissions (code, module, name, admin_only, sort_order)
          VALUES ($1, 'OUTBOUND', $2, $3, (SELECT coalesce(max(sort_order), 0) + 1 FROM permissions WHERE module = 'OUTBOUND'))`,
        [`${type}.${action}`, `${name} ${label}`, action === 'CONFIGURE']);
      }
      for (const [action, supported] of Object.entries(scopes)) {
        if (action === 'COMPLETE' && type === 'GI') continue;
        await q.query('UPDATE permissions SET supported_scopes = $2 WHERE code = $1', [`${type}.${action}`, supported]);
      }
    }
    for (const [role, grants] of Object.entries(defaultGrants)) {
      let changed = false;
      for (const [permission, scopeTypes] of Object.entries(grants)) {
        const insertedGrants = await q.query(`INSERT INTO role_permissions (role_id, permission_id)
          SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = $1 AND p.code = $2
          ON CONFLICT DO NOTHING RETURNING role_id, permission_id`, [role, permission]);
        for (const grant of insertedGrants) {
          await q.query('INSERT INTO outbound_w4_grants VALUES ($1, $2)', [grant.role_id, grant.permission_id]);
        }
        const addedScopes = await q.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
          SELECT r.id, p.id, scope_type FROM roles r CROSS JOIN permissions p CROSS JOIN unnest($3::text[]) scope_type
          WHERE r.code = $1 AND p.code = $2 ON CONFLICT DO NOTHING RETURNING role_id`,
        [role, permission, scopeTypes]);
        changed ||= insertedGrants.length > 0 || addedScopes.length > 0;
      }
      if (changed) await q.query('UPDATE roles SET version = version + 1 WHERE code = $1', [role]);
    }
    await q.query(`
      ALTER TABLE workflow_candidate_groups DROP CONSTRAINT chk_workflow_candidate_group_mapping,
        ADD CONSTRAINT chk_workflow_candidate_group_mapping CHECK
          ((code, document_type, process_permission, configure_permission, branch_scoped) IN
          (${groupMapping}, ('GIR_APPROVE', 'GIR', 'GIR.APPROVE', 'GIR.CONFIGURE', false),
          ('GI_APPROVE', 'GI', 'GI.APPROVE', 'GI.CONFIGURE', true)));
      INSERT INTO workflow_candidate_groups (code, document_type, process_permission, configure_permission, branch_scoped, name)
        VALUES ('GIR_APPROVE', 'GIR', 'GIR.APPROVE', 'GIR.CONFIGURE', false, 'Duyệt đề nghị xuất kho'),
               ('GI_APPROVE', 'GI', 'GI.APPROVE', 'GI.CONFIGURE', true, 'Duyệt phiếu xuất kho');
      ALTER TABLE workflow_candidate_members ADD COLUMN warehouse_group_id int REFERENCES warehouse_groups(id) ON DELETE RESTRICT;
      DROP INDEX ux_workflow_candidate_members_role, ux_workflow_candidate_members_user;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_role ON workflow_candidate_members (group_id, branch_id, warehouse_group_id, role_id)
        NULLS NOT DISTINCT WHERE role_id IS NOT NULL;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_user ON workflow_candidate_members (group_id, branch_id, warehouse_group_id, user_id)
        NULLS NOT DISTINCT WHERE user_id IS NOT NULL;
      CREATE INDEX ix_workflow_candidate_members_warehouse_group ON workflow_candidate_members (warehouse_group_id)
        WHERE warehouse_group_id IS NOT NULL;
      CREATE FUNCTION guard_workflow_candidate_member_warehouse_group() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT code = 'GIR_APPROVE' FROM workflow_candidate_groups WHERE id = NEW.group_id)
            <> (NEW.warehouse_group_id IS NOT NULL) THEN
          RAISE EXCEPTION 'Candidate member warehouse group must match the group scope' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER guard_workflow_candidate_member_warehouse_group BEFORE INSERT OR UPDATE ON workflow_candidate_members
        FOR EACH ROW EXECUTE FUNCTION guard_workflow_candidate_member_warehouse_group();
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('grants'))");
    const defaults = Object.entries(defaultGrants).flatMap(([role, grants]) => Object.entries(grants)
      .flatMap(([permission, values]) => values.map(value => `${role}>${permission}>${value}`)));
    const [changed] = await q.query(`SELECT 1
      WHERE EXISTS (SELECT 1 FROM workflow_candidate_groups g WHERE g.code IN ('GIR_APPROVE', 'GI_APPROVE')
        AND (EXISTS (SELECT 1 FROM workflow_candidate_members WHERE group_id = g.id)
          OR EXISTS (SELECT 1 FROM approval_histories WHERE document_type = 'WORKFLOW_CANDIDATE_GROUP' AND document_id = g.id)))
      OR EXISTS (SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id JOIN roles r ON r.id = rp.role_id
        WHERE p.code = ANY($2) AND NOT r.is_system
          AND NOT EXISTS (SELECT 1 FROM role_permission_scopes s WHERE s.role_id = rp.role_id AND s.permission_id = rp.permission_id
            AND (r.code || '>' || p.code || '>' || s.scope_type) = ANY($3))
          AND NOT EXISTS (SELECT 1 FROM outbound_w4_grants w4 WHERE w4.role_id = rp.role_id AND w4.permission_id = rp.permission_id))
      OR EXISTS (SELECT 1 FROM role_permission_scopes s JOIN roles r ON r.id = s.role_id JOIN permissions p ON p.id = s.permission_id
        WHERE NOT r.is_system AND p.code = ANY($1) AND (r.code || '>' || p.code || '>' || s.scope_type) <> ALL($3))`,
    [[...legacy, ...added], added, defaults]);
    if (changed) throw new Error('W4 configuration exists; restore the pre-W4 backup to preserve administered grants and activity');
    await q.query(`
      DROP TRIGGER guard_workflow_candidate_member_warehouse_group ON workflow_candidate_members;
      DROP FUNCTION guard_workflow_candidate_member_warehouse_group();
      DROP INDEX ux_workflow_candidate_members_role, ux_workflow_candidate_members_user, ix_workflow_candidate_members_warehouse_group;
      ALTER TABLE workflow_candidate_members DROP COLUMN warehouse_group_id;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_role ON workflow_candidate_members (group_id, branch_id, role_id)
        NULLS NOT DISTINCT WHERE role_id IS NOT NULL;
      CREATE UNIQUE INDEX ux_workflow_candidate_members_user ON workflow_candidate_members (group_id, branch_id, user_id)
        NULLS NOT DISTINCT WHERE user_id IS NOT NULL;
      DELETE FROM workflow_candidate_groups WHERE code IN ('GIR_APPROVE', 'GI_APPROVE');
      ALTER TABLE workflow_candidate_groups DROP CONSTRAINT chk_workflow_candidate_group_mapping,
        ADD CONSTRAINT chk_workflow_candidate_group_mapping CHECK
          ((code, document_type, process_permission, configure_permission, branch_scoped) IN (${groupMapping}));
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes DISABLE TRIGGER guard_role_permission_scope_rows;
    `);
    await q.query(`UPDATE roles SET version = version + 1 WHERE NOT is_system AND id IN
      (SELECT role_id FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE p.code = ANY($1))`, [[...legacy, ...added]]);
    await q.query(`DELETE FROM role_permission_scopes s USING roles r, permissions p
      WHERE s.role_id = r.id AND NOT r.is_system AND s.permission_id = p.id AND p.code = ANY($1)`, [legacy]);
    await q.query("UPDATE permissions SET supported_scopes = '{}' WHERE code = ANY($1)", [legacy]);
    await q.query(`DELETE FROM role_permissions rp USING outbound_w4_grants w4
      WHERE (rp.role_id, rp.permission_id) = (w4.role_id, w4.permission_id)`);
    await q.query('DELETE FROM role_permission_scopes WHERE permission_id IN (SELECT id FROM permissions WHERE code = ANY($1))', [added]);
    await q.query('DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = ANY($1))', [added]);
    await q.query('DELETE FROM permissions WHERE code = ANY($1)', [added]);
    await q.query(`DROP TABLE outbound_w4_grants;
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes ENABLE TRIGGER guard_role_permission_scope_rows;`);
  }
}
