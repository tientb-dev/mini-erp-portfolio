import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { eligibleGroupOptions, loadCandidateAccess } from './modules/workflow/candidate-eligibility';
import { CandidateGroupCode } from './modules/workflow/candidate-group-registry';
import { bootTestApp, login } from './test-utils';

/** INV2.2 (ADR-0019 §4, 05 I-CD-*): candidate groups per branch next to the unchanged global groups. */
describe('INV2.2 Branch workflow candidates (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let sales: string;
  let groups: Record<CandidateGroupCode, number>;
  let hcm: number;
  let hn: number;
  let keeper: number; // warehouse: WAREHOUSE_MANAGER holds GRR.APPROVE and GR.APPROVE, not GR.REVIEW
  let seller: number;
  const base = '/admin/workflow-groups';
  const auth = (token = admin) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());
  const path = (code: CandidateGroupCode) => `${base}/${groups[code]}`;
  const get = (url: string, token = admin) => http().get(url).set(auth(token));
  const version = async (code: CandidateGroupCode) => (await ds.query('SELECT version FROM workflow_candidate_groups WHERE code = $1', [code]))[0].version as number;
  const put = async (code: CandidateGroupCode, branchId: number | undefined, roleIds: number[], userIds: number[], v?: number) =>
    http().put(path(code)).set(auth()).send({ version: v ?? await version(code), branchId, roleIds, userIds });
  const eligible = async (code: CandidateGroupCode, branchId: number) =>
    (await get(`${path(code)}/candidates?branchId=${branchId}&status=ELIGIBLE`).expect(200)).body.items.map((c: { id: number }) => c.id);

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp({ salesAssignments: false }));
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    sales = await login(app, 'sales', process.env.SEED_ROLE_USERS_PASSWORD!);
    groups = Object.fromEntries((await get(base).expect(200)).body.map((g: { code: CandidateGroupCode; id: number }) => [g.code, g.id])) as typeof groups;
    [{ id: hcm }] = await ds.query("SELECT id FROM branches WHERE lower(code) = 'hcm'");
    [{ id: hn }] = await ds.query("INSERT INTO branches (code, name) VALUES ('HN-INV22', 'Chi nhánh Hà Nội') RETURNING id");
    [{ id: keeper }] = await ds.query("SELECT id FROM users WHERE username = 'warehouse'");
    [{ id: seller }] = await ds.query("SELECT id FROM users WHERE username = 'sales'");
  }, 120_000);
  afterAll(async () => app?.close());

  it('M3: adds three empty branch-scoped groups, admin-only configure keys and keeps global groups global', async () => {
    const { body } = await get(base).expect(200);
    expect(body.filter((g: { branchScoped: boolean }) => g.branchScoped).map((g: { code: string; processPermission: string; configurePermission: string }) =>
      [g.code, g.processPermission, g.configurePermission])).toEqual([
      ['GRR_APPROVE', 'GRR.APPROVE', 'GRR.CONFIGURE'], ['GR_REVIEW', 'GR.REVIEW', 'GR.CONFIGURE'], ['GR_APPROVE', 'GR.APPROVE', 'GR.CONFIGURE'],
      ['GI_APPROVE', 'GI.APPROVE', 'GI.CONFIGURE']]);
    expect(body.filter((g: { branchScoped: boolean }) => !g.branchScoped).map((g: { code: string }) => g.code))
      .toEqual(['SC_RESPONSIBLE_SALES', 'SC_RESPONSIBLE_PM', 'PR_APPROVE_SALES', 'PR_APPROVE_PM', 'PR_RECEIVE', 'PO_APPROVE', 'GIR_APPROVE']);
    expect(await ds.query(`SELECT p.code, p.admin_only AS "adminOnly", array_agg(r.code ORDER BY r.code) AS roles FROM permissions p
      JOIN role_permissions rp ON rp.permission_id = p.id JOIN roles r ON r.id = rp.role_id
      WHERE p.code IN ('GR.REVIEW', 'GRR.CONFIGURE', 'GR.CONFIGURE') GROUP BY p.code, p.admin_only ORDER BY p.code COLLATE "C"`)).toEqual([
      { code: 'GR.CONFIGURE', adminOnly: true, roles: ['ADMIN'] }, { code: 'GR.REVIEW', adminOnly: false, roles: ['ADMIN', 'WAREHOUSE_MANAGER'] },
      { code: 'GRR.CONFIGURE', adminOnly: true, roles: ['ADMIN'] }]);
    expect(await ds.query(`SELECT count(*)::int AS n FROM workflow_candidate_members m JOIN workflow_candidate_groups g ON g.id = m.group_id
      WHERE g.branch_scoped`)).toEqual([{ n: 0 }]);
    // branch_scoped ⇔ branch_id NOT NULL is enforced by the database, not only the service.
    await expect(ds.query('INSERT INTO workflow_candidate_members (group_id, user_id, created_by) VALUES ($1, $2, $2)', [groups.GRR_APPROVE, keeper]))
      .rejects.toThrow('branch scope');
    await expect(ds.query('INSERT INTO workflow_candidate_members (group_id, branch_id, user_id, created_by) VALUES ($1, $2, $3, $3)', [groups.PO_APPROVE, hcm, keeper]))
      .rejects.toThrow('branch scope');
  });

  it('INV5.2 configures GIR membership independently of branch and keeps group candidates isolated', async () => {
    const [group] = await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('INV52-OTHER', 'Other group') RETURNING id`);
    const [project] = await ds.query('SELECT id FROM warehouse_groups WHERE is_project');
    const gir = path('GIR_APPROVE');
    await get(`${base}/warehouse-groups`, sales).expect(403);
    await get(`${gir}?branchId=${hcm}`).expect(400);
    await get(`${gir}?warehouseGroupId=${project.id}`).expect(200);
    await http().put(gir).set(auth()).send({
      version: await version('GIR_APPROVE'), warehouseGroupId: project.id, roleIds: [], userIds: [keeper],
    }).expect(200);
    const list = (warehouseGroupId: number) => get(`${gir}/candidates?warehouseGroupId=${warehouseGroupId}`).expect(200);
    expect((await list(project.id)).body.items.map((item: { id: number }) => item.id)).toEqual([keeper]);
    expect((await list(group.id)).body.items).toEqual([]);
    await expect(ds.query('INSERT INTO workflow_candidate_members (group_id, user_id, created_by) VALUES ($1, $2, $2)',
      [groups.GIR_APPROVE, seller])).rejects.toThrow('warehouse group');
  });

  it('validates the branch parameter per group kind and guards the branch picker', async () => {
    const code = async (req: PromiseLike<request.Response>, status: number) => {
      const res = await req;
      expect(res.status).toBe(status);
      return res.body.code;
    };
    expect(await code(get(path('GRR_APPROVE')), 400)).toBe('WORKFLOW_BRANCH_REQUIRED');
    expect(await code(get(`${path('GRR_APPROVE')}/member-options?kind=USER`), 400)).toBe('WORKFLOW_BRANCH_REQUIRED');
    expect(await code(put('GRR_APPROVE', undefined, [], [keeper]), 400)).toBe('WORKFLOW_BRANCH_REQUIRED');
    expect(await code(get(`${path('PO_APPROVE')}?branchId=${hcm}`), 400)).toBe('WORKFLOW_BRANCH_NOT_APPLICABLE');
    expect(await code(put('PO_APPROVE', hcm, [], [keeper]), 400)).toBe('WORKFLOW_BRANCH_NOT_APPLICABLE');
    expect(await code(get(`${path('GRR_APPROVE')}?branchId=999999`), 422)).toBe('UNKNOWN_BRANCH');
    await get(`${path('GRR_APPROVE')}?branchId=abc`).expect(400);
    await get(`${base}/branches`, sales).expect(403);
    await get(`${path('GR_APPROVE')}?branchId=${hcm}`, sales).expect(403);
    const branches = (await get(`${base}/branches`).expect(200)).body;
    expect(branches).toEqual(expect.arrayContaining([{ id: hcm, code: 'HCM', name: expect.any(String), active: true },
      { id: hn, code: 'HN-INV22', name: 'Chi nhánh Hà Nội', active: true }]));
  });

  it('I-CD-01/02/07: members belong to one branch, a user may serve several branches, and nothing falls back', async () => {
    const poBefore = await ds.query('SELECT * FROM workflow_candidate_members WHERE branch_id IS NULL ORDER BY id');
    const res = await put('GRR_APPROVE', hcm, [], [keeper]);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ branch: { id: hcm, active: true }, members: [{ kind: 'USER', id: keeper }] });
    expect(await eligible('GRR_APPROVE', hcm)).toEqual([keeper]);
    expect(await eligible('GRR_APPROVE', hn)).toEqual([]); // I-CD-01
    expect((await get(`${path('GRR_APPROVE')}?branchId=${hn}`).expect(200)).body.members).toEqual([]);
    expect((await get(`${path('GRR_APPROVE')}/member-options?kind=USER&branchId=${hn}&q=${encodeURIComponent('warehouse')}`).expect(200)).body.items
      .every((o: { isLocked: boolean }) => !o.isLocked)).toBe(true);

    await ds.transaction('REPEATABLE READ', async m => {
      expect((await loadCandidateAccess(m, 'GRR_APPROVE', keeper, false, hcm)).candidate?.eligible).toBe(true);
      expect((await loadCandidateAccess(m, 'GRR_APPROVE', keeper, false, hn)).candidate?.reasonCodes).toEqual(['NOT_IN_GROUP']);
      // A warehouse without a branch (or a caller forgetting it) gets no candidate: no global fallback.
      expect((await loadCandidateAccess(m, 'GRR_APPROVE', keeper)).candidate?.reasonCodes).toEqual(['NOT_IN_GROUP']);
      expect((await eligibleGroupOptions(m, 'GRR_APPROVE', '', undefined, hcm)).map(o => o.id)).toEqual([keeper]);
      expect(await eligibleGroupOptions(m, 'GRR_APPROVE', '', undefined, hn)).toEqual([]);
      expect(await eligibleGroupOptions(m, 'GRR_APPROVE')).toEqual([]);
    });

    expect((await put('GRR_APPROVE', hn, [], [keeper])).status).toBe(200); // I-CD-02
    expect(await eligible('GRR_APPROVE', hcm)).toEqual([keeper]);
    expect(await eligible('GRR_APPROVE', hn)).toEqual([keeper]);
    // Removing from HN leaves HCM alone (branch isolation of the replace-set write).
    expect((await put('GRR_APPROVE', hn, [], [])).status).toBe(200);
    expect(await eligible('GRR_APPROVE', hcm)).toEqual([keeper]);
    expect(await ds.query('SELECT * FROM workflow_candidate_members WHERE branch_id IS NULL ORDER BY id')).toEqual(poBefore); // I-CD-07
  });

  it('I-CD-09/11: per-branch configuration by role or user, membership never grants the process permission', async () => {
    const [{ id: managerRole }] = await ds.query("SELECT id FROM roles WHERE code = 'CHIEF_ACCOUNTANT'"); // INV2.5: GR.APPROVE G
    const [{ id: chief }] = await ds.query("SELECT id FROM users WHERE username = 'chief-accountant'");
    expect((await put('GR_APPROVE', hcm, [managerRole], [])).status).toBe(200);
    expect((await put('GR_APPROVE', hn, [], [seller])).status).toBe(200);
    expect(await eligible('GR_APPROVE', hcm)).toContain(chief);
    expect(await eligible('GR_APPROVE', hn)).toEqual([]);
    const { body } = await get(`${path('GR_APPROVE')}/candidates?branchId=${hn}`).expect(200);
    expect(body).toMatchObject({ eligibleTotal: 0, ineligibleTotal: 1, items: [{ id: seller, reasonCodes: ['MISSING_PERMISSION'] }] });
    // A member without GR.REVIEW is listed but not a candidate.
    expect((await put('GR_REVIEW', hcm, [], [seller])).status).toBe(200);
    expect((await get(`${path('GR_REVIEW')}/candidates?branchId=${hcm}`).expect(200)).body.items[0].reasonCodes).toEqual(['MISSING_PERMISSION']);
    // Preview follows the same branch rules and writes nothing.
    const v = await version('GR_REVIEW');
    await http().post(`${path('GR_REVIEW')}/preview`).set(auth()).send({ version: v, roleIds: [], userIds: [seller] }).expect(400);
    expect((await http().post(`${path('GR_REVIEW')}/preview`).set(auth()).send({ version: v, branchId: hn, roleIds: [], userIds: [seller] }).expect(200)).body)
      .toMatchObject({ total: 1, items: [{ id: seller }] });
    expect(await version('GR_REVIEW')).toBe(v);
  });

  it('I-BR-03: an Inactive branch keeps and shows its members, allows removal only, and leaves the picker when empty', async () => {
    expect((await put('GR_REVIEW', hn, [], [keeper])).status).toBe(200);
    await ds.query('UPDATE branches SET is_active = false WHERE id = $1', [hn]);
    try {
      expect((await get(`${path('GR_REVIEW')}?branchId=${hn}`).expect(200)).body)
        .toMatchObject({ branch: { id: hn, active: false }, members: [{ id: keeper }] });
      expect((await get(`${base}/branches`).expect(200)).body).toContainEqual(expect.objectContaining({ id: hn, active: false }));
      // BA final check 1: members stay configured but none is a candidate while the branch is Inactive.
      expect((await get(`${path('GR_REVIEW')}/candidates?branchId=${hn}`).expect(200)).body)
        .toMatchObject({ eligibleTotal: 0, items: [{ id: keeper, eligible: false, reasonCodes: ['BRANCH_INACTIVE'] }] });
      expect((await put('GRR_APPROVE', hn, [], [keeper])).status).toBe(422);
      await ds.query('UPDATE branches SET is_active = true WHERE id = $1', [hn]);
      expect((await put('GRR_APPROVE', hn, [], [keeper])).status).toBe(200);
      await ds.query('UPDATE branches SET is_active = false WHERE id = $1', [hn]);
      await ds.transaction('REPEATABLE READ', async m => {
        expect((await loadCandidateAccess(m, 'GRR_APPROVE', keeper, false, hn))).toMatchObject({ candidate: { reasonCodes: ['BRANCH_INACTIVE'] }, access: null });
        expect(await eligibleGroupOptions(m, 'GRR_APPROVE', '', undefined, hn)).toEqual([]);
        expect((await eligibleGroupOptions(m, 'GRR_APPROVE', '', undefined, hcm)).map(o => o.id)).toEqual([keeper]);
      });
      expect((await put('GRR_APPROVE', hn, [], [])).status).toBe(200);
      const blocked = await put('GR_REVIEW', hn, [], [keeper, seller]);
      expect([blocked.status, blocked.body.code]).toEqual([422, 'BRANCH_INACTIVE']);
      for (const code of ['GR_REVIEW', 'GR_APPROVE'] as const) expect((await put(code, hn, [], [])).status).toBe(200);
      expect((await get(`${base}/branches`).expect(200)).body.map((b: { id: number }) => b.id)).not.toContain(hn);
    } finally {
      await ds.query('UPDATE branches SET is_active = true WHERE id = $1', [hn]);
    }
  });

  it('I-CD-08: stale versions conflict and every change is audited with its branch', async () => {
    const v = await version('GRR_APPROVE');
    expect((await put('GRR_APPROVE', hn, [], [keeper], v)).status).toBe(200);
    const stale = await put('GRR_APPROVE', hcm, [], [], v);
    expect([stale.status, stale.body.code]).toEqual([409, 'VERSION_CONFLICT']);
    expect(await eligible('GRR_APPROVE', hcm)).toEqual([keeper]);
    const [latest] = (await get(`${path('GRR_APPROVE')}/history`).expect(200)).body.items;
    expect(latest.metadata).toMatchObject({ branch: { id: hn, code: 'HN-INV22' }, added: [{ kind: 'USER', id: keeper }], removed: [],
      before: { version: v }, after: { version: v + 1 } });
    // No change → no version bump, no history entry.
    expect((await put('GRR_APPROVE', hn, [], [keeper])).status).toBe(200);
    expect(await version('GRR_APPROVE')).toBe(v + 1);
  });
});
