import { grAssigneeAt, grContext, grrContext } from './test-utils';
import { grrInvoiced } from './test-utils';
import { scBody, activateContract } from './test-utils';
import { completePo, poContext, readyPo } from './test-utils';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bootTestApp, login, PCS_UOM_ID as pcs, pmAssignment, attachContractFile, scSaveBody } from './test-utils';
import { prFixturePrice, pricedPr, prContext, prSubmission } from './test-utils';

/** Editing HĐ (DRAFT) and PR/PO/GRR (DRAFT/REJECTED): limits, versions, RBAC, warehouse scope, history (IM18). */
describe('Document editing (integration)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let approver: string;
  let approverId: number;
  let adminId: number;
  let hcmId: number;
  let p1: number;
  let p2: number;
  let customerId: number;
  let customer2: number;
  let supplierId: number;

  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const post = (t: string, url: string, raw: object = {}, body: object = grrInvoiced(url, raw)) => http().post(url).set(as(t)).send((url === '/purchase-requisitions' && 'lines' in body && Array.isArray(body.lines) ? pricedPr({ ...body, lines: body.lines }) : body));
  const patch = (t: string, url: string, body: object) => http().patch(url).set(as(t)).send(body);
  const get = (t: string, url: string) => http().get(url).set(as(t));

  beforeAll(async () => {
    process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';
    ({ app, ds } = await bootTestApp());
    await ds.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT u.id, r.id FROM users u CROSS JOIN roles r WHERE u.username = $1 AND r.code = 'SALES'`, [process.env.SEED_ADMIN_USERNAME]);
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    approver = await login(app, process.env.SEED_APPROVER_USERNAME!, process.env.SEED_APPROVER_PASSWORD!);
    approverId = (await get(approver, '/auth/me')).body.id;
    adminId = (await get(admin, '/auth/me')).body.id;
    [{ id: hcmId }] = await ds.query(`SELECT id FROM warehouses WHERE code = 'HCM'`);
    const [{ id: pcs }] = await ds.query(`SELECT id FROM units_of_measure WHERE code = 'PCS'`);
    const [{ id: box }] = await ds.query(`INSERT INTO units_of_measure (code, name) VALUES ('BOX', 'Hộp') RETURNING id`);
    p1 = (await post(admin, '/products', { brandId: 1, partNumber: 'PN-E1', name: 'Switch', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
    p2 = (await post(admin, '/products', { brandId: 1, partNumber: 'PN-E2', name: 'Cable', unitOfMeasureId: box, isSerialTracked: false }).expect(201)).body.id;
    customerId = (await post(admin, '/customers', { code: 'EC1', name: 'Customer 1' }).expect(201)).body.id;
    customer2 = (await post(admin, '/customers', { code: 'EC2', name: 'Customer 2' }).expect(201)).body.id;
    supplierId = prFixturePrice.supplierId;
  });

  afterAll(async () => {
    await app?.close();
  });

  const scLine = (quantity: number, itemCode = 'SW') => ({ itemCode, itemName: `Item ${itemCode}`, unitOfMeasureId: pcs, quantity });

  async function activeContract(qty = 10) {
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: adminId, lines: [scLine(qty)] })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, admin, sc);
    const [line] = (await get(admin, `/sales-contracts/${sc}`).expect(200)).body.lines;
    return { sc: sc as number, lineId: line.id as number };
  }

  async function approved(path: string, id: number) {
    if (path === 'purchase-requisitions') {
      await post(admin, `/${path}/${id}/submit`, await prSubmission(ds, id)).expect(204);
      await post(await login(app, 'sales-head', 'role-users-test'), `/${path}/${id}/approve`, await prContext(ds, id)).expect(204);
      await post(await login(app, 'purchaser', 'role-users-test'), `/${path}/${id}/receive`, await prContext(ds, id)).expect(204);
      return;
    }
    if (path === 'purchase-orders') return completePo(app, ds, admin, approver, approverId, id);
    if (path === 'goods-receipts') {
      await grAssigneeAt(ds, id, approverId);
      await post(admin, `/${path}/${id}/submit`, { ...await grContext(ds, id), reviewerId: approverId, approverId }).expect(204);
      await post(approver, `/${path}/${id}/review`, { ...await grContext(ds, id), details: [] }).expect(204);
      await post(approver, `/${path}/${id}/approve`, await grContext(ds, id)).expect(204);
      return;
    }
    const context = path === 'goods-receipt-requests' ? await grrContext(ds, id) : {};
    await post(admin, `/${path}/${id}/submit`, { ...context, approverId }).expect(204);
    await post(approver, `/${path}/${id}/approve`, path === 'goods-receipt-requests' ? await grrContext(ds, id) : {}).expect(204);
  }

  /** Approved PR (qty) → its line id. */
  async function approvedPrLine(qty = 10) {
    const { sc, lineId } = await activeContract(qty);
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId: p1, quantity: qty }] }).expect(201)).body.id;
    await approved('purchase-requisitions', pr);
    return (await get(admin, `/purchase-requisitions/${pr}`)).body.lines[0].id as number;
  }

  async function approvedPo(qty = 10) {
    const prLine = await approvedPrLine(qty);
    const po = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: qty }] }).expect(201)).body.id;
    await approved('purchase-orders', po);
    return { po: po as number, poLine: (await get(admin, `/purchase-orders/${po}`)).body.lines[0].id as number };
  }

  it('responsible sales: required on every save, editable while DRAFT, locked once ACTIVE (C83, C83a, C83b, CT17)', async () => {
    const sales = await login(app, 'sales', 'role-users-test');
    const pm = await login(app, 'pm', 'role-users-test');
    const salesId = (await get(sales, '/auth/me')).body.id;
    const [{ id: pmId }] = await ds.query(`SELECT id FROM users WHERE username = 'pm'`);

    const candidates = (await get(admin, '/sales-contracts/assignment-candidates').expect(200)).body.items.map((u: { id: number }) => u.id);
    expect(candidates).toEqual(expect.arrayContaining([salesId, adminId]));
    expect(candidates).not.toContain(pmId); // PM cannot manage HĐ, so cannot be responsible sales
    await get(pm, '/sales-contracts/assignment-candidates').expect(403);

    // OA6.5a (03 §9.1): the responsible Sales is required on every save, draft included.
    await post(sales, '/sales-contracts', scBody({ customerId, lines: [scLine(1)] })).expect(400);
    const sc = (await post(sales, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: salesId, lines: [scLine(1)] })).expect(201)).body.id;
    const save = (t: string, changes: Record<string, unknown>) => ({ // not a thenable: callers chain .expect(status)
      expect: async (status: number) => {
        const r = await http().put(`/sales-contracts/${sc}`).set(as(t)).send(await scSaveBody(app, admin, sc, changes));
        expect([r.status, r.body.code]).toEqual([status, r.body.code]);
        return r;
      },
    });

    // Ineligible user is rejected on create and edit.
    expect((await post(sales, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: pmId, lines: [scLine(1)] })).expect(422)).body.code)
      .toBe('RESPONSIBLE_SALES_INVALID');
    expect((await (await save(sales, { responsibleSalesUserId: pmId })).expect(422)).body.code).toBe('RESPONSIBLE_SALES_INVALID');

    // C83b: without SALES_CONTRACT.CREATE the responsible sales cannot be changed.
    await (await save(pm, { responsibleSalesUserId: adminId })).expect(403);

    // C83: change it while DRAFT (sales → admin → sales; the creator keeps H-01), never clear it, then activate.
    await (await save(sales, { responsibleSalesUserId: adminId })).expect(204);
    await (await save(sales, { responsibleSalesUserId: salesId, lines: [scLine(2)] })).expect(204);
    let d = (await get(sales, `/sales-contracts/${sc}`)).body;
    expect(d.responsibleSalesUserId).toBe(salesId);
    expect(Number(d.lines[0].quantity)).toBe(2);
    await (await save(sales, { responsibleSalesUserId: null })).expect(400);
    await attachContractFile(ds, sc);
    await activateContract(app, ds, sales, sc);
    d = (await get(sales, `/sales-contracts/${sc}`)).body;
    expect(d).toMatchObject({ status: 'ACTIVE', responsibleSalesUserId: salesId, responsibleSalesName: 'Nhân viên Sales' });
    expect((await get(sales, '/sales-contracts')).body.find((r: { id: number }) => r.id === sc).responsibleSalesName).toBe('Nhân viên Sales');

    // C83a: locked once ACTIVE.
    expect((await (await save(sales, { responsibleSalesUserId: adminId })).expect(409)).body.code).toBe('INVALID_STATUS');

    // DB guard: an ACTIVE contract cannot lose its responsible sales.
    await expect(ds.query(`UPDATE sales_contracts SET responsible_sales_user_id = NULL WHERE id = $1`, [sc])).rejects.toThrow(/chk_sales_contracts_responsible_sales/);
  });

  it('HĐ DRAFT: edit customer and lines in place, keep number and line ids; ACTIVE is locked (03 §9.1, G10)', async () => {
    const [{ id: salesId }] = await ds.query(`SELECT id FROM users WHERE username = 'sales'`);
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: salesId, lines: [scLine(5, 'A'), scLine(3, 'B')] })).expect(201)).body.id;
    const before = (await get(admin, `/sales-contracts/${sc}`)).body;
    const [a, b] = before.lines;
    const sales = await login(app, 'sales', 'role-users-test');
    const pm = await login(app, 'pm', 'role-users-test');
    const base = await scSaveBody(app, admin, sc);
    const save = (t: string, body: object) => http().put(`/sales-contracts/${sc}`).set(as(t)).send(body);
    await save(pm, { ...base, lines: [scLine(1)] }).expect(403); // PM cannot edit HĐ (04 §2)

    await save(sales, { ...base, customerId: customer2, lines: [{ id: a.id, ...scLine(7, 'A2') }, { id: b.id, ...scLine(3, 'B') }, scLine(2, 'C')] }).expect(204);
    const after = (await get(admin, `/sales-contracts/${sc}`)).body;
    expect(after).toMatchObject({ documentNumber: before.documentNumber, customerName: 'Customer 2', version: before.version + 1, updatedByName: 'Nhân viên Sales' });
    expect(after.lines.map((l: { id: number; itemCode: string; quantity: string }) => [l.id === a.id || l.id === b.id, l.itemCode, Number(l.quantity)]))
      .toEqual([[true, 'A2', 7], [true, 'B', 3], [false, 'C', 2]]);

    expect((await save(sales, { ...base, lines: [scLine(1)] }).expect(409)).body.code).toBe('STALE_VERSION');
    expect((await save(sales, { ...base, version: after.version, lines: [...after.lines.map((l: { id: number }) => ({ id: l.id, ...scLine(1) })), { id: 999999, ...scLine(1) }] }).expect(409)).body.code)
      .toBe('LINE_NOT_EDITABLE');
    await attachContractFile(ds, sc);
    await activateContract(app, ds, sales, sc);
    const active = (await get(admin, `/sales-contracts/${sc}`)).body;
    expect((await save(sales, { ...base, version: active.version }).expect(409)).body.code).toBe('INVALID_STATUS');
  });

  it('PR: creator edits DRAFT (product → UoM snapshot); REJECTED stays REJECTED until resubmitted and approved again', async () => {
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: adminId, lines: [scLine(10, 'A'), scLine(10, 'B')] })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, admin, sc);
    const [lineId, lineB] = (await get(admin, `/sales-contracts/${sc}`)).body.lines.map((l: { id: number }) => l.id);
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId: p1, quantity: 3 }] }).expect(201)).body.id;
    let d = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    await patch(admin, `/purchase-requisitions/${pr}`, {
      version: d.version, lines: [{ ...prFixturePrice, id: d.lines[0].id, salesContractLineId: lineId, productId: p2, quantity: 4 }, { ...prFixturePrice, salesContractLineId: lineB, productId: p1, quantity: 1 }],
    }).expect(204);
    d = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect(d.lines.map((l: { partNumber: string; uom: string; quantity: string }) => [l.partNumber, l.uom, Number(l.quantity)])).toEqual([['PN-E2', 'BOX', 4], ['PN-E1', 'PCS', 1]]);
    expect(d.approvalStatus).toBe('DRAFT');

    // Only the creator edits; the assigned approver never does (E06). OA3.3b: PR.CREATE scope is checked before the
    // creator rule, so the approver (ADMIN: C R O T, none matches) is refused on permission.
    expect((await patch(approver, `/purchase-requisitions/${pr}`, { version: d.version, lines: [{ salesContractLineId: lineId, productId: p1, quantity: 1 }] }).expect(403)).body.detail)
      .toBe('Missing permission: PR.CREATE');
    await post(admin, `/purchase-requisitions/${pr}/submit`, await prSubmission(ds, pr)).expect(204);
    d = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect((await patch(admin, `/purchase-requisitions/${pr}`, { version: d.version, lines: [{ salesContractLineId: lineId, productId: p1, quantity: 1 }] }).expect(409)).body.code)
      .toBe('INVALID_STATUS'); // C18 equivalent: recall first
    await post(await login(app, 'sales-head', 'role-users-test'), `/purchase-requisitions/${pr}/reject`, { ...await prContext(ds, pr), reason: 'Sai mã' }).expect(204);
    d = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    await patch(admin, `/purchase-requisitions/${pr}`, { version: d.version, lines: [{ ...prFixturePrice, id: d.lines[0].id, salesContractLineId: lineId, productId: p1, quantity: 4 }] }).expect(204);
    d = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect(d.approvalStatus).toBe('REJECTED');
    expect(d.lines).toHaveLength(1);
    await approved('purchase-requisitions', pr);
    d = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect(d.history.map((h: { action: string }) => h.action)).toEqual(['RECEIVE', 'APPROVE', 'RESUBMIT', 'EDIT', 'REJECT', 'SUBMIT', 'EDIT']);
    expect(d.documentNumber).toMatch(/^PR-\d{4}-\d{6}$/);
  });

  it('a DONE PR stays immutable after its PO is canceled', async () => {
    const { sc, lineId } = await activeContract();
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId: p1, quantity: 5 }] }).expect(201)).body.id;
    await approved('purchase-requisitions', pr);
    const { lines, version } = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    const po = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: lines[0].id, quantity: 5 }] }).expect(201)).body.id;
    await post(admin, `/purchase-orders/${po}/cancel`, { ...await poContext(ds, po), reason: 'x' }).expect(204);
    expect((await post(admin, `/purchase-requisitions/${pr}/recall`, { ...await prContext(ds, pr), reason: 'Sửa' }).expect(409)).body.code).toBe('INVALID_STATUS');
    expect((await patch(admin, `/purchase-requisitions/${pr}`, { version, lines: [{ id: lines[0].id, salesContractLineId: lineId, productId: p2, quantity: 5 }] }).expect(409)).body.code).toBe('INVALID_STATUS');
  });
  it('PR: duplicate product and contract mappings stay separate', async () => {
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: adminId, lines: [scLine(5, 'A'), scLine(5, 'B')] })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, admin, sc);
    const [a, b] = (await get(admin, `/sales-contracts/${sc}`)).body.lines.map((l: { id: number }) => l.id);
    const dup = [{ salesContractLineId: a, productId: p1, quantity: 1 }, { salesContractLineId: a, productId: p2, quantity: 2 }];
    await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: dup }).expect(201);

    // Two HĐ lines with the same product → two PR lines; a second PR may reference the same HĐ line.
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [
      { salesContractLineId: a, productId: p1, quantity: 1 }, { salesContractLineId: b, productId: p1, quantity: 2 }] }).expect(201)).body.id;
    await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: a, productId: p1, quantity: 3 }] }).expect(201);
    const before = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect(before.lines.map((l: { sourceLineId: number }) => l.sourceLineId).sort()).toEqual([a, b].sort());

    const [l1, l2] = before.lines;
    await patch(admin, `/purchase-requisitions/${pr}`, { version: before.version, lines: [
      { id: l1.id, salesContractLineId: a, productId: p1, quantity: 1 }, { id: l2.id, salesContractLineId: a, productId: p1, quantity: 2 }] }).expect(204);
    const after = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect(after.lines.map((line: { id: number; sourceLineId: number }) => [line.id, line.sourceLineId])).toEqual([[l1.id, a], [l2.id, a]]);
  });

  it('PO: a PR line at most once per PO; several POs may share it within the PR quantity', async () => {
    const prLine = await approvedPrLine(10);
    expect((await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 2 }, { sourceLineId: prLine, quantity: 3 }] }).expect(422)).body.code)
      .toBe('DUPLICATE_SOURCE_LINE');
    const po1 = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 4 }] }).expect(201)).body.id;
    await approved('purchase-orders', po1);
    const po2 = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 6 }] }).expect(201)).body.id;
    const before = (await get(admin, `/purchase-orders/${po2}`)).body;
    expect((await patch(admin, `/purchase-orders/${po2}`, { version: before.version, supplierId, lines: [
      { id: before.lines[0].id, sourceLineId: prLine, quantity: 3 }, { sourceLineId: prLine, quantity: 3 }] }).expect(422)).body.code)
      .toBe('DUPLICATE_SOURCE_LINE');
    expect((await get(admin, `/purchase-orders/${po2}`)).body).toEqual(before);
    await approved('purchase-orders', po2); // 4 + 6 = PR quantity
  });

  it('PO: edit supplier/quantities; Σ PO ≤ PR re-checked; concurrent edits on one version → one wins (03 §1, §2)', async () => {
    const prLine = await approvedPrLine(10);
    const po1 = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 6 }] }).expect(201)).body.id;
    await approved('purchase-orders', po1);
    const po2 = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 4 }] }).expect(201)).body.id;
    let d = (await get(admin, `/purchase-orders/${po2}`)).body;
    const line = d.lines[0];
    expect((await patch(admin, `/purchase-orders/${po2}`, { version: d.version, supplierId, lines: [{ id: line.id, sourceLineId: prLine, quantity: 5 }] }).expect(422)).body.code)
      .toBe('QUANTITY_LIMIT_EXCEEDED');
    expect((await patch(admin, `/purchase-orders/${po2}`, { version: d.version, supplierId, lines: [{ id: line.id, sourceLineId: prLine + 1, quantity: 1 }] }).expect(409)).body.code)
      .toBe('LINE_NOT_EDITABLE'); // the source of an existing line cannot be swapped

    const results = await Promise.all([3, 2].map((q) =>
      patch(admin, `/purchase-orders/${po2}`, { version: d.version, supplierId, lines: [{ id: line.id, sourceLineId: prLine, quantity: q }] })));
    expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('STALE_VERSION');
    d = (await get(admin, `/purchase-orders/${po2}`)).body;
    expect(d).toMatchObject({ supplierName: 'PR fixture supplier', version: d.version });
    expect(d.lines).toHaveLength(1);
    expect(d.lines[0].id).toBe(line.id);
    await approved('purchase-orders', po2);
  });

  it('PO edit cannot exceed the PR line while another PO edit/submit runs concurrently', async () => {
    const prLine = await approvedPrLine(10);
    const a = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 1 }] }).expect(201)).body.id;
    const b = (await post(admin, '/purchase-orders', { supplierId, lines: [{ sourceLineId: prLine, quantity: 6 }] }).expect(201)).body.id;
    await readyPo(ds, b);
    await post(admin, `/purchase-orders/${b}/submit`, { ...await poContext(ds, b), approverId }).expect(204);
    const da = (await get(admin, `/purchase-orders/${a}`)).body;
    const bContext = await poContext(ds, b);
    // Both race for the PR line lock: editing A to 6 while B (6) is waiting must fail; at most 10 is ever committed.
    const [edit] = await Promise.all([
      patch(admin, `/purchase-orders/${a}`, { version: da.version, supplierId, lines: [{ id: da.lines[0].id, sourceLineId: prLine, quantity: 6 }] }),
      post(approver, `/purchase-orders/${b}/approve`, bContext),
    ]);
    expect(edit.body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
    const [{ used }] = await ds.query(
      `SELECT SUM(pol.quantity) AS used FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.purchase_order_id
        WHERE pol.purchase_requisition_line_id = $1 AND po.approval_status <> 'CANCELED'`, [prLine]);
    expect(Number(used)).toBe(7);
  });

  it('GRR: edit within PO limit and warehouse scope, then full inbound flow still updates inventory', async () => {
    const { po, poLine } = await approvedPo(10);
    const grr = (await post(admin, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [{ sourceLineId: poLine, quantity: 4 }] }).expect(201)).body.id;
    let d = (await get(admin, `/goods-receipt-requests/${grr}`)).body;
    const body = (q: number) => ({ version: d.version, lines: [{ id: d.lines[0].id, sourceLineId: poLine, quantity: q }] });
    expect((await patch(admin, `/goods-receipt-requests/${grr}`, body(11)).expect(422)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED');

    // INV2.5 (SG-05, I-AU-05): the creator need not belong to the warehouse; GRR.CREATE + GRR.VIEW scope decide.
    await ds.query(`DELETE FROM user_warehouses WHERE user_id = $1 AND warehouse_id = $2`, [adminId, hcmId]);
    try {
      await patch(admin, `/goods-receipt-requests/${grr}`, body(5)).expect(204);
      d = (await get(admin, `/goods-receipt-requests/${grr}`)).body;
    } finally {
      await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)`, [adminId, hcmId]);
    }

    await post(admin, `/goods-receipt-requests/${grr}/submit`, { ...await grrContext(ds, grr), approverId }).expect(204);
    await post(approver, `/goods-receipt-requests/${grr}/reject`, { ...await grrContext(ds, grr), reason: 'Sai số lượng' }).expect(204);
    d = (await get(admin, `/goods-receipt-requests/${grr}`)).body;
    await patch(admin, `/goods-receipt-requests/${grr}`, body(10)).expect(204);
    d = (await get(admin, `/goods-receipt-requests/${grr}`)).body;
    expect(d).toMatchObject({ approvalStatus: 'REJECTED', purchaseOrderId: po });
    expect(Number(d.lines[0].quantity)).toBe(10);
    await approved('goods-receipt-requests', grr);

    const gr = (await post(admin, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
    await approved('goods-receipts', gr);
    const [inv] = await ds.query(`SELECT on_hand_quantity FROM inventories WHERE product_id = $1 AND warehouse_id = $2`, [p1, hcmId]);
    expect(Number(inv.on_hand_quantity)).toBeGreaterThanOrEqual(10);
    const history = (await get(admin, `/goods-receipt-requests/${grr}`)).body.history.map((h: { action: string }) => h.action);
    expect(history).toEqual(['APPROVE', 'RESUBMIT', 'EDIT', 'REJECT', 'SUBMIT', 'EDIT']); // newest first, rounds (INV2.6c)
  });

  it('GRR line referenced by a canceled GR cannot be deleted after recall', async () => {
    const { po, poLine } = await approvedPo(2);
    const grr = (await post(admin, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [{ sourceLineId: poLine, quantity: 2 }] }).expect(201)).body.id;
    await approved('goods-receipt-requests', grr);
    const gr = (await post(admin, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
    await post(admin, `/goods-receipts/${gr}/cancel`, { ...await grContext(ds, gr), reason: 'test' }).expect(204);
    await post(admin, `/goods-receipt-requests/${grr}/recall`, { ...await grrContext(ds, grr), reason: 'Sửa' }).expect(204);
    const d = (await get(admin, `/goods-receipt-requests/${grr}`)).body;
    expect((await patch(admin, `/goods-receipt-requests/${grr}`, { version: d.version, lines: [{ sourceLineId: poLine, quantity: 1 }] }).expect(409)).body.code).toBe('RECORD_IN_USE');
    await patch(admin, `/goods-receipt-requests/${grr}`, { version: d.version, lines: [{ id: d.lines[0].id, sourceLineId: poLine, quantity: 1 }] }).expect(204);
  });
});
