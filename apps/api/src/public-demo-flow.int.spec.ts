import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { provisionDemo, ProvisionConfig, publicDemoAccountsValue } from './database/provision-demo';
import { isDemoDeniedPermission } from './modules/identity/public-demo';
import { RECONCILE_SQL } from './database/migrations/1732060800000-LotAllocations';
import { bootTestApp, login, PCS_UOM_ID as pcs, poContext, poFixtureHeader, prContext, prFixturePrice } from './test-utils';
import { grContext, grrContext, GRR_TEST_INVOICE } from './test-utils';

jest.setTimeout(60_000);
const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

/**
 * PROD4 D02 + INV4 G1: HĐ → PR → PO → ĐNNK → PNK → Inventory end to end through Public Demo only. Every step signs in with `POST /auth/demo-login` as the
 * role that owns it (no password), signs out, and the next role picks up the shared document. The demo accounts come
 * from the PROD4.1 provisioning script (dry run, apply, re-run and conflicts are checked first).
 */
describe('Public Demo PROD4/INV4: HĐ → PR → PO → ĐNNK → PNK → Inventory by switching demo roles (PostgreSQL, HTTP)', () => {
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
    await ds.query(`INSERT INTO org_units (code, name) VALUES ('KD', 'Kinh doanh'), ('MH', 'Mua hàng'), ('BGD', 'Ban giám đốc'),
      ('KHO', 'Kho vận'), ('KT', 'Kế toán')`);
    await ds.query(`INSERT INTO job_titles (code, name) VALUES ('NV', 'Nhân viên'), ('TP', 'Trưởng phòng'), ('GD', 'Giám đốc')`);
  }, 120_000);

  const config = (): ProvisionConfig => ({ actor: process.env.SEED_ADMIN_USERNAME!, organization: {
    'demo.director': { orgUnit: 'BGD', jobTitle: 'GD' },
    'demo.sales-head': { orgUnit: 'KD', jobTitle: 'TP' },
    'demo.pm-head': { orgUnit: 'KD', jobTitle: 'TP' },
    'demo.sales': { orgUnit: 'KD', jobTitle: 'NV', manager: 'demo.sales-head' },
    'demo.pm': { orgUnit: 'KD', jobTitle: 'NV', manager: 'demo.pm-head' },
    'demo.purchaser': { orgUnit: 'MH', jobTitle: 'NV' },
    'demo.warehouse-manager': { orgUnit: 'KHO', jobTitle: 'TP', branch: 'HCM', warehouses: ['HCM'] },
    'demo.warehouse-staff': { orgUnit: 'KHO', jobTitle: 'NV', manager: 'demo.warehouse-manager', warehouses: ['HCM'] },
    'demo.chief-accountant': { orgUnit: 'KT', jobTitle: 'TP', branch: 'HCM' },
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

    // INV4: branch and warehouses come from the mapping only, where the role needs them; nothing is guessed or widened.
    const org = config().organization;
    const without = (u: string, k: 'branch' | 'warehouses') => ({ ...config(), organization: { ...org, [u]: { ...org[u], [k]: undefined } } });
    expect(await failure(without('demo.chief-accountant', 'branch'))).toBe('Branch missing (demo.chief-accountant)');
    expect(await failure(without('demo.warehouse-staff', 'warehouses'))).toBe('Warehouses missing (demo.warehouse-staff)');
    expect(await failure({ ...config(), organization: { ...org, 'demo.purchaser': { ...org['demo.purchaser'], warehouses: ['HCM'] } } }))
      .toBe('Warehouses not applicable (demo.purchaser)');
    expect(await failure({ ...config(), organization: { ...org, 'demo.director': { ...org['demo.director'], branch: 'HCM' } } }))
      .toBe('Branch not applicable (demo.director)');
    expect(await failure({ ...config(), organization: { ...org, 'demo.warehouse-staff': { ...org['demo.warehouse-staff'], warehouses: ['NOPE'] } } }))
      .toBe('Active warehouse not found: NOPE (demo.warehouse-staff)');
    expect(await demoUsers()).toEqual([]);
  });

  it('PROD4.1/INV4: apply creates nine non-admin demo accounts; a second run changes nothing', async () => {
    const report = await provisionDemo(ds, config(), true);
    expect(report.filter(l => l.startsWith('CREATED'))).toHaveLength(9);
    expect(report.filter(l => l.includes(' @ '))).toEqual(['GROUP   demo.warehouse-manager → GRR_APPROVE @ HCM',
      'GROUP   demo.warehouse-manager → GR_REVIEW @ HCM', 'GROUP   demo.warehouse-manager → GIR_APPROVE @ PROJECT_GROUP',
      'GROUP   demo.warehouse-manager → GI_APPROVE @ HCM', 'GROUP   demo.chief-accountant → GR_APPROVE @ HCM']);
    const warehouses = await ds.query(`SELECT u.username, array_agg(w.code ORDER BY w.code) AS codes FROM user_warehouses uw
      JOIN users u ON u.id = uw.user_id JOIN warehouses w ON w.id = uw.warehouse_id WHERE u.employee_code LIKE 'DEMO0%' GROUP BY u.username ORDER BY u.username`);
    expect(warehouses).toEqual([{ username: 'demo.warehouse-manager', codes: ['HCM'] }, { username: 'demo.warehouse-staff', codes: ['HCM'] }]);
    const created = await demoUsers();
    expect(created.map((u: { username: string; roles: string[] }) => [u.username, u.roles])).toEqual([
      ['demo.sales', ['SALES']], ['demo.sales-head', ['SALES_HEAD']], ['demo.pm', ['PM']], ['demo.pm-head', ['PM_HEAD']],
      ['demo.purchaser', ['PURCHASING']], ['demo.director', ['DIRECTOR']], ['demo.warehouse-manager', ['WAREHOUSE_MANAGER']],
      ['demo.warehouse-staff', ['WAREHOUSE_STAFF']], ['demo.chief-accountant', ['CHIEF_ACCOUNTANT']]]);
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
    expect(await provisionDemo(ds, config(), true)).toHaveLength(9);

    // An existing account is never changed: one without its mapped warehouse stops the run.
    await ds.query(`DELETE FROM user_warehouses WHERE user_id = (SELECT id FROM users WHERE username = 'demo.warehouse-staff')`);
    expect(await failure(config())).toBe('demo.warehouse-staff exists without warehouses HCM; an existing account is not changed');
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) SELECT u.id, w.id FROM users u, warehouses w
      WHERE u.username = 'demo.warehouse-staff' AND w.code = 'HCM'`);

    process.env.PUBLIC_DEMO_ENABLED = 'true';
    process.env.PUBLIC_DEMO_ACCOUNTS = publicDemoAccountsValue();
    process.env.PUBLIC_DEMO_LOGIN_LIMIT_PER_IP = '100'; // the chain signs in 24 times within a minute from one test IP
  });
  afterAll(async () => {
    delete process.env.PUBLIC_DEMO_ENABLED;
    delete process.env.PUBLIC_DEMO_ACCOUNTS;
    delete process.env.PUBLIC_DEMO_LOGIN_LIMIT_PER_IP;
    await app?.close();
    await rm(storage, { recursive: true, force: true });
  });

  it('runs the whole chain with demo sign-in only: DONE PO, ĐNNK, two-step PNK, stock, lot, SN, recall and re-approval', async () => {
    const userId = async (username: string) => (await ds.query('SELECT id FROM users WHERE username = $1', [username]))[0].id as number;
    const [pmId, directorId] = [await userId('demo.pm'), await userId('demo.director')];

    // Mua hàng: product in the catalog.
    const productId = await asRole('demo.purchaser', async t => ok<{ id: number }>(await http().post('/products').set(as(t))
      .send({ brandId: 1, partNumber: 'DEMO-SW-24', name: 'Switch 24 cổng', unitOfMeasureId: pcs, isSerialTracked: true }), 201).id);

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

    // INV4 G1. Mua hàng creates the ĐNNK for the whole PO at HCM and sends it to the Thủ kho (GRR_APPROVE @ HCM).
    const [managerId, staffId, chiefId] = [await userId('demo.warehouse-manager'), await userId('demo.warehouse-staff'), await userId('demo.chief-accountant')];
    const [{ id: hcm }] = await ds.query(`SELECT id FROM warehouses WHERE code = 'HCM'`);
    const grrId = await asRole('demo.purchaser', async t => {
      const { lines } = ok<{ lines: { id: number }[] }>(await http().get(`/purchase-orders/${poId}/lines-available-for-grr`).set(as(t)), 200);
      const grr = ok<{ id: number }>(await http().post('/goods-receipt-requests').set(as(t)).send({ ...GRR_TEST_INVOICE, purchaseOrderId: poId,
        warehouseId: hcm, lines: lines.map(l => ({ sourceLineId: l.id, quantity: 4 })) }), 201);
      const pool = ok<{ approvers: { id: number }[] }>(await http().get(`/goods-receipt-requests/${grr.id}/candidates?version=${(await grrContext(ds, grr.id)).version}`).set(as(t)), 200);
      expect(pool.approvers.map(c => c.id)).toContain(managerId);
      ok(await http().post(`/goods-receipt-requests/${grr.id}/submit`).set(as(t)).send({ ...await grrContext(ds, grr.id), approverId: managerId }), 204);
      return grr.id;
    });
    await asRole('demo.warehouse-manager', async t =>
      ok(await http().post(`/goods-receipt-requests/${grrId}/approve`).set(as(t)).send(await grrContext(ds, grrId)), 204));
    // I-GRR-17: an approved ĐNNK holds PO quantity but creates no stock, lot or SN.
    expect(await ds.query(`SELECT (SELECT count(*)::int FROM inventories WHERE product_id = $1 AND on_hand_quantity <> 0) AS stock,
      (SELECT count(*)::int FROM inventory_lots WHERE product_id = $1) AS lots`, [productId])).toEqual([{ stock: 0, lots: 0 }]);

    // Nhân viên kho: PNK from the ĐNNK, four SNs declared, sent for review (Thủ kho) and approval (Kế toán trưởng).
    const serials = ['DEMO-SN-01', 'DEMO-SN-02', 'DEMO-SN-03', 'DEMO-SN-04'];
    const grId = await asRole('demo.warehouse-staff', async t => {
      const gr = ok<{ id: number }>(await http().post('/goods-receipts').set(as(t)).send({ goodsReceiptRequestId: grrId }), 201).id;
      const detail = ok<{ version: number; details: { id: number }[] }>(await http().get(`/goods-receipts/${gr}`).set(as(t)), 200);
      ok(await http().patch(`/goods-receipts/${gr}/details`).set(as(t)).send({ version: detail.version,
        details: detail.details.map((d, i) => ({ id: d.id, serialNumber: serials[i] })) }), 204);
      ok(await http().post(`/goods-receipts/${gr}/submit`).set(as(t)).send({ ...await grContext(ds, gr), reviewerId: managerId, approverId: chiefId }), 204);
      return gr;
    });
    await asRole('demo.warehouse-manager', async t =>
      ok(await http().post(`/goods-receipts/${grId}/review`).set(as(t)).send({ ...await grContext(ds, grId), details: [] }), 204));
    /** [on hand, available] per Kho + PN row of the demo product at HCM. */
    const onHand = async (t: string) => ok<{ items: { onHandQuantity: string; availableQuantity: string }[] }>(
      await http().get(`/inventories?q=DEMO-SW-24&warehouseId=${hcm}`).set(as(t)), 200).items.map(i => [Number(i.onHandQuantity), Number(i.availableQuantity)]);
    await asRole('demo.chief-accountant', async t => {
      ok(await http().post(`/goods-receipts/${grId}/approve`).set(as(t)).send(await grContext(ds, grId)), 204);
      await http().get(`/inventories?q=DEMO-SW-24`).set(as(t)).expect(403); // no INVENTORY.VIEW: approval is not a stock read
    });

    // Inventory as the Nhân viên kho: stock, one lot traced to the HĐ, four SNs, one IN movement; reconciled.
    await asRole('demo.warehouse-staff', async t => {
      expect(await onHand(t)).toEqual([[4, 4]]);
      const lots = ok<{ items: { goodsReceiptId: number; salesContractId?: number }[] }>(await http().get(`/inventories/lots?q=DEMO-SW-24`).set(as(t)), 200).items;
      expect(lots.map(l => l.goodsReceiptId)).toEqual([grId]);
      const sns = ok<{ items: { serialNumber: string }[] }>(await http().get(`/inventories/serials?q=DEMO-SN`).set(as(t)), 200).items;
      expect(sns.map(s => s.serialNumber).sort()).toEqual(serials);
      const moves = ok<{ items: { documentId: number }[] }>(await http().get(`/inventories/transactions?warehouseId=${hcm}&q=DEMO-SW-24`).set(as(t)), 200).items;
      expect(moves.map(m => m.documentId)).toEqual([grId]);
      const trace = ok<{ id: number }[]>(await http().get('/inventories/serial-lookup').query({ q: 'DEMO-SN-01' }).set(as(t)), 200);
      expect(trace).toHaveLength(1);
    });
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);

    // Recall by the creator (nothing issued yet), then the full two-step workflow again records the receipt once.
    await asRole('demo.warehouse-staff', async t => {
      ok(await http().post(`/goods-receipts/${grId}/recall`).set(as(t)).send({ ...await grContext(ds, grId), reason: 'Demo thu hồi' }), 204);
      expect(await onHand(t)).toEqual([[0, 0]]); // the Kho + PN balance row stays, at zero
      ok(await http().post(`/goods-receipts/${grId}/submit`).set(as(t)).send({ ...await grContext(ds, grId), reviewerId: managerId, approverId: chiefId }), 204);
    });
    await asRole('demo.warehouse-manager', async t =>
      ok(await http().post(`/goods-receipts/${grId}/review`).set(as(t)).send({ ...await grContext(ds, grId), details: [] }), 204));
    await asRole('demo.chief-accountant', async t => ok(await http().post(`/goods-receipts/${grId}/approve`).set(as(t)).send(await grContext(ds, grId)), 204));
    await asRole('demo.warehouse-staff', async t => expect(await onHand(t)).toEqual([[4, 4]]));
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
    const [{ n: moves }] = await ds.query('SELECT count(*)::int AS n FROM inventory_transactions WHERE product_id = $1', [productId]);
    expect(moves).toBe(1);

    // INV5.6 outbound by the roles that own each step (no Admin): PM requests, Thủ kho approves, Nhân viên kho issues 3 of 4 SNs,
    // Thủ kho approves the PXK and completes the ĐNXK short with a reason.
    const context = async (table: string, id: number) => {
      const [doc] = await ds.query(`SELECT version, approval_round AS round, approval_status AS status FROM ${table} WHERE id = $1`, [id]);
      return { version: doc.version, round: doc.round, step: doc.status === 'WAITING_FOR_APPROVE' ? 'APPROVAL' : ['DRAFT', 'REJECTED'].includes(doc.status) ? 'CREATE' : 'CLOSED' };
    };
    const girId = await asRole('demo.pm', async t => {
      const [line] = ok<{ id: number }[]>(await http().get(`/sales-contracts/${scId}/gir-pr-lines`).set(as(t)), 200);
      const gir = ok<{ id: number }>(await http().post('/goods-issue-requests').set(as(t)).send({ salesContractId: scId,
        lines: [{ purchaseRequisitionLineId: line.id, quantity: 4 }] }), 201);
      expect(JSON.stringify(ok(await http().get(`/goods-issue-requests/${gir.id}/approvers`).set(as(t)), 200))).toContain(`"id":${managerId}`);
      ok(await http().post(`/goods-issue-requests/${gir.id}/submit`).set(as(t)).send({ ...await context('goods_issue_requests', gir.id), approverId: managerId }), 204);
      return gir.id;
    });
    await asRole('demo.warehouse-manager', async t =>
      ok(await http().post(`/goods-issue-requests/${girId}/approve`).set(as(t)).send(await context('goods_issue_requests', girId)), 204));
    const giId = await asRole('demo.warehouse-staff', async t => {
      const [source] = ok<{ lineId: number; warehouseId: number }[]>(await http().get(`/goods-issues/sources?requestId=${girId}`).set(as(t)), 200);
      expect(source.warehouseId).toBe(hcm);
      const offered = ok<{ goodsReceiptDetailId: number; serialNumber: string }[]>(
        await http().get(`/goods-issue-request-lines/${source.lineId}/available-serials?warehouseId=${hcm}`).set(as(t)), 200);
      const picked = offered.filter(o => o.serialNumber !== 'DEMO-SN-04').map(o => o.goodsReceiptDetailId);
      const gi = ok<{ id: number }>(await http().post('/goods-issues').set(as(t)).send({ goodsIssueRequestId: girId, warehouseId: hcm,
        lines: [{ goodsIssueRequestLineId: source.lineId, quantity: 3, goodsReceiptDetailIds: picked }] }), 201);
      const { version } = await context('goods_issues', gi.id);
      expect(JSON.stringify(ok(await http().get(`/goods-issues/${gi.id}/candidates?version=${version}`).set(as(t)), 200))).toContain(`"id":${managerId}`);
      ok(await http().post(`/goods-issues/${gi.id}/submit`).set(as(t)).send({ ...await context('goods_issues', gi.id), approverId: managerId }), 204);
      expect(await onHand(t)).toEqual([[4, 1]]); // reserved, not issued
      return gi.id;
    });
    await asRole('demo.warehouse-manager', async t => {
      ok(await http().post(`/goods-issues/${giId}/approve`).set(as(t)).send(await context('goods_issues', giId)), 204);
      const complete = (body: object) => http().post(`/goods-issue-requests/${girId}/complete`).set(as(t)).send({ ...body });
      expect(ok<{ code: string }>(await complete(await context('goods_issue_requests', girId)), 422).code).toBe('REASON_REQUIRED');
      ok(await complete({ ...await context('goods_issue_requests', girId), reason: 'Khách nhận 3 thiết bị' }), 204);
    });
    await asRole('demo.pm', async t => expect(ok(await http().get(`/goods-issue-requests/${girId}`).set(as(t)), 200))
      .toMatchObject({ approvalStatus: 'APPROVED', executionStatus: 'COMPLETED' }));
    await asRole('demo.warehouse-staff', async t => {
      expect(await onHand(t)).toEqual([[1, 1]]);
      const moves = ok<{ items: { documentId: number; movementType: string }[] }>(await http().get(`/inventories/transactions?warehouseId=${hcm}&q=DEMO-SW-24`).set(as(t)), 200).items;
      expect(moves.map(m => [m.movementType, m.documentId]).sort()).toEqual([['IN', grId], ['OUT', giId]]);
      const [hit] = ok<{ id: number }[]>(await http().get('/inventories/serial-lookup').query({ q: 'DEMO-SN-01' }).set(as(t)), 200);
      expect(ok(await http().get('/inventories/serial-lookup').query({ serialId: hit.id }).set(as(t)), 200)).toMatchObject({ serialStatus: 'ISSUED' });
    });
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);

    // Every sign-in above was a demo session, audited as such, and each sign-out closed only its own session.
    const [{ n }] = await ds.query(`SELECT count(*)::int AS n FROM user_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.is_demo AND u.username LIKE 'demo.%' AND s.revoke_reason = 'LOGOUT'`);
    expect(n).toBe(24); // 8 sign-ins to the DONE PO + 10 for ĐNNK, PNK, Inventory, recall and re-approval + 6 for ĐNXK, PXK and completion
  });
});
