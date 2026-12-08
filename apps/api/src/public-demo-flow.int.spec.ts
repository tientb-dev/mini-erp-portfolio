import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, login, PCS_UOM_ID as pcs, poContext, poFixtureHeader, prContext, prFixturePrice } from './test-utils';

jest.setTimeout(60_000);
const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

/**
 * PROD4 D02: HĐ → PR → PO end to end through Public Demo only. Every step signs in with `POST /auth/demo-login` as the
 * role that owns it (no password), signs out, and the next role picks up the shared document. The Giám đốc demo role is
 * set up by an administrator exactly as the runbook says (role + PO_APPROVE candidate group).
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
    // Administrator setup from docs/runbooks/prod4-public-demo.md §2: the Giám đốc role approves purchase orders.
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    const role = ok<{ id: number }>(await http().post('/admin/roles').set(as(admin)).send({ code: 'DIRECTOR', name: 'Giám đốc',
      permissions: ['PRODUCT.VIEW', 'WAREHOUSE.VIEW', 'INVENTORY.VIEW', 'SALES_CONTRACT.VIEW', 'PR.VIEW', 'PO.VIEW', 'PO.APPROVE'],
      scopes: { 'SALES_CONTRACT.VIEW': ['ALL'], 'PR.VIEW': ['ALL'], 'PO.VIEW': ['ALL'], 'PO.APPROVE': ['ASSIGNED'] }, userIds: [] }), 201);
    const director = ok<{ id: number }>(await http().post('/admin/users').set(as(admin)).send({
      profile: { employeeCode: 'DEMO-GD', fullName: 'Giám đốc (demo)' }, account: { username: 'director', initialPassword: randomUUID() },
      roleIds: [role.id], memberships: [] }), 201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [director.id]); // Test fixture: first sign-in done
    const [group] = await ds.query(`SELECT id, version FROM workflow_candidate_groups WHERE code = 'PO_APPROVE'`);
    const members: { id: number }[] = await ds.query(`SELECT user_id AS id FROM workflow_candidate_members WHERE group_id = $1 AND user_id IS NOT NULL`, [group.id]);
    ok(await http().put(`/admin/workflow-groups/${group.id}`).set(as(admin)).send({ version: group.version, roleIds: [],
      userIds: [...members.map(m => m.id), director.id] }), 200);

    process.env.PUBLIC_DEMO_ENABLED = 'true';
    process.env.PUBLIC_DEMO_ACCOUNTS = JSON.stringify(['sales', 'sales-head', 'pm', 'purchaser', 'director']
      .map(username => ({ username, label: username, description: 'demo' })));
  }, 120_000);
  afterAll(async () => {
    delete process.env.PUBLIC_DEMO_ENABLED;
    delete process.env.PUBLIC_DEMO_ACCOUNTS;
    await app?.close();
    await rm(storage, { recursive: true, force: true });
  });

  it('runs the whole chain with demo sign-in only and ends with a DONE purchase order', async () => {
    const userId = async (username: string) => (await ds.query('SELECT id FROM users WHERE username = $1', [username]))[0].id as number;
    const [pmId, directorId] = [await userId('pm'), await userId('director')];

    // Mua hàng: product in the catalog.
    const productId = await asRole('purchaser', async t => ok<{ id: number }>(await http().post('/products').set(as(t))
      .send({ brandId: 1, partNumber: 'DEMO-SW-24', name: 'Switch 24 cổng', unitOfMeasureId: pcs, isSerialTracked: false }), 201).id);

    // Sales: customer, contract file upload, HĐ created and activated (Chốt) with a PM, then a PR submitted.
    const { scId, prId } = await asRole('sales', async (t, me) => {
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
      const [approverId, receiverId] = [await userId('sales-head'), await userId('purchaser')];
      expect(pool.approvers.map(c => c.id)).toContain(approverId); // the picker offers the demo roles
      expect(pool.receivers.map(c => c.id)).toContain(receiverId);
      ok(await http().post(`/purchase-requisitions/${pr.id}/submit`).set(as(t)).send({ ...await prContext(ds, pr.id), approverId, receiverId }), 204);
      return { scId: sc.id, prId: pr.id };
    });

    // Trưởng bộ phận Sales approves; Mua hàng receives the PR.
    await asRole('sales-head', async t => ok(await http().post(`/purchase-requisitions/${prId}/approve`).set(as(t)).send(await prContext(ds, prId)), 204));
    await asRole('purchaser', async t => ok(await http().post(`/purchase-requisitions/${prId}/receive`).set(as(t)).send(await prContext(ds, prId)), 204));

    // PM sees the contract it is responsible for (read in Data Scope).
    await asRole('pm', async t => ok(await http().get(`/sales-contracts/${scId}`).set(as(t)), 200));

    // Mua hàng creates the PO from the PR line and submits it to the Giám đốc.
    const poId = await asRole('purchaser', async t => {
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
    await asRole('director', async t => ok(await http().post(`/purchase-orders/${poId}/approve`).set(as(t)).send(await poContext(ds, poId)), 204));
    const done = await asRole('purchaser', async t => {
      ok(await http().post(`/purchase-orders/${poId}/confirm`).set(as(t)).send(await poContext(ds, poId)), 204);
      return ok<{ approvalStatus: string; history: { action: string }[] }>(await http().get(`/purchase-orders/${poId}`).set(as(t)), 200);
    });
    expect(done.approvalStatus).toBe('DONE');
    expect(done.history.map(h => h.action)).toEqual(['CONFIRM_ORDER', 'APPROVE', 'SUBMIT']);

    // Every sign-in above was a demo session, audited as such, and each sign-out closed only its own session.
    const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM user_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.is_demo AND u.username IN ('sales', 'sales-head', 'pm', 'purchaser', 'director') AND s.revoke_reason = 'LOGOUT'`);
    expect(n).toBe(8);
  });
});
