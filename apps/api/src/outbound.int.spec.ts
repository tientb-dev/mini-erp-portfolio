import { prFixtureHeader, prFixturePrice, pmAssignment, attachContractFile } from './test-utils';
import { grrInvoiced, GRR_TEST_INVOICE } from './test-utils';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CurrentUser, IdentityService } from './modules/identity/auth';
import { hashPassword } from './modules/identity/password';
import { InboundFacade } from './modules/inbound/inbound.service';
import { GrService } from './modules/inbound/gr.service';
import { InventoryFacade } from './modules/inventory/inventory.service';
import { ProcurementFacade, ProcurementService } from './modules/procurement/procurement.service';
import { SalesContractsService } from './modules/sales-contracts/sales-contracts.service';
import { RECONCILE_SQL } from './database/migrations/1732060800000-LotAllocations';
import { AGGREGATE_QUANTITY_COLUMNS, LINE_QUANTITY_COLUMNS, QuantityPrecision1735776000000, qtyCheckName } from './database/migrations/1735776000000-QuantityPrecision';
import { isQuantity, quantityHundredths, sumHundredths } from './common/quantity';
import { bootTestApp, login, PCS_UOM_ID as pcs } from './test-utils';
import { approveGrAs, approveGrrAs, grContext, grrContext, completePoAs, poContext, prContext, prSubmission } from './test-utils';
import { GrrService } from './modules/inbound/grr.service';
import { IssueRequestWarehouseGroup1736899200000 } from './database/migrations/1736899200000-IssueRequestWarehouseGroup';
import { GoodsIssueCommonWorkflow1736985600000 } from './database/migrations/1736985600000-GoodsIssueCommonWorkflow';
import { randomUUID } from 'node:crypto';

/** Product lock, HĐ line products, GIR, GI and completion against real PostgreSQL. IDs refer to 05-ACCEPTANCE-TESTS. */
describe('Outbound: GIR → GI (integration)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let pm: string; // admin acts as PM / creator
  let sales: string; // approver acts as Sales / approver
  let manager: string; // warehouse manager for KTH
  let pmUser: CurrentUser;
  let salesUser: CurrentUser;
  let salesId: number;
  let managerId: number;
  let hcm: number;
  let kth: number; // a second warehouse
  let pcs: number;
  let router: number;
  let cable: number;
  let snSeq = 0;
  const issueWarehouse = new Map<number, number>();

  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  /**
   * OA6.3c fixture: a GI line without `lots` or serials gets the oldest free lots of its PR line, as the UI pre-fills them
   * (D11-N). Tests about lot choice pass `lots` explicitly. A line with no free lot is left empty (the API then refuses it).
   */
  const withLots = async (body: object & { warehouseId: number }) => {
    const b = body as { warehouseId: number; lines?: { goodsIssueRequestLineId: number; quantity: number; goodsReceiptDetailIds?: number[]; lots?: unknown }[] };
    if (!Array.isArray(b.lines)) return body;
    const lines = [];
    for (const l of b.lines) {
      if (l.lots !== undefined || l.goodsReceiptDetailIds?.length) { lines.push(l); continue; }
      const free: { id: number; free: string; serial: boolean }[] = await ds.query(
        `SELECT lot.id, lot.on_hand_quantity - lot.reserved_quantity AS free, p.is_serial_tracked AS serial
           FROM goods_issue_request_lines rl JOIN inventory_lots lot ON lot.purchase_requisition_line_id = rl.purchase_requisition_line_id
           JOIN warehouses w ON w.id = lot.warehouse_id AND w.id = $2
           JOIN products p ON p.id = lot.product_id
          WHERE rl.id = $1 AND lot.product_id = rl.product_id AND lot.on_hand_quantity > lot.reserved_quantity ORDER BY lot.approved_at, lot.id`,
        [l.goodsIssueRequestLineId, b.warehouseId]);
      if (free[0]?.serial) { lines.push(l); continue; }
      const lots: { inventoryLotId: number; quantity: number }[] = [];
      let need = l.quantity;
      for (const lot of free) {
        const take = Math.min(need, Number(lot.free));
        if (take > 0) { lots.push({ inventoryLotId: lot.id, quantity: take }); need -= take; }
      }
      // Short: put the rest on the first lot so submit reports the shortage (the API never tops up from another lot).
      if (need > 0 && lots.length) lots[0].quantity += need;
      lines.push({ ...l, lots });
    }
    return { ...body, lines };
  };
  /** Keeps supertest's `.expect(status)` on the deferred GI request. */
  const deferred = (p: Promise<request.Response>) => Object.assign(p, {
    expect: (code: number) => p.then((r) => { if (r.status !== code) throw new Error(`expected ${code}, got ${r.status} ${JSON.stringify(r.body)}`); return r; }),
  }) as unknown as request.Test;
  const isGiWrite = (url: string) => url === '/goods-issues' || /^\/goods-issues\/\d+$/.test(url);
  const workflowAction = /^\/(goods-issue-requests|goods-issues)\/(\d+)\/(submit|approve|reject|recall|cancel|complete|reassign)$/;
  const withWorkflowContext = async (match: RegExpMatchArray, body: object) => {
    const table = match[1] === 'goods-issues' ? 'goods_issues' : 'goods_issue_requests';
    const [doc] = await ds.query(`SELECT version, approval_round AS round, approval_status FROM ${table} WHERE id = $1`, [Number(match[2])]);
    const step = doc?.approval_status === 'WAITING_FOR_APPROVE' ? 'APPROVAL'
      : ['DRAFT', 'REJECTED'].includes(doc?.approval_status) ? 'CREATE' : 'CLOSED';
    return { version: doc?.version ?? 1, round: doc?.round ?? 0, step,
      ...(match[1] === 'goods-issues' && match[3] === 'cancel' ? { reason: 'Test cancellation' } : {}), ...body };
  };
  const post = (t: string, url: string, raw: object = {}, body: object = grrInvoiced(url, raw)) => (isGiWrite(url)
    ? deferred(withLots({ warehouseId: issueWarehouse.get((body as { goodsIssueRequestId: number }).goodsIssueRequestId) ?? hcm, ...body }).then(async (b) => http().post(url).set(as(t)).send(b)))
    : workflowAction.test(url) ? deferred(withWorkflowContext(url.match(workflowAction)!, body).then(async b => http().post(url).set(as(t)).send(b)))
      : http().post(url).set(as(t)).send(body));
  const patch = (t: string, url: string, body: object) => (isGiWrite(url)
    ? deferred(ds.query('SELECT warehouse_id AS id FROM goods_issues WHERE id = $1', [Number(url.split('/').at(-1))])
      .then(([warehouse]) => withLots({ ...body, warehouseId: warehouse?.id ?? hcm }))
      .then(async ({ warehouseId: _, ...b }) => http().patch(url).set(as(t)).send(b)))
    : http().patch(url).set(as(t)).send(body));
  const get = async (t: string, url: string) => (await http().get(url).set(as(t))).body;

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    pm = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    sales = await login(app, process.env.SEED_APPROVER_USERNAME!, process.env.SEED_APPROVER_PASSWORD!);
    [{ id: hcm }] = await ds.query(`SELECT id FROM warehouses WHERE code = 'HCM'`);
    [{ id: kth }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id) SELECT 'KTH', 'Kho hàng thừa', id, (SELECT id FROM warehouse_groups WHERE is_project) FROM branches WHERE code = 'HCM' RETURNING id`);
    [{ id: managerId }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ('manager', 'manager', $1, 'Quản lý KTH') RETURNING id`, [await hashPassword('pw-manager')]);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'ADMIN'`, [managerId]);
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) SELECT u.id, $1 FROM users u WHERE u.username IN ($2, $3, 'manager')`, [
      kth, process.env.SEED_ADMIN_USERNAME, process.env.SEED_APPROVER_USERNAME,
    ]);
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)`, [managerId, hcm]);
    manager = await login(app, 'manager', 'pw-manager');
    const identity = app.get(IdentityService);
    const idOf = async (u: string) => (await ds.query(`SELECT id FROM users WHERE username = $1`, [u]))[0].id;
    await ds.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT u.id, r.id FROM users u CROSS JOIN roles r WHERE u.username = $1 AND r.code = 'PM'`, [process.env.SEED_ADMIN_USERNAME]);
    pmUser = (await identity.loadCurrentUser(await idOf(process.env.SEED_ADMIN_USERNAME!)))!;
    salesUser = (await identity.loadCurrentUser(await idOf(process.env.SEED_APPROVER_USERNAME!)))!;
    salesId = salesUser.id;
    await ds.query(`INSERT INTO workflow_candidate_members (group_id, warehouse_group_id, user_id, created_by)
      SELECT g.id, w.id, actor.id, $1 FROM workflow_candidate_groups g CROSS JOIN warehouse_groups w
      CROSS JOIN unnest($2::int[]) AS actor(id) WHERE g.code = 'GIR_APPROVE' AND w.is_project
      ON CONFLICT DO NOTHING`, [salesId, [salesId, managerId]]);
    await ds.query(`INSERT INTO workflow_candidate_members (group_id, branch_id, user_id, created_by)
      SELECT g.id, w.branch_id, $1, $1 FROM workflow_candidate_groups g CROSS JOIN warehouses w
      WHERE g.code = 'GI_APPROVE' AND w.id = $2`, [salesId, hcm]);
    [{ id: pcs }] = await ds.query(`SELECT id FROM units_of_measure WHERE code = 'PCS'`);
    router = (await post(pm, '/products', { brandId: 1, partNumber: 'RT-1', name: 'Router', unitOfMeasureId: pcs }).expect(201)).body.id;
    cable = (await post(pm, '/products', { brandId: 1, partNumber: 'CB-1', name: 'Cable', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  /** ACTIVE HĐ with a router line and a cable line. */
  async function contract(routerQty: number, cableQty: number) {
    const svc = app.get(SalesContractsService);
    const [{ id: cust }] = await ds.query(`INSERT INTO customers (code, name) VALUES ($1, 'C') RETURNING id`, [`C${Math.random()}`]);
    const doc = { intent: 'DRAFT' as const, name: 'Outbound fixture', contractDate: '2026-11-30', customerId: cust, responsibleSalesUserId: salesId,
      responsiblePmUserId: pmUser.id, lines: [
        { itemCode: 'R', itemName: 'Router', unitOfMeasureId: pcs, quantity: routerQty },
        { itemCode: 'C', itemName: 'Cable', unitOfMeasureId: pcs, quantity: cableQty },
      ] };
    const sc = await svc.create(pmUser, { ...doc, requestKey: crypto.randomUUID() });
    await attachContractFile(ds, sc.id);
    const saved = await svc.get(pmUser, sc.id);
    await svc.save(pmUser, sc.id, saved.version, { ...doc, intent: 'ACTIVATE',
      lines: saved.lines.map((l: { id: number }, i: number) => ({ ...doc.lines[i], id: l.id })) });
    const [r, c] = await ds.query(`SELECT id FROM sales_contract_lines WHERE sales_contract_id = $1 ORDER BY id`, [sc.id]);
    return { id: sc.id, routerLine: r.id as number, cableLine: c.id as number };
  }

  type Contract = { id: number; routerLine: number; cableLine: number };
  /**
   * Receives `routerSns` serial routers + `cableQty` cables into `warehouseId` via an approved GR, bought for `into`
   * (the HĐ whose GIRs may issue them, ADR-0013) or for a fresh HĐ of its own.
   */
  async function receive(warehouseId: number, routerSns: number, cableQty: number, into?: Contract): Promise<number[]> {
    const proc = app.get(ProcurementService);
    const inbound = app.get(GrService);
    const sc = into ?? await contract(routerSns || 1, cableQty || 1);
    const lines = [
      ...(routerSns ? [{ salesContractLineId: sc.routerLine, productId: router, quantity: routerSns }] : []),
      ...(cableQty ? [{ salesContractLineId: sc.cableLine, productId: cable, quantity: cableQty }] : []),
    ];
    const pr = await proc.createPurchaseRequisition(pmUser, sc.id, lines.map(line => ({ ...line, ...prFixturePrice })), undefined, undefined, undefined, prFixtureHeader);
    await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
    for (const username of ['pm-head', 'purchaser']) {
      const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!,
        username === 'pm-head' ? 'approve' : 'receive', await prContext(ds, pr.id));
    }
    const prl = await ds.query(`SELECT id, product_id, quantity FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [pr.id]);
    received.push({ contractId: sc.id, routerQty: routerSns, cableQty, pr: { id: pr.id, poId: 0,
      routerLine: prl.find((l: { product_id: number }) => l.product_id === router)?.id, cableLine: prl.find((l: { product_id: number }) => l.product_id === cable)?.id } });
    const sup = prFixturePrice.supplierId;
    const po = await proc.createPurchaseOrder(pmUser, sup, prl.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })));
    await completePoAs(app, ds, po.id, pmUser, salesUser);
    const pol = await ds.query(`SELECT id, quantity FROM purchase_order_lines WHERE purchase_order_id = $1`, [po.id]);
    const grr = await app.get(GrrService).create(pmUser, po.id, { ...GRR_TEST_INVOICE, warehouseId: warehouseId, lines: pol.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })) });
    await approveGrrAs(app, ds, grr.id, pmUser, salesUser);
    const gr = await inbound.create(pmUser, grr.id);
    const details: { id: number }[] = await ds.query(
      `SELECT d.id FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1 AND l.product_id = $2 ORDER BY d.id`,
      [gr.id, router],
    );
    await inbound.declareDetails(gr.id, pmUser, 1, details.map((d) => ({ id: d.id, serialNumber: `SN-${++snSeq}` })));
    await approveGrAs(app, ds, gr.id, pmUser, salesUser);
    return details.map((d) => d.id);
  }

  /**
   * An APPROVED PR of `sc` fully ordered on an APPROVED PO (`PO done`, CT1) with a router and/or cable line.
   * Sales goods keep their HĐ line; materials have none.
   */
  async function poDonePr(sc: Contract, routerQty: number, cableQty: number, category: 'SALES_GOODS' | 'MATERIAL' = 'SALES_GOODS') {
    const proc = app.get(ProcurementService);
    const hd = (line: number) => (category === 'SALES_GOODS' ? line : null);
    const pr = await proc.createPurchaseRequisition(pmUser, sc.id, [
      ...(routerQty ? [{ ...prFixturePrice, salesContractLineId: hd(sc.routerLine), productId: router, quantity: routerQty }] : []),
      ...(cableQty ? [{ ...prFixturePrice, salesContractLineId: hd(sc.cableLine), productId: cable, quantity: cableQty }] : []),
    ], category, undefined, undefined, prFixtureHeader);
    await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
    for (const username of ['pm-head', 'purchaser']) {
      const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!,
        username === 'pm-head' ? 'approve' : 'receive', await prContext(ds, pr.id));
    }
    const prl: { id: number; product_id: number; quantity: string }[] = await ds.query(
      `SELECT id, product_id, quantity FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [pr.id]);
    const sup = prFixturePrice.supplierId;
    const po = await proc.createPurchaseOrder(pmUser, sup, prl.map((l) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })));
    await completePoAs(app, ds, po.id, pmUser, salesUser);
    return { id: pr.id, poId: po.id, routerLine: prl.find((l) => l.product_id === router)?.id as number, cableLine: prl.find((l) => l.product_id === cable)?.id as number };
  }
  type PoDonePr = Awaited<ReturnType<typeof poDonePr>>;

  /** A/C GIR (PURCHASE_REQUISITION) on lines of `pr` (a fresh PO-done PR of `sc` when omitted). */
  const prGirBody = (sc: Contract, pr: PoDonePr, routerQty: number, cableQty: number) => ({
    salesContractId: sc.id,
    lines: [
      ...(routerQty ? [{ purchaseRequisitionLineId: pr.routerLine, quantity: routerQty }] : []),
      ...(cableQty ? [{ purchaseRequisitionLineId: pr.cableLine, quantity: cableQty }] : []),
    ],
  });

  /** PRs received through `receive()`, newest last: a GIR of that HĐ issues what was bought for it (OA6.3c, D01). */
  const received: { contractId: number; routerQty: number; cableQty: number; pr: PoDonePr }[] = [];
  async function approvedGir(sc: Contract, routerQty: number, cableQty: number, warehouseId = hcm, pr?: PoDonePr) {
    const bought = [...received].reverse().find((r) => r.contractId === sc.id && r.routerQty >= routerQty && r.cableQty >= cableQty
      && (routerQty > 0) <= (r.routerQty > 0) && (cableQty > 0) <= (r.cableQty > 0));
    const source = pr ?? bought?.pr ?? await poDonePr(sc, routerQty, cableQty);
    const gir = (await post(pm, '/goods-issue-requests', prGirBody(sc, source, routerQty, cableQty)).expect(201)).body.id;
    issueWarehouse.set(gir, warehouseId);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const girLines = (await get(pm, `/goods-issue-requests/${gir}`)).lines;
    return {
      id: gir as number, pr: source,
      routerLine: girLines.find((l: { productId: number }) => l.productId === router)?.id, cableLine: girLines.find((l: { productId: number }) => l.productId === cable)?.id,
    };
  }

  const balance = async (warehouseId: number, productId: number) => {
    const [r] = await ds.query(`SELECT on_hand_quantity, reserved_quantity FROM inventories WHERE warehouse_id = $1 AND product_id = $2`, [warehouseId, productId]);
    return { onHand: Number(r?.on_hand_quantity ?? 0), reserved: Number(r?.reserved_quantity ?? 0) };
  };
  const serialStatus = async (detailId: number) => (await ds.query(`SELECT status FROM inventory_serials WHERE goods_receipt_detail_id = $1`, [detailId]))[0].status;
  const status = async (table: string, id: number) => (await ds.query(`SELECT approval_status FROM ${table} WHERE id = $1`, [id]))[0].approval_status;

  // ---------- Product lock ----------

  it('W3 serializes the first GIR with a concurrent change of project warehouse group', async () => {
    const sc = await contract(2, 2);
    const { cableLine } = await poDonePr(sc, 0, 2);
    const [{ id: project }] = await ds.query('SELECT id FROM warehouse_groups WHERE is_project');
    const [{ id: target }] = await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('W3-RACE', 'W3 race target') RETURNING id`);
    const gate = ds.createQueryRunner();
    await gate.connect();
    let create: Promise<request.Response> | undefined;
    let change: Promise<request.Response> | undefined;
    const waitFor = async (sql: string) => {
      for (let attempt = 0; attempt < 200; attempt++) {
        if ((await ds.query(sql))[0].waiting) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error('Expected PostgreSQL lock wait was not observed');
    };
    try {
      await ds.query(`CREATE FUNCTION w3_test_pause_insert() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN PERFORM pg_advisory_xact_lock(853031); RETURN NEW; END $$;
        CREATE TRIGGER w3_test_pause BEFORE INSERT ON goods_issue_requests FOR EACH ROW EXECUTE FUNCTION w3_test_pause_insert()`);
      await gate.query('SELECT pg_advisory_lock(853031)');
      create = post(pm, '/goods-issue-requests', { salesContractId: sc.id, lines: [{ purchaseRequisitionLineId: cableLine, quantity: 1 }] }).then(result => result);
      await waitFor(`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND objid = 853031 AND NOT granted) AS waiting`);
      change = http().put('/warehouse-groups/project').set(as(pm)).send({ warehouseGroupId: target }).then(result => result);
      await waitFor(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid <> pg_backend_pid()
        AND query LIKE 'SELECT id FROM warehouse_groups WHERE is_project FOR UPDATE%' AND wait_event_type = 'Lock') AS waiting`);
      await gate.query('SELECT pg_advisory_unlock(853031)');
      const [created, changed] = await Promise.all([create, change]);
      expect(created.status).toBe(201);
      expect(changed.body.code).toBe('PROJECT_WAREHOUSE_GROUP_LOCKED');
      expect(await get(pm, '/warehouse-groups/project')).toMatchObject({ id: project, locked: true });
      expect(await get(pm, `/goods-issue-requests/${created.body.id}`)).toMatchObject({ warehouseGroupId: project });
      // The migration rehearsal below also needs an empty outbound chain.
      await ds.query(`DELETE FROM goods_issue_request_lines WHERE goods_issue_request_id = $1;
        `, [created.body.id]);
      await ds.query('DELETE FROM goods_issue_requests WHERE id = $1', [created.body.id]);
    } finally {
      await gate.query('SELECT pg_advisory_unlock(853031)');
      await Promise.allSettled([create, change]);
      await gate.release();
      await ds.query('DROP TRIGGER IF EXISTS w3_test_pause ON goods_issue_requests; DROP FUNCTION IF EXISTS w3_test_pause_insert()');
    }
  });

  it('W3 migrates an empty chain and refuses to infer a group for an existing GIR', async () => {
    const sc = await contract(1, 1);
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const migration = new IssueRequestWarehouseGroup1736899200000();
      await migration.down(runner);
      await migration.up(runner);
      expect(await runner.hasColumn('goods_issue_requests', 'warehouse_group_id')).toBe(true);
      expect(await runner.hasColumn('goods_issue_requests', 'warehouse_id')).toBe(false);
      await migration.down(runner);
      await runner.query(`INSERT INTO goods_issue_requests (document_number, sales_contract_id, category, warehouse_id, created_by)
        VALUES ('GIR-W3-LEGACY', $1, 'SALES_GOODS', $2, $3)`, [sc.id, hcm, pmUser.id]);
      await expect(migration.up(runner)).rejects.toThrow('W3 requires an empty outbound chain (1 GIR, 0 GI)');
      expect(await runner.hasColumn('goods_issue_requests', 'warehouse_group_id')).toBe(false);
      expect(await runner.query(`SELECT warehouse_id FROM goods_issue_requests WHERE document_number = 'GIR-W3-LEGACY'`))
        .toEqual([{ warehouse_id: hcm }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('GI Common Workflow migrates an empty issue table and guards rollback when issues exist', async () => {
    const sc = await contract(1, 1);
    const gir = await approvedGir(sc, 0, 1);
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const migration = new GoodsIssueCommonWorkflow1736985600000();
      await migration.down(runner);
      expect(await runner.hasTable('gi_workflow_nodes')).toBe(false);
      await migration.up(runner);
      expect(await runner.hasTable('gi_notifications')).toBe(true);
      await runner.query(`INSERT INTO goods_issues (document_number, goods_issue_request_id, warehouse_id, created_by)
        VALUES ('GI-MIGRATION-GUARD', $1, $2, $3)`, [gir.id, hcm, pmUser.id]);
      await expect(migration.down(runner)).rejects.toThrow('requires an empty goods_issues table');
      expect(await runner.hasColumn('goods_issues', 'approval_round')).toBe(true);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('OA3.3c hides quota, PR choices and stock provenance for an out-of-scope contract', async () => {
    const sc = await contract(1, 2);
    await receive(hcm, 0, 2, sc);
    const outsider = await login(app, 'pm', 'role-users-test');
    for (const suffix of ['gir-quota', 'gir-pr-lines']) {
      const path = `/sales-contracts/${sc.id}/${suffix}`;
      await http().get(path).set(as(pm)).expect(200);
      await http().get(path).set(as(outsider)).expect(403);
    }
    const [{ id: outsiderId }] = await ds.query("SELECT id FROM users WHERE username = 'pm'");
    await ds.query('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [outsiderId, hcm]);
    const lots = '/inventories/lots?size=100';
    expect((await get(pm, lots)).items).toContainEqual(expect.objectContaining({ sourceSalesContractId: sc.id }));
    const ownLot = (await get(pm, lots)).items.find((row: { sourceSalesContractId: number }) => row.sourceSalesContractId === sc.id);
    expect((await get(outsider, lots)).items).toContainEqual(expect.objectContaining({ id: ownLot.id,
      sourceSalesContractId: null, sourceSalesContractNumber: null, ownerUserId: null, ownerName: null }));
    const options = '/inventories/lots/filter-options';
    const contracts = `${options}?field=sourceSalesContractId&q=${encodeURIComponent(ownLot.sourceSalesContractNumber)}`;
    expect((await get(pm, contracts)).items).toContainEqual(expect.objectContaining({ id: sc.id }));
    expect(await get(outsider, contracts)).toEqual({ items: [], total: 0 });
    expect(await get(outsider, `${options}?field=ownerUserId&candidateId=${ownLot.ownerUserId}`)).toEqual({ items: [], total: 0 });
    expect(await get(pm, `${contracts}&warehouseId=2147483647`)).toEqual({ items: [], total: 0 });
    const receipts = await get(pm, `${options}?field=goodsReceiptId&candidateId=${ownLot.goodsReceiptId}`);
    expect(receipts.items).toEqual([expect.objectContaining({ id: ownLot.goodsReceiptId, name: ownLot.goodsReceiptNumber })]);
    const [{ id: prLine }] = await ds.query(`SELECT l.id FROM purchase_requisition_lines l
      JOIN purchase_requisitions p ON p.id = l.purchase_requisition_id WHERE p.sales_contract_id = $1`, [sc.id]);
    const input = {
      salesContractId: sc.id,
      lines: [{ purchaseRequisitionLineId: prLine, quantity: 1 }],
    };
    await post(outsider, '/goods-issue-requests', input).expect(403);
    const { id: gir } = (await post(pm, '/goods-issue-requests', input).expect(201)).body;
    const girPath = `/goods-issue-requests/${gir}`;
    await http().get(girPath).set(as(outsider)).expect(403);
    const warehouseReader = await login(app, 'warehouse', 'role-users-test');
    const detail = await get(warehouseReader, girPath);
    expect(detail).toMatchObject({ salesContractId: null, salesContractNumber: null });
    expect(detail.lines[0]).toMatchObject({
      purchaseRequisitionLineId: null, prNumber: null, salesContractLineId: null, contractQuantity: null,
      receivedQuantity: 2, firstGoodsReceipt: { approvalStatus: 'APPROVED', warehouseCode: 'HCM' },
      warehouseProgress: [{ warehouseId: hcm, warehouseCode: 'HCM', receivedQuantity: 2, committedQuantity: 0, issuedQuantity: 0 }],
    });
    const listed = (await get(outsider, '/goods-issue-requests')).items;
    expect(listed).not.toContainEqual(expect.objectContaining({ id: gir }));
    const exclude = `/sales-contracts/${sc.id}/gir-quota?excludeGirId=${gir}`;
    await http().get(exclude).set(as(pm)).expect(200);

    const warehouse = await login(app, 'warehouse', 'role-users-test');
    await http().get(`/sales-contracts/${sc.id}/gir-quota`).set(as(warehouse)).expect(403);
    const [{ id: grr }] = await ds.query(`SELECT grr.id FROM goods_receipt_requests grr
      JOIN purchase_order_lines pol ON pol.purchase_order_id = grr.purchase_order_id
      WHERE pol.purchase_requisition_line_id = $1`, [prLine]);
    const grrPath = `/goods-receipt-requests/${grr}`;
    expect((await get(pm, grrPath)).lines[0].ref).toMatch(/^PR-/);
    expect((await get(warehouse, grrPath)).lines[0].ref).toMatch(/^PR-/); // COMMON-DOC-REF-001: reference shown, PR page answers 403

    // The same user can view the contract after assignment, but the source PR still needs its own VIEW grant.
    await http().put(`/sales-contracts/${sc.id}/responsible-pm`).set(as(pm)).send(await pmAssignment(ds, sc.id, outsiderId)).expect(204);
    await http().get(exclude).set(as(outsider)).expect(404);
    const { id: ownGir } = (await post(outsider, '/goods-issue-requests', input).expect(201)).body;
    const [grant] = await ds.query(`SELECT rp.role_id, rp.permission_id
      FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
      WHERE r.code = 'PM' AND p.code = 'PR.VIEW'`);
    try {
      const [scopes] = await ds.query(`SELECT array_agg(scope_type::text) AS values FROM role_permission_scopes
        WHERE role_id = $1 AND permission_id = $2`, [grant.role_id, grant.permission_id]);
      expect(scopes.values.sort()).toEqual(['ASSIGNED', 'CREATOR', 'RESPONSIBLE']);
      await ds.query('DELETE FROM role_permissions WHERE role_id = $1 AND permission_id = $2', [grant.role_id, grant.permission_id]);
      const picker = `/sales-contracts/${sc.id}/gir-pr-lines`;
      expect((await http().get(picker).set(as(outsider)).expect(200)).body).toEqual([]);
      await post(outsider, '/goods-issue-requests', input).expect(404);
      const ownPath = `/goods-issue-requests/${ownGir}`;
      const opaque = await get(outsider, ownPath);
      expect(opaque.lines[0].purchaseRequisitionLineId).toBeNull();
      await patch(outsider, ownPath, { version: opaque.version, lines: [{ id: opaque.lines[0].id, quantity: 1 }] }).expect(204);
      await post(outsider, ownPath + '/submit', { approverId: salesId }).expect(204);
    } finally {
      await ds.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [grant.role_id, grant.permission_id]);
      await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
        SELECT $1, $2, x FROM unnest(ARRAY['ASSIGNED','CREATOR','RESPONSIBLE']) x ON CONFLICT DO NOTHING`, [grant.role_id, grant.permission_id]);
    }
  });

  it('locks code, name and UoM once used; description stays editable (03 §1c, H06–H07)', async () => {
    await receive(hcm, 1, 0); // router is now on PR/GRR/GR
    expect((await patch(pm, `/products/${router}`, { name: 'Other' })).body.code).toBe('PRODUCT_IDENTITY_LOCKED');
    expect((await patch(pm, `/products/${router}`, { partNumber: 'RT-X' })).body.code).toBe('PRODUCT_IDENTITY_LOCKED');
    const [{ id: box }] = await ds.query(`INSERT INTO units_of_measure (code, name) VALUES ('BOX', 'Hộp') RETURNING id`);
    expect((await patch(pm, `/products/${router}`, { unitOfMeasureId: box })).body.code).toBe('PRODUCT_UOM_LOCKED');
    expect((await patch(pm, `/products/${router}`, { isSerialTracked: false })).body.code).toBe('SERIAL_TRACKING_LOCKED');
    await patch(pm, `/products/${router}`, { description: 'Updated description', isActive: true }).expect(200);
  });

  // ---------- GIR from the PR mapping ----------

  it('OA6.3a: A inherits the product mapped on the PR line; submit needs no Sales product confirmation; the proposal API is gone', async () => {
    const sc = await contract(5, 5);
    const pr = await poDonePr(sc, 1, 0);
    const otherPr = await poDonePr(sc, 1, 0);
    const options = await get(pm, `/sales-contracts/${sc.id}/gir-pr-lines`);
    expect(options).toHaveLength(2);
    for (const [index, source] of [pr, otherPr].entries()) {
      expect(options[index]).toMatchObject({ id: source.routerLine, salesContractLineId: sc.routerLine, productId: router,
        contractLineNumber: 1, contractItemCode: 'R', contractItem: 'Router', customerName: 'C' });
      expect(options[index]).not.toHaveProperty('receiptWarehouseCodes');
    }
    const gir = (await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 1, 0)).expect(201)).body.id;
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    const [line] = (await get(pm, `/goods-issue-requests/${gir}`)).lines;
    expect(line).toMatchObject({ salesContractLineId: sc.routerLine, productId: router });
    expect(line).not.toHaveProperty('productConfirmed');
    await post(pm, `/sales-contract-lines/${sc.routerLine}/product-proposals`, { productId: router, reason: 'x' }).expect(404);
    await post(sales, '/product-proposals/1/approve', {}).expect(404);
    expect(await ds.query("SELECT to_regclass('sales_contract_line_products') AS t")).toEqual([{ t: null }]);
  });

  it('HĐ-line quota (CT2): DRAFT may exceed and holds nothing; submit/approve check it; WAITING/REJECTED/APPROVED hold it, CANCELED frees it (C04–C07, C50–C55)', async () => {
    const sc = await contract(10, 10);
    const pr = await poDonePr(sc, 30, 10); // PR lines larger than the HĐ lines: the HĐ quota is what binds here
    const make = async (qty: number) => (await post(pm, '/goods-issue-requests', prGirBody(sc, pr, qty, 0)).expect(201)).body.id as number;
    const submit = (id: number) => post(pm, `/goods-issue-requests/${id}/submit`, { approverId: salesId });
    const used = async () => Number((await get(pm, `/sales-contracts/${sc.id}/gir-quota`)).find((q: { salesContractLineId: number }) => q.salesContractLineId === sc.routerLine).usedQuantity);

    const over = await make(11); // C50: a DRAFT above the whole HĐ line is saved
    const a = await make(6);
    const b = await make(6);
    expect(await used()).toBe(0); // DRAFTs hold nothing
    expect((await submit(over)).body.code).toBe('SALES_CONTRACT_QUOTA_EXCEEDED');
    await submit(a).expect(204);
    expect(await used()).toBe(6); // WAITING holds
    expect((await submit(b)).body.code).toBe('SALES_CONTRACT_QUOTA_EXCEEDED'); // C51: 6 + 6 > 10
    expect(await status('goods_issue_requests', b)).toBe('DRAFT');

    await post(sales, `/goods-issue-requests/${a}/reject`, { reason: 'x' }).expect(204);
    expect(await used()).toBe(6); // C54: REJECTED still holds
    expect((await submit(b)).body.code).toBe('SALES_CONTRACT_QUOTA_EXCEEDED');
    // C52/C53: editing the REJECTED GIR does not count its own old quantity twice.
    const aVersion = (await get(pm, `/goods-issue-requests/${a}`)).version;
    const edit = (qty: number, version: number) => patch(pm, `/goods-issue-requests/${a}`, { version, lines: [{ purchaseRequisitionLineId: pr.routerLine, quantity: qty }] });
    await edit(4, aVersion).expect(204);
    await submit(a).expect(204); // 4 alone ≤ 10
    await post(sales, `/goods-issue-requests/${a}/approve`).expect(204);
    expect(await used()).toBe(4); // APPROVED holds
    await submit(b).expect(204); // 4 + 6 = 10
    await post(sales, `/goods-issue-requests/${b}/reject`, { reason: 'y' }).expect(204);
    await post(pm, `/goods-issue-requests/${b}/cancel`, { reason: 'Test cancellation' }).expect(204);
    expect(await used()).toBe(4); // CANCELED frees

    // The cable line has its own quota (C06).
    const cable10 = (await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 0, 10)).expect(201)).body.id;
    await submit(cable10).expect(204);
  });

  it('HĐ-line quota is re-checked at approve: a GIR submitted when it fit is not approved once others took the quota (C55)', async () => {
    const sc = await contract(10, 10);
    const pr = await poDonePr(sc, 20, 0);
    const g1 = (await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 6, 0)).expect(201)).body.id;
    await post(pm, `/goods-issue-requests/${g1}/submit`, { approverId: salesId }).expect(204);
    // Another GIR slipped in through a direct status change (e.g. legacy data): the approve check must still hold.
    const g2 = (await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 6, 0)).expect(201)).body.id;
    await ds.query(`UPDATE goods_issue_requests SET approval_status = 'APPROVED' WHERE id = $1`, [g2]);
    expect((await post(sales, `/goods-issue-requests/${g1}/approve`)).body.code).toBe('SALES_CONTRACT_QUOTA_EXCEEDED');
    expect(await status('goods_issue_requests', g1)).toBe('WAITING_FOR_APPROVE');
  });

  it('concurrent submits on one HĐ line never exceed it', async () => {
    const sc = await contract(10, 10);
    const pr = await poDonePr(sc, 30, 0);
    const ids: number[] = [];
    for (let i = 0; i < 3; i++) ids.push((await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 4, 0)).expect(201)).body.id);
    const res = await Promise.all(ids.map((id) => post(pm, `/goods-issue-requests/${id}/submit`, { approverId: salesId })));
    expect(res.map((r) => r.status).sort()).toEqual([204, 204, 422]); // 3 × 4 > 10
    expect(res.find((r) => r.status === 422)!.body.code).toBe('SALES_CONTRACT_QUOTA_EXCEEDED');
    expect(Number((await get(pm, `/sales-contracts/${sc.id}/gir-quota`)).find((q: { salesContractLineId: number }) => q.salesContractLineId === sc.routerLine).usedQuantity))
      .toBe(8);
  });

  it('OA6.3b: B/D are gone: available-stock bodies, hand-picked lines and the stock-source picker are refused; one approver only', async () => {
    const sc = await contract(5, 5);
    const src = await contract(5, 5);
    const create = (body: object) => post(pm, '/goods-issue-requests', body);
    for (const extra of [{ issueType: 'AVAILABLE_STOCK' }, { sourceSalesContractId: src.id, sourceOwnerUserId: salesId }, { category: 'MATERIAL' }]) {
      expect((await create({ salesContractId: sc.id, lines: [{ productId: cable, quantity: 1 }], ...extra })).status).toBe(400);
    }
    expect((await create({ salesContractId: sc.id, lines: [{ salesContractLineId: sc.cableLine, productId: cable, quantity: 1 }] })).status).toBe(400);
    expect((await create({ salesContractId: sc.id, lines: [{ quantity: 1 }] })).body.code).toBe('GIR_LINE_SOURCE_INVALID');
    await http().get(`/warehouses/${kth}/available-stock-sources`).set(as(pm)).expect(404);
    const gir = (await create(prGirBody(sc, await poDonePr(sc, 0, 1), 0, 1)).expect(201)).body.id;
    expect((await get(pm, `/goods-issue-requests/${gir}/approvers`))).not.toHaveProperty('warehouseApprovers');
    expect((await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId, warehouseApproverId: managerId })).status).toBe(400);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const detail = await get(pm, `/goods-issue-requests/${gir}`);
    expect(detail.approvalStatus).toBe('APPROVED');
    for (const gone of ['issueType', 'approvalStep', 'sourceSalesContractId', 'sourceOwnerUserId', 'warehouseApproverName']) expect(detail).not.toHaveProperty(gone);
    expect(await ds.query("SELECT count(*)::int AS n FROM permissions WHERE code = 'GIR.SALES_CONFIRM'")).toEqual([{ n: 0 }]);
    expect(await ds.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name IN ('allow_available_stock_issue', 'issue_type', 'approval_step')"))
      .toEqual([{ n: 0 }]);
  });

  it('C: purpose is optional and inherited from the material PRs when left empty (CT9)', async () => {
    const sc = await contract(5, 5);
    const proc = app.get(ProcurementService);
    const pr = await proc.createPurchaseRequisition(pmUser, sc.id, [{ ...prFixturePrice, productId: cable, quantity: 3 }], 'MATERIAL', 'Dự phòng bảo trì', undefined, prFixtureHeader);
    await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
    for (const username of ['pm-head', 'purchaser']) {
      const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!,
        username === 'pm-head' ? 'approve' : 'receive', await prContext(ds, pr.id));
    }
    const [{ id: prLine }] = await ds.query(`SELECT id FROM purchase_requisition_lines WHERE purchase_requisition_id = $1`, [pr.id]);
    const body = { salesContractId: sc.id, lines: [{ purchaseRequisitionLineId: prLine, quantity: 1 }] };
    const inherited = (await post(pm, '/goods-issue-requests', body).expect(201)).body.id;
    expect((await get(pm, `/goods-issue-requests/${inherited}`)).purpose).toBe('Dự phòng bảo trì');
    const own = (await post(pm, '/goods-issue-requests', { ...body, purpose: 'Thay cáp tầng 3' }).expect(201)).body.id;
    expect((await get(pm, `/goods-issue-requests/${own}`)).purpose).toBe('Thay cáp tầng 3');
  });

  it('COM2.3 lists GIRs on the server: search, filters, sort, paging, eligibility, scope and invalid parameters', async () => {
    const sc = await contract(2, 2);
    await receive(hcm, 2, 2, sc);
    const approved = await approvedGir(sc, 1, 1);
    const { documentNumber } = await get(pm, `/goods-issue-requests/${approved.id}`);
    const [{ document_number: contractNumber }] = await ds.query('SELECT document_number FROM sales_contracts WHERE id = $1', [sc.id]);
    expect(await get(pm, '/goods-issue-requests?size=1&q=' + documentNumber.toLowerCase())).toMatchObject({
      total: 1, items: [{ id: approved.id, salesContractNumber: contractNumber, approvalStatus: 'APPROVED', canCreateGi: true }],
    });
    expect((await get(pm, '/goods-issue-requests?q=' + contractNumber)).items.map((r: { id: number }) => r.id)).toContain(approved.id);
    expect(await get(pm, `/goods-issue-requests?status=DRAFT&q=${documentNumber}`)).toEqual({ items: [], total: 0 });
    expect(await get(pm, `/goods-issue-requests?category=MATERIAL&q=${documentNumber}`)).toEqual({ items: [], total: 0 });
    expect((await get(pm, `/goods-issue-requests?status=APPROVED&execution=NOT_STARTED&eligibleFor=GI&q=${documentNumber}`)).total).toBe(1);
    expect((await get(pm, '/goods-issue-requests?eligibleFor=GI&size=100')).items.every((r: { canCreateGi: boolean }) => r.canCreateGi)).toBe(true);

    // Stable order across pages: page 2 of size 1 is the second row of the full list, and the total does not depend on paging.
    const all = await get(pm, '/goods-issue-requests?sort=documentNumber&dir=asc&size=100');
    const second = await get(pm, '/goods-issue-requests?sort=documentNumber&dir=asc&size=1&page=2');
    expect(second.total).toBe(all.total);
    expect(second.items.map((r: { id: number }) => r.id)).toEqual([all.items[1].id]);

    // Scope: a reader who cannot read the contract neither sees its number nor finds the GIR by it.
    const reader = await login(app, 'warehouse', 'role-users-test');
    expect((await get(reader, '/goods-issue-requests?q=' + documentNumber)).items)
      .toEqual([expect.objectContaining({ id: approved.id, salesContractNumber: null })]);
    expect(await get(reader, '/goods-issue-requests?q=' + contractNumber)).toEqual({ items: [], total: 0 });

    for (const invalid of ['sort=id', 'size=500', 'page=0', 'status=OPEN', 'eligibleFor=GR', 'dir=up', 'execution=DONE']) {
      await http().get('/goods-issue-requests?' + invalid).set(as(pm)).expect(400);
    }
  });

  // ---------- GI ----------

  it('INV5.4 saves a GI draft and its dossier together before selecting lots and serials', async () => {
    const sc = await contract(4, 4);
    await receive(hcm, 4, 4, sc);
    const gir = await approvedGir(sc, 3, 3);
    const candidateQuery = new URLSearchParams({ warehouseId: String(hcm), candidateId: String(salesId) });
    expect(await get(pm, '/goods-issues/catalog/approvers?' + candidateQuery)).toMatchObject({
      approvers: [expect.objectContaining({ id: salesId })], total: 1,
    });
    const { revision } = await get(pm, `/goods-issues/catalog/dossier?warehouseId=${hcm}`);
    const sessionKey = randomUUID();
    const { body: file } = await http().post(`/goods-issues/dossier-staging/${sessionKey}/0?warehouseId=${hcm}`).set(as(pm))
      .attach('file', Buffer.from('%PDF-1.4\n%%EOF\n'), { filename: 'issue.pdf', contentType: 'application/pdf' }).expect(201);
    const { body: draft } = await http().post('/goods-issues').set(as(pm)).send({
      goodsIssueRequestId: gir.id, warehouseId: hcm, draftApproverId: salesId,
      dossier: { revision, sessionKey, rows: [], added: [file.id] },
      lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 2 }, { goodsIssueRequestLineId: gir.cableLine, quantity: 2 }],
    }).expect(201);
    const path = `/goods-issues/${draft.id}`;
    const listing = await get(pm, '/goods-issues?status=DRAFT&sort=documentNumber&dir=asc&page=1&size=1&q=' + draft.documentNumber);
    expect(listing).toMatchObject({ items: [{ id: draft.id, documentNumber: draft.documentNumber }], total: 1 });
    expect(await get(pm, '/goods-issues?status=APPROVED&q=' + draft.documentNumber)).toMatchObject({ items: [], total: 0 });
    expect(await get(pm, '/goods-issues?warehouseId=' + hcm + '&size=1&q=' + draft.documentNumber))
      .toMatchObject({ items: [{ id: draft.id }], total: 1, warehouses: [{ id: hcm, code: 'HCM' }] });
    expect(await get(pm, '/goods-issues?warehouseId=' + kth + '&size=1&q=' + draft.documentNumber))
      .toMatchObject({ items: [], total: 0 });
    const warehouseReader = await login(app, 'warehouse', 'role-users-test');
    expect(await get(warehouseReader, path)).toMatchObject({
      id: draft.id, salesContractId: null, salesContractNumber: null, customerName: null,
      lines: [{ prId: null, prLineId: null, prNumber: null }, { prId: null, prLineId: null, prNumber: null }],
    });
    expect(await get(pm, path)).toMatchObject({ approvalStatus: 'DRAFT', draftApproverId: salesId, approvalRound: 0 });
    expect(await get(pm, path + '/dossier')).toMatchObject({ canManage: true, supplements: [{ id: file.id, name: 'issue.pdf' }] });
    await http().get(path + '/dossier/files/' + file.id).set(as(pm)).expect(200);
    expect(await allocationsOf(draft.id)).toEqual([]);
    expect((await post(pm, path + '/submit', { approverId: salesId }).expect(422)).body.code).toBe('GI_SERIAL_COUNT_MISMATCH');
    expect(await status('goods_issues', draft.id)).toBe('DRAFT');
  });

  it('Submit reserves quantity + SNs, Approve issues them, repeated approve is rejected (D04, D07, I-INV-01)', async () => {
    const sc = await contract(5, 5);
    const details = await receive(hcm, 2, 4, sc);
    const [serial] = await ds.query(`SELECT id, serial_number FROM inventory_serials WHERE goods_receipt_detail_id = $1`, [details[0]]);
    const search = new URLSearchParams({ q: ` ${serial.serial_number.toLowerCase()} `, productId: String(router), warehouseId: String(hcm) });
    const current = () => get(pm, '/inventories/serials?' + search);
    const history = () => get(pm, `/inventories/transactions?view=serials&serialId=${serial.id}&${search}`);
    expect(await current()).toMatchObject({ total: 1, items: [expect.objectContaining({
      serialNumber: serial.serial_number, serialStatus: 'IN_STOCK',
    })] });
    const before = { r: await balance(hcm, router), c: await balance(hcm, cable) };
    const gir = await approvedGir(sc, 2, 3);
    const gi = (await post(pm, '/goods-issues', {
      goodsIssueRequestId: gir.id,
      lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 2, goodsReceiptDetailIds: details }, { goodsIssueRequestLineId: gir.cableLine, quantity: 3 }],
    }).expect(201)).body.id;
    expect((await balance(hcm, router)).reserved).toBe(before.r.reserved); // Draft does not reserve

    const { approvers: options } = await get(pm, `/goods-issues/${gi}/candidates`);
    expect(options.map((candidate: { id: number }) => candidate.id)).toEqual([salesId]);
    expect((await post(pm, `/goods-issues/${gi}/submit`, { approverId: managerId }).expect(422)).body.code)
      .toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE');
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    const waiting = await get(pm, `/goods-issues/${gi}`);
    expect(waiting).toMatchObject({ step: 'APPROVAL', approvalRound: 1, draftApproverId: salesId });
    const [requestTask] = await get(sales, '/gi-notifications');
    expect(requestTask).toMatchObject({ giId: gi, action: 'REQUEST_APPROVAL', round: 1, resolvedAt: null });
    const [originalBranch] = await ds.query('SELECT branch_id FROM warehouses WHERE id = $1', [hcm]);
    await ds.query(`INSERT INTO workflow_candidate_members (group_id, branch_id, user_id, created_by)
      SELECT id, $1, $2, $3 FROM workflow_candidate_groups WHERE code = 'GI_APPROVE'`, [originalBranch.branch_id, managerId, salesId]);
    await post(pm, `/goods-issues/${gi}/reassign`, { assigneeId: managerId, reason: 'Warehouse coverage' }).expect(204);
    expect(await get(manager, '/gi-notifications')).toEqual(expect.arrayContaining([
      expect.objectContaining({ giId: gi, action: 'REQUEST_APPROVAL', round: 1, resolvedAt: null }),
    ]));
    expect(await get(sales, '/gi-notifications')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: requestTask.id, resolvedAt: expect.any(String) }),
    ]));
    const stale = await post(sales, `/goods-issues/${gi}/approve`, { version: waiting.version }).expect(409);
    expect(stale.body.code).toBe('STALE_WORKFLOW_CONTEXT');
    expect(await balance(hcm, router)).toEqual({ onHand: before.r.onHand, reserved: before.r.reserved + 2 });
    await post(pm, `/goods-issues/${gi}/reassign`, { assigneeId: salesId, reason: 'Warehouse coverage ended' }).expect(204);
    await ds.query(`DELETE FROM workflow_candidate_members WHERE user_id = $1
      AND group_id = (SELECT id FROM workflow_candidate_groups WHERE code = 'GI_APPROVE')`, [managerId]);
    const [otherBranch] = await ds.query(`INSERT INTO branches (code, name) VALUES ('INV52-OTHER', 'Other branch') RETURNING id`);
    const moveApprover = (branchId: number) => ds.query(`UPDATE workflow_candidate_members SET branch_id = $2
      WHERE user_id = $1 AND group_id = (SELECT id FROM workflow_candidate_groups WHERE code = 'GI_APPROVE')`, [salesId, branchId]);
    await moveApprover(otherBranch.id);
    expect(await get(sales, `/goods-issues/${gi}`)).toMatchObject({ canApprove: false, assignedApproverId: salesId });
    await post(sales, `/goods-issues/${gi}/approve`, {}).expect(403);
    const [warehouse] = await ds.query('SELECT branch_id FROM warehouses WHERE id = $1', [hcm]);
    await moveApprover(warehouse.branch_id);
    expect(await balance(hcm, router)).toEqual({ onHand: before.r.onHand, reserved: before.r.reserved + 2 });
    expect(await balance(hcm, cable)).toEqual({ onHand: before.c.onHand, reserved: before.c.reserved + 3 });
    expect(await serialStatus(details[0])).toBe('RESERVED');
    const invAdmin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    const [{ id: locationId }] = await ds.query(`INSERT INTO storage_locations (warehouse_id, code, name, created_by, updated_by)
      SELECT $1, 'INV35-ISSUE', 'Issue test shelf', id, id FROM users WHERE username = $2 RETURNING id`, [hcm, process.env.SEED_ADMIN_USERNAME]);
    const info = `/inventories/serials/${serial.id}/information`;
    const dates = { warrantyStartDate: '2026-12-13', warrantyEndDate: '2027-12-13' };
    const patchInfo = (path: string, body: object) => request(app.getHttpServer()).patch(path).set('Authorization', 'Bearer ' + invAdmin).send(body);
    await patchInfo(info, { storageLocationId: locationId, ...dates }).expect(204);
    expect(await current()).toMatchObject({ total: 1, items: [expect.objectContaining({ serialStatus: 'RESERVED' })] });
    expect(await history()).toMatchObject({ total: 1, items: [expect.objectContaining({
      movementType: 'IN', serialStatus: 'RESERVED', quantity: '1', sourceDocumentType: 'GR',
    })] });
    const balances = await get(pm, `/inventories?warehouseId=${hcm}&size=100`);
    expect(balances.items.find((row: { product: { id: number } }) => row.product.id === cable)).toMatchObject({
      onHandQuantity: String(before.c.onHand), reservedQuantity: String(before.c.reserved + 3),
      availableQuantity: (before.c.onHand - before.c.reserved - 3).toFixed(2),
    });
    const reservedLots = await get(pm, `/inventories/lots?warehouseId=${hcm}&sourceSalesContractId=${sc.id}&productId=${cable}`);
    expect(reservedLots).toMatchObject({ total: 1, items: [expect.objectContaining({
      onHandQuantity: '4', reservedQuantity: '3', availableQuantity: '1',
    })] });
    const lotInfo = `/inventories/lots/${reservedLots.items[0].id}/information`;
    await patchInfo(lotInfo, dates).expect(204);

    await post(sales, `/goods-issues/${gi}/approve`).expect(204);
    expect(await balance(hcm, router)).toEqual({ onHand: before.r.onHand - 2, reserved: before.r.reserved });
    expect(await balance(hcm, cable)).toEqual({ onHand: before.c.onHand - 3, reserved: before.c.reserved });
    expect(await serialStatus(details[0])).toBe('ISSUED');
    expect(await get(pm, `/inventories/serial-lookup?serialId=${serial.id}`)).toMatchObject({
      serialStatus: 'ISSUED', storageLocation: null, ...dates,
    });
    expect(await get(pm, info + '/history')).toHaveLength(1);
    expect(await get(pm, lotInfo)).toMatchObject(dates);
    await patchInfo(info, { storageLocationId: null }).expect(409);
    expect(await ds.query('SELECT storage_location_id FROM inventory_current_information WHERE serial_id = $1', [serial.id]))
      .toEqual([{ storage_location_id: locationId }]);
    expect(await current()).toEqual({ total: 0, items: [] });
    const issued = await history();
    expect(issued).toMatchObject({ total: 2, items: [
      expect.objectContaining({ movementType: 'OUT', serialStatus: 'ISSUED', quantity: '1', documentId: gi }),
      expect.objectContaining({ movementType: 'IN', serialStatus: 'ISSUED', quantity: '1' }),
    ] });
    expect(issued.items[0]).not.toHaveProperty('stockValue');
    expect(await get(pm, `/inventories/transactions?view=serials&warehouseId=${kth}&serialId=${serial.id}`))
      .toEqual({ canViewPrice: true, total: 0, items: [] });
    expect((await get(pm, `/goods-issue-requests/${gir.id}`)).executionStatus).toBe('IN_PROGRESS');
    const again = await post(sales, `/goods-issues/${gi}/approve`);
    expect([again.status, again.body.code]).toEqual([409, 'INVALID_STATUS']);
    expect((await balance(hcm, cable)).onHand).toBe(before.c.onHand - 3);
  });

  it('SN must match product + warehouse and not be reserved elsewhere (D06, D10)', async () => {
    const sc = await contract(5, 5);
    const [hcmSn] = await receive(hcm, 1, 0, sc);
    const boughtForHcm = received.at(-1)!.pr;
    const [kthSn] = await receive(kth, 1, 0, sc);
    const gir = await approvedGir(sc, 1, 0, hcm, boughtForHcm);
    const line = (ids: number[]) => ({ goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 1, goodsReceiptDetailIds: ids }] });
    expect((await post(pm, '/goods-issues', line([kthSn]))).body.code).toBe('SN_NOT_AVAILABLE'); // wrong warehouse
    const g1 = (await post(pm, '/goods-issues', line([hcmSn])).expect(201)).body.id;
    const g2 = (await post(pm, '/goods-issues', line([hcmSn])).expect(201)).body.id; // Draft selection does not reserve
    await post(pm, `/goods-issues/${g1}/submit`, { approverId: salesId }).expect(204);
    const res = await post(pm, `/goods-issues/${g2}/submit`, { approverId: salesId });
    expect(res.body.code).toBe('GIR_QUANTITY_EXCEEDED'); // GIR line already fully committed by g1
    expect(await status('goods_issues', g2)).toBe('DRAFT'); // rolled back
  });

  it('two GIs competing for the last stock of a lot: exactly one reserves (D08) and failures roll back every line', async () => {
    const wh = await isolatedWarehouse('D08');
    const sc = await contract(50, 50);
    const { prLine, lots: [lot] } = await boughtLots(wh, sc, 6, [6], [[0, 3]]); // 6 bought, 3 received so far
    const girs = [await prGir(sc, prLine, 3, wh), await prGir(sc, prLine, 3, wh)];
    const gis: number[] = [];
    for (const gir of girs) {
      await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
      await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
      gis.push((await lotGi(gir, (await girLine(gir)).id, [[lot, 3]]).expect(201)).body.id);
    }
    const before = await balance(wh, cable);
    const results = await Promise.all(gis.map((gi) => post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId })));
    expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('INSUFFICIENT_AVAILABLE_STOCK');
    expect((await balance(wh, cable)).reserved).toBe(before.reserved + 3); // never over-reserved
    expect(await lotsOf(wh)).toEqual([{ id: lot, onHand: 3, reserved: 3 }]);
  });

  it('reject releases the reservation; cancel is only for Draft/Rejected (D07)', async () => {
    const sc = await contract(5, 5);
    const [sn] = await receive(hcm, 1, 0, sc);
    const gir = await approvedGir(sc, 1, 0);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 1, goodsReceiptDetailIds: [sn] }] })).body.id;
    const before = await balance(hcm, router);
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    expect((await post(pm, `/goods-issues/${gi}/cancel`)).body.code).toBe('INVALID_STATUS');
    expect((await post(pm, `/goods-issues/${gi}/approve`)).body.code).toBe('NOT_ASSIGNED_APPROVER'); // E05
    await post(sales, `/goods-issues/${gi}/reject`, { reason: 'wrong unit' }).expect(204);
    expect(await balance(hcm, router)).toEqual(before);
    expect(await serialStatus(sn)).toBe('IN_STOCK');
    await post(pm, `/goods-issues/${gi}/cancel`).expect(204);
  });

  // ---------- Lots: FIFO allocation (ADR-0013, PR 4) ----------

  /** A warehouse of its own so lot order is fully controlled by the test. */
  async function isolatedWarehouse(code: string) {
    const [{ id }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id) SELECT $1, $1, id, (SELECT id FROM warehouse_groups WHERE is_project) FROM branches WHERE code = 'HCM' RETURNING id`, [code]);
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) SELECT u.id, $1 FROM users u WHERE u.username IN ($2, $3)`, [
      id, process.env.SEED_ADMIN_USERNAME, process.env.SEED_APPROVER_USERNAME,
    ]);
    const identity = app.get(IdentityService); // service-level users cache their warehouse list
    pmUser = (await identity.loadCurrentUser(pmUser.id))!;
    salesUser = (await identity.loadCurrentUser(salesUser.id))!;
    return id as number;
  }
  const lotsOf = async (warehouseId: number) =>
    (await ds.query(`SELECT id, on_hand_quantity, reserved_quantity FROM inventory_lots WHERE warehouse_id = $1 AND product_id = $2 ORDER BY approved_at, id`, [warehouseId, cable]))
      .map((l: { id: number; on_hand_quantity: string; reserved_quantity: string }) => ({ id: l.id, onHand: Number(l.on_hand_quantity), reserved: Number(l.reserved_quantity) }));
  const allocationsOf = async (giId: number) =>
    (await ds.query(`SELECT a.inventory_lot_id AS lot, a.quantity FROM goods_issue_line_allocations a JOIN goods_issue_lines l ON l.id = a.goods_issue_line_id
                      WHERE l.goods_issue_id = $1 ORDER BY a.inventory_lot_id`, [giId]))
      .map((a: { lot: number; quantity: string }) => [a.lot, Number(a.quantity)]);
  const cableGi = async (wh: number, qty: number, sc: Contract) => {
    const gir = await approvedGir(sc, 0, qty, wh);
    return (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.cableLine, quantity: qty }] }).expect(201)).body.id as number;
  };

  // ---------- OA6.3c: lot provenance and lot choice ----------

  /** One cable PR line of `qty` ordered on POs `split`, received by one GR per entry of `receipts` (PO index, qty) in `wh`. */
  async function boughtLots(wh: number, sc: Contract, qty: number, split: number[], receipts: [number, number][]) {
    const { prLine, pos } = await prOnPos(sc, qty, split);
    for (const [po, q] of receipts) await grFrom(pos[po].poId, pos[po].poLine, q, wh);
    const lots: { id: number }[] = await ds.query(
      `SELECT id FROM inventory_lots WHERE purchase_requisition_line_id = $1 AND warehouse_id = $2 ORDER BY approved_at, id`, [prLine, wh]);
    return { prLine, lots: lots.map((l) => l.id) };
  }
  const lotGi = (girId: number, girLineId: number, lots: [number, number][]) =>
    post(pm, '/goods-issues', { goodsIssueRequestId: girId, lines: [{ goodsIssueRequestLineId: girLineId, quantity: lots.reduce((s, [, q]) => s + q, 0),
      lots: lots.map(([inventoryLotId, quantity]) => ({ inventoryLotId, quantity })) }] });

  it('INV5.3 applies group workflow and serializes committed quantity across physical warehouses', async () => {
    const west = await isolatedWarehouse('W3-WEST');
    const east = await isolatedWarehouse('W3-EAST');
    const sc = await contract(10, 10);
    const { prLine, pos } = await prOnPos(sc, 10, [5, 5]);
    const [{ id: projectGroup }] = await ds.query('SELECT id FROM warehouse_groups WHERE is_project');
    const gir = (await post(pm, '/goods-issue-requests', {
      salesContractId: sc.id, draftApproverId: salesId, lines: [{ purchaseRequisitionLineId: prLine, quantity: 5 }],
    }).expect(201)).body.id;
    const path = `/goods-issue-requests/${gir}`;
    expect(await get(pm, path)).toMatchObject({ warehouseGroupId: projectGroup, draftApproverId: salesId, approvalRound: 0 });
    expect((await get(sales, '/gir-notifications')).some((entry: { girId: number }) => entry.girId === gir)).toBe(false);
    await post(pm, `${path}/submit`, { approverId: salesId }).expect(204);
    expect(await get(sales, '/gir-notifications')).toContainEqual(expect.objectContaining({ girId: gir, taskStep: 'APPROVAL' }));
    let detail = await get(pm, path);
    await post(pm, `${path}/reassign`, { assigneeId: managerId, reason: 'Shift change',
      version: detail.version, round: detail.approvalRound, step: 'APPROVAL' }).expect(204);
    await post(sales, `${path}/approve`).expect(403);
    await post(manager, `${path}/approve`).expect(204);
    detail = await get(pm, path);
    expect(detail).toMatchObject({ approvalStatus: 'APPROVED', approvalRound: 1 });
    expect(detail.lines[0].warehouseProgress).toEqual([]);

    const options = () => get(pm, `/sales-contracts/${sc.id}/gir-pr-lines`);
    await grFrom(pos[0].poId, pos[0].poLine, 5, west);
    expect((await options())[0]).toMatchObject({ approvedReceiptQuantity: 5, receiptWarehouseCodes: ['W3-WEST'] });
    const eastGr = await grFrom(pos[1].poId, pos[1].poLine, 5, east);
    expect((await options())[0]).toMatchObject({ approvedReceiptQuantity: 10, receiptWarehouseCodes: expect.arrayContaining(['W3-WEST', 'W3-EAST']) });
    expect((await recallGr(eastGr)).status).toBe(204);
    expect((await options())[0]).toMatchObject({ approvedReceiptQuantity: 5, receiptWarehouseCodes: ['W3-WEST'] });
    await approveGrAs(app, ds, eastGr, pmUser, salesUser);
    const line = await girLine(gir);
    expect(line.warehouseProgress).toEqual([
      { warehouseId: east, warehouseCode: 'W3-EAST', receivedQuantity: 5, issuedQuantity: 0, committedQuantity: 0 },
      { warehouseId: west, warehouseCode: 'W3-WEST', receivedQuantity: 5, issuedQuantity: 0, committedQuantity: 0 },
    ]);
    expect(await get(pm, path)).toMatchObject({ approvalStatus: 'APPROVED', approvalRound: 1, version: detail.version });
    const requests = await Promise.all([west, east].map(async warehouseId => (await post(pm, '/goods-issues', {
      goodsIssueRequestId: gir, warehouseId, lines: [{ goodsIssueRequestLineId: line.id, quantity: 5 }],
    }).expect(201)).body.id));
    const outcomes = await Promise.all(requests.map(id => post(pm, `/goods-issues/${id}/submit`, { approverId: salesId })));
    expect(outcomes.map(result => result.status).sort()).toEqual([204, 422]);
    expect(outcomes.find(result => result.status === 422)?.body.code).toBe('GIR_QUANTITY_EXCEEDED');
    expect((await girLine(gir)).committedQuantity).toBe('5');
    await post(pm, `${path}/recall`, { reason: 'Pending issue' }).expect(409);
  });

  it('INV5.3 PM without any warehouse can save an approver, dossier and note, then submit before receipts', async () => {
    const sc = await contract(5, 5);
    const { cableLine } = await poDonePr(sc, 0, 2);
    const [{ id: owner }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name)
      VALUES ('W3-PM', 'w3-pm', $1, 'Project PM') RETURNING id`, [await hashPassword('inv53-pm-test')]);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'PM'`, [owner]);
    await ds.query('UPDATE sales_contracts SET responsible_pm_user_id = $2 WHERE id = $1', [sc.id, owner]);
    const token = await login(app, 'w3-pm', 'inv53-pm-test');
    expect((await get(token, '/auth/me')).warehouseIds).toEqual([]);
    expect(await get(token, `/sales-contracts/${sc.id}/gir-pr-lines`)).toContainEqual(expect.objectContaining({ id: cableLine, remainingQuantity: 2 }));

    const request = { salesContractId: sc.id, draftApproverId: salesId, lines: [{ purchaseRequisitionLineId: cableLine, quantity: 2 }] };
    const { revision } = await get(token, '/goods-issue-requests/catalog/dossier');
    const sessionKey = randomUUID();
    const file = await http().post(`/goods-issue-requests/dossier-staging/${sessionKey}/0`).set(as(token))
      .attach('file', Buffer.from('%PDF-1.4\n%%EOF\n'), { filename: 'request.pdf', contentType: 'application/pdf' }).expect(201);
    const { id } = (await post(token, '/goods-issue-requests', { ...request,
      dossier: { revision, sessionKey, rows: [], added: [file.body.id] },
    }).expect(201)).body;
    const path = `/goods-issue-requests/${id}`;
    expect(await get(token, path)).toMatchObject({ approvalStatus: 'DRAFT', draftApproverId: salesId, approvalRound: 0 });
    const spare = await isolatedWarehouse('W3-EMPTY');
    await patch(pm, `/warehouses/${spare}/status`, { isActive: false }).expect(204);
    const group = await get(pm, '/warehouse-groups/project');
    expect(group.locked).toBe(true);
    expect((await patch(pm, `/warehouse-groups/${group.id}`, { code: 'W3-RENAME', name: group.name }).expect(422)).body.code)
      .toBe('WAREHOUSE_GROUP_CODE_LOCKED');
    expect(await get(token, `${path}/dossier`)).toMatchObject({ canManage: true, supplements: [{ id: file.body.id, name: 'request.pdf' }] });
    await http().get(`${path}/dossier/files/${file.body.id}`).set(as(token)).expect(200);
    await post(token, `${path}/notes`, { body: 'Deliver in one lot when received.' }).expect(204);
    expect(await get(token, `${path}/notes`)).toMatchObject({ items: [{ body: 'Deliver in one lot when received.' }] });

    const roles: { role_id: number }[] = await ds.query(`WITH removed AS (DELETE FROM user_roles WHERE user_id = $1 RETURNING role_id)
      SELECT role_id FROM removed`, [owner]);
    try {
      await http().get(path).set(as(token)).expect(403);
    } finally {
      await ds.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM unnest($2::int[]) id', [owner, roles.map(role => role.role_id)]);
    }

    const [{ id: project }] = await ds.query('SELECT id FROM warehouse_groups WHERE is_project');
    const [{ id: elsewhere }] = await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('W3-POOL', 'Separate pool') RETURNING id`);
    const moved: { id: number }[] = await ds.query(`WITH moved AS (
      UPDATE workflow_candidate_members member SET warehouse_group_id = $2
      FROM workflow_candidate_groups g WHERE g.id = member.group_id AND g.code = 'GIR_APPROVE' AND member.warehouse_group_id = $1
      RETURNING member.id
    ) SELECT * FROM moved`, [project, elsewhere]);
    try {
      expect(await get(token, `${path}/approvers`)).toMatchObject({ approvers: [], approverTotal: 0 });
      expect((await post(token, `${path}/submit`, { approverId: salesId }).expect(422)).body.code).toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE');
    } finally {
      await ds.query('UPDATE workflow_candidate_members SET warehouse_group_id = $1 WHERE id = ANY($2::int[])', [project, moved.map(row => row.id)]);
    }

    await post(token, `${path}/submit`, { approverId: salesId }).expect(204);
    const approverRoles: { role_id: number }[] = await ds.query(`WITH removed AS (DELETE FROM user_roles WHERE user_id = $1 RETURNING role_id)
      SELECT role_id FROM removed`, [salesId]);
    try {
      await http().get(path).set(as(sales)).expect(403);
    } finally {
      await ds.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM unnest($2::int[]) id',
        [salesId, approverRoles.map(role => role.role_id)]);
    }
    await post(sales, `${path}/approve`).expect(204);
    expect(await get(token, path)).toMatchObject({ approvalStatus: 'APPROVED', lines: [{ firstGoodsReceipt: null, receivedQuantity: 0 }] });
    expect(await get(token, `${path}/history`)).toMatchObject({ items: expect.arrayContaining([
      expect.objectContaining({ action: 'DOSSIER_UPDATE' }), expect.objectContaining({ action: 'APPROVE', round: 1 }),
    ]) });
  });

  it('OA6.3c: a GR stamps each lot with the PR line it was bought for (GR → GRR → PO → PR), keeping the source HĐ and responsible Sales', async () => {
    const wh = await isolatedWarehouse('LOT0');
    const sc = await contract(50, 50);
    const { prLine, lots } = await boughtLots(wh, sc, 8, [3, 5], [[0, 3], [1, 5]]); // one PR line, two POs, two GRs
    expect(lots).toHaveLength(2);
    const rows = await ds.query(`SELECT purchase_requisition_line_id AS pr, source_sales_contract_id AS sc, owner_user_id AS owner, received_quantity AS q
      FROM inventory_lots WHERE id = ANY($1) ORDER BY id`, [lots]);
    expect(rows).toEqual([{ pr: prLine, sc: sc.id, owner: salesId, q: '3' }, { pr: prLine, sc: sc.id, owner: salesId, q: '5' }]);
    const via = await ds.query(`SELECT DISTINCT pol.purchase_requisition_line_id AS pr FROM inventory_lots l JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id
      JOIN goods_receipt_request_lines rl ON rl.id = grl.goods_receipt_request_line_id JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id WHERE l.id = ANY($1)`, [lots]);
    expect(via).toEqual([{ pr: prLine }]);
  });

  it('OA6.3c: submit reserves exactly the chosen lots (one line over several lots), approve consumes them; partial and repeated issues', async () => {
    const wh = await isolatedWarehouse('LOT1');
    const sc = await contract(50, 50);
    const { prLine, lots: [lot1, lot2] } = await boughtLots(wh, sc, 8, [3, 5], [[0, 3], [1, 5]]);
    const gir = await prGir(sc, prLine, 8, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const { id: line } = await girLine(gir);
    const source = await get(pm, `/goods-issues/sources?requestId=${gir}`);
    expect(source).toEqual([expect.objectContaining({
      requestId: gir, warehouseId: wh, lineId: line,
      availableQuantity: '8', remainingQuantity: '8', defaultQuantity: '8',
    })]);
    expect((await get(pm, `/goods-issue-request-lines/${line}/available-lots?warehouseId=${issueWarehouse.get(gir) ?? hcm}`)).map((l: { inventoryLotId: number; availableQuantity: string }) =>
      [l.inventoryLotId, Number(l.availableQuantity)])).toEqual([[lot1, 3], [lot2, 5]]);

    // The newer lot first, on purpose: no FIFO.
    const gi = (await lotGi(gir, line, [[lot2, 4], [lot1, 1]]).expect(201)).body.id;
    const reader = await login(app, 'warehouse', 'role-users-test');
    const issuePath = `/goods-issues/${gi}`;
    const issueReference = await get(pm, issuePath);
    await http().get(issuePath).set(as(reader)).expect(403);
    await http().get(issuePath + '/notes').set(as(reader)).expect(403);
    await http().post(issuePath + '/notes').set(as(reader)).send({ body: 'Outside scope' }).expect(403);
    await http().post(issuePath + '/notes').set(as(pm)).send({ body: 'Xác nhận lô đóng gói.' }).expect(204);
    expect(await get(pm, issuePath + '/notes')).toMatchObject({ items: [{ body: 'Xác nhận lô đóng gói.' }] });
    const girResponse = await http().get(`/goods-issue-requests/${gir}`).set(as(reader)).expect(200);
    expect(girResponse.body.goodsIssues).toEqual([{ id: gi, documentNumber: issueReference.documentNumber, approvalStatus: 'DRAFT' }]);
    const [{ id: outside }] = await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('W3-OUT', 'Outside project') RETURNING id`);
    const [{ id: outsideWarehouse }] = await ds.query(`INSERT INTO warehouses (code, name, warehouse_group_id)
      VALUES ('W3-OUT', 'Outside project', $1) RETURNING id`, [outside]);
    const [{ id: outsideReader }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name)
      VALUES ('W3-OUT', 'w3-outside', $1, 'Outside warehouse reader') RETURNING id`, [await hashPassword('inv53-reader-test')]);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'WAREHOUSE_STAFF'`, [outsideReader]);
    await ds.query('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [outsideReader, outsideWarehouse]);
    const denied = await login(app, 'w3-outside', 'inv53-reader-test');
    await http().get(`/goods-issue-requests/${gir}`).set(as(denied)).expect(403);
    expect(await get(denied, '/goods-issue-requests')).toEqual({ items: [], total: 0 });
    expect((await get(pm, `/goods-issues/${gi}`)).lines[0].lots.map((l: { inventoryLotId: number; quantity: string }) => [l.inventoryLotId, Number(l.quantity)]))
      .toEqual([[lot1, 1], [lot2, 4]]);
    expect(await allocationsOf(gi)).toEqual([]); // a DRAFT reserves nothing
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    expect(await allocationsOf(gi)).toEqual([[lot1, 1], [lot2, 4]]);
    await ds.query(`UPDATE inventory_lots SET approved_at = approved_at - interval '1 day' WHERE id = $1`, [lot2]);
    await post(sales, `/goods-issues/${gi}/approve`).expect(204);
    expect(await lotsOf(wh)).toEqual(expect.arrayContaining([{ id: lot1, onHand: 2, reserved: 0 }, { id: lot2, onHand: 1, reserved: 0 }]));

    // Second partial issue from what is left; the rest stays in stock.
    const gi2 = (await lotGi(gir, line, [[lot1, 2]]).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi2}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issues/${gi2}/approve`).expect(204);
    expect(await lotsOf(wh)).toEqual(expect.arrayContaining([{ id: lot1, onHand: 0, reserved: 0 }, { id: lot2, onHand: 1, reserved: 0 }]));
    const depleted = `/inventories/lots/${lot1}/information`;
    expect(await get(pm, depleted)).toMatchObject({ canUpdate: false });
    await patch(pm, depleted, { storageLocationId: null }).expect(409);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('OA6.3c: the chosen lot must be of this PR line, product and warehouse; selections must add up; a short lot is never topped up', async () => {
    const wh = await isolatedWarehouse('LOT2');
    const other = await isolatedWarehouse('LOT2B');
    const sc = await contract(50, 50);
    const { prLine, lots: [mine] } = await boughtLots(wh, sc, 4, [4], [[0, 2]]);
    const twin = await boughtLots(wh, sc, 5, [5], [[0, 5]]); // same HĐ line and product, another PR line
    const elsewhere = await boughtLots(other, sc, 3, [3], [[0, 3]]);
    const [routerSn] = await receive(wh, 1, 0, sc);
    const [{ lot: routerLot }] = await ds.query(`SELECT l.id AS lot FROM goods_receipt_details d JOIN inventory_lots l ON l.goods_receipt_line_id = d.goods_receipt_line_id WHERE d.id = $1`, [routerSn]);
    const gir = await prGir(sc, prLine, 4, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const { id: line } = await girLine(gir);
    for (const lot of [twin.lots[0], elsewhere.lots[0], routerLot]) {
      expect((await lotGi(gir, line, [[lot, 1]])).body.code).toBe('STOCK_OUT_OF_SCOPE');
    }
    const bad = (lots: object[], quantity = 2) => post(pm, '/goods-issues', { goodsIssueRequestId: gir, lines: [{ goodsIssueRequestLineId: line, quantity, lots }] });
    for (const lots of [[], [{ inventoryLotId: mine, quantity: 1 }]]) {
      const draft = (await bad(lots).expect(201)).body.id;
      const submit = await post(pm, `/goods-issues/${draft}/submit`, { approverId: salesId });
      expect(submit.body.code).toBe('GI_LOT_SELECTION_MISMATCH');
      expect(await status('goods_issues', draft)).toBe('DRAFT');
      expect(await allocationsOf(draft)).toEqual([]);
    }
    expect((await bad([{ inventoryLotId: mine, quantity: 1 }, { inventoryLotId: mine, quantity: 1 }])).body.code).toBe('GI_LOT_SELECTION_MISMATCH');
    expect((await post(pm, '/goods-issues', { goodsIssueRequestId: gir, lines: [{ goodsIssueRequestLineId: line, quantity: 1, goodsReceiptDetailIds: [routerSn],
      lots: [{ inventoryLotId: mine, quantity: 1 }] }] })).body.code).toBe('SERIAL_NOT_TRACKED');
    expect((await get(pm, `/goods-issue-request-lines/${line}/available-lots?warehouseId=${issueWarehouse.get(gir) ?? hcm}`)).map((l: { inventoryLotId: number }) => l.inventoryLotId)).toEqual([mine]);

    // Another issue commits stock after the draft is saved. The twin lot (5 free) is never used.
    expect((await lotGi(gir, line, [[mine, 3]]).expect(409)).body.code).toBe('INSUFFICIENT_AVAILABLE_STOCK');
    const short = (await lotGi(gir, line, [[mine, 2]]).expect(201)).body.id;
    const hold = (await lotGi(gir, line, [[mine, 1]]).expect(201)).body.id;
    await post(pm, `/goods-issues/${hold}/submit`, { approverId: salesId }).expect(204);
    const res = await post(pm, `/goods-issues/${short}/submit`, { approverId: salesId });
    expect([res.status, res.body.code]).toEqual([409, 'INSUFFICIENT_AVAILABLE_STOCK']);
    expect(await status('goods_issues', short)).toBe('DRAFT');
    expect(await allocationsOf(short)).toEqual([]);
    await post(pm, `/goods-issues/${hold}/recall`, { reason: 'Release the test reservation' }).expect(204);
    // A lot changed under a DRAFT (e.g. edited data) is re-checked at submit, under the lock.
    const later = (await lotGi(gir, line, [[mine, 1]]).expect(201)).body.id;
    await ds.query(`UPDATE goods_issue_line_lots SET inventory_lot_id = $2 WHERE goods_issue_line_id IN (SELECT id FROM goods_issue_lines WHERE goods_issue_id = $1)`, [later, twin.lots[0]]);
    expect((await post(pm, `/goods-issues/${later}/submit`, { approverId: salesId })).body.code).toBe('STOCK_OUT_OF_SCOPE');
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('OA6.3c: serials are offered and accepted only from lots of the GIR line PR line; they reserve their own lot', async () => {
    const wh = await isolatedWarehouse('LOT3');
    const sc = await contract(5, 5);
    const [older] = await receive(wh, 1, 0, sc);
    const bought = received.at(-1)!.pr;
    const [foreign] = await receive(wh, 1, 0, sc); // same HĐ line and product, another PR
    const gir = await approvedGir(sc, 1, 0, wh, bought);
    const offered = (await get(pm, `/goods-issue-request-lines/${gir.routerLine}/available-serials?warehouseId=${wh}`)).map((s: { goodsReceiptDetailId: number }) => s.goodsReceiptDetailId);
    expect(offered).toEqual([older]);
    const serialGi = (ids: number[]) => post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 1, goodsReceiptDetailIds: ids }] });
    expect((await serialGi([foreign])).body.code).toBe('STOCK_OUT_OF_SCOPE');
    const gi = (await serialGi([older]).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    const [{ lot }] = await ds.query(`SELECT l.id AS lot FROM goods_receipt_details d JOIN inventory_lots l ON l.goods_receipt_line_id = d.goods_receipt_line_id WHERE d.id = $1`, [older]);
    expect(await allocationsOf(gi)).toEqual([[lot, 1]]);
    expect(await serialStatus(foreign)).toBe('IN_STOCK');
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('INV5.5 INV-FIN-04, J-AU-05: GI value follows its lots per state; GI.VIEW_PRICE and INVENTORY.VIEW_PRICE are independent', async () => {
    const wh = await isolatedWarehouse('VAL1');
    const sc = await contract(50, 50);
    const { prLine, lots: [lot1, lot2] } = await boughtLots(wh, sc, 5, [2, 3], [[0, 2], [1, 3]]);
    const source = (lot: number) => ds.query(`SELECT pol.id AS pol, po.id AS po, rl.id AS rl, grr.id AS grr FROM inventory_lots l
      JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id JOIN goods_receipt_request_lines rl ON rl.id = grl.goods_receipt_request_line_id
      JOIN goods_receipt_requests grr ON grr.id = rl.goods_receipt_request_id JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
      JOIN purchase_orders po ON po.id = grr.purchase_order_id WHERE l.id = $1`, [lot]).then(r => r[0]);
    // Lot 1: domestic 100 000.5 VND. Lot 2: IMPORT 7.5 USD at 25 000.1 with 1 000 VND duty on 3 units (I-IVF-01, never rounded early).
    const [s1, s2] = [await source(lot1), await source(lot2)];
    await ds.query('UPDATE purchase_order_lines SET unit_price = 100000.5 WHERE id = $1', [s1.pol]);
    await ds.query('UPDATE goods_receipt_requests SET exchange_rate = 1 WHERE id = $1', [s1.grr]);
    await ds.query(`UPDATE purchase_orders SET purchase_type = 'IMPORT', currency_code = 'USD' WHERE id = $1`, [s2.po]);
    await ds.query('UPDATE purchase_order_lines SET unit_price = 7.5 WHERE id = $1', [s2.pol]);
    await ds.query('UPDATE goods_receipt_requests SET exchange_rate = 25000.1 WHERE id = $1', [s2.grr]);
    await ds.query('UPDATE goods_receipt_request_lines SET import_duty_amount = 1000 WHERE id = $1', [s2.rl]);
    // Exact (unrounded) stock value of the warehouse, and of the allocations of a GI, at the lot cost of INV-FIN-01.
    const stockValue = async () => (await ds.query(`SELECT sum(l.on_hand_quantity * c.unit_cost)::text AS v FROM inventory_lots l
      JOIN LATERAL (${InboundFacade.inventoryLotCostSql('l.goods_receipt_line_id')}) c ON true WHERE l.warehouse_id = $1`, [wh]))[0].v as string;
    const issuedValue = async (gi: number) => (await ds.query(`SELECT sum(a.quantity * c.unit_cost)::text AS v FROM goods_issue_line_allocations a
      JOIN goods_issue_lines gl ON gl.id = a.goods_issue_line_id JOIN inventory_lots l ON l.id = a.inventory_lot_id
      JOIN LATERAL (${InboundFacade.inventoryLotCostSql('l.goods_receipt_line_id')}) c ON true WHERE gl.goods_issue_id = $1`, [gi]))[0].v as string;

    // Readers of the warehouse: no price key, GI.VIEW_PRICE only, INVENTORY.VIEW_PRICE only (custom roles, as Admin would grant).
    const reader = async (name: string, extra?: string) => {
      const [{ id }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ($1, $1, $2, $1) RETURNING id`,
        [name, await hashPassword('inv55-reader-test')]);
      await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'WAREHOUSE_STAFF'`, [id]);
      await ds.query('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [id, wh]);
      if (extra) {
        const [{ id: role }] = await ds.query(`INSERT INTO roles (code, name) VALUES ($1, $1) RETURNING id`, [name.toUpperCase()]);
        await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = $2`, [role, extra]);
        await ds.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [id, role]);
      }
      return login(app, name, 'inv55-reader-test');
    };
    const [plain, giPrice, invPrice] = [await reader('inv55-plain'), await reader('inv55-gi', 'GI.VIEW_PRICE'), await reader('inv55-inv', 'INVENTORY.VIEW_PRICE')];
    const priceKeys = ['issueValue', 'issueValueKind', 'issueValueComplete'];

    const gir = await prGir(sc, prLine, 5, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const { id: line } = await girLine(gir);
    for (const t of [plain, giPrice, invPrice]) expect(Object.keys(await get(t, `/goods-issue-requests/${gir}`)).filter(k => /value|price/i.test(k))).toEqual([]);
    // F01/F02: lot unit costs (exact, INV-FIN-01) come with the lot choices only for GI.VIEW_PRICE; INVENTORY.VIEW_PRICE does not open them.
    const lotsPath = `/goods-issue-request-lines/${line}/available-lots?warehouseId=${wh}`;
    const costs = (await get(giPrice, lotsPath)).map((l: { inventoryLotId: number; unitCost: string }) => [l.inventoryLotId, l.unitCost]);
    expect(costs[0]).toEqual([lot1, '100000.5']);
    expect(costs[1][1]).toMatch(/^187834\.08333333333333/);
    for (const t of [plain, invPrice]) expect(JSON.stringify(await get(t, lotsPath))).not.toContain('unitCost');

    // Draft, lots short of the quantity: no value for the line or the document, never a partial total (BA A).
    const gi = (await lotGi(gir, line, [[lot1, 1], [lot2, 2]]).expect(201)).body.id;
    const path = `/goods-issues/${gi}`;
    let doc = await get(pm, path);
    await patch(pm, path, { version: doc.version, lines: [{ goodsIssueRequestLineId: line, quantity: 3, lots: [{ inventoryLotId: lot1, quantity: 1 }] }] }).expect(204);
    expect(await get(giPrice, path)).toMatchObject({ canViewPrice: true, issueValue: null, issueValueComplete: false, issueValueKind: 'ESTIMATED', lines: [{ issueValue: null }] });

    // Draft covered: 100000.5 + 2 × (187500.75 + 1000/3) = 475668.666… → 475669, estimated.
    doc = await get(pm, path);
    await patch(pm, path, { version: doc.version, lines: [{ goodsIssueRequestLineId: line, quantity: 3,
      lots: [{ inventoryLotId: lot1, quantity: 1 }, { inventoryLotId: lot2, quantity: 2 }] }] }).expect(204);
    expect(await get(giPrice, path)).toMatchObject({ issueValue: '475669', issueValueComplete: true, issueValueKind: 'ESTIMATED', lines: [{ issueValue: '475669' }] });
    expect((await get(giPrice, path)).lines[0].lots.map((l: { unitCost: string }) => l.unitCost)).toEqual([costs[0][1], costs[1][1]]);
    for (const t of [plain, invPrice]) expect(JSON.stringify(await get(t, path))).not.toContain('unitCost');
    // J-AU-05: no GI.VIEW_PRICE → no value key at all, INVENTORY.VIEW_PRICE does not open it.
    for (const t of [plain, invPrice]) {
      const body = await get(t, path);
      expect(body.canViewPrice).toBe(false);
      expect(priceKeys.filter(k => k in body)).toEqual([]);
      expect(body.lines.every((l: object) => !('issueValue' in l))).toBe(true);
    }

    // Waiting: the reserved allocations, still estimated.
    const before = await stockValue();
    await post(pm, `${path}/submit`, { approverId: salesId }).expect(204);
    expect(await get(giPrice, path)).toMatchObject({ issueValue: '475669', issueValueKind: 'ESTIMATED' });
    // Approved: actual value; stock value before − issued value = after, unrounded.
    await post(sales, `${path}/approve`).expect(204);
    expect(await get(giPrice, path)).toMatchObject({ issueValue: '475669', issueValueKind: 'ACTUAL', issueValueComplete: true });
    const [{ ok }] = await ds.query('SELECT $1::numeric - $2::numeric = $3::numeric AS ok', [before, await issuedValue(gi), await stockValue()]);
    expect(ok).toBe(true);

    // History (BA B): OUT value with INVENTORY.VIEW_PRICE only, per lot too; GI.VIEW_PRICE does not open it.
    const history = (t: string, extra = '') => get(t, `/inventories/transactions?warehouseId=${wh}${extra}`);
    const out = (body: { items: { movementType: string; documentId: number }[] }) => body.items.find(x => x.movementType === 'OUT' && x.documentId === gi);
    expect(out(await history(invPrice))).toMatchObject({ transactionValue: '475669' });
    expect(out(await history(invPrice, `&lotId=${lot2}`))).toMatchObject({ transactionValue: '375668' });
    expect((await history(invPrice)).items.filter((x: { movementType: string }) => x.movementType === 'IN')
      .map((x: { transactionValue: string }) => x.transactionValue).sort()).toEqual(['200001', '563502']);
    for (const t of [plain, giPrice]) expect((await history(t)).items.some((x: object) => 'transactionValue' in x)).toBe(false);

    // Canceled: no value (BA A).
    const gi2 = (await lotGi(gir, line, [[lot1, 1]]).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi2}/cancel`).expect(204);
    const canceled = await get(giPrice, `/goods-issues/${gi2}`);
    expect(priceKeys.filter(k => k in canceled)).toEqual([]);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('INV5.5: an SN line is valued by the lot of each chosen serial, once, in draft and after issue', async () => {
    const wh = await isolatedWarehouse('VAL2');
    const sc = await contract(5, 5);
    const [d1, d2] = await receive(wh, 2, 0, sc);
    const gir = await approvedGir(sc, 2, 0, wh, received.at(-1)!.pr);
    const [{ cost }] = await ds.query(`SELECT trim_scale(c.unit_cost)::text AS cost FROM goods_receipt_details d JOIN inventory_lots l ON l.goods_receipt_line_id = d.goods_receipt_line_id
      JOIN LATERAL (${InboundFacade.inventoryLotCostSql('l.goods_receipt_line_id')}) c ON true WHERE d.id = $1`, [d1]);
    const [{ two }] = await ds.query('SELECT round(2 * $1::numeric)::text AS two', [cost]);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 2, goodsReceiptDetailIds: [d1] }] }).expect(201)).body.id;
    const path = `/goods-issues/${gi}`;
    expect(await get(pm, path)).toMatchObject({ issueValue: null, issueValueComplete: false });
    const { version } = await get(pm, path);
    await patch(pm, path, { version, lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 2, goodsReceiptDetailIds: [d1, d2] }] }).expect(204);
    expect(await get(pm, path)).toMatchObject({ issueValue: two, issueValueComplete: true, lines: [{ issueValue: two }] });
    expect((await get(pm, path)).lines[0].serials.map((s: { unitCost: string }) => s.unitCost)).toEqual([cost, cost]);
    expect((await get(pm, `/goods-issue-request-lines/${gir.routerLine}/available-serials?warehouseId=${wh}`)).every((s: { unitCost?: string }) => s.unitCost === cost)).toBe(true);
    await post(pm, `${path}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `${path}/approve`).expect(204);
    expect(await get(pm, path)).toMatchObject({ issueValue: two, issueValueKind: 'ACTUAL' });
    const [serial] = await ds.query('SELECT id FROM inventory_serials WHERE goods_receipt_detail_id = $1', [d1]);
    const [{ one }] = await ds.query('SELECT round($1::numeric)::text AS one', [cost]);
    const movements = await get(pm, `/inventories/transactions?view=serials&serialId=${serial.id}`);
    expect(movements.items.map((x: { movementType: string; transactionValue: string }) => [x.movementType, x.transactionValue])).toEqual([['OUT', one], ['IN', one]]);
  });

  it('INV5.5 F03: a draft SN issued elsewhere is flagged, leaves the line unvalued and blocks Save on its line', async () => {
    const wh = await isolatedWarehouse('VAL3');
    const sc = await contract(5, 5);
    const [d1, d2] = await receive(wh, 2, 0, sc);
    const gir = await approvedGir(sc, 2, 0, wh, received.at(-1)!.pr);
    const lines = [{ goodsIssueRequestLineId: gir.routerLine, quantity: 2, goodsReceiptDetailIds: [d1, d2] }];
    const path = `/goods-issues/${(await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines }).expect(201)).body.id}`;
    expect((await get(pm, path)).lines[0].serials.map((x: { unavailable: boolean }) => x.unavailable)).toEqual([false, false]);
    // Stands in for another GI issuing the SN: a draft does not reserve its serials.
    await ds.query(`UPDATE inventory_serials SET status = 'ISSUED' WHERE goods_receipt_detail_id = $1`, [d1]);
    const detail = await get(pm, path);
    expect(detail.lines[0].serials.map((x: { unavailable: boolean }) => x.unavailable)).toEqual([true, false]);
    expect(detail).toMatchObject({ issueValue: null, issueValueComplete: false, lines: [{ issueValue: null }] });
    const res = await patch(pm, path, { version: detail.version, lines }).expect(409);
    expect(res.body).toMatchObject({ code: 'SN_NOT_AVAILABLE', fieldIssue: { index: 0, field: 'allocation' } });
    await ds.query(`UPDATE inventory_serials SET status = 'IN_STOCK' WHERE goods_receipt_detail_id = $1`, [d1]);
  });

  it('INV5.6 F07: a draft lot taken by another GI is flagged, leaves the line unvalued and Submit names its line', async () => {
    const wh = await isolatedWarehouse('LOTF7');
    const sc = await contract(50, 50);
    const { prLine, lots: [lot] } = await boughtLots(wh, sc, 6, [6], [[0, 6]]);
    const gir = await prGir(sc, prLine, 6, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const { id: line } = await girLine(gir);
    await ds.query(`UPDATE goods_issue_request_lines SET quantity = 12 WHERE id = $1`, [line]); // GIR remaining is not the subject here
    const draft = `/goods-issues/${(await lotGi(gir, line, [[lot, 3]]).expect(201)).body.id}`;
    expect((await get(pm, draft)).lines[0].lots).toMatchObject([{ availableQuantity: '6', unavailable: false }]);
    const other = (await lotGi(gir, line, [[lot, 5]]).expect(201)).body.id;
    await post(pm, `/goods-issues/${other}/submit`, { approverId: salesId }).expect(204);
    const detail = await get(pm, draft);
    expect(detail).toMatchObject({ issueValue: null, issueValueComplete: false,
      lines: [{ issueValue: null, lots: [{ quantity: 3, availableQuantity: '1', unavailable: true }] }] });
    const res = await post(pm, `${draft}/submit`, { approverId: salesId }).expect(409);
    expect(res.body).toMatchObject({ code: 'INSUFFICIENT_AVAILABLE_STOCK', fieldIssue: { index: 0, field: 'allocation' } });
    expect(await lotsOf(wh)).toEqual([{ id: lot, onHand: 6, reserved: 5 }]); // nothing of the failed submit stays
    expect((await get(pm, `/goods-issues/${other}`)).lines[0].lots[0]).not.toHaveProperty('unavailable'); // only drafts are flagged
    // INV5.6 D1: Save refuses a lot pick above its free quantity, keeps the stored draft and reserves nothing; a short but valid pick saves.
    const saved = await get(pm, draft);
    const save = (quantity: number, lot: number) => http().patch(draft).set(as(pm)).send({ version: saved.version,
      lines: [{ goodsIssueRequestLineId: line, quantity, lots: [{ inventoryLotId: lot, quantity }] }] });
    expect((await save(3, lot).expect(409)).body).toMatchObject({ code: 'INSUFFICIENT_AVAILABLE_STOCK', fieldIssue: { index: 0, field: 'allocation' } });
    expect((await get(pm, draft)).version).toBe(saved.version);
    const created = await post(pm, '/goods-issues', { goodsIssueRequestId: gir, lines: [{ goodsIssueRequestLineId: line, quantity: 2, lots: [{ inventoryLotId: lot, quantity: 2 }] }] });
    expect([created.status, created.body.code, created.body.fieldIssue]).toEqual([409, 'INSUFFICIENT_AVAILABLE_STOCK', { index: 0, field: 'allocation' }]);
    await http().patch(draft).set(as(pm)).send({ version: saved.version, lines: [{ goodsIssueRequestLineId: line, quantity: 3, lots: [{ inventoryLotId: lot, quantity: 1 }] }] }).expect(204);
    expect(await lotsOf(wh)).toEqual([{ id: lot, onHand: 6, reserved: 5 }]); // a saved draft holds nothing
    expect((await post(pm, `${draft}/submit`, { approverId: salesId })).body.code).toBe('GI_LOT_SELECTION_MISMATCH'); // short pick: Submit still checks
  });

  it('OA6.3c: reject/recall release exactly the reserved lots and keep the choice; concurrent GIs on one lot never over-reserve it', async () => {
    const wh = await isolatedWarehouse('LOT4');
    const sc = await contract(50, 50);
    const { prLine, lots: [lot] } = await boughtLots(wh, sc, 6, [6], [[0, 6]]);
    const gir = await prGir(sc, prLine, 6, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const { id: line } = await girLine(gir);
    const gi = (await lotGi(gir, line, [[lot, 2]]).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issues/${gi}/reject`, { reason: 'x' }).expect(204);
    expect(await allocationsOf(gi)).toEqual([]);
    expect(await lotsOf(wh)).toEqual([{ id: lot, onHand: 6, reserved: 0 }]);
    expect((await get(pm, `/goods-issues/${gi}`)).lines[0].lots).toHaveLength(1); // the choice stays for a resubmit
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    await post(pm, `/goods-issues/${gi}/recall`, { reason: 'y' }).expect(204);
    expect(await lotsOf(wh)).toEqual([{ id: lot, onHand: 6, reserved: 0 }]);

    const gis = [];
    for (let i = 0; i < 3; i++) gis.push((await lotGi(gir, line, [[lot, 2]]).expect(201)).body.id);
    await ds.query(`UPDATE goods_issue_request_lines SET quantity = 12 WHERE id = $1`, [line]); // room for 4 GIs of 2 (GIR remaining is not the subject here)
    gis.push((await lotGi(gir, line, [[lot, 2]]).expect(201)).body.id);
    await post(pm, `/goods-issues/${gi}/cancel`).expect(204);
    const res = await Promise.all(gis.map((g) => post(pm, `/goods-issues/${g}/submit`, { approverId: salesId })));
    expect(res.map((r) => r.status).sort()).toEqual([204, 204, 204, 409]); // 6 free, 4 × 2 chosen
    expect(res.find((r) => r.status === 409)!.body.code).toBe('INSUFFICIENT_AVAILABLE_STOCK');
    expect(await lotsOf(wh)).toEqual([{ id: lot, onHand: 6, reserved: 6 }]);
    const ok = gis.filter((_g, i) => res[i].status === 204);
    await Promise.all([post(sales, `/goods-issues/${ok[0]}/approve`), post(sales, `/goods-issues/${ok[1]}/reject`, { reason: 'x' }), post(sales, `/goods-issues/${ok[2]}/approve`)]);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('GI of an HĐ never issues stock bought for another HĐ, even when the warehouse has it (C69)', async () => {
    const wh = await isolatedWarehouse('SRC1');
    const a = await contract(50, 50);
    const b = await contract(50, 50);
    const [snA] = await receive(wh, 1, 5, a); // all stock in the warehouse belongs to HĐ-A
    const fromA = received.at(-1)!.pr;
    const girB = await approvedGir(b, 1, 2, wh);
    expect(await get(pm, `/goods-issues/sources?requestId=${girB.id}`)).toEqual([]);
    expect((await get(pm, `/goods-issue-request-lines/${girB.cableLine}/available-lots?warehouseId=${issueWarehouse.get(girB.id) ?? hcm}`))).toEqual([]);
    expect((await post(pm, '/goods-issues', { goodsIssueRequestId: girB.id, lines: [{ goodsIssueRequestLineId: girB.cableLine, quantity: 2 }] })).body.code)
      .toBe('INSUFFICIENT_AVAILABLE_STOCK');
    const [lotA] = await ds.query(`SELECT id FROM inventory_lots WHERE purchase_requisition_line_id = $1`, [fromA.cableLine]);
    expect((await lotGi(girB.id, girB.cableLine, [[lotA.id, 2]])).body.code).toBe('STOCK_OUT_OF_SCOPE');
    expect((await post(pm, '/goods-issues', { goodsIssueRequestId: girB.id, lines: [{ goodsIssueRequestLineId: girB.routerLine, quantity: 1, goodsReceiptDetailIds: [snA] }] }))
      .body.code).toBe('STOCK_OUT_OF_SCOPE');
    expect(await serialStatus(snA)).toBe('IN_STOCK');
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  // ---------- GIR A/C on PR lines (PR code #5) ----------

  it('A/C GIR is created, submitted and approved from PO-done PR lines before any receipt; no stock check (C62)', async () => {
    const wh = await isolatedWarehouse('AC1'); // empty warehouse
    const sc = await contract(5, 5);
    const pr = await poDonePr(sc, 2, 3);
    const options = (await get(pm, `/sales-contracts/${sc.id}/gir-pr-lines`)).filter((o: { purchaseRequisitionId: number }) => o.purchaseRequisitionId === pr.id);
    expect(options.map((o: { id: number; category: string; remainingQuantity: number; receivedQuantity: string }) => [o.id, o.category, o.remainingQuantity, Number(o.receivedQuantity)]))
      .toEqual([[pr.routerLine, 'SALES_GOODS', 2, 0], [pr.cableLine, 'SALES_GOODS', 3, 0]]);
    // BA-C3-09: the HĐ is a GIR source while the picker offers a line; ids are validated (GIR.CREATE guards the route).
    expect(await get(pm, `/gir-source-contracts?ids=${sc.id}`)).toEqual([sc.id]);
    expect((await http().get('/gir-source-contracts?ids=0,x').set(as(pm))).status).toBe(400);
    const gir = await approvedGir(sc, 2, 3, wh, pr);
    const detail = await get(pm, `/goods-issue-requests/${gir.id}`);
    expect([detail.category, detail.approvalStatus]).toEqual(['SALES_GOODS', 'APPROVED']);
    expect(detail).toMatchObject({ canRecall: true, recallBlockedReason: null, canCancel: false });
    expect(detail.lines.map((l: { purchaseRequisitionLineId: number; salesContractLineId: number; productId: number }) => [l.purchaseRequisitionLineId, l.salesContractLineId, l.productId]))
      .toEqual([[pr.routerLine, sc.routerLine, router], [pr.cableLine, sc.cableLine, cable]]); // inherited from the PR line, never picked by product
    expect((await balance(wh, cable)).onHand).toBe(0);
  });

  /** A DONE PR of `sc` with the given lines (HĐ line, product, quantity) and no PO yet; `order` puts quantities on a PO (DONE unless `draft`). */
  async function donePrWithoutPo(sc: Contract, lines: { hd: number; product: number; quantity: number }[]) {
    const proc = app.get(ProcurementService);
    const pr = await proc.createPurchaseRequisition(pmUser, sc.id, lines.map(l => ({ ...prFixturePrice, salesContractLineId: l.hd, productId: l.product, quantity: l.quantity })),
      undefined, undefined, undefined, prFixtureHeader);
    await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
    for (const username of ['pm-head', 'purchaser']) {
      const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!,
        username === 'pm-head' ? 'approve' : 'receive', await prContext(ds, pr.id));
    }
    const ids: number[] = (await ds.query(`SELECT id FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [pr.id])).map((r: { id: number }) => r.id);
    const order = async (quantities: number[], draft = false) => {
      const po = await proc.createPurchaseOrder(pmUser, prFixturePrice.supplierId,
        quantities.flatMap((quantity, i) => quantity ? [{ sourceLineId: ids[i], quantity }] : []));
      if (!draft) await completePoAs(app, ds, po.id, pmUser, salesUser);
      return po.id as number;
    };
    return { ids, order };
  }
  const remaining = async (sc: Contract) => new Map((await get(pm, `/sales-contracts/${sc.id}/gir-pr-lines`))
    .map((o: { id: number; remainingQuantity: number }) => [o.id, o.remainingQuantity]));

  it('C49a (PROD5 smoke): PR 6/10/10 ordered 4/6/10 on DONE POs is issuable with quota 4/6/10, no stock needed', async () => {
    const sc = await contract(6, 20);
    const pr = await donePrWithoutPo(sc, [{ hd: sc.routerLine, product: router, quantity: 6 }, { hd: sc.cableLine, product: cable, quantity: 10 }, { hd: sc.cableLine, product: cable, quantity: 10 }]);
    await pr.order([4, 6, 10]);
    expect(await get(pm, `/gir-source-contracts?ids=${sc.id}`)).toEqual([sc.id]); // Tạo ĐNXK on the HĐ list (CT1-04)
    const quota = await remaining(sc);
    expect(pr.ids.map(id => quota.get(id))).toEqual([4, 6, 10]);
    const body = (q: number[]) => ({ salesContractId: sc.id, lines: pr.ids.flatMap((id, i) => q[i] ? [{ purchaseRequisitionLineId: id, quantity: q[i] }] : []) });
    const over = (await post(pm, '/goods-issue-requests', body([5, 0, 0])).expect(201)).body.id; // DRAFT is never blocked
    expect((await post(pm, `/goods-issue-requests/${over}/submit`, { approverId: salesId })).body.code).toBe('PR_LINE_QUOTA_EXCEEDED');
    const gir = (await post(pm, '/goods-issue-requests', body([4, 6, 10])).expect(201)).body.id;
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204); // D3: approve re-checks the same quota
    expect(await get(pm, `/gir-source-contracts?ids=${sc.id}`)).toEqual([]); // every line used up
  });

  it('CT1: only DONE POs count, summed over POs; resubmit re-checks; DONE-PO cancel guarded by held quota (C46–C49f, C58, C61)', async () => {
    const sc = await contract(10, 10);
    const proc = app.get(ProcurementService);
    const pr = await donePrWithoutPo(sc, [{ hd: sc.cableLine, product: cable, quantity: 5 }]);
    const [prLine] = pr.ids;
    expect(await get(pm, `/gir-source-contracts?ids=${sc.id}`)).toEqual([]); // C33: nothing ordered on a DONE PO
    await pr.order([3]);
    const pending = await pr.order([2], true); // C47: a PO not DONE does not count
    expect((await remaining(sc)).get(prLine)).toBe(3);
    expect(await get(pm, `/gir-source-contracts?ids=${sc.id}`)).toEqual([sc.id]);
    const body = { salesContractId: sc.id, lines: [{ purchaseRequisitionLineId: prLine, quantity: 4 }] };
    const gir = (await post(pm, '/goods-issue-requests', body).expect(201)).body.id;
    expect((await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId })).body.code).toBe('PR_LINE_QUOTA_EXCEEDED'); // C58
    expect(await status('goods_issue_requests', gir)).toBe('DRAFT');
    await completePoAs(app, ds, pending, pmUser, salesUser); // C46: 3 + 2 on two DONE POs
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204); // C61
    await expect((async () => proc.actOnPo(pending, pmUser, 'cancel', await poContext(ds, pending), 'supplier change'))())
      .rejects.toMatchObject({ code: 'PO_IN_USE_BY_GIR' }); // C49e: 3 left < 4 held
    expect(await status('purchase_orders', pending)).toBe('DONE');
    await post(pm, `/goods-issue-requests/${gir}/recall`, { reason: 'x' }).expect(204); // DRAFT holds nothing
    await proc.actOnPo(pending, pmUser, 'cancel', await poContext(ds, pending), 'supplier change'); // C49f / C48
    expect((await remaining(sc)).get(prLine)).toBe(3);
  });

  it('C49g: a GIR submit and a DONE-PO cancel racing on one PR line never leave the GIR over the DONE quantity', async () => {
    const sc = await contract(10, 10);
    const proc = app.get(ProcurementService);
    const pr = await donePrWithoutPo(sc, [{ hd: sc.cableLine, product: cable, quantity: 5 }]);
    await pr.order([3]);
    const second = await pr.order([2]);
    const gir = (await post(pm, '/goods-issue-requests', { salesContractId: sc.id, lines: [{ purchaseRequisitionLineId: pr.ids[0], quantity: 4 }] }).expect(201)).body.id;
    const context = await poContext(ds, second);
    const [submit, cancel] = await Promise.allSettled([
      post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }),
      proc.actOnPo(second, pmUser, 'cancel', context, 'supplier change'),
    ]);
    const submitted = submit.status === 'fulfilled' && submit.value.status === 204;
    expect([submitted, cancel.status === 'fulfilled'].filter(Boolean)).toHaveLength(1);
    const [{ ordered }] = await ds.query(`SELECT COALESCE(SUM(pol.quantity), 0)::float AS ordered FROM purchase_order_lines pol
      JOIN purchase_orders po ON po.id = pol.purchase_order_id WHERE pol.purchase_requisition_line_id = $1 AND po.approval_status = 'DONE'`, [pr.ids[0]]);
    expect(ordered).toBe(submitted ? 5 : 3);
  });

  it('PR-line quota: DRAFT does not hold it, WAITING/REJECTED/APPROVED do, CANCELED frees it; checked at submit and approve (C55, CT2)', async () => {
    const sc = await contract(50, 50);
    const pr = await poDonePr(sc, 0, 5);
    const make = async (qty: number) => (await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 0, qty)).expect(201)).body.id as number;
    const draftBig = await make(5); // DRAFT: holds nothing
    const g1 = await make(4);
    await post(pm, `/goods-issue-requests/${g1}/submit`, { approverId: salesId }).expect(204);
    const g2 = await make(2);
    expect((await post(pm, `/goods-issue-requests/${g2}/submit`, { approverId: salesId })).body.code).toBe('PR_LINE_QUOTA_EXCEEDED'); // 4 + 2 > 5
    await post(sales, `/goods-issue-requests/${g1}/reject`, { reason: 'x' }).expect(204);
    expect((await post(pm, `/goods-issue-requests/${g2}/submit`, { approverId: salesId })).body.code).toBe('PR_LINE_QUOTA_EXCEEDED'); // REJECTED still holds
    await post(pm, `/goods-issue-requests/${g1}/cancel`, { reason: 'Test cancellation' }).expect(204);
    await post(pm, `/goods-issue-requests/${g2}/submit`, { approverId: salesId }).expect(204);
    expect((await get(pm, `/sales-contracts/${sc.id}/gir-pr-lines`)).find((o: { id: number }) => o.id === pr.cableLine).remainingQuantity).toBe(3);
    expect((await post(pm, `/goods-issue-requests/${draftBig}/submit`, { approverId: salesId })).body.code).toBe('PR_LINE_QUOTA_EXCEEDED');
  });

  it('concurrent submits on one PR line never exceed it', async () => {
    const sc = await contract(50, 50);
    const pr = await poDonePr(sc, 0, 5);
    const ids = [];
    for (let i = 0; i < 2; i++) ids.push((await post(pm, '/goods-issue-requests', prGirBody(sc, pr, 0, 3)).expect(201)).body.id);
    const res = await Promise.all(ids.map((id) => post(pm, `/goods-issue-requests/${id}/submit`, { approverId: salesId })));
    expect(res.map((r) => r.status).sort()).toEqual([204, 422]);
    expect(res.find((r) => r.status === 422)!.body.code).toBe('PR_LINE_QUOTA_EXCEEDED');
  });

  it('material GIR (C): no HĐ line, no Sales confirmation, no HĐ quota; never mixed with sales goods (CM3)', async () => {
    const sc = await contract(1, 1); // nothing confirmed, HĐ lines of 1
    const material = await poDonePr(sc, 0, 5, 'MATERIAL');
    const gir = (await post(pm, '/goods-issue-requests', prGirBody(sc, material, 0, 5)).expect(201)).body.id;
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const d = await get(pm, `/goods-issue-requests/${gir}`);
    expect([d.category, d.lines[0].salesContractLineId]).toEqual(['MATERIAL', null]);

    const goods = await poDonePr(sc, 1, 0);
    const mixed = await post(pm, '/goods-issue-requests', {
      salesContractId: sc.id,
      lines: [{ purchaseRequisitionLineId: goods.routerLine, quantity: 1 }, { purchaseRequisitionLineId: material.cableLine, quantity: 1 }],
    });
    expect([mixed.status, mixed.body.code]).toEqual([422, 'GIR_CATEGORY_MIXED']);
    // A sales-goods PR needs HĐ lines; a material PR does not.
    const proc = app.get(ProcurementService);
    const draft = await proc.createPurchaseRequisition(pmUser, sc.id, [{ ...prFixturePrice, productId: cable, quantity: 1 }], undefined, undefined, undefined, prFixtureHeader);
    await expect(proc.submitPr(draft.id, pmUser, await prSubmission(ds, draft.id, 'PM'))).rejects.toMatchObject({ code: 'SALES_CONTRACT_LINE_REQUIRED' });
  });

  it('A/C lines: PR line of another HĐ, duplicate PR line, product picked by hand and an issue type are refused', async () => {
    const sc = await contract(10, 10);
    const other = await contract(10, 10);
    const pr = await poDonePr(sc, 0, 5);
    const foreign = await poDonePr(other, 0, 5);
    const create = (body: object) => post(pm, '/goods-issue-requests', body);
    expect((await create(prGirBody(sc, foreign, 0, 1))).body.code).toBe('PR_LINE_NOT_IN_CONTRACT');
    expect((await create({ ...prGirBody(sc, pr, 0, 1), lines: [{ purchaseRequisitionLineId: pr.cableLine, quantity: 1 }, { purchaseRequisitionLineId: pr.cableLine, quantity: 1 }] })).body.code)
      .toBe('DUPLICATE_SOURCE_LINE');
    expect((await create({ ...prGirBody(sc, pr, 0, 1), lines: [{ purchaseRequisitionLineId: pr.cableLine, productId: router, quantity: 1 }] })
      .expect(422)).body.code).toBe('GIR_LINE_PRODUCT_INVALID');
    expect((await create({ issueType: 'SALES_CONTRACT', salesContractId: sc.id, lines: [{ salesContractLineId: sc.cableLine, productId: cable, quantity: 1 }] })).status)
      .toBe(400);
  });

  it('PO5 receives and issues 7 A and 3 B under one PR line and one quota', async () => {
    const sc = await contract(10, 10);
    const proc = app.get(ProcurementService);
    const inbound = app.get(GrService);
    const [{ id: temporaryProductId }] = await ds.query(
      "INSERT INTO temporary_products (code, name) VALUES ('PO5-MIX', 'Temporary mixed') RETURNING id");
    const pr = await proc.createPurchaseRequisition(pmUser, sc.id, [{ ...prFixturePrice,
      temporaryProductId, brandId: 1, unitOfMeasureId: pcs, salesContractLineId: sc.cableLine, quantity: 10,
    }], undefined, undefined, undefined, prFixtureHeader);
    await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
    for (const [username, action] of [['pm-head', 'approve'], ['purchaser', 'receive']] as const) {
      const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!, action, await prContext(ds, pr.id));
    }
    const [{ id: prLine }] = await ds.query('SELECT id FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [pr.id]);
    const plain = await proc.createPurchaseOrder(pmUser, prFixturePrice.supplierId, [{ sourceLineId: prLine, quantity: 4 }]);
    await completePoAs(app, ds, plain.id, pmUser, salesUser);
    const mapped = await proc.createPurchaseOrder(pmUser, prFixturePrice.supplierId, [{ sourceLineId: prLine, quantity: 3,
      productChange: { fromProductId: null, productId: cable, reason: 'Official cable' },
    }]);
    const replaced = await proc.createPurchaseOrder(pmUser, prFixturePrice.supplierId, [{ sourceLineId: prLine, quantity: 3,
      productChange: { fromProductId: cable, productId: router, reason: 'Agreed substitute' },
    }]);
    await completePoAs(app, ds, mapped.id, pmUser, salesUser);
    await completePoAs(app, ds, replaced.id, pmUser, salesUser);
    await ds.query("UPDATE products SET name = 'Master rename fixture' WHERE id = $1", [router]);
    expect((await get(pm, `/purchase-orders/${replaced.id}`)).lines[0].productName).toBe('Router');
    await ds.query("UPDATE products SET name = 'Router' WHERE id = $1", [router]);
    const serials: number[] = [];
    for (const [po, product, quantity] of [[plain, cable, 4], [mapped, cable, 3], [replaced, router, 3]] as const) {
      const [{ id }] = await ds.query('SELECT id FROM purchase_order_lines WHERE purchase_order_id = $1', [po.id]);
      const grr = await app.get(GrrService).create(pmUser, po.id, { ...GRR_TEST_INVOICE, warehouseId: hcm, lines: [{ sourceLineId: id, quantity }] });
      expect((await get(pm, `/goods-receipt-requests/${grr.id}`)).lines[0].productId).toBe(product);
      await approveGrrAs(app, ds, grr.id, pmUser, salesUser);
      const gr = await inbound.create(pmUser, grr.id);
      const details: { id: number }[] = await ds.query(`SELECT d.id FROM goods_receipt_details d JOIN goods_receipt_lines l
        ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1 AND l.product_id = $2 ORDER BY d.id`, [gr.id, product]);
      if (product === router) {
        await inbound.declareDetails(gr.id, pmUser, 1, details.map(detail => ({ id: detail.id, serialNumber: `PO5-${++snSeq}` })));
        serials.push(...details.map(detail => detail.id));
      }
      await approveGrAs(app, ds, gr.id, pmUser, salesUser);
    }
    const options = await get(pm, `/sales-contracts/${sc.id}/gir-pr-lines`);
    expect(options).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: prLine, productId: cable, remainingQuantity: 10, contractItemCode: 'C', contractItem: 'Cable', approvedReceiptQuantity: 7 }),
      expect.objectContaining({ id: prLine, productId: router, remainingQuantity: 10, contractItemCode: 'C', contractItem: 'Cable', approvedReceiptQuantity: 3 }),
    ]));
    const requestLines = [{ purchaseRequisitionLineId: prLine, productId: cable, quantity: 7 },
      { purchaseRequisitionLineId: prLine, productId: router, quantity: 3 }];
    const gir = (await post(pm, '/goods-issue-requests', { salesContractId: sc.id, lines: requestLines }).expect(201)).body;
    const extra = (await post(pm, '/goods-issue-requests', { salesContractId: sc.id, lines: [{ ...requestLines[1], quantity: 1 }] }).expect(201)).body;
    await post(pm, `/goods-issue-requests/${gir.id}/submit`, { approverId: salesId }).expect(204);
    expect((await post(pm, `/goods-issue-requests/${extra.id}/submit`, { approverId: salesId }).expect(422)).body.code).toBe('PR_LINE_QUOTA_EXCEEDED');
    await post(sales, `/goods-issue-requests/${gir.id}/approve`).expect(204);
    const [a, b] = (await get(pm, `/goods-issue-requests/${gir.id}`)).lines;
    expect([a.receivedQuantity, b.receivedQuantity]).toEqual([7, 3]);
    expect((await get(pm, `/goods-issue-request-lines/${b.id}/available-serials?warehouseId=${hcm}`))
      .map((serial: { goodsReceiptDetailId: number }) => serial.goodsReceiptDetailId)).toEqual(serials);
    expect(await get(pm, `/goods-issue-request-lines/${a.id}/available-serials?warehouseId=${hcm}`)).toEqual([]);
    const [{ id: wrongLot }] = await ds.query('SELECT id FROM inventory_lots WHERE purchase_requisition_line_id = $1 AND product_id = $2', [prLine, router]);
    await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [
      { goodsIssueRequestLineId: a.id, quantity: 1, lots: [{ inventoryLotId: wrongLot, quantity: 1 }] },
    ] }).expect(409);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [
      { goodsIssueRequestLineId: a.id, quantity: 7 },
      { goodsIssueRequestLineId: b.id, quantity: 3, goodsReceiptDetailIds: serials },
    ] }).expect(201)).body;
    await post(pm, `/goods-issues/${gi.id}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issues/${gi.id}/approve`).expect(204);
    expect(await ds.query('SELECT product_id, quantity::int FROM goods_issue_lines WHERE goods_issue_id = $1 ORDER BY id', [gi.id]))
      .toEqual([{ product_id: cable, quantity: 7 }, { product_id: router, quantity: 3 }]);
  });

  it('GI of an A GIR allocates only lots of its own HĐ even when an older lot of another HĐ exists (C74)', async () => {
    const wh = await isolatedWarehouse('AC2');
    const x = await contract(50, 50);
    const y = await contract(50, 50);
    await receive(wh, 0, 5, x); // older, HĐ-X
    await receive(wh, 0, 5, y); // newer, HĐ-Y
    const gir = await approvedGir(y, 0, 3, wh);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.cableLine, quantity: 3 }] }).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    const sources = await ds.query(
      `SELECT DISTINCT l.source_sales_contract_id AS sc FROM goods_issue_line_allocations a JOIN inventory_lots l ON l.id = a.inventory_lot_id
         JOIN goods_issue_lines gl ON gl.id = a.goods_issue_line_id WHERE gl.goods_issue_id = $1`, [gi]);
    expect(sources).toEqual([{ sc: y.id }]);
    await post(sales, `/goods-issues/${gi}/approve`).expect(204);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  // ---------- First GR and received quantity on GIR A/C lines (PR code #6) ----------

  /** GRR + GR for `qty` of one PO line into `warehouseId`; approved unless `approve` is false. Returns the GR id. */
  async function grFrom(poId: number, poLineId: number, qty: number, warehouseId: number, approve = true) {
    const inbound = app.get(GrService);
    const grr = await app.get(GrrService).create(pmUser, poId, { ...GRR_TEST_INVOICE, warehouseId: warehouseId, lines: [{ sourceLineId: poLineId, quantity: qty }] });
    await approveGrrAs(app, ds, grr.id, pmUser, salesUser);
    const gr = await inbound.create(pmUser, grr.id);
    await approveGrAs(app, ds, gr.id, pmUser, salesUser, approve ? 'APPROVED' : 'WAITING_FOR_APPROVE');
    return gr.id as number;
  }
  /** A PR with one cable line of `qty`, ordered on several APPROVED POs (one per entry of `split`). */
  async function prOnPos(sc: Contract, qty: number, split: number[]) {
    const proc = app.get(ProcurementService);
    const pr = await proc.createPurchaseRequisition(pmUser, sc.id, [{ ...prFixturePrice, salesContractLineId: sc.cableLine, productId: cable, quantity: qty }], undefined, undefined, undefined, prFixtureHeader);
    await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
    for (const username of ['pm-head', 'purchaser']) {
      const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
      await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!,
        username === 'pm-head' ? 'approve' : 'receive', await prContext(ds, pr.id));
    }
    const [{ id: prLine }] = await ds.query(`SELECT id FROM purchase_requisition_lines WHERE purchase_requisition_id = $1`, [pr.id]);
    const pos: { poId: number; poLine: number }[] = [];
    for (const q of split) {
      const sup = prFixturePrice.supplierId;
      const po = await proc.createPurchaseOrder(pmUser, sup, [{ sourceLineId: prLine, quantity: q }]);
      await completePoAs(app, ds, po.id, pmUser, salesUser);
      const [{ id: poLine }] = await ds.query(`SELECT id FROM purchase_order_lines WHERE purchase_order_id = $1`, [po.id]);
      pos.push({ poId: po.id, poLine });
    }
    return { prLine: prLine as number, pos };
  }
  const girLine = async (girId: number) => (await get(pm, `/goods-issue-requests/${girId}`)).lines[0];
  const prGir = async (sc: Contract, prLine: number, qty: number, wh = hcm) => {
    const result = await post(pm, '/goods-issue-requests', { salesContractId: sc.id, lines: [{ purchaseRequisitionLineId: prLine, quantity: qty }] }).expect(201);
    const id = result.body.id as number;
    issueWarehouse.set(id, wh);
    return id;
  };

  it('no GR yet: first GR is empty, received 0, and the GIR is still submitted and approved (C62, C63)', async () => {
    const sc = await contract(10, 10);
    const { prLine } = await prOnPos(sc, 5, [5]);
    const gir = await prGir(sc, prLine, 5);
    expect(await girLine(gir)).toMatchObject({ firstGoodsReceipt: null, receivedQuantity: 0 });
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
  });

  it('several POs and GRs: first approved GR wins, received sums approved GRs only, other PR lines of the same product stay apart (C64–C66)', async () => {
    const wh2 = await isolatedWarehouse('FR2');
    const sc = await contract(50, 50);
    const { prLine, pos: [po1, po2] } = await prOnPos(sc, 10, [6, 4]);
    const other = await prOnPos(sc, 7, [7]); // same HĐ line and product, another PR
    await grFrom(other.pos[0].poId, other.pos[0].poLine, 7, hcm); // must not leak into prLine
    const gir = await prGir(sc, prLine, 10);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    expect(await girLine(gir)).toMatchObject({ firstGoodsReceipt: null, receivedQuantity: 0 });
    const { version, history } = await get(pm, `/goods-issue-requests/${gir}`);

    const gr1 = await grFrom(po1.poId, po1.poLine, 3, hcm); // C64: GIR already APPROVED
    await grFrom(po1.poId, po1.poLine, 3, hcm, false); // pending GR: ignored
    const gr2 = await grFrom(po2.poId, po2.poLine, 4, wh2); // C66: later GR does not replace the first
    const line = await girLine(gir);
    expect(line.firstGoodsReceipt).toMatchObject({ goodsReceiptId: gr1, warehouseCode: 'HCM' });
    expect(line.receivedQuantity).toBe(7);
    const after = await get(pm, `/goods-issue-requests/${gir}`);
    expect([after.approvalStatus, after.version, after.history.length, Number(line.quantity)]).toEqual(['APPROVED', version, history.length, 10]); // GIR untouched

    // Tie on approved_at: the lower GR id is first (stable).
    await ds.query(`UPDATE goods_receipts SET approved_at = (SELECT approved_at FROM goods_receipts WHERE id = $1) WHERE id = $2`, [gr1, gr2]);
    expect((await girLine(gir)).firstGoodsReceipt.goodsReceiptId).toBe(Math.min(gr1, gr2));
  });

  it('a recalled GR no longer counts: the next approved GR becomes first and received drops (PR 8 recall applies the same state)', async () => {
    const sc = await contract(50, 50);
    const { prLine, pos: [po1, po2] } = await prOnPos(sc, 10, [5, 5]);
    const gr1 = await grFrom(po1.poId, po1.poLine, 5, hcm);
    const gr2 = await grFrom(po2.poId, po2.poLine, 2, hcm);
    const result = await ds.transaction(async (m) => {
      // What a valid recall of gr1 leaves behind (03 §2.2, IM25): status back to DRAFT with approved_at cleared, PO progress reversed.
      await m.query(`UPDATE goods_receipts SET approval_status = 'DRAFT', approved_at = NULL WHERE id = $1`, [gr1]);
      await ProcurementFacade.applyReceipt(m, [{ purchaseOrderLineId: po1.poLine, quantity: '5' }], -1);
      const receipt = (await InboundFacade.receiptsByActualProduct(m, [prLine])).get(`${prLine}:${cable}`);
      const out = { first: receipt?.first, received: receipt?.quantity };
      throw Object.assign(new Error('rollback'), { out });
    }).catch((e: Error & { out?: unknown }) => { if (e.message !== 'rollback') throw e; return e.out as { first?: { goodsReceiptId: number }; received?: number }; });
    expect(result.first?.goodsReceiptId).toBe(gr2);
    expect(result.received).toBe(2);
    const gir = await prGir(sc, prLine, 1);
    expect(await girLine(gir)).toMatchObject({ firstGoodsReceipt: { goodsReceiptId: gr1 }, receivedQuantity: 7 }); // rolled back: unchanged
  });

  // ---------- Recall of an APPROVED GR (PR code #8) ----------

  /** receive() plus the id of the GR it approved. */
  async function receiveGr(warehouseId: number, routerSns: number, cableQty: number, into?: Contract) {
    const details = await receive(warehouseId, routerSns, cableQty, into);
    const [{ id }] = await ds.query(`SELECT max(id) AS id FROM goods_receipts WHERE approval_status = 'APPROVED'`);
    return { gr: id as number, details };
  }
  const recallGr = async (gr: number, as = pm, reason: string | undefined = 'wrong delivery') => post(as, `/goods-receipts/${gr}/recall`, { ...await grContext(ds, gr), reason });
  const grState = async (gr: number) => {
    const [g] = await ds.query(`SELECT approval_status, approved_at FROM goods_receipts WHERE id = $1`, [gr]);
    const [{ lots, txs, sns, details }] = await ds.query(
      `SELECT (SELECT count(*)::int FROM inventory_lots WHERE goods_receipt_line_id IN (SELECT id FROM goods_receipt_lines WHERE goods_receipt_id = $1)) AS lots,
              (SELECT count(*)::int FROM inventory_transactions WHERE source_document_type = 'GR' AND source_line_id IN (SELECT id FROM goods_receipt_lines WHERE goods_receipt_id = $1)) AS txs,
              (SELECT count(*)::int FROM inventory_serials s JOIN goods_receipt_details d ON d.id = s.goods_receipt_detail_id
                 JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1) AS sns,
              (SELECT count(*)::int FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1) AS details`, [gr]);
    return { status: g.approval_status, approvedAt: g.approved_at, lots, txs, sns, details };
  };

  it('recall undoes the receipt (stock, lots, serials, movements, PO progress) and keeps details + history; re-approval records it once (B16, B21)', async () => {
    const wh = await isolatedWarehouse('RC1');
    const sc = await contract(50, 50);
    const { gr } = await receiveGr(wh, 2, 5, sc);
    const [sn] = await ds.query(`SELECT id, serial_number FROM inventory_serials WHERE warehouse_id = $1 ORDER BY id LIMIT 1`, [wh]);
    const serialHistory = () => get(pm, '/inventories/transactions?' + new URLSearchParams({
      view: 'serials', warehouseId: String(wh), q: sn.serial_number,
    }));
    const initial = await serialHistory();
    expect(initial).toMatchObject({ total: 1, items: [expect.objectContaining({ movementType: 'IN', documentId: gr })] });
    const [{ po }] = await ds.query(`SELECT r.purchase_order_id AS po FROM goods_receipts g JOIN goods_receipt_requests r ON r.id = g.goods_receipt_request_id WHERE g.id = $1`, [gr]);
    const poStatus = async () => (await get(pm, `/purchase-orders/${po}`)).receiptStatus;
    expect(await poStatus()).toBe('RECEIVED');
    expect(await grState(gr)).toMatchObject({ status: 'APPROVED', lots: 2, txs: 2, sns: 2, details: 3 });

    expect((await recallGr(gr, pm, '')).status).toBe(400); // reason is mandatory (DTO validation)
    expect((await recallGr(gr, sales)).body.code).toBe('NOT_DOCUMENT_CREATOR');
    expect((await recallGr(gr)).status).toBe(204);
    expect(await grState(gr)).toEqual({ status: 'DRAFT', approvedAt: null, lots: 0, txs: 0, sns: 0, details: 3 }); // details kept
    expect(await serialHistory()).toEqual({ canViewPrice: true, total: 0, items: [] });
    expect(await balance(wh, cable)).toEqual({ onHand: 0, reserved: 0 });
    expect(await balance(wh, router)).toEqual({ onHand: 0, reserved: 0 });
    expect(await poStatus()).toBe('NOT_RECEIVED');
    // IM25 (OA7.1 TD-D4): applyReceipt(-1) through the real recall API brings every PO line back to zero received.
    expect((await get(pm, `/purchase-orders/${po}`)).lines.map((l: { receivedQuantity: string }) => Number(l.receivedQuantity))).toEqual([0, 0]);
    expect((await get(pm, `/goods-receipts/${gr}`)).history.map((h: { action: string }) => h.action)).toEqual(['RECALL', 'APPROVE', 'REVIEW', 'SUBMIT', 'DECLARE_DETAILS', 'CREATE']);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);

    // B21: the same serials are received again once the GR is re-approved.
    await approveGrAs(app, ds, gr, pmUser, salesUser);
    const restored = await serialHistory();
    expect(restored).toMatchObject({ total: 1, items: [expect.objectContaining({ movementType: 'IN', documentId: gr })] });
    expect(restored.items[0].id).not.toBe(initial.items[0].id);
    expect(await grState(gr)).toMatchObject({ status: 'APPROVED', lots: 2, txs: 2, sns: 2 });
    expect(await balance(wh, cable)).toEqual({ onHand: 5, reserved: 0 });
    expect(await poStatus()).toBe('RECEIVED');
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('a GR whose PR line has a live GI cannot be recalled, whether the lot is reserved or issued; a canceled GI lifts it (C80–C82, CT11, CT14)', async () => {
    // OA6.3c: a GI only takes lots of its own PR line, so the PR-line rule (CT11, GR_LINKED_TO_GOODS_ISSUE) is met before
    // the lot rule (GR_STOCK_IN_USE), which stays as a second guard.
    const wh = await isolatedWarehouse('RC2');
    const sc = await contract(100, 100);
    const { prLine, pos: [po1] } = await prOnPos(sc, 5, [5]);
    const gr = await grFrom(po1.poId, po1.poLine, 5, wh);
    const [{ id: lot }] = await ds.query(`SELECT id FROM inventory_lots WHERE purchase_requisition_line_id = $1`, [prLine]);
    const gir = await prGir(sc, prLine, 2, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const gi = (await lotGi(gir, (await girLine(gir)).id, [[lot, 1]]).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    const blocked = await recallGr(gr);
    expect([blocked.status, blocked.body.code]).toEqual([409, 'GR_LINKED_TO_GOODS_ISSUE']); // C80
    expect((await grState(gr)).status).toBe('APPROVED');
    await post(sales, `/goods-issues/${gi}/reject`, { reason: 'x' }).expect(204); // C82: reservation released, GI still live
    expect((await recallGr(gr)).body.code).toBe('GR_LINKED_TO_GOODS_ISSUE');
    await post(pm, `/goods-issues/${gi}/cancel`).expect(204);
    expect((await recallGr(gr)).body.code).toBe('GR_REFERENCED_BY_GIR'); // still the first GR shown on the live GIR
    await post(pm, `/goods-issue-requests/${gir}/recall`, { reason: 'x' }).expect(204);
    await post(pm, `/goods-issue-requests/${gir}/cancel`, { reason: 'Test cancellation' }).expect(204);
    expect((await recallGr(gr)).status).toBe(204);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('serials on a GI that is not canceled block the recall, even DRAFT/REJECTED; canceled GIs do not (B17, B18, B23, B24)', async () => {
    const wh = await isolatedWarehouse('RC3');
    const sc = await contract(50, 50);
    const { gr, details: [sn] } = await receiveGr(wh, 1, 0, sc);
    const gir = await approvedGir(sc, 1, 0, wh);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 1, goodsReceiptDetailIds: [sn] }] })
      .expect(201)).body.id;
    expect((await recallGr(gr)).body.code).toBe('GR_LINKED_TO_GOODS_ISSUE'); // B23: a DRAFT GI on its PR line (CT11 first since OA6.3c)
    expect(await serialStatus(sn)).toBe('IN_STOCK'); // never removed from the GI automatically
    await post(pm, `/goods-issues/${gi}/cancel`).expect(204);
    expect((await recallGr(gr)).body.code).toBe('GR_REFERENCED_BY_GIR'); // still the first GR shown on the live GIR
    await post(pm, `/goods-issue-requests/${gir.id}/recall`, { reason: 'x' }).expect(204);
    await post(pm, `/goods-issue-requests/${gir.id}/cancel`, { reason: 'Test cancellation' }).expect(204);
    expect((await recallGr(gr)).status).toBe(204); // B24
    expect(await ds.query(`SELECT count(*)::int AS n FROM goods_issue_serials WHERE goods_issue_line_id IN (SELECT id FROM goods_issue_lines WHERE goods_issue_id = $1)`, [gi]))
      .toEqual([{ n: 1 }]); // the canceled GI keeps its serial row for the trail
  });

  it('the first GR shown on a live GIR cannot be recalled; once those GIRs are canceled the next GR becomes first, else none (C75, C76, C86, C87)', async () => {
    const wh = await isolatedWarehouse('RC4');
    const sc = await contract(50, 50);
    const { prLine, pos: [po1, po2] } = await prOnPos(sc, 10, [5, 5]);
    const gr1 = await grFrom(po1.poId, po1.poLine, 5, wh);
    const gr2 = await grFrom(po2.poId, po2.poLine, 2, wh);
    const gir = await prGir(sc, prLine, 3, wh);
    const { version, history } = await get(pm, `/goods-issue-requests/${gir}`);
    expect((await recallGr(gr1)).body.code).toBe('GR_REFERENCED_BY_GIR'); // C75 (DRAFT GIR counts)
    expect((await recallGr(gr2)).status).toBe(204); // not the first GR: allowed even with the GIR
    expect(await girLine(gir)).toMatchObject({ firstGoodsReceipt: { goodsReceiptId: gr1 }, receivedQuantity: 5 });
    await post(pm, `/goods-issue-requests/${gir}/cancel`, { reason: 'Test cancellation' }).expect(204);
    await approveGrAs(app, ds, gr2, pmUser, salesUser);
    expect((await recallGr(gr1)).status).toBe(204); // C76
    const after = await get(pm, `/goods-issue-requests/${gir}`);
    expect([after.version, after.history.length]).toEqual([version + 1, history.length + 1]); // only the cancel above, no change from the recall
    expect(after.lines[0]).toMatchObject({ firstGoodsReceipt: { goodsReceiptId: gr2 }, receivedQuantity: 2 }); // C86
    expect((await recallGr(gr2)).status).toBe(204);
    expect((await get(pm, `/goods-issue-requests/${gir}`)).lines[0]).toMatchObject({ firstGoodsReceipt: null, receivedQuantity: 0 }); // C87
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('recall racing a GI submit on the same lot: exactly one wins, stock never goes negative (B20)', async () => {
    const wh = await isolatedWarehouse('RC5');
    const sc = await contract(50, 50);
    const { gr } = await receiveGr(wh, 0, 3, sc);
    const gir = await approvedGir(sc, 0, 3, wh);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.cableLine, quantity: 3 }] }).expect(201)).body.id;
    const [r, s] = await Promise.all([recallGr(gr), post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId })]);
    expect([r.status, s.status].sort()).toEqual([204, 409]);
    if (r.status === 409) expect(r.body.code).toBe('GR_LINKED_TO_GOODS_ISSUE'); // the DRAFT GI already links the PR line (CT11)
    else expect(s.body.code).toBe('INSUFFICIENT_AVAILABLE_STOCK');
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('final GIR rule: first GR blocked while a live GIR shows it; once the GIR has a live GI every GR of its PR line is blocked; canceled GIs lift it (CT11)', async () => {
    const wh = await isolatedWarehouse('RC6');
    const sc = await contract(50, 50);
    const { prLine, pos: [po1, po2] } = await prOnPos(sc, 10, [6, 4]); // one PR line on two POs
    const gr1 = await grFrom(po1.poId, po1.poLine, 3, wh);
    const gr2 = await grFrom(po2.poId, po2.poLine, 4, wh);
    const gr3 = await grFrom(po1.poId, po1.poLine, 3, wh);
    const girId = await prGir(sc, prLine, 2, wh);
    await post(pm, `/goods-issue-requests/${girId}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${girId}/approve`).expect(204);

    // 1. No GI yet: only the first GR is blocked.
    expect((await recallGr(gr1)).body.code).toBe('GR_REFERENCED_BY_GIR');
    expect((await recallGr(gr3)).status).toBe(204);
    await approveGrAs(app, ds, gr3, pmUser, salesUser);

    // 2. A GI that is not canceled (even a DRAFT that allocates nothing) blocks every GR of the PR line.
    const [{ id: girLineId }] = await ds.query(`SELECT id FROM goods_issue_request_lines WHERE goods_issue_request_id = $1`, [girId]);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: girId, lines: [{ goodsIssueRequestLineId: girLineId, quantity: 1 }] }).expect(201)).body.id;
    for (const gr of [gr2, gr3]) {
      const res = await recallGr(gr);
      expect([res.status, res.body.code]).toEqual([409, 'GR_LINKED_TO_GOODS_ISSUE']);
    }
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issues/${gi}/reject`, { reason: 'x' }).expect(204);
    expect((await recallGr(gr2)).body.code).toBe('GR_LINKED_TO_GOODS_ISSUE'); // REJECTED is not canceled

    // 3. All GIs canceled: back to rule 1.
    await post(pm, `/goods-issues/${gi}/cancel`).expect(204);
    expect((await recallGr(gr2)).status).toBe(204);
    expect((await recallGr(gr1)).body.code).toBe('GR_REFERENCED_BY_GIR');
    expect(await girLine(girId)).toMatchObject({ firstGoodsReceipt: { goodsReceiptId: gr1 }, receivedQuantity: 6 });
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('GIRs and GIs on another PR line never block, even with the same product, warehouse and HĐ', async () => {
    const wh = await isolatedWarehouse('RC7');
    const sc = await contract(50, 50);
    const mine = await prOnPos(sc, 5, [5]);
    const other = await prOnPos(sc, 5, [5]); // same HĐ line, product, warehouse; another PR line
    const grMine = await grFrom(mine.pos[0].poId, mine.pos[0].poLine, 5, wh);
    await grFrom(other.pos[0].poId, other.pos[0].poLine, 5, wh);
    const girOther = await prGir(sc, other.prLine, 1, wh);
    await post(pm, `/goods-issue-requests/${girOther}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${girOther}/approve`).expect(204);
    const [{ id: l }] = await ds.query(`SELECT id FROM goods_issue_request_lines WHERE goods_issue_request_id = $1`, [girOther]);
    await post(pm, '/goods-issues', { goodsIssueRequestId: girOther, lines: [{ goodsIssueRequestLineId: l, quantity: 1 }] }).expect(201);
    expect((await recallGr(grMine)).status).toBe(204); // my PR line has no GIR: nothing to block
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('a GI being created on the GIR meanwhile is serialized with the recall: the recall waits, then sees it (race)', async () => {
    const wh = await isolatedWarehouse('RC8');
    const sc = await contract(50, 50);
    const { prLine, pos: [po1] } = await prOnPos(sc, 10, [10]);
    await grFrom(po1.poId, po1.poLine, 4, wh);
    const gr2 = await grFrom(po1.poId, po1.poLine, 4, wh); // not the first GR
    const girId = await prGir(sc, prLine, 1, wh);
    await post(pm, `/goods-issue-requests/${girId}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${girId}/approve`).expect(204);

    // Hold the GIR row the way GI create does, then add a GI and commit while the recall is waiting on that lock.
    const qr = ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    await qr.query(`SELECT id FROM goods_issue_requests WHERE id = $1 FOR UPDATE`, [girId]);
    let settled = false;
    const pending = recallGr(gr2).then((r) => { settled = true; return r; });
    await new Promise((r) => setTimeout(r, 400));
    expect(settled).toBe(false); // blocked on the GIR lock
    await qr.query(`INSERT INTO goods_issues (document_number, goods_issue_request_id, warehouse_id, created_by) VALUES ('GI-RACE-1', $1, $2, $3)`,
      [girId, wh, pmUser.id]);
    await qr.commitTransaction();
    await qr.release();
    const res = await pending;
    expect([res.status, res.body.code]).toEqual([409, 'GR_LINKED_TO_GOODS_ISSUE']);
    await ds.query(`UPDATE goods_issues SET approval_status = 'CANCELED' WHERE document_number = 'GI-RACE-1'`);
  });

  // ---------- Completion ----------

  it('completion: blocks open GIs, needs a reason when short, frees unissued quota, blocks new GIs (C11–C13, C16, C19–C21)', async () => {
    const sc = await contract(10, 10);
    await receive(hcm, 0, 10, sc);
    const gir = await approvedGir(sc, 0, 10);
    expect((await get(pm, `/goods-issue-requests/${gir.id}`)).executionStatus).toBe('NOT_STARTED');
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.cableLine, quantity: 4 }] })).body.id;
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issues/${gi}/approve`).expect(204);
    expect((await post(pm, `/goods-issue-requests/${gir.id}/recall`, { reason: 'x' })).body.code).toBe('GIR_HAS_GOODS_ISSUES'); // C16
    // COMMON-ACTION-AVAIL-001: the creator sees Thu hồi disabled with the backend reason on the detail; the list hides it.
    expect(await get(pm, `/goods-issue-requests/${gir.id}`)).toMatchObject({ canRecall: false, recallBlockedReason: 'GIR_HAS_GOODS_ISSUES', canCancel: false });
    expect((await get(pm, '/goods-issue-requests?size=100')).items.find((r: { id: number }) => r.id === gir.id)).toMatchObject({ canRecall: false, canCancel: false });
    expect(await get(manager, `/goods-issue-requests/${gir.id}`)).toMatchObject({ canRecall: false, recallBlockedReason: null });

    const draft = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.cableLine, quantity: 1 }] })).body.id;
    expect((await post(manager, `/goods-issue-requests/${gir.id}/complete`, { reason: 'x' })).body.code).toBe('GIR_HAS_OPEN_GOODS_ISSUES'); // C11
    expect(await get(manager, `/goods-issue-requests/${gir.id}`)).toMatchObject({ canComplete: true, completeBlockedReason: 'GIR_HAS_OPEN_GOODS_ISSUES' });
    // PXK list flags follow the detail (giLeaveFlags): the creator may cancel the draft, nobody else.
    const giRow = async (token: string) => (await get(token, '/goods-issues?size=100')).items.find((r: { id: number }) => r.id === draft);
    expect(await giRow(pm)).toMatchObject({ canCancel: true, canRecall: false, step: 'CREATE', approvalRound: expect.any(Number), version: expect.any(Number) });
    expect(await get(pm, `/goods-issues/${draft}`)).toMatchObject({ canCancel: true, canRecall: false });
    expect(await giRow(manager)).toMatchObject({ canCancel: false, canRecall: false });
    await post(pm, `/goods-issues/${draft}/cancel`).expect(204);
    expect(await get(manager, `/goods-issue-requests/${gir.id}`)).toMatchObject({ completeBlockedReason: null });
    expect((await post(manager, `/goods-issue-requests/${gir.id}/complete`)).body.code).toBe('REASON_REQUIRED'); // C20
    await post(manager, `/goods-issue-requests/${gir.id}/complete`, { reason: 'Customer takes 4 only' }).expect(204);

    const detail = await get(pm, `/goods-issue-requests/${gir.id}`);
    expect([detail.approvalStatus, detail.executionStatus]).toEqual(['APPROVED', 'COMPLETED']); // C12
    const quota = await get(pm, `/sales-contracts/${sc.id}/gir-quota`);
    expect(Number(quota.find((q: { salesContractLineId: number }) => q.salesContractLineId === sc.cableLine).usedQuantity)).toBe(4);
    // 6 units are free again for a new GIR on the same HĐ line.
    await post(pm, '/goods-issue-requests', prGirBody(sc, await poDonePr(sc, 0, 6), 0, 6)).expect(201);
    expect((await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, lines: [{ goodsIssueRequestLineId: gir.cableLine, quantity: 1 }] })).body.code).toBe('GIR_COMPLETED'); // C13
  });

  it('INV5.6 J-E2E-01, J-GI-07, J-LC-05: GIR approved before receipt → two warehouses → two GIs → completion; stock, history and trace agree', async () => {
    const west = await isolatedWarehouse('E2E-WEST');
    const east = await isolatedWarehouse('E2E-EAST');
    const sc = await contract(10, 10);
    const { prLine, pos } = await prOnPos(sc, 10, [6, 4]);
    const gir = await prGir(sc, prLine, 10, west);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const approved = await get(pm, `/goods-issue-requests/${gir}`);
    expect(approved.lines[0]).toMatchObject({ firstGoodsReceipt: null, receivedQuantity: 0, warehouseProgress: [] });

    const westGr = await grFrom(pos[0].poId, pos[0].poLine, 6, west);
    // UAT-F03: the warehouse picker lists every warehouse in scope, an unstocked one with 0; Create sources stay stocked only.
    const picker = (token: string) => get(token, `/goods-issues/sources?requestId=${gir}&includeUnstocked=true`);
    const byWarehouse = (rows: { warehouseId: number; availableQuantity: string; remainingQuantity: string }[]) =>
      rows.filter(r => r.warehouseId === west || r.warehouseId === east).map(r => [r.warehouseId, Number(r.availableQuantity), Number(r.remainingQuantity)]);
    expect(byWarehouse(await picker(pm)).sort()).toEqual([[west, 6, 10], [east, 0, 10]].sort());
    expect(byWarehouse(await get(pm, `/goods-issues/sources?requestId=${gir}`))).toEqual([[west, 6, 10]]);
    const [{ id: scoped }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ('e2e-west', 'e2e-west', $1, 'NV kho West') RETURNING id`,
      [await hashPassword('pw-e2e-west')]);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'WAREHOUSE_STAFF'`, [scoped]);
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)`, [scoped, west]);
    expect(new Set((await picker(await login(app, 'e2e-west', 'pw-e2e-west'))).map((r: { warehouseId: number }) => r.warehouseId))).toEqual(new Set([west]));
    await grFrom(pos[1].poId, pos[1].poLine, 4, east);
    const line = await girLine(gir);
    expect(line).toMatchObject({ firstGoodsReceipt: { goodsReceiptId: westGr }, receivedQuantity: 10 });
    expect(line.warehouseProgress.map((w: { warehouseId: number; receivedQuantity: number }) => [w.warehouseId, w.receivedQuantity]).sort())
      .toEqual([[west, 6], [east, 4]].sort());
    expect(await get(pm, `/goods-issue-requests/${gir}`)).toMatchObject({ approvalStatus: 'APPROVED', version: approved.version }); // dynamic source only

    const issue = async (warehouseId: number, quantity: number) => {
      const id = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir, warehouseId, lines: [{ goodsIssueRequestLineId: line.id, quantity }] })
        .expect(201)).body.id as number;
      await post(pm, `/goods-issues/${id}/submit`, { approverId: salesId }).expect(204);
      await post(sales, `/goods-issues/${id}/approve`).expect(204);
      return id;
    };
    const [giWest, giEast] = [await issue(west, 6), await issue(east, 4)];
    expect([...await lotsOf(west), ...await lotsOf(east)].map(({ onHand, reserved }) => [onHand, reserved])).toEqual([[0, 0], [0, 0]]);
    expect(await allocationsOf(giWest)).toEqual([[(await lotsOf(west))[0].id, 6]]);
    expect(await allocationsOf(giEast)).toEqual([[(await lotsOf(east))[0].id, 4]]);
    await post(manager, `/goods-issue-requests/${gir}/complete`).expect(204); // fully issued: no reason needed
    expect(await get(pm, `/goods-issue-requests/${gir}`)).toMatchObject({ executionStatus: 'COMPLETED' });

    // Effective transactions: one IN and one OUT per warehouse, OUT traced to its GI.
    const moves = await ds.query(`SELECT t.warehouse_id AS wh, t.movement_type AS type, t.quantity::float AS qty, t.source_document_type AS doc
      FROM inventory_transactions t JOIN inventory_lots l ON l.warehouse_id = t.warehouse_id AND l.product_id = t.product_id
     WHERE l.purchase_requisition_line_id = $1 ORDER BY t.warehouse_id, t.movement_type`, [prLine]);
    expect(moves).toEqual([west, east].sort((a, b) => a - b).flatMap(wh => [
      { wh, type: 'IN', qty: wh === west ? 6 : 4, doc: 'GR' }, { wh, type: 'OUT', qty: wh === west ? 6 : 4, doc: 'GI' }]));
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);

    // J-LC-05: PR line → two GRs/lots → GIR → two GIs with their lots.
    type Trace = { node: { kind: string; id?: number; readable: boolean; documentNumber: string; status: string }; allocations?: { warehouseId: number; quantity: string }[] }[];
    const trace = async (token: string, entry: string, id: number) =>
      (await http().get('/inventories/line-trace').query({ entry, id }).set(as(token)).expect(200)).body as Trace;
    const full = await trace(pm, 'PR', prLine);
    expect(full.filter(n => n.node.kind === 'GR')).toHaveLength(2);
    expect(full.filter(n => n.node.kind === 'GIR').map(n => n.node.id)).toEqual([gir]);
    expect(full.filter(n => n.node.kind === 'GI').map(n => [n.node.id, n.allocations?.map(a => [a.warehouseId, a.quantity])]).sort())
      .toEqual([[giWest, [[west, '6']]], [giEast, [[east, '4']]]].sort());
    // TRACE-04: a warehouse clerk of WEST reads its own GI; the EAST GI shows only code and status.
    const [{ id: clerk }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ('e2e-clerk', 'e2e-clerk', $1, 'NV kho West') RETURNING id`,
      [await hashPassword('pw-e2e-clerk')]);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'WAREHOUSE_STAFF'`, [clerk]);
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)`, [clerk, west]);
    const clerkToken = await login(app, 'e2e-clerk', 'pw-e2e-clerk');
    const limited = await trace(clerkToken, 'LOT', (await lotsOf(west))[0].id);
    const gis = limited.filter(n => n.node.kind === 'GI').map(n => n.node);
    expect(gis.find(n => n.readable)).toMatchObject({ id: giWest });
    const hidden = gis.find(n => !n.readable)!;
    expect(hidden).toEqual({ kind: 'GI', documentNumber: expect.any(String), status: 'APPROVED', readable: false });
    await http().get(`/goods-issues/${giEast}`).set(as(clerkToken)).expect(403);
  });

  it('INV5.6 J-LC-06: an SN issued from a second warehouse is found with its GI, GIR and HĐ', async () => {
    const north = await isolatedWarehouse('E2E-NORTH');
    const sc = await contract(1, 1);
    const [detail] = await receive(north, 1, 0, sc);
    const gir = await approvedGir(sc, 1, 0, north);
    const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir.id, warehouseId: north,
      lines: [{ goodsIssueRequestLineId: gir.routerLine, quantity: 1, goodsReceiptDetailIds: [detail] }] }).expect(201)).body.id;
    await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issues/${gi}/approve`).expect(204);
    const [{ id: serialId, serial_number: sn }] = await ds.query(`SELECT id, serial_number FROM inventory_serials WHERE goods_receipt_detail_id = $1`, [detail]);
    expect((await get(pm, `/inventories/serial-lookup?q=${sn}`)).map((r: { id: number }) => r.id)).toContain(serialId);
    const found = await get(pm, `/inventories/serial-lookup?serialId=${serialId}`);
    expect(found).toMatchObject({ serialStatus: 'ISSUED' });
    const kinds = JSON.stringify(found);
    for (const id of [gi, gir.id, sc.id]) expect(kinds).toContain(`"id":${id}`);
  });

  it('after all receipts, reservations and issues above, lots reconcile with balances (ADR-0013, no silent drift)', async () => {
    const [{ n }] = await ds.query(`SELECT COUNT(*)::int AS n FROM inventory_transactions WHERE movement_type = 'OUT'`);
    expect(n).toBeGreaterThan(0); // the scenarios above did issue stock
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('reconciliation flags each kind of drift (corruptions run in a rolled-back transaction)', async () => {
    const flagged = async (corrupt: string, params: unknown[] = []) => {
      let names: string[] = [];
      await ds.transaction(async (m) => {
        await m.query(corrupt, params);
        names = [...new Set((await m.query(RECONCILE_SQL)).map((r: { check_name: string }) => r.check_name))].sort() as string[];
        throw new Error('rollback');
      }).catch((e: Error) => { if (e.message !== 'rollback') throw e; });
      return names;
    };
    const [bulk] = await ds.query(`SELECT i.id FROM inventories i JOIN products p ON p.id = i.product_id WHERE NOT p.is_serial_tracked AND i.on_hand_quantity > i.reserved_quantity LIMIT 1`);
    expect(await flagged(`UPDATE inventories SET on_hand_quantity = on_hand_quantity + 1 WHERE id = $1`, [bulk.id])).toEqual(['ON_HAND']);
    expect(await flagged(`UPDATE inventories SET reserved_quantity = reserved_quantity + 1 WHERE id = $1`, [bulk.id])).toEqual(['RESERVED']);
    expect(await flagged(`UPDATE inventory_serials SET status = 'ISSUED' WHERE id = (SELECT min(id) FROM inventory_serials WHERE status = 'IN_STOCK')`))
      .toEqual(['SERIALS']);
    expect(await flagged(`DELETE FROM inventory_lots WHERE id = (SELECT min(id) FROM inventory_lots WHERE id NOT IN (SELECT inventory_lot_id FROM goods_issue_line_allocations))`))
      .toEqual(['GR_LINE', 'ON_HAND']);
    expect(await flagged(`UPDATE inventory_lots SET on_hand_quantity = on_hand_quantity - 1 WHERE id = (SELECT min(id) FROM inventory_lots WHERE on_hand_quantity > reserved_quantity
      AND product_id IN (SELECT id FROM products WHERE NOT is_serial_tracked))`)).toEqual(['LOT', 'ON_HAND']);
    expect(await flagged(`UPDATE goods_issue_line_allocations SET quantity = quantity + 1 WHERE id = (SELECT min(a.id) FROM goods_issue_line_allocations a
      JOIN goods_issue_lines l ON l.id = a.goods_issue_line_id JOIN products p ON p.id = l.product_id AND NOT p.is_serial_tracked)`)).toEqual(['ALLOCATION', 'LOT']);
    expect(await flagged(`UPDATE inventory_transactions SET quantity = quantity + 1 WHERE id = (SELECT min(id) FROM inventory_transactions WHERE movement_type = 'OUT')`))
      .toEqual(['GI_LINE', 'ON_HAND']);
    expect(await flagged(
      `INSERT INTO inventory_transactions (warehouse_id, product_id, movement_type, quantity, source_document_type, source_line_id)
       SELECT warehouse_id, product_id, 'IN', 1, 'ADJUSTMENT', 1 FROM inventories WHERE id = $1`, [bulk.id])).toEqual(['MOVEMENT_SOURCE']);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]); // untouched after the rollbacks
  });

  // ---------- INV2.4 QTY-001 (03 §1e, 05 I-QT-*) ----------

  it('INV2.4 I-QT-01/03/06: positive with ≤ 2 decimals at HĐ, PR, GIR and GI; serial-tracked lines take whole numbers', async () => {
    const svc = app.get(SalesContractsService);
    const proc = app.get(ProcurementService);
    const [{ id: cust }] = await ds.query(`INSERT INTO customers (code, name) VALUES ('QTY-C', 'C') RETURNING id`);
    for (const quantity of [1.255, 0, -1, 1000000000, 999999999.999]) {
      await expect(svc.create(pmUser, { intent: 'DRAFT', name: 'QTY', contractDate: '2026-11-30', customerId: cust, responsibleSalesUserId: salesId, requestKey: crypto.randomUUID(),
        lines: [{ itemCode: 'C', itemName: 'Cable', unitOfMeasureId: pcs, quantity }] })).rejects.toMatchObject({ code: 'SC_LINE_QUANTITY_INVALID' });
    }
    // BA02 bounds, stored exactly: min 0.01, max 999999999.99 (non-SN); SN 1 … 999999999 whole only.
    const maxSc = await svc.create(pmUser, { intent: 'DRAFT', name: 'QTY', contractDate: '2026-11-30', customerId: cust, responsibleSalesUserId: salesId,
      requestKey: crypto.randomUUID(), lines: [{ itemCode: 'C', itemName: 'Cable', unitOfMeasureId: pcs, quantity: 999999999.99 }] });
    expect((await ds.query('SELECT quantity::text AS q FROM sales_contract_lines WHERE sales_contract_id = $1', [maxSc.id]))[0].q).toBe('999999999.99');
    for (const ok of ['0.01', '1', '999999999', '999999999.99', 999999999.99]) expect(isQuantity(ok)).toBe(true);
    for (const bad of ['0', '-0.01', '0.001', '2.999', '1000000000', '999999999.999', 1e9]) expect(isQuantity(bad)).toBe(false);
    expect(quantityHundredths('999999999.99') * 90000).toBeLessThan(Number.MAX_SAFE_INTEGER); // 90k max lines summed stay exact
    expect(() => quantityHundredths(1e17)).toThrow(/outside exact integer arithmetic/);
    expect(sumHundredths(['0.1', 0.2, '999999999.99'])).toBe(100000000029);
    expect(() => sumHundredths(Array(100000).fill('999999999.99'))).toThrow(/total is outside exact integer arithmetic/);
    const sc = await contract(10, 10.25);
    const prLine = (productId: number, quantity: number | string) =>
      ({ ...prFixturePrice, salesContractLineId: productId === router ? sc.routerLine : sc.cableLine, productId, quantity });
    const createPr = (line: object) => proc.createPurchaseRequisition(pmUser, sc.id, [line as never], undefined, undefined, undefined, prFixtureHeader);
    for (const quantity of [1.5, 0.25]) await expect(createPr(prLine(router, quantity))).rejects.toMatchObject({ code: 'SERIAL_QUANTITY_NOT_INTEGER' });
    for (const quantity of [10.255, '10.255', 0, '0.00', -1, '1e2', 1000000000, '999999999.999', 0.001]) await expect(createPr(prLine(cable, quantity))).rejects.toMatchObject({ code: 'PR_INVALID_LINE' });
    const pr = await createPr(prLine(cable, '0.01'));
    expect((await ds.query('SELECT quantity FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [pr.id]))[0].quantity).toBe('0.01');

    const source = await poDonePr(sc, 2, 2.75);
    const gir = (lines: object[]) => post(pm, '/goods-issue-requests', { salesContractId: sc.id, lines });
    expect((await gir([{ purchaseRequisitionLineId: source.routerLine, quantity: 1.5 }]).expect(422)).body.code).toBe('SERIAL_QUANTITY_NOT_INTEGER');
    for (const quantity of [2.755, 0, -1, 1000000000]) await gir([{ purchaseRequisitionLineId: source.cableLine, quantity }]).expect(400);
    const ok = (await gir([{ purchaseRequisitionLineId: source.routerLine, quantity: 2 }, { purchaseRequisitionLineId: source.cableLine, quantity: 2.75 }]).expect(201)).body.id;
    expect((await get(pm, `/goods-issue-requests/${ok}`)).lines.map((l: { quantity: string }) => l.quantity).sort()).toEqual(['2', '2.75']);

    await receive(hcm, 2, 0, sc);
    const routerGir = await approvedGir(sc, 2, 0);
    const res = await post(pm, '/goods-issues', { goodsIssueRequestId: routerGir.id, lines: [{ goodsIssueRequestLineId: routerGir.routerLine, quantity: 1.5 }] });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('SERIAL_QUANTITY_NOT_INTEGER');
  });

  it('INV2.4 I-QT-02/08: 10.25 non-SN flows PR → PO → GRR → GR → GIR → GI exactly; lots 0.1 + 0.2 issue 0.3 without float drift', async () => {
    const wh = await isolatedWarehouse('QTY1');
    const sc = await contract(50, 50);
    const { prLine, lots: [lot1, lot2, lot3] } = await boughtLots(wh, sc, 10.25, [0.1, 0.2, 9.95], [[0, 0.1], [1, 0.2], [2, 9.95]]);
    expect((await ds.query('SELECT received_quantity AS q FROM inventory_lots WHERE id = ANY($1) ORDER BY id', [[lot1, lot2, lot3]])).map((r: { q: string }) => r.q))
      .toEqual(['0.1', '0.2', '9.95']);
    const gir = await prGir(sc, prLine, 2.55, wh);
    await post(pm, `/goods-issue-requests/${gir}/submit`, { approverId: salesId }).expect(204);
    await post(sales, `/goods-issue-requests/${gir}/approve`).expect(204);
    const line = (await girLine(gir)).id;
    const issue = async (quantity: number, lots: [number, number][]) => {
      const gi = (await post(pm, '/goods-issues', { goodsIssueRequestId: gir, lines: [{ goodsIssueRequestLineId: line, quantity,
        lots: lots.map(([inventoryLotId, q]) => ({ inventoryLotId, quantity: q })) }] }).expect(201)).body.id;
      await post(pm, `/goods-issues/${gi}/submit`, { approverId: salesId }).expect(204);
      return gi as number;
    };
    // 2.26 > 2.55 − 0.3 remaining: refused at create, exact decimal comparison.
    const first = await issue(0.3, [[lot1, 0.1], [lot2, 0.2]]);
    expect((await post(pm, '/goods-issues', { goodsIssueRequestId: gir, lines: [{ goodsIssueRequestLineId: line, quantity: 2.26,
      lots: [{ inventoryLotId: lot3, quantity: 2.26 }] }] }).expect(422)).body.code).toBe('GIR_QUANTITY_EXCEEDED');
    const second = await issue(2.25, [[lot3, 2.25]]);
    const movements = `/inventories/transactions?warehouseId=${wh}&productId=${cable}&movementType=OUT`;
    expect(await get(pm, movements)).toEqual({ canViewPrice: true, items: [], total: 0 });
    expect(await ds.query('SELECT on_hand_quantity AS h, reserved_quantity AS r FROM inventories WHERE warehouse_id = $1 AND product_id = $2', [wh, cable]))
      .toEqual([{ h: '10.25', r: '2.55' }]);
    await post(sales, `/goods-issues/${first}/approve`).expect(204);
    await post(sales, `/goods-issues/${second}/approve`).expect(204);
    expect(await get(pm, movements)).toMatchObject({ total: 2, items: [
      { documentId: second, quantity: '2.25' }, { documentId: first, quantity: '0.3' },
    ] });
    const lotHistory = `/inventories/transactions?warehouseId=${wh}&lotId=${lot1}`;
    expect(await get(pm, lotHistory)).toMatchObject({ total: 2, items: [
      { documentId: first, movementType: 'OUT', quantity: '0.1' }, { movementType: 'IN', quantity: '0.1' },
    ] });
    const staff = await login(app, 'warehouse-staff', 'role-users-test');
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id)
      SELECT id, $1 FROM users WHERE username = 'warehouse-staff'`, [wh]);
    expect(await get(staff, lotHistory)).toMatchObject({ total: 2, items: [
      { documentId: first, movementType: 'OUT', documentNumber: expect.stringMatching(/^GI-/) },
      { movementType: 'IN', quantity: '0.1' },
    ] });
    await http().get(`/goods-issues/${first}`).set(as(staff)).expect(200);
    expect(await ds.query('SELECT on_hand_quantity AS h, reserved_quantity AS r FROM inventories WHERE warehouse_id = $1 AND product_id = $2', [wh, cable]))
      .toEqual([{ h: '7.70', r: '0.00' }]);
    expect((await ds.query('SELECT on_hand_quantity AS q FROM inventory_lots WHERE id = ANY($1) ORDER BY id', [[lot1, lot2, lot3]])).map((r: { q: string }) => r.q))
      .toEqual(['0.0', '0.0', '7.70']);
    expect((await ds.query(`SELECT x.quantity FROM goods_issue_line_lots x JOIN goods_issue_lines l ON l.id = x.goods_issue_line_id WHERE l.goods_issue_id = $1 ORDER BY x.id`, [first]))
      .map((r: { quantity: string }) => r.quantity)).toEqual(['0.1', '0.2']);
    expect(await ds.query(RECONCILE_SQL)).toEqual([]);
  });

  it('INV2.4 I-QT-07: mapping a temporary item checks the quantity against the target SN flag at PO and GRR; a refusal changes nothing', async () => {
    const proc = app.get(ProcurementService);
    const sc = await contract(10, 10);
    const [{ id: temp }] = await ds.query(`INSERT INTO temporary_products (code, name) VALUES ('QTY-TMP', 'QTY temporary') RETURNING id`);
    /** A DONE PR with one temporary line of `qty` and a DRAFT PO ordering it all. */
    const tempPo = async (qty: number) => {
      const pr = await proc.createPurchaseRequisition(pmUser, sc.id, [{ ...prFixturePrice, temporaryProductId: temp, brandId: 1, unitOfMeasureId: pcs, quantity: qty }],
        'MATERIAL', undefined, undefined, prFixtureHeader);
      await proc.submitPr(pr.id, pmUser, await prSubmission(ds, pr.id, 'PM'));
      for (const username of ['pm-head', 'purchaser']) {
        const [{ id }] = await ds.query('SELECT id FROM users WHERE username = $1', [username]);
        await proc.actOnPr(pr.id, (await app.get(IdentityService).loadCurrentUser(id))!, username === 'pm-head' ? 'approve' : 'receive', await prContext(ds, pr.id));
      }
      const [{ id: prLine }] = await ds.query('SELECT id FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [pr.id]);
      const po = await proc.createPurchaseOrder(pmUser, prFixturePrice.supplierId, [{ sourceLineId: prLine, quantity: qty }]);
      return { po: po.id as number, prLine: prLine as number };
    };
    const mapPo = async (po: number, productId: number) => {
      const d = await get(pm, `/purchase-orders/${po}`);
      return patch(pm, `/purchase-orders/${po}`, { version: d.version, lines: [{ id: d.lines[0].id, quantity: Number(d.lines[0].quantity),
        productChange: { fromProductId: null, productId, reason: 'QTY-001' } }] });
    };
    for (const [qty, productId, status] of [[2, router, 204], [2.5, router, 422], [0.25, router, 422], [2.5, cable, 204], [2.75, cable, 204]] as const) {
      const { po, prLine } = await tempPo(qty);
      const before = await get(pm, `/purchase-orders/${po}`);
      const res = await mapPo(po, productId);
      expect([qty, productId === router ? 'SN' : 'non-SN', res.status]).toEqual([qty, productId === router ? 'SN' : 'non-SN', status]);
      const after = await get(pm, `/purchase-orders/${po}`);
      if (status === 422) {
        expect(res.body.code).toBe('SERIAL_QUANTITY_NOT_INTEGER');
        expect(after).toMatchObject({ version: before.version, lines: [{ productId: null, quantity: before.lines[0].quantity }] });
        expect(await ds.query('SELECT 1 FROM purchase_requisition_line_products WHERE purchase_requisition_line_id = $1', [prLine])).toEqual([]);
      } else {
        expect(after.lines[0]).toMatchObject({ productId, quantity: String(qty) });
      }
    }
    // GRR: the PO keeps the temporary item; the GRR line of 1.5 cannot be mapped to the SN router, but can to the cable.
    const { po } = await tempPo(3);
    await completePoAs(app, ds, po, pmUser, salesUser);
    const [{ id: poLine }] = await ds.query('SELECT id FROM purchase_order_lines WHERE purchase_order_id = $1', [po]);
    const grr = (await post(pm, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcm, lines: [{ sourceLineId: poLine, quantity: 1.5 }] }).expect(201)).body.id;
    const mapGrr = async (productId: number) => {
      const d = await get(pm, `/goods-receipt-requests/${grr}`);
      return patch(pm, `/goods-receipt-requests/${grr}`, { version: d.version, lines: [{ id: d.lines[0].id, sourceLineId: poLine, quantity: 1.5,
        productChange: { fromProductId: null, productId, reason: 'QTY-001' } }] });
    };
    const refused = await mapGrr(router);
    expect([refused.status, refused.body.code]).toEqual([422, 'SERIAL_QUANTITY_NOT_INTEGER']);
    expect((await get(pm, `/goods-receipt-requests/${grr}`)).lines[0]).toMatchObject({ productId: null, quantity: '1.5' });
    expect((await mapGrr(cable)).status).toBe(204);
    // Backend re-check at Submit: the target turned serial tracked after the save (not stock-used yet) → refused, never rounded.
    await ds.query('UPDATE products SET is_serial_tracked = true WHERE id = $1', [cable]);
    try {
      expect((await post(pm, `/goods-receipt-requests/${grr}/submit`, { ...await grrContext(ds, grr), approverId: salesId }).expect(422)).body.code).toBe('SERIAL_QUANTITY_NOT_INTEGER');
    } finally {
      await ds.query('UPDATE products SET is_serial_tracked = false WHERE id = $1', [cable]);
    }
  });

  it('INV2.4 M7 I-QT-05: preflight stops on a third decimal or a fractional SN line, lists them and changes nothing; down/up keeps data', async () => {
    const migration = new QuantityPrecision1735776000000();
    const run = (direction: 'up' | 'down') => ds.transaction(m => migration[direction](m.queryRunner!));
    const scale = async () => (await ds.query(`SELECT DISTINCT numeric_scale AS s FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY($1) AND column_name LIKE '%quantity'`,
    [['purchase_requisition_lines', 'inventories', 'goods_issue_lines', 'inventory_lots']])).map((r: { s: number }) => r.s);
    const fractional = ['goods_issue_lines', 'goods_issue_line_lots'];
    const sc = await contract(5, 5);
    const pr = await poDonePr(sc, 2, 0);
    await receive(hcm, 0, 1, sc);
    await cableGi(hcm, 1, sc); // at least one GI line exists
    await ds.query('UPDATE goods_issue_lines SET quantity = quantity + 0.5 WHERE id = (SELECT max(id) FROM goods_issue_lines)');
    const saved: Record<string, { id: number; quantity: string }[]> = {};
    for (const t of fractional) saved[t] = await ds.query(`SELECT id, quantity FROM ${t} WHERE quantity <> trunc(quantity)`);
    // Down widens back without loss but refuses to restore the whole-number GI CHECKs over a fractional issue.

    await expect(run('down')).rejects.toThrow(/Cannot restore goods_issue_lines_quantity_check: goods_issue_lines id=\d+ has quantity \d+\.\d+;/);
    expect(await scale()).toEqual([null]);
    for (const t of fractional) await ds.query(`UPDATE ${t} SET quantity = ceil(quantity) WHERE quantity <> trunc(quantity)`);
    await run('down');
    expect(await scale()).toEqual([3]);

    const [{ id: balance, on_hand_quantity: onHand }] = await ds.query('SELECT id, on_hand_quantity FROM inventories ORDER BY id LIMIT 1');
    await ds.query('UPDATE purchase_requisition_lines SET quantity = 2.5 WHERE id = $1', [pr.routerLine]);
    await ds.query('UPDATE inventories SET on_hand_quantity = on_hand_quantity + 0.005 WHERE id = $1', [balance]);
    const [{ id: scLine, quantity: scQty }] = await ds.query('SELECT id, quantity FROM sales_contract_lines ORDER BY id LIMIT 1');
    await ds.query('UPDATE sales_contract_lines SET quantity = 1000000000 WHERE id = $1', [scLine]);
    const error = await run('up').then(() => null, (e: Error) => e.message);
    expect(error).toContain(`sales_contract_lines.quantity id=${scLine} value=1000000000.000 (above 999999999.99)`);
    expect(error).toContain(`purchase_requisition_lines.quantity id=${pr.routerLine} value=2.500 product=RT-1 (serial tracked, not whole)`);
    expect(error).toContain(`inventories.on_hand_quantity id=${balance} value=${(Number(onHand) + 0.005).toFixed(3)} (more than 2 decimals)`);
    expect(await scale()).toEqual([3]); // rolled back, nothing rounded
    expect((await ds.query('SELECT quantity FROM purchase_requisition_lines WHERE id = $1', [pr.routerLine]))[0].quantity).toBe('2.500');
    // The business corrects the data; the migration then keeps every value.
    await ds.query('UPDATE purchase_requisition_lines SET quantity = 2 WHERE id = $1', [pr.routerLine]);
    await ds.query('UPDATE inventories SET on_hand_quantity = $2 WHERE id = $1', [balance, onHand]);
    await ds.query('UPDATE sales_contract_lines SET quantity = $2 WHERE id = $1', [scLine, scQty]);
    await run('up');
    expect(await scale()).toEqual([null]);
    expect((await ds.query('SELECT on_hand_quantity FROM inventories WHERE id = $1', [balance]))[0].on_hand_quantity).toBe(Number(onHand).toFixed(2));
    for (const t of fractional) for (const r of saved[t]) await ds.query(`UPDATE ${t} SET quantity = $2 WHERE id = $1`, [r.id, r.quantity]);
    // Down never loses an aggregate the old numeric(18,3) cannot hold: it stops before any change.
    await ds.query('UPDATE inventories SET on_hand_quantity = 1000000000000000 WHERE id = $1', [balance]);

    await expect(run('down')).rejects.toThrow(`Cannot narrow inventories.on_hand_quantity to numeric(18,3): id=${balance} has 1000000000000000; nothing was changed`);
    expect(await scale()).toEqual([null]);
    expect((await ds.query('SELECT on_hand_quantity::text AS q FROM inventories WHERE id = $1', [balance]))[0].q).toBe('1000000000000000');
    await ds.query('UPDATE inventories SET on_hand_quantity = $2 WHERE id = $1', [balance, onHand]);
  });

  it('INV2.4 I-QT-03 BA01/BA02: direct SQL with a third decimal or above the line maximum is rejected by the database, never rounded', async () => {
    const qr = ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      /** Runs one UPDATE in a savepoint: the CHECK it violated, or null when stored (then the stored text). */
      const attempt = async (table: string, column: string, id: number, value: string) => {
        await qr.query('SAVEPOINT qty');
        try {
          await qr.query(`UPDATE ${table} SET ${column} = $2::numeric WHERE id = $1`, [id, value]);
          const [{ v }] = await qr.query(`SELECT ${column}::text AS v FROM ${table} WHERE id = $1`, [id]);
          return { stored: v as string };
        } catch (e) {
          return { rejected: (e as { constraint?: string }).constraint };
        } finally {
          await qr.query('ROLLBACK TO SAVEPOINT qty');
        }
      };
      const firstId = async (table: string) => {
        const [row] = await qr.query(`SELECT id FROM ${table} ORDER BY id LIMIT 1`);
        expect([table, row]).toEqual([table, expect.objectContaining({ id: expect.any(Number) })]);
        return row.id as number;
      };
      for (const [table, column] of LINE_QUANTITY_COLUMNS) {
        const id = await firstId(table);
        for (const value of ['1.255', '0.001', '2.999', '1000000000', '999999999.991']) {
          expect([table, value, await attempt(table, column, id, value)]).toEqual([table, value, { rejected: qtyCheckName(table, column) }]);
        }
      }
      for (const [table, column] of AGGREGATE_QUANTITY_COLUMNS) {
        const id = await firstId(table);
        // Balances: no line maximum, but a third decimal is refused (reserved ≤ on hand may fire first; either way not stored).
        await qr.query('SAVEPOINT agg');
        await expect(qr.query(`UPDATE ${table} SET ${column} = ${column} + 0.001 WHERE id = $1`, [id])).rejects.toThrow(/violates check constraint/);
        await qr.query('ROLLBACK TO SAVEPOINT agg');
        expect(await attempt(table, column, id, '1000000000')).not.toEqual({ rejected: qtyCheckName(table, column) });
      }
      // Valid values are stored exactly as given (a non-SN line; the product rule lives in the API).
      const line = await firstId('sales_contract_lines');
      for (const value of ['1.25', '0.01', '999999999.99']) {
        expect(await attempt('sales_contract_lines', 'quantity', line, value)).toEqual({ stored: value });
      }
    } finally {
      await qr.rollbackTransaction();
      await qr.release();
    }
  });
});
