import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { provisionDemo, ProvisionConfig, publicDemoAccountsValue } from './database/provision-demo';
import { isDemoDeniedPermission } from './modules/identity/public-demo';
import { bootTestApp, login, PCS_UOM_ID as pcs, poContext, poFixtureHeader, prContext, prFixturePrice } from './test-utils';

jest.setTimeout(60_000);
const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

/**
 * PROD4 D02: HĐ → PR → PO end to end through Public Demo only. Every step signs in with `POST /auth/demo-login` as the
 * role that owns it (no password), signs out, and the next role picks up the shared document. The demo accounts come
 * from the PROD4.1 provisioning script (dry run, apply, re-run and conflicts are checked first).
 */
describe('Public Demo PROD4: HĐ → PR → PO by switching demo roles (PostgreSQL, HTTP)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let storage: string;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  /** Signs in as `username` through Public Demo, runs `steps`, then signs out (role switch). */
  async function asRole<T>(username: string, steps: (t: string, me: { id: number }) => Promise<T>): Promise<T> {
    const t = (await http().post('/auth/demo-login').send({ username }).expect(200)).body.accessToken as string;
    const me = (await http().get('/auth/me').set(as(t)).expect(200)).body;
    expect(me).toMatchObject({ username, isDemo: true });
    try { return await steps(t, me); } finally { await http().post('/auth/logout').set(as(t)).expect(204); }
  }
  const ok = <T = Record<string, unknown>>(res: request.Response, status: number) => {
    if (res.status !== status) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
    return res.body as T;
  };

  beforeAll(async () => {
    storage = await mkdtemp(join(tmpdir(), 'mini-erp-demo-flow-'));
    process.env.TEST_DOSSIER_STORAGE_DIR = storage;
    ({ app, ds } = await bootTestApp());
    // As on PROD: the Giám đốc role exists (created by an administrator, runbook §2) and units/titles are set up.
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    ok(await http().post('/admin/roles').set(as(admin)).send({ code: 'DIRECTOR', name: 'Giám đốc',
      permissions: ['PRODUCT.VIEW', 'WAREHOUSE.VIEW', 'INVENTORY.VIEW', 'SALES_CONTRACT.VIEW', 'PR.VIEW', 'PO.VIEW', 'PO.APPROVE'],
      scopes: { 'SALES_CONTRACT.VIEW': ['ALL'], 'PR.VIEW': ['ALL'], 'PO.VIEW': ['ALL'], 'PO.APPROVE': ['ASSIGNED'] }, userIds: [] }), 201);
    await ds.query(`INSERT INTO org_units (code, name) VALUES ('KD', 'Kinh doanh'), ('MH', 'Mua hàng'), ('BGD', 'Ban giám đốc')`);
    await ds.query(`INSERT INTO job_titles (code, name) VALUES ('NV', 'Nhân viên'), ('TP', 'Trưởng phòng'), ('GD', 'Giám đốc')`);
  }, 120_000);

  const config = (): ProvisionConfig => ({ actor: process.env.SEED_ADMIN_USERNAME!, organization: {
    'demo.director': { orgUnit: 'BGD', jobTitle: 'GD' },
    'demo.sales-head': { orgUnit: 'KD', jobTitle: 'TP' },
    'demo.pm-head': { orgUnit: 'KD', jobTitle: 'TP' },
    'demo.sales': { orgUnit: 'KD', jobTitle: 'NV', manager: 'demo.sales-head' },
    'demo.pm': { orgUnit: 'KD', jobTitle: 'NV', manager: 'demo.pm-head' },
    'demo.purchaser': { orgUnit: 'MH', jobTitle: 'NV' },
  } });
  const demoUsers = () => ds.query(`SELECT u.username, u.employee_code AS "employeeCode", u.password_hash AS hash, u.version,
      u.is_active AS active, u.must_change_password AS "mustChange", array_agg(r.code) AS roles
    FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
    WHERE u.employee_code LIKE 'DEMO0%' GROUP BY u.id ORDER BY u.employee_code`);
  const failure = (c: ProvisionConfig) => provisionDemo(ds, c, true).then(() => 'no error', (e: Error) => e.message);

  it('PROD4.1: dry run checks the mapping and writes nothing; a missing or wrong mapping stops it', async () => {
    const before = await ds.query('SELECT count(*)::int AS n FROM approval_histories');
    expect(await provisionDemo(ds, config(), false)).toContain('DRY RUN: every check passed; nothing was written (rolled back). Re-run with --apply.');
    expect(await demoUsers()).toEqual([]);
    expect(await ds.query('SELECT count(*)::int AS n FROM approval_histories')).toEqual(before);

    const { 'demo.pm': _, ...partial } = config().organization;
    expect(await failure({ ...config(), organization: partial })).toBe('Organization mapping missing for: demo.pm');
    expect(await failure({ ...config(), organization: { ...config().organization, 'demo.purchaser': { orgUnit: 'NOPE', jobTitle: 'NV' } } }))
      .toBe('Org unit NOPE not found (demo.purchaser)');
    expect(await demoUsers()).toEqual([]); // the accounts created before the failing one were rolled back too
  });

  it('PROD4.1: apply creates six non-admin demo accounts; a second run changes nothing', async () => {
    const report = await provisionDemo(ds, config(), true);
    expect(report.filter(l => l.startsWith('CREATED'))).toHaveLength(6);
    const created = await demoUsers();
    expect(created.map((u: { username: string; roles: string[] }) => [u.username, u.roles])).toEqual([
      ['demo.sales', ['SALES']], ['demo.sales-head', ['SALES_HEAD']], ['demo.pm', ['PM']], ['demo.pm-head', ['PM_HEAD']],
      ['demo.purchaser', ['PURCHASING']], ['demo.director', ['DIRECTOR']]]);
    expect(created.every((u: { active: boolean; mustChange: boolean; hash: string }) => u.active && !u.mustChange && u.hash.startsWith('scrypt$'))).toBe(true);
    const admin = await ds.query(`SELECT DISTINCT g.permission FROM v_user_grants g JOIN users u ON u.id = g.user_id WHERE u.employee_code LIKE 'DEMO0%'`);
    expect(admin.map((r: { permission: string }) => r.permission).filter(isDemoDeniedPermission)).toEqual([]);
    const manager = await ds.query(`SELECT mg.username FROM org_memberships om JOIN users u ON u.id = om.user_id JOIN users mg ON mg.id = om.manager_user_id
      WHERE u.username = 'demo.sales' AND om.is_primary AND om.status = 'ACTIVE'`);
    expect(manager).toEqual([{ username: 'demo.sales-head' }]);

    expect(await provisionDemo(ds, config(), true)).toEqual(Object.keys(config().organization).map(u => `EXISTS  ${u} (unchanged)`));
    expect(await demoUsers()).toEqual(created); // same hash and version: no password reset, no overwrite
  });

  it('PROD4.1: a username or employee code held by another user is a conflict, nothing written', async () => {
    await ds.query(`UPDATE users SET username = 'demo.pm.old' WHERE username = 'demo.pm'`);
    await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ('OTHER', 'demo.pm', 'x', 'Someone else')`);
    expect(await failure(config())).toBe('Conflict for demo.pm/DEMO003: username and employee code belong to different or partial users');
    await ds.query(`DELETE FROM users WHERE employee_code = 'OTHER'`);
    await ds.query(`UPDATE users SET username = 'demo.pm' WHERE username = 'demo.pm.old'`);
    expect(await provisionDemo(ds, config(), true)).toHaveLength(6);

    process.env.PUBLIC_DEMO_ENABLED = 'true';
    process.env.PUBLIC_DEMO_ACCOUNTS = publicDemoAccountsValue();
  });
  afterAll(async () => {
    delete process.env.PUBLIC_DEMO_ENABLED;
    delete process.env.PUBLIC_DEMO_ACCOUNTS;
    await app?.close();
    await rm(storage, { recursive: true, force: true });
  });

  it('runs the whole chain with demo sign-in only and ends with a DONE purchase order', async () => {
    const userId = async (username: string) => (await ds.query('SELECT id FROM users WHERE username = $1', [username]))[0].id as number;
    const [pmId, directorId] = [await userId('demo.pm'), await userId('demo.director')];

    // Mua hàng: product in the catalog.
    const productId = await asRole('demo.purchaser', async t => ok<{ id: number }>(await http().post('/products').set(as(t))
      .send({ brandId: 1, partNumber: 'DEMO-SW-24', name: 'Switch 24 cổng', unitOfMeasureId: pcs, isSerialTracked: false }), 201).id);

    // Sales: customer, contract file upload, HĐ created and activated (Chốt) with a PM, then a PR submitted.
    const { scId, prId } = await asRole('demo.sales', async (t, me) => {
      const customerId = ok<{ id: number }>(await http().post('/customers').set(as(t)).send({ code: 'KH-DEMO-FLOW', name: 'Khách hàng demo' }), 201).id;
      const session = randomUUID();
      const file = ok<{ id: number }>(await http().post(`/sales-contracts/file-staging/${session}`).set(as(t))
        .attach('file', pdf, { filename: 'hop-dong.pdf', contentType: 'application/pdf' }), 201);
      const sc = ok<{ id: number }>(await http().post('/sales-contracts').set(as(t)).send({ requestKey: randomUUID(), intent: 'ACTIVATE',
        name: 'Thiết bị mạng văn phòng (demo)', customerId, responsibleSalesUserId: me.id, responsiblePmUserId: pmId,
        contractDate: '2026-12-01', externalNumber: 'HD-DEMO-FLOW', fileId: file.id, fileSession: session,
        lines: [{ itemCode: 'SW-24', itemName: 'Switch 24 cổng', unitOfMeasureId: pcs, quantity: 4 }] }), 201);
      const detail = ok<{ status: string; lines: { id: number }[] }>(await http().get(`/sales-contracts/${sc.id}`).set(as(t)), 200);
      expect(detail.status).toBe('ACTIVE');
      const pr = ok<{ id: number }>(await http().post('/purchase-requisitions').set(as(t)).send({ salesContractId: sc.id, name: 'PR demo',
        lines: [{ ...prFixturePrice, salesContractLineId: detail.lines[0].id, productId, quantity: 4 }] }), 201);
      const { version } = await prContext(ds, pr.id);
      const pool = ok<{ approvers: { id: number }[]; receivers: { id: number }[] }>(
        await http().get(`/purchase-requisitions/${pr.id}/candidates?version=${version}`).set(as(t)), 200);
      const [approverId, receiverId] = [await userId('demo.sales-head'), await userId('demo.purchaser')];
      expect(pool.approvers.map(c => c.id)).toContain(approverId); // the picker offers the demo roles
      expect(pool.receivers.map(c => c.id)).toContain(receiverId);
      ok(await http().post(`/purchase-requisitions/${pr.id}/submit`).set(as(t)).send({ ...await prContext(ds, pr.id), approverId, receiverId }), 204);
      return { scId: sc.id, prId: pr.id };
    });

    // Trưởng bộ phận Sales approves; Mua hàng receives the PR.
    await asRole('demo.sales-head', async t => ok(await http().post(`/purchase-requisitions/${prId}/approve`).set(as(t)).send(await prContext(ds, prId)), 204));
    await asRole('demo.purchaser', async t => ok(await http().post(`/purchase-requisitions/${prId}/receive`).set(as(t)).send(await prContext(ds, prId)), 204));

    // PM sees the contract it is responsible for (read in Data Scope).
    await asRole('demo.pm', async t => ok(await http().get(`/sales-contracts/${scId}`).set(as(t)), 200));

    // Mua hàng creates the PO from the PR line and submits it to the Giám đốc.
    const poId = await asRole('demo.purchaser', async t => {
      const prLine = ok<{ lines: { id: number }[] }>(await http().get(`/purchase-requisitions/${prId}`).set(as(t)), 200).lines[0].id;
      const po = ok<{ id: number }>(await http().post('/purchase-orders').set(as(t)).send({ ...poFixtureHeader,
        supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: prLine, quantity: 4 }] }), 201);
      const { version } = await poContext(ds, po.id);
      const pool = ok<{ approvers: { id: number }[] }>(await http().get(`/purchase-orders/${po.id}/candidates?version=${version}`).set(as(t)), 200);
      expect(pool.approvers.map(c => c.id)).toContain(directorId);
      ok(await http().post(`/purchase-orders/${po.id}/submit`).set(as(t)).send({ ...await poContext(ds, po.id), approverId: directorId }), 204);
      return po.id;
    });

    // Giám đốc approves; Mua hàng (creator) confirms.
    await asRole('demo.director', async t => ok(await http().post(`/purchase-orders/${poId}/approve`).set(as(t)).send(await poContext(ds, poId)), 204));
    const done = await asRole('demo.purchaser', async t => {
      ok(await http().post(`/purchase-orders/${poId}/confirm`).set(as(t)).send(await poContext(ds, poId)), 204);
      return ok<{ approvalStatus: string; history: { action: string }[] }>(await http().get(`/purchase-orders/${poId}`).set(as(t)), 200);
    });
    expect(done.approvalStatus).toBe('DONE');
    expect(done.history.map(h => h.action)).toEqual(['CONFIRM_ORDER', 'APPROVE', 'SUBMIT']);

    // Every sign-in above was a demo session, audited as such, and each sign-out closed only its own session.
    const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM user_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.is_demo AND u.username LIKE 'demo.%' AND s.revoke_reason = 'LOGOUT'`);
    expect(n).toBe(8);
  });
});
