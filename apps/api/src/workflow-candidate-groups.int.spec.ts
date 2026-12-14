import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seed } from './database/seed';
import { lockGrantsExclusive, lockGrantsShared } from './modules/identity/authorization';
import { matchesDraft } from './modules/identity/data-scope';
import { loadCandidateAccess } from './modules/workflow/candidate-eligibility';
import { CANDIDATE_GROUPS, CandidateGroupCode } from './modules/workflow/candidate-group-registry';
import { holdLock, waitForBlockedBackend } from './oa3-test-locks';
import { bootTestApp, login, migrationNames, revertTo } from './test-utils';

describe('OA4.1 Candidate Group Foundation (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let sales: string;
  let groups: Record<CandidateGroupCode, number>;
  const base = '/admin/workflow-groups';
  const auth = (token = admin) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());
  const groupPath = (code: CandidateGroupCode) => `${base}/${groups[code]}`;
  const get = (path: string, token = admin) => http().get(path).set(auth(token));
  const put = (path: string, version: number, roleIds: number[], userIds: number[], token = admin) =>
    http().put(path).set(auth(token)).send({ version, roleIds, userIds });
  const userId = async (username: string) => (await ds.query('SELECT id FROM users WHERE username = $1', [username]))[0].id as number;
  const roleId = async (code: string) => (await ds.query('SELECT id FROM roles WHERE code = $1', [code]))[0].id as number;

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp({ salesAssignments: false }));
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    sales = await login(app, 'sales', process.env.SEED_ROLE_USERS_PASSWORD!);
    const { body } = await get(base).expect(200);
    groups = Object.fromEntries(body.map((group: { code: CandidateGroupCode; id: number }) => [group.code, group.id])) as typeof groups;
  }, 120_000);
  afterAll(async () => app?.close());

  it('rehearses OA4.5 rollback and drops legacy memberships without seeding candidate groups', async () => {
    expect(await ds.query("SELECT to_regclass('pr_candidate_pool_members') AS pool")).toEqual([{ pool: null }]);
    const groupsBefore = await ds.query('SELECT code, version FROM workflow_candidate_groups ORDER BY code');
    const membersBefore = await ds.query('SELECT * FROM workflow_candidate_members ORDER BY id');
    // Reverts OA6.5a (no contracts on this suite's DB), OA6.4 (column back to department) and any later migration.
    await revertTo(ds, 'LotPurchaseRequisitionLine1734566400000');
    expect(await ds.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'pr_workflow_nodes' AND column_name = 'department'")).toEqual([{ n: 1 }]);
    // OA6.3c (no lots on this suite's DB), OA6.3b (only PR-based GIRs on this suite's DB).
    await revertTo(ds, 'RetireProductProposals1734393600000');
    expect(await ds.query("SELECT count(*)::int AS n FROM permissions WHERE code = 'GIR.SALES_CONFIRM'")).toEqual([{ n: 1 }]);
    await revertTo(ds, 'SalesContractFile1734307200000'); // OA6.3a: restores the empty table and the two catalog keys
    expect(await ds.query("SELECT count(*)::int AS n FROM permissions WHERE code LIKE 'SALES_CONTRACT.%_PRODUCT'")).toEqual([{ n: 2 }]);
    await revertTo(ds, 'RetirePrCandidatePools1734220800000'); // OA6.2: nothing attached on this suite's DB
    expect(await ds.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name = 'contract_file_id'")).toEqual([{ n: 0 }]);
    await revertTo(ds, 'WorkflowCandidateGroups1734134400000'); // OA4.5
    expect(await ds.query('SELECT * FROM pr_candidate_pool_members')).toEqual([]);
    await ds.query("INSERT INTO pr_candidate_pool_members (pool, user_id) SELECT 'SALES', min(id) FROM users");
    expect((await ds.runMigrations()).map(migration => migration.name)).toEqual((await migrationNames('WorkflowCandidateGroups1734134400000')).after);
    expect(await ds.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'pr_workflow_nodes' AND column_name = 'assignee_role_label'")).toEqual([{ n: 1 }]);
    expect(await ds.query("SELECT count(*)::int AS n FROM permissions WHERE code LIKE 'SALES_CONTRACT.%_PRODUCT'")).toEqual([{ n: 0 }]);
    expect(await ds.query("SELECT to_regclass('pr_candidate_pool_members') AS pool")).toEqual([{ pool: null }]);
    expect(await ds.query('SELECT code, version FROM workflow_candidate_groups ORDER BY code')).toEqual(groupsBefore);
    expect(await ds.query('SELECT * FROM workflow_candidate_members ORDER BY id')).toEqual(membersBefore);
  });

  it('bootstraps the fixed registry, empty groups and canonical grants with no ADMIN membership bypass', async () => {
    const { body } = await get(base).expect(200);
    expect(body).toHaveLength(Object.keys(CANDIDATE_GROUPS).length);
    groups = Object.fromEntries(body.map((group: { code: CandidateGroupCode; id: number }) => [group.code, group.id])) as typeof groups; // ids change after the rollback rehearsal
    for (const [code, group] of Object.entries(CANDIDATE_GROUPS)) {
      expect(body).toContainEqual({ id: groups[code as CandidateGroupCode], version: 1, code, ...group });
      // INV2.2: branch-scoped groups need a branch; covered in branch-workflow-candidates.int.spec.ts.
      const path = `${base}/${groups[code as CandidateGroupCode]}/candidates`;
      if (code === 'GIR_APPROVE') expect((await get(path).expect(400)).body.code).toBe('WORKFLOW_WAREHOUSE_GROUP_REQUIRED');
      else if (group.branchScoped) expect((await get(path).expect(400)).body.code).toBe('WORKFLOW_BRANCH_REQUIRED');
      else expect((await get(path).expect(200)).body).toMatchObject({ items: [], total: 0 });
    }
    const id = await userId(process.env.SEED_ADMIN_USERNAME!);
    await ds.transaction('REPEATABLE READ', async m => {
      const { candidate, access } = await loadCandidateAccess(m, 'SC_RESPONSIBLE_PM', id);
      expect(candidate).toMatchObject({ eligible: false, reasonCodes: ['NOT_IN_GROUP'], sources: [] });
      expect(access).toBeNull();
    });
    expect(await ds.query(`SELECT r.code, p.code AS permission, p.admin_only AS "adminOnly",
        ARRAY(SELECT scope_type FROM role_permission_scopes s WHERE s.role_id = r.id AND s.permission_id = p.id ORDER BY 1) AS scopes
      FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
      WHERE p.code IN ('SALES_CONTRACT.CONFIGURE', 'SALES_CONTRACT.ASSIGN_PM') ORDER BY 1, 2`)).toEqual([
      { code: 'ADMIN', permission: 'SALES_CONTRACT.ASSIGN_PM', adminOnly: false, scopes: ['ALL'] },
      { code: 'ADMIN', permission: 'SALES_CONTRACT.CONFIGURE', adminOnly: true, scopes: [] },
      { code: 'SALES', permission: 'SALES_CONTRACT.ASSIGN_PM', adminOnly: false, scopes: ['CREATOR', 'RESPONSIBLE'] },
    ]);
    expect(await ds.query(`SELECT 1 FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
      JOIN permissions p ON p.id = rp.permission_id WHERE r.code = 'PURCHASING' AND p.code = 'PR.CREATE'`)).toEqual([]);
  });

  it('guards every endpoint and filters list/detail by the specific group permission', async () => {
    const pr = groupPath('PR_APPROVE_SALES');
    const sc = groupPath('SC_RESPONSIBLE_SALES');
    await http().get(base).expect(401);
    for (const path of [base, pr, `${pr}/member-options?kind=ROLE`, `${pr}/candidates`, `${pr}/history`]) {
      await get(path, sales).expect(403);
    }
    await put(pr, 1, [], [], sales).expect(403);

    // Both configure keys are canonical ADMIN-only. Temporarily isolate one key in the fixture to exercise the
    // independent permission checks, then restore catalog and grants in a single transaction.
    const salesRole = await roleId('SALES');
    const permission = 'SALES_CONTRACT.CONFIGURE';
    await ds.transaction(async m => {
      await lockGrantsExclusive(m);
      await m.query('UPDATE permissions SET admin_only = false WHERE code = $1', [permission]);
      await m.query('INSERT INTO role_permissions SELECT $1, id FROM permissions WHERE code = $2', [salesRole, permission]);
    });
    try {
      expect((await get(base, sales).expect(200)).body.map((group: { id: number }) => group.id))
        .toEqual([groups.SC_RESPONSIBLE_SALES, groups.SC_RESPONSIBLE_PM]);
      await get(sc, sales).expect(200);
      for (const path of [pr, `${pr}/member-options?kind=ROLE`, `${pr}/candidates`, `${pr}/history`]) await get(path, sales).expect(403);
      await put(pr, 1, [], [], sales).expect(403);
    } finally {
      await ds.transaction(async m => {
        await lockGrantsExclusive(m);
        await m.query('DELETE FROM role_permissions WHERE role_id = $1 AND permission_id = (SELECT id FROM permissions WHERE code = $2)',
          [salesRole, permission]);
        await m.query('UPDATE permissions SET admin_only = true WHERE code = $1', [permission]);
      });
    }
  });

  it('previews proposed members under the same version and permission without persisting changes', async () => {
    const path = groupPath('SC_RESPONSIBLE_SALES');
    const head = await userId('sales');
    const inactive = await userId('warehouse');
    const role = await roleId('SALES');
    const preview = (version: number, roleIds: number[], userIds: number[], token = admin, query = '') =>
      http().post(path + '/preview' + query).set(auth(token)).send({ version, roleIds, userIds });
    await preview(1, [role], [head], sales).expect(403);
    await preview(2, [role], [head]).expect(409);
    const included = await preview(1, [role], [head], admin, '?status=ELIGIBLE').expect(200);
    expect(included.body).toMatchObject({ total: 1, items: [{ id: head, sources: [
      { kind: 'USER', id: head }, { kind: 'ROLE', id: role },
    ] }] });
    const excluded = await preview(1, [], [inactive], admin, '?status=INELIGIBLE').expect(200);
    expect(excluded.body).toMatchObject({ total: 1, items: [{ id: inactive, reasonCodes: ['MISSING_PERMISSION'] }] });
    expect((await preview(1, [], []).expect(200)).body).toMatchObject({ items: [], total: 0 });
    expect((await get(path).expect(200)).body).toMatchObject({ version: 1, members: [] });
    expect((await get(path + '/history').expect(200)).body.items).toEqual([]);
  });

  it('deduplicates sources, explains ineligibility and loads OA3 scope across roles', async () => {
    const head = await userId('sales-head');
    const buyer = await userId('purchaser');
    const pm = await userId('pm');
    const warehouse = await userId('warehouse');
    const salesId = await userId('sales');
    const [{ id: noAccount }] = await ds.query(
      "INSERT INTO users (employee_code, full_name, is_active) VALUES ('OA41-NO', 'No Account', false) RETURNING id");
    const [{ id: activeRole }, { id: inactiveRole }] = await ds.query(`INSERT INTO roles (code, name, is_active)
      VALUES ('OA41_NO_GRANTS', 'Membership Only', true), ('OA41_INACTIVE', 'Inactive Membership', false) RETURNING id`);
    await ds.query('INSERT INTO user_roles VALUES ($1, $2), ($1, $3), ($4, $3)', [head, activeRole, inactiveRole, warehouse]);
    await ds.query(`UPDATE users SET is_active = false WHERE id = $1;
      `.trim(), [buyer]);
    await ds.query(`UPDATE users SET is_active = false, employment_status = 'INACTIVE' WHERE id = $1`, [pm]);
    await ds.query(`UPDATE users SET locked_until = now() + interval '15 minutes', must_change_password = true WHERE id = $1`, [head]);
    const path = groupPath('PR_APPROVE_SALES');
    await put(path, 1, [activeRole, inactiveRole], [head, buyer, pm, salesId, noAccount]).expect(200);
    try {
      const { body } = await get(`${path}/candidates?pageSize=100`).expect(200);
      expect(body.total).toBe(6);
      expect(body.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: head, eligible: true, reasonCodes: [], sources: [
          { kind: 'USER', id: head }, expect.objectContaining({ kind: 'ROLE', id: activeRole, active: true }),
          expect.objectContaining({ kind: 'ROLE', id: inactiveRole, active: false }),
        ] }),
        expect.objectContaining({ id: warehouse, eligible: false, reasonCodes: ['ROLE_INACTIVE'] }),
        expect.objectContaining({ id: noAccount, eligible: false, reasonCodes: ['NO_ACCOUNT'] }),
        expect.objectContaining({ id: pm, eligible: false, reasonCodes: ['EMPLOYMENT_INACTIVE'] }),
        expect.objectContaining({ id: buyer, eligible: false, reasonCodes: ['ACCOUNT_INACTIVE'] }),
        expect.objectContaining({ id: salesId, eligible: false, reasonCodes: ['MISSING_PERMISSION'] }),
      ]));
      expect((await get(`${path}/candidates?status=ELIGIBLE`).expect(200)).body.items.map((row: { id: number }) => row.id)).toEqual([head]);
      expect((await get(`${path}/candidates?status=INELIGIBLE&pageSize=1&page=2`).expect(200)).body).toMatchObject({
        total: 5, items: [expect.objectContaining({ eligible: false })],
      });
      expect((await get(`${path}/candidates?page=10&pageSize=1`).expect(200)).body).toMatchObject({ total: 6, items: [], eligibleTotal: 1, ineligibleTotal: 5 });
      expect((await get(`${path}/member-options?kind=ROLE&q=OA41_NO_GRANTS&pageSize=1`).expect(200)).body).toMatchObject({
        total: 1, items: [{ id: activeRole, isLocked: true }],
      });
      expect((await get(`${path}/member-options?kind=USER&q=OA41-NO`).expect(200)).body).toMatchObject({
        total: 1, items: [{ id: noAccount, isLocked: true, active: false }],
      });
      await ds.transaction(async m => {
        await lockGrantsShared(m);
        const { access } = await loadCandidateAccess(m, 'PR_APPROVE_SALES', head);
        expect(access?.grants['PR.APPROVE']).toEqual(['ASSIGNED']);
        expect(matchesDraft(access!, 'PR.APPROVE', { assigneeIds: [head] })).toBe(true);
        expect(matchesDraft(access!, 'PR.APPROVE', {})).toBe(false);
      });
    } finally {
      await ds.query('UPDATE users SET is_active = true, employment_status = \'ACTIVE\' WHERE id = ANY($1)', [[buyer, pm]]);
      await ds.query('UPDATE users SET locked_until = NULL, must_change_password = false WHERE id = $1', [head]);
    }
  });

  it('validates input, preserves configured rows on seed/no-op and audits changes atomically', async () => {
    const path = groupPath('SC_RESPONSIBLE_SALES');
    const member = await userId('sales');
    await get(`${base}/2147483648`).expect(400);
    await get(`${base}/2147483647`).expect(404);
    await get(`${path}/member-options?kind=INVALID`).expect(400);
    await get(`${path}/candidates?pageSize=101`).expect(400);
    await get(`${path}/candidates?sort=invalid`).expect(400);
    await http().put(path).set(auth()).send({ version: 1, userIds: [] }).expect(400);
    await put(path, 1, [], [member, member]).expect(400);
    expect((await put(path, 1, [], [2147483647]).expect(422)).body.code).toBe('UNKNOWN_WORKFLOW_GROUP_MEMBER');
    const { body: saved } = await put(path, 1, [], [member]).expect(200);
    expect(saved).toMatchObject({ version: 2, members: [{ kind: 'USER', id: member }] });
    expect((await put(path, 1, [], []).expect(409)).body.code).toBe('VERSION_CONFLICT');
    expect((await put(path, 2, [], [member]).expect(200)).body).toEqual(saved);
    const row = () => ds.query('SELECT * FROM workflow_candidate_members WHERE group_id = $1', [saved.id]);
    const before = await row();
    await seed(ds);
    await seed(ds);
    expect(await row()).toEqual(before);
    expect((await get(path).expect(200)).body).toEqual(saved);
    const { body: history } = await get(`${path}/history`).expect(200);
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({ action: 'MEMBERS_UPDATED', metadata: {
      before: { version: 1, members: [] }, after: { version: 2 }, added: [{ kind: 'USER', id: member }], removed: [],
    } });
    expect((await get(`${path}/history?before=${history.items[0].id}`).expect(200)).body.items).toEqual([]);

    // Force the final audit insert to fail after member/version SQL has run.
    await ds.query(`ALTER TABLE approval_histories ADD CONSTRAINT oa41_fail_audit
      CHECK (document_type <> 'WORKFLOW_CANDIDATE_GROUP') NOT VALID`);
    try {
      await put(path, 2, [], []).expect(500);
      expect(await row()).toEqual(before);
      expect((await get(path).expect(200)).body).toEqual(saved);
      expect((await get(`${path}/history`).expect(200)).body).toEqual(history);
    } finally {
      await ds.query('ALTER TABLE approval_histories DROP CONSTRAINT oa41_fail_audit');
    }
    expect((await put(path, 2, [], []).expect(200)).body).toMatchObject({ version: 3, members: [] });
    expect((await get(`${path}/candidates`).expect(200)).body).toEqual({ total: 0, items: [], eligibleTotal: 0, ineligibleTotal: 0 });
  });

  it.each(['role', 'grant', 'account'])('waits on the exact exclusive grants gate behind a %s change', async kind => {
    const path = groupPath('PR_APPROVE_PM');
    const role = await roleId('PM_HEAD');
    const user = await userId('pm-head');
    const version = (await get(path).expect(200)).body.version;
    const holder = ds.createQueryRunner();
    await holder.startTransaction();
    let pending: Promise<request.Response> | undefined;
    try {
      const [{ pid }] = await holder.query('SELECT pg_backend_pid() AS pid');
      await lockGrantsExclusive(holder.manager);
      if (kind === 'role') await holder.query('UPDATE roles SET is_active = false WHERE id = $1', [role]);
      if (kind === 'grant') await holder.query(`DELETE FROM role_permissions WHERE role_id = $1
        AND permission_id = (SELECT id FROM permissions WHERE code = 'PR.APPROVE')`, [role]);
      if (kind === 'account') await holder.query('UPDATE users SET is_active = false WHERE id = $1', [user]);
      pending = put(path, version, [role], [user]).then(response => response);
      const waiter = await waitForBlockedBackend(ds, pid, 'grant-write');
      const [activity] = await ds.query('SELECT query, wait_event_type AS "waitType" FROM pg_stat_activity WHERE pid = $1', [waiter]);
      expect(activity).toMatchObject({ query: "SELECT pg_advisory_xact_lock(hashtext('grants'))", waitType: 'Lock' });
      await holder.commitTransaction();
      expect((await pending).status).toBe(200);
      const { body } = await get(`${path}/candidates`).expect(200);
      expect(body.items).toMatchObject([{ id: user, eligible: false, reasonCodes: [kind === 'account' ? 'ACCOUNT_INACTIVE' : 'MISSING_PERMISSION'] }]);
      await put(path, version + 1, [], []).expect(200);
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
      await pending;
      await ds.transaction(async m => {
        await lockGrantsExclusive(m);
        if (kind === 'role') await m.query('UPDATE roles SET is_active = true WHERE id = $1', [role]);
        if (kind === 'account') await m.query('UPDATE users SET is_active = true WHERE id = $1', [user]);
        if (kind === 'grant') {
          await m.query(`INSERT INTO role_permissions SELECT $1, id FROM permissions WHERE code = 'PR.APPROVE' ON CONFLICT DO NOTHING`, [role]);
          await m.query(`INSERT INTO role_permission_scopes SELECT $1, id, 'ASSIGNED' FROM permissions
            WHERE code = 'PR.APPROVE' ON CONFLICT DO NOTHING`, [role]);
        }
      });
    }
  }, 15_000);

  it('queues an account API change behind the actual group writer and rejects a competing stale PUT', async () => {
    const path = groupPath('PR_RECEIVE');
    const user = await userId('purchaser');
    const [{ version }] = await ds.query('SELECT version FROM users WHERE id = $1', [user]);
    const held = await holdLock(ds, 'SELECT id FROM workflow_candidate_groups WHERE id = $1 FOR UPDATE', [groups.PR_RECEIVE]);
    const config = put(path, 1, [], [user]).then(response => response);
    let account: Promise<request.Response> | undefined;
    try {
      let writer: number | undefined;
      for (let i = 0; i < 250 && writer === undefined; i++) {
        const [row] = await ds.query(`SELECT pid FROM pg_stat_activity WHERE datname = current_database()
          AND $1 = ANY(pg_blocking_pids(pid)) AND wait_event_type = 'Lock'
          AND query LIKE '%FROM workflow_candidate_groups%FOR UPDATE%'`, [held.pid]);
        writer = row?.pid;
        if (writer === undefined) await new Promise(resolve => setTimeout(resolve, 20));
      }
      expect(writer).toBeDefined();
      account = http().patch(`/admin/users/${user}/account-status`).set(auth())
        .send({ version, isActive: false }).then(response => response);
      expect(await waitForBlockedBackend(ds, writer!, 'grant-write')).not.toBe(writer);
    } finally {
      await held.release();
      await Promise.all([config, account]);
    }
    expect((await config).status).toBe(200);
    expect((await account)?.status).toBe(204);
    await put(path, 1, [], []).expect(409);
    expect((await get(`${path}/candidates`).expect(200)).body.items).toMatchObject([
      { id: user, eligible: false, reasonCodes: ['ACCOUNT_INACTIVE'] },
    ]);
  }, 15_000);
});
