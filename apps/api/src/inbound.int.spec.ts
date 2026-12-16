import { INBOUND_SCOPES, M4_ROLE_CODE_CONFLICT_SQL, M4_UNSCOPED_GRANTS_SQL, NEW_ROLES } from './database/migrations/1735862400000-InventoryAuthorization';
import { scBody, activateContract, projectGroup } from './test-utils';
import { grrInvoiced, GRR_TEST_INVOICE } from './test-utils';
import { completePo, poContext } from './test-utils';
import { pricedPr, attachContractFile } from './test-utils';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource, QueryRunner } from 'typeorm';
import { ProcurementFacade } from './modules/procurement/procurement.service';
import { RECONCILE_SQL } from './database/migrations/1732060800000-LotAllocations';
import { GrrCommonWorkflow1736035200000 } from './database/migrations/1736035200000-GrrCommonWorkflow';
import { GrCommonWorkflow1736208000000 } from './database/migrations/1736208000000-GrCommonWorkflow';
import { bootTestApp, login, PCS_UOM_ID as pcs, revertTo, migrationNames } from './test-utils';
import { grAssigneeAt, grContext, grrContext, prContext, prSubmission, prFixturePrice } from './test-utils';

/** HĐ → PR → PO → GRR → GR → Inventory, against real PostgreSQL. IDs refer to 05-ACCEPTANCE-TESTS. */
describe('Inbound chain and GR (integration)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let creator: string; // admin: creates documents
  let approver: string; // approver: assigned approver
  let approverId: number;
  let salesUserId: number;
  let hcmId: number;
  let snProductId: number;
  let bulkProductId: number;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = (token: string, url: string, raw: object = {}, body: object = grrInvoiced(url, raw)) => http().post(url).set(as(token)).send((/^\/purchase-requisitions(?:\/save-new)?$/.test(url) && 'lines' in body && Array.isArray(body.lines)) ? pricedPr({ ...body, lines: body.lines }) : body);

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    await ds.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT u.id, r.id FROM users u CROSS JOIN roles r WHERE u.username = $1 AND r.code = 'SALES'`, [process.env.SEED_ADMIN_USERNAME]);
    creator = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    approver = await login(app, process.env.SEED_APPROVER_USERNAME!, process.env.SEED_APPROVER_PASSWORD!);
    approverId = (await http().get('/auth/me').set(as(approver))).body.id;
    salesUserId = (await http().get('/auth/me').set(as(creator))).body.id;
    [{ id: hcmId }] = await ds.query(`SELECT id FROM warehouses WHERE code = 'HCM'`);
    const [{ id: pcs }] = await ds.query(`SELECT id FROM units_of_measure WHERE code = 'PCS'`);
    snProductId = (await post(creator, '/products', { brandId: 1, partNumber: 'PN-SN', name: 'Router', unitOfMeasureId: pcs }).expect(201)).body.id;
    bulkProductId = (await post(creator, '/products', { brandId: 1, partNumber: 'PN-BULK', name: 'Cable', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  async function approveDoc(path: string, id: number) {
    if (path === 'purchase-requisitions') {
      await post(creator, `/${path}/${id}/submit`, await prSubmission(ds, id)).expect(204);
      await post(await login(app, 'sales-head', 'role-users-test'), `/${path}/${id}/approve`, await prContext(ds, id)).expect(204);
      await post(await login(app, 'purchaser', 'role-users-test'), `/${path}/${id}/receive`, await prContext(ds, id)).expect(204);
      return;
    }
    if (path === 'purchase-orders') return completePo(app, ds, creator, approver, approverId, id);
    await post(creator, `/${path}/${id}/submit`, { ...await grrContext(ds, id), approverId }).expect(204);
    await post(approver, `/${path}/${id}/approve`, await grrContext(ds, id)).expect(204);
  }

  /** Builds a DONE PO for `qtySn` serial units + `qtyBulk` bulk units, created by the admin; returns its id and lines. */
  async function donePo(qtySn: number, qtyBulk: number, poExtra: object = {}, draft = false) {
    const tag = Math.random().toString(36).slice(2, 8);
    const cust = (await post(creator, '/customers', { code: `C-${tag}`, name: 'Customer' }).expect(201)).body.id;
    const sup = prFixturePrice.supplierId;
    const sc = (await post(creator, '/sales-contracts', scBody({
      customerId: cust, responsibleSalesUserId: salesUserId,
      lines: [{ itemCode: 'R', itemName: 'Router', unitOfMeasureId: pcs, quantity: 100 }, { itemCode: 'C', itemName: 'Cable', unitOfMeasureId: pcs, quantity: 100 }],
    })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, creator, sc);
    const scLines = (await http().get(`/sales-contracts/${sc}/lines`).set(as(creator))).body;
    const pr = (await post(creator, '/purchase-requisitions', {
      salesContractId: sc,
      lines: [
        { salesContractLineId: scLines[0].id, productId: snProductId, quantity: qtySn },
        { salesContractLineId: scLines[1].id, productId: bulkProductId, quantity: qtyBulk },
      ],
    }).expect(201)).body.id;
    await approveDoc('purchase-requisitions', pr);
    const prLines = (await http().get(`/purchase-requisitions/${pr}/lines`).set(as(creator))).body;
    const po = (await post(creator, '/purchase-orders', {
      supplierId: sup, ...poExtra,
      lines: prLines.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })),
    }).expect(201)).body.id;
    if (!draft) await approveDoc('purchase-orders', po);
    const poLines: { id: number; quantity: string }[] = (await http().get(`/purchase-orders/${po}/lines`).set(as(creator))).body;
    return { po, sup, poLines };
  }

  /** Builds an APPROVED GRR for `qtySn` serial units + `qtyBulk` bulk units; returns its id. */
  async function approvedGrr(qtySn: number, qtyBulk: number, afterPo?: (supplierId: number) => Promise<void>, warehouseId = hcmId): Promise<number> {
    const { po, sup, poLines } = await donePo(qtySn, qtyBulk);
    await afterPo?.(sup);
    const grr = (await post(creator, '/goods-receipt-requests', {
      purchaseOrderId: po,
      warehouseId,
      lines: poLines.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })),
    }).expect(201)).body.id;
    await approveDoc('goods-receipt-requests', grr);
    return grr;
  }

  /** Creates a GR from a new approved GRR and declares the given SNs for the serial line. */
  async function grWithSerials(serials: string[], bulk = 3, units = serials.length): Promise<number> {
    const grr = await approvedGrr(units, bulk);
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
    const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    const snLine = detail.lines.find((l: { isSerialTracked: boolean }) => l.isSerialTracked);
    const snDetails = detail.details.filter((d: { lineId: number }) => d.lineId === snLine.id);
    await http().patch(`/goods-receipts/${gr}/details`).set(as(creator))
      .send({ version: detail.version, details: snDetails.slice(0, serials.length).map((d: { id: number }, i: number) => ({ id: d.id, serialNumber: serials[i] })) })
      .expect(204);
    return gr;
  }

  const balance = async (productId: number) =>
    Number((await ds.query(`SELECT COALESCE(SUM(on_hand_quantity), 0) AS q FROM inventories WHERE product_id = $1`, [productId]))[0].q);
  const status = async (gr: number) => (await ds.query(`SELECT approval_status FROM goods_receipts WHERE id = $1`, [gr]))[0].approval_status;
  /** Test fixture only: INV2.7 down stops on GR workflow data and up on a pending GR (M6); a real system restores M0 instead. */
  const clearGrWorkflow = () => ds.query(`DELETE FROM gr_notifications; DELETE FROM gr_workflow_nodes;
    UPDATE goods_receipts SET approval_status = 'DRAFT', assigned_approver_id = NULL WHERE approval_status IN ('WAITING_FOR_REVIEW', 'WAITING_FOR_APPROVE');
    UPDATE goods_receipts SET approval_round = 0`);
  /** INV2.7 workflow action with the current context (as the UI sends it). */
  const grAct = async (token: string, gr: number, action: string, body: object = {}) => post(token, `/goods-receipts/${gr}/${action}`, { ...await grContext(ds, gr), ...body });
  const ok = async (response: Promise<request.Response>) => {
    const r = await response;
    if (r.status >= 300) throw new Error(`${r.status} ${JSON.stringify(r.body)}`);
    return r;
  };
  /** Creator submits with the approver fixture user as reviewer and approver (INV-Q04). */
  const submitGr = async (gr: number, reviewerId = approverId, finalId = approverId) => {
    await grAssigneeAt(ds, gr, approverId);
    return grAct(creator, gr, 'submit', { reviewerId, approverId: finalId });
  };
  /** Submit, then the reviewer reviews the details as saved: the GR waits for the final approval. */
  const toApproval = async (gr: number) => {
    await ok(submitGr(gr));
    return grAct(approver, gr, 'review', { details: [] });
  };

  it('rejects referencing a DRAFT sales contract (G03)', async () => {
    const cust = (await post(creator, '/customers', { code: 'C-DRAFT', name: 'X' })).body.id;
    const sc = (await post(creator, '/sales-contracts', scBody({ customerId: cust, responsibleSalesUserId: salesUserId, lines: [{ itemCode: 'A', itemName: 'A', unitOfMeasureId: pcs, quantity: 1 }] }))).body.id;
    const [line] = (await http().get(`/sales-contracts/${sc}/lines`).set(as(creator))).body;
    const res = await post(creator, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: line.id, productId: snProductId, quantity: 1 }] });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('SALES_CONTRACT_NOT_ACTIVE');
  });

  it('numbers documents per type and year (H01)', async () => {
    const grr = await approvedGrr(1, 1);
    const [row] = await ds.query(`SELECT document_number FROM goods_receipt_requests WHERE id = $1`, [grr]);
    expect(row.document_number).toMatch(new RegExp(`^GRR-${new Date().getFullYear()}-\\d{6}$`));
  });

  it('locks the branch of a warehouse used only by a Canceled GRR, in API and list (I-BR-08, BRANCH-002)', async () => {
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    const hcmBranch = (await ds.query(`SELECT id FROM branches WHERE code = 'HCM'`))[0].id;
    const other = (await post(admin, '/branches', { code: 'BR-LOCK', name: 'Lock branch' }).expect(201)).body.id;
    const project = (await ds.query('SELECT id FROM warehouse_groups WHERE is_project'))[0].id;
    const warehouse = (await post(admin, '/warehouses', { code: 'W-LOCK', name: 'Lock warehouse', branchId: hcmBranch, warehouseGroupId: project }).expect(201)).body.id;
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) SELECT id, $1 FROM users WHERE id IN ($2, $3)`, [warehouse, approverId, salesUserId]);
    const grr = await approvedGrr(1, 1, undefined, warehouse);
    await post(admin, `/goods-receipt-requests/${grr}/cancel`, { ...await grrContext(ds, grr), reason: 'Nhầm kho' }).expect(204);
    const locked = await http().patch(`/warehouses/${warehouse}`).set(as(admin)).send({ branchId: other }).expect(422);
    expect(locked.body.code).toBe('WAREHOUSE_BRANCH_LOCKED');
    await http().patch(`/warehouses/${warehouse}`).set(as(admin)).send({ name: 'Renamed', branchId: hcmBranch }).expect(200); // same branch: other edits stay open
    const row = (await http().get('/warehouses').set(as(admin))).body.find((w: { id: number }) => w.id === warehouse);
    expect(row).toMatchObject({ branchId: hcmBranch, branchCode: 'HCM', branchLocked: true, name: 'Renamed' });

    // R01: an existing warehouse still unmapped before M2d (simulated) cannot start a new GRR; its first mapping is allowed even if used.
    await ds.query('UPDATE warehouses SET branch_id = NULL WHERE id = $1', [warehouse]);
    const poId = (await ds.query('SELECT purchase_order_id FROM goods_receipt_requests WHERE id = $1', [grr]))[0].purchase_order_id;
    const poLines = (await http().get(`/purchase-orders/${poId}/lines`).set(as(admin))).body;
    const blocked = await post(creator, '/goods-receipt-requests', { purchaseOrderId: poId, warehouseId: warehouse,
      lines: poLines.map((l: { id: number }) => ({ sourceLineId: l.id, quantity: 1 })) }).expect(422);
    expect(blocked.body.code).toBe('WAREHOUSE_BRANCH_REQUIRED');
    await http().patch(`/warehouses/${warehouse}`).set(as(admin)).send({ branchId: other }).expect(200);
    expect((await http().patch(`/warehouses/${warehouse}`).set(as(admin)).send({ branchId: hcmBranch }).expect(422)).body.code)
      .toBe('WAREHOUSE_BRANCH_LOCKED');
    // J-WG-04 (WH-GROUP-003): the same "used" rule locks the warehouse group; the list says why.
    const otherGroup = (await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('WG-LOCK', 'Lock group') RETURNING id`))[0].id;
    expect((await http().patch(`/warehouses/${warehouse}`).set(as(admin)).send({ warehouseGroupId: otherGroup }).expect(422)).body.code)
      .toBe('WAREHOUSE_GROUP_LOCKED');
    await http().patch(`/warehouses/${warehouse}`).set(as(admin)).send({ name: 'Renamed again', warehouseGroupId: project }).expect(200);
  });

  it('J-WG-11 (BA O1): a project group whose only document is a Canceled GRR cannot be replaced (rename: warehouse-groups spec)', async () => {
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    const [{ id: branchId }] = await ds.query(`SELECT id FROM branches WHERE code = 'HCM'`);
    const [{ id: da }] = await ds.query('SELECT id FROM warehouse_groups WHERE is_project');
    const fresh = (await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('WG-O1', 'Nhóm O1') RETURNING id`))[0].id;
    const w = (await post(admin, '/warehouses', { code: 'W-O1', name: 'Kho O1', branchId, warehouseGroupId: fresh }).expect(201)).body.id;
    await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id) SELECT id, $1 FROM users WHERE id IN ($2, $3)`, [w, approverId, salesUserId]);
    await http().put('/warehouse-groups/project').set(as(admin)).send({ warehouseGroupId: fresh }).expect(422); // PROJECT already has documents
    // Fixture only: the empty group takes the project role directly, so one Canceled GRR is its only document.
    await ds.query('UPDATE warehouse_groups SET is_project = false WHERE id = $1', [da]);
    await ds.query('UPDATE warehouse_groups SET is_project = true WHERE id = $1', [fresh]);
    try {
      const grr = await approvedGrr(1, 1, undefined, w);
      await post(admin, `/goods-receipt-requests/${grr}/cancel`, { ...await grrContext(ds, grr), reason: 'Nhầm' }).expect(204);
      expect((await http().get('/warehouse-groups/project').set(as(admin)).expect(200)).body).toMatchObject({ id: fresh, locked: true });
      expect((await http().put('/warehouse-groups/project').set(as(admin)).send({ warehouseGroupId: da }).expect(422)).body.code)
        .toBe('PROJECT_WAREHOUSE_GROUP_LOCKED');
      // J-WG-13: a Canceled GRR alone fixes the group code (rejected before any Activity row is written).
      expect((await http().patch(`/warehouse-groups/${fresh}`).set(as(admin)).send({ code: 'WG-O1-NEW', name: 'Nhóm O1' }).expect(422)).body.code)
        .toBe('WAREHOUSE_GROUP_CODE_LOCKED');
    } finally {
      await ds.query('UPDATE warehouse_groups SET is_project = false WHERE id = $1', [fresh]);
      await ds.query('UPDATE warehouse_groups SET is_project = true WHERE id = $1', [da]);
    }
  });

  it('protects a warehouse with unfinished GRRs even before stock arrives', async () => {
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    await approvedGrr(1, 1);
    const result = await http().patch(`/warehouses/${hcmId}/status`).set(as(admin)).send({ isActive: false }).expect(422);
    expect(result.body.code).toBe('WAREHOUSE_HAS_UNFINISHED_DOCUMENTS');
  });

  it('GR Draft splits details: N rows for SN goods, one row for bulk (B04, B05)', async () => {
    const grr = await approvedGrr(3, 3);
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
    const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    expect(detail.approvalStatus).toBe('DRAFT');
    expect(detail.details).toHaveLength(4);
    // Only one non-canceled GR per GRR.
    expect((await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr })).body.code).toBe('GR_ALREADY_EXISTS');
  });

  it('I-GR-04, B03, B25: submit allows missing SNs but not a duplicate; review requires every SN', async () => {
    const grr = await approvedGrr(2, 1);
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr })).body.id;
    await ok(submitGr(gr)); // GR-DET-01: incomplete details may be submitted
    const review = await grAct(approver, gr, 'review', { details: [] });
    expect([review.status, review.body.code]).toEqual([422, 'GR_SERIAL_MISSING']);
    expect(review.body.detail).toContain('PN-SN #1');
    // GR-DET-01: a declared SN must stay unique in the GR, already when the draft is saved.
    const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    const units = detail.details.filter((d: { serialNumber: string | null; quantity: string }) => d.quantity === '1').slice(0, 2);
    const dup = await http().patch(`/goods-receipts/${gr}/details`).set(as(creator))
      .send({ version: detail.version, details: units.map((d: { id: number }, i: number) => ({ id: d.id, serialNumber: i ? ' DUP-1 ' : 'dup-1' })) });
    expect([dup.status, dup.body.code]).toEqual([409, 'INVALID_STATUS']); // WAITING_FOR_REVIEW: the creator no longer edits (I-GR-07)
    await ok(grAct(creator, gr, 'recall', { reason: 'Khai báo SN' }));
    const draft = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    const again = await http().patch(`/goods-receipts/${gr}/details`).set(as(creator))
      .send({ version: draft.version, details: units.map((d: { id: number }, i: number) => ({ id: d.id, serialNumber: i ? ' DUP-1 ' : 'dup-1' })) });
    expect([again.status, again.body.code]).toEqual([422, 'GR_SERIAL_DUPLICATE']);
  });

  it('Draft → Submit → Approve increases stock and registers serials in one transaction (B07, B09)', async () => {
    const snBefore = await balance(snProductId);
    const bulkBefore = await balance(bulkProductId);
    const gr = await grWithSerials(['SN-A1', 'SN-A2'], 5);
    await ok(toApproval(gr));
    expect(await balance(snProductId)).toBe(snBefore); // pending GR does not touch inventory
    await ok(grAct(approver, gr, 'approve'));

    expect(await status(gr)).toBe('APPROVED');
    expect(await balance(snProductId)).toBe(snBefore + 2);
    expect(await balance(bulkProductId)).toBe(bulkBefore + 5);
    const serials = await ds.query(`SELECT normalized_serial_number, status FROM inventory_serials WHERE serial_number IN ('SN-A1', 'SN-A2')`);
    expect(serials).toEqual(expect.arrayContaining([{ normalized_serial_number: 'SN-A1', status: 'IN_STOCK' }]));
    const [{ n }] = await ds.query(`SELECT COUNT(*)::int AS n FROM inventory_transactions WHERE source_document_type = 'GR'
      AND source_line_id IN (SELECT id FROM goods_receipt_lines WHERE goods_receipt_id = $1)`, [gr]);
    expect(n).toBe(2);
    const history = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body.history.map((h: { action: string }) => h.action);
    expect(history).toEqual(['APPROVE', 'REVIEW', 'SUBMIT', 'DECLARE_DETAILS', 'CREATE']);
  });

  it('a repeated approve is rejected and does not double-count stock', async () => {
    const gr = await grWithSerials(['SN-R1'], 1);
    await ok(toApproval(gr));
    await ok(grAct(approver, gr, 'approve'));
    const after = await balance(snProductId);
    const res = await grAct(approver, gr, 'approve');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_STATUS');
    expect(await balance(snProductId)).toBe(after);
  });

  it('blocks re-receiving a serial already in inventory when the details are saved (B06, R5, BA02)', async () => {
    const gr = await grWithSerials([], 1, 1); // nothing declared yet: incomplete details may be saved (GR-DET-06)
    const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    const sn = detail.details.find((d: { serialNumber: string | null; lineId: number }) =>
      detail.lines.find((l: { id: number; isSerialTracked: boolean }) => l.id === d.lineId).isSerialTracked);
    const res = await http().patch(`/goods-receipts/${gr}/details`).set(as(creator))
      .send({ version: detail.version, details: [{ id: sn.id, serialNumber: 'sn-a1' }] }).expect(409); // same as SN-A1 after normalization
    expect(res.body).toMatchObject({ code: 'SN_ALREADY_RECEIVED', fieldIssue: { index: sn.id, field: 'serialNumber' } });
    expect((await ds.query(`SELECT serial_number FROM goods_receipt_details WHERE id = $1`, [sn.id]))[0].serial_number).toBeNull(); // nothing saved
  });

  it('two pending GRs with the same SN: first approve wins, second fails, stays WAITING and rolls back (B10, R3)', async () => {
    const g1 = await grWithSerials(['SN-X'], 4);
    const g2 = await grWithSerials(['SN-X'], 4);
    await ok(toApproval(g1));
    await ok(toApproval(g2)); // pending duplicates are allowed
    await ok(grAct(approver, g1, 'approve'));
    const bulkAfterFirst = await balance(bulkProductId);
    const res = await grAct(approver, g2, 'approve');
    expect(res.body.code).toBe('SN_ALREADY_RECEIVED');
    expect(await status(g2)).toBe('WAITING_FOR_APPROVE');
    expect(await balance(bulkProductId)).toBe(bulkAfterFirst); // bulk line of g2 rolled back too
    await ok(grAct(approver, g2, 'reject', { reason: 'Duplicate serial' }));
    expect(await status(g2)).toBe('REJECTED');
  });

  it('concurrent approvals of the same SN: exactly one succeeds (B11)', async () => {
    const g1 = await grWithSerials(['SN-RACE'], 1);
    const g2 = await grWithSerials(['SN-RACE'], 1);
    await ok(toApproval(g1));
    await ok(toApproval(g2));
    const results = await Promise.all([grAct(approver, g1, 'approve'), grAct(approver, g2, 'approve')]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
    const [{ n }] = await ds.query(`SELECT COUNT(*)::int AS n FROM inventory_serials WHERE normalized_serial_number = 'SN-RACE'`);
    expect(n).toBe(1);
  });

  it('I-GR-03, I-GR-18, E13: both assignees required, never the creator, only branch candidates; only the assignee acts', async () => {
    const gr = await grWithSerials(['SN-P1'], 1);
    const [{ id: creatorId }] = await ds.query(`SELECT id FROM users WHERE username = $1`, [process.env.SEED_ADMIN_USERNAME]);
    await grAssigneeAt(ds, gr, creatorId);
    expect((await grAct(creator, gr, 'submit', { approverId })).status).toBe(400); // I-GR-03: reviewer missing
    expect((await grAct(creator, gr, 'submit', { reviewerId: approverId })).status).toBe(400); // I-GR-03: approver missing
    expect((await submitGr(gr, creatorId)).body.code).toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE'); // I-GR-18
    expect((await submitGr(gr, approverId, creatorId)).body.code).toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE');
    // Not in GR_REVIEW/GR_APPROVE at the warehouse branch: not a candidate even with every permission (GR-WF-02).
    const { hashPassword } = await import('./modules/identity/password');
    const [{ id: outsiderId }] = await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ('outsider', 'outsider', $1, 'Outsider') RETURNING id`, [await hashPassword('pw-outsider')]);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'ADMIN'`, [outsiderId]);
    expect((await submitGr(gr, outsiderId)).body.code).toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE');
    expect(await status(gr)).toBe('DRAFT');

    await ok(submitGr(gr));
    const outsider = await login(app, 'outsider', 'pw-outsider');
    expect((await grAct(creator, gr, 'review', { details: [] })).status).toBe(403); // the creator never reviews
    expect((await grAct(outsider, gr, 'review', { details: [] })).status).toBe(403);
    const waiting = (await http().get('/goods-receipts?assignedToMe=true').set(as(approver))).body.items.map((g: { id: number }) => g.id);
    expect(waiting).toContain(gr);
  });

  it('GR-WF-02a: Lưu keeps none/part/all planned assignees, clears with null, starts no workflow; submit stores the pair', async () => {
    const gr = await grWithSerials(['SN-DA1'], 1);
    await grAssigneeAt(ds, gr, approverId);
    const get = async () => (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    const save = async (body: object) => http().patch(`/goods-receipts/${gr}/details`).set(as(creator)).send({ version: (await get()).version, details: [], ...body });
    const pair = async () => { const d = await get(); return [d.draftReviewerId, d.draftApproverId]; };
    const quiet = async () => [
      Number((await ds.query(`SELECT COUNT(*) AS n FROM gr_workflow_nodes WHERE gr_id = $1`, [gr]))[0].n),
      Number((await ds.query(`SELECT COUNT(*) AS n FROM gr_notifications WHERE gr_id = $1`, [gr]))[0].n),
    ];

    expect(await pair()).toEqual([null, null]); // none
    await ok(save({ reviewerId: approverId })); // part
    expect(await pair()).toEqual([approverId, null]);
    await ok(save({})); // omitted = unchanged
    expect(await pair()).toEqual([approverId, null]);
    await ok(save({ approverId })); // full
    expect(await pair()).toEqual([approverId, approverId]);
    await ok(save({ reviewerId: null })); // cleared
    expect(await pair()).toEqual([null, approverId]);
    const [{ id: creatorId }] = await ds.query(`SELECT id FROM users WHERE username = $1`, [process.env.SEED_ADMIN_USERNAME]);
    expect((await save({ reviewerId: creatorId })).body.code).toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE');
    expect(await pair()).toEqual([null, approverId]); // the failed Lưu changed nothing
    expect(await quiet()).toEqual([0, 0]);
    expect(await status(gr)).toBe('DRAFT');

    await ok(submitGr(gr));
    expect(await pair()).toEqual([approverId, approverId]);
  });

  it('rejects stale detail edits and edits after submit', async () => {
    const grr = await approvedGrr(1, 1);
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr })).body.id;
    const res = await http().patch(`/goods-receipts/${gr}/details`).set(as(creator)).send({ version: 99, details: [] });
    expect(res.body.code).toBe('STALE_VERSION');
  });

  it('cancel Draft frees the GRR for a new GR; recall pending returns to Draft (B12, B15)', async () => {
    const grr = await approvedGrr(1, 1);
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr })).body.id;
    await ok(grAct(creator, gr, 'cancel', { reason: 'Hủy' }));
    expect(await status(gr)).toBe('CANCELED');
    await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201);

    const g2 = await grWithSerials(['SN-RC'], 1);
    await ok(toApproval(g2));
    expect((await grAct(creator, g2, 'cancel', { reason: 'Hủy' })).body.code).toBe('INVALID_STATUS'); // B13
    await ok(grAct(creator, g2, 'recall', { reason: 'Fix serial' }));
    expect(await status(g2)).toBe('DRAFT');
  });

  it('PO receipt status follows APPROVED GRs line by line (C68, C68a, C68b) and is recomputed on reversal (C68c)', async () => {
    const tag = Math.random().toString(36).slice(2, 8);
    const cust = (await post(creator, '/customers', { code: `C-${tag}`, name: 'Customer' }).expect(201)).body.id;
    const sup = prFixturePrice.supplierId;
    const sc = (await post(creator, '/sales-contracts', scBody({
      customerId: cust, responsibleSalesUserId: salesUserId,
      lines: [{ itemCode: 'A', itemName: 'A', unitOfMeasureId: pcs, quantity: 10 }, { itemCode: 'B', itemName: 'B', unitOfMeasureId: pcs, quantity: 5 }],
    })).expect(201)).body.id;
    await attachContractFile(ds, sc);
    await activateContract(app, ds, creator, sc);
    const scLines = (await http().get(`/sales-contracts/${sc}/lines`).set(as(creator))).body;
    const pr = (await post(creator, '/purchase-requisitions', {
      salesContractId: sc,
      lines: [{ salesContractLineId: scLines[0].id, productId: bulkProductId, quantity: 10 }, { salesContractLineId: scLines[1].id, productId: bulkProductId, quantity: 5 }],
    }).expect(201)).body.id;
    await approveDoc('purchase-requisitions', pr);
    const prLines = (await http().get(`/purchase-requisitions/${pr}/lines`).set(as(creator))).body;
    const po = (await post(creator, '/purchase-orders', {
      supplierId: sup, lines: prLines.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })),
    }).expect(201)).body.id;
    await approveDoc('purchase-orders', po);
    const poLines: { id: number }[] = (await http().get(`/purchase-orders/${po}/lines`).set(as(creator))).body;
    const poView = async () => (await http().get(`/purchase-orders/${po}`).set(as(creator))).body;
    const received = async () => (await poView()).lines.map((l: { receivedQuantity: string }) => Number(l.receivedQuantity));
    const receive = async (poLineId: number, quantity: number) => {
      const grr = (await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [{ sourceLineId: poLineId, quantity }] }).expect(201)).body.id;
      await approveDoc('goods-receipt-requests', grr);
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      await ok(toApproval(gr));
      expect((await poView()).receiptStatus).not.toBe('RECEIVED'); // a pending GR counts for nothing
      await ok(grAct(approver, gr, 'approve'));
      return gr as number;
    };

    expect((await poView()).receiptStatus).toBe('NOT_RECEIVED'); // C68
    expect(await received()).toEqual([0, 0]);

    const gr1 = await receive(poLines[0].id, 10);
    expect((await poView()).receiptStatus).toBe('PARTIALLY_RECEIVED'); // C68a: line 1 full, line 2 nothing
    expect(await received()).toEqual([10, 0]);
    const [{ approved_at: approvedAt }] = await ds.query(`SELECT approved_at FROM goods_receipts WHERE id = $1`, [gr1]);
    expect(approvedAt).toBeInstanceOf(Date); // FIFO key for inventory lots (ADR-0013)

    await receive(poLines[1].id, 2);
    expect((await poView()).receiptStatus).toBe('PARTIALLY_RECEIVED'); // every line has something, line 2 not full
    await receive(poLines[1].id, 3);
    expect((await poView()).receiptStatus).toBe('RECEIVED'); // C68b
    expect(await received()).toEqual([10, 5]);
    expect((await http().get('/purchase-orders?assignedToMe=false').set(as(creator))).body.find((r: { id: number }) => r.id === po).receiptStatus).toBe('RECEIVED');

    // C68c: recall of an APPROVED GR (PR 8) will call the same facade with sign -1; the total is recomputed.
    await ds.transaction((m) => ProcurementFacade.applyReceipt(m, [{ purchaseOrderLineId: poLines[0].id, quantity: '10' }], -1));
    expect(await received()).toEqual([0, 5]);
    expect((await poView()).receiptStatus).toBe('PARTIALLY_RECEIVED');
    // The CHECK forbids going below zero or above the ordered quantity.
    await expect(ds.transaction((m) => ProcurementFacade.applyReceipt(m, [{ purchaseOrderLineId: poLines[0].id, quantity: '1' }], -1)))
      .rejects.toThrow(/chk_purchase_order_lines_received/);
    await expect(ds.transaction((m) => ProcurementFacade.applyReceipt(m, [{ purchaseOrderLineId: poLines[1].id, quantity: '1' }], 1)))
      .rejects.toThrow(/chk_purchase_order_lines_received/);
  });

  it('approved_at is set only while APPROVED, in the same UPDATE as the status; the DB enforces both directions', async () => {
    const approvedAt = async (gr: number) => (await ds.query(`SELECT approved_at FROM goods_receipts WHERE id = $1`, [gr]))[0].approved_at;
    const gr = await grWithSerials(['SN-AT1'], 1);
    expect(await approvedAt(gr)).toBeNull(); // DRAFT
    await ok(toApproval(gr));
    expect(await approvedAt(gr)).toBeNull(); // WAITING_FOR_APPROVE
    await ok(grAct(approver, gr, 'approve'));
    const [row] = await ds.query(
      `SELECT approved_at, updated_at, (SELECT MAX(created_at) FROM approval_histories WHERE document_type = 'GR' AND document_id = $1 AND action = 'APPROVE') AS logged
         FROM goods_receipts WHERE id = $1`, [gr]);
    expect(row.approved_at).toEqual(row.updated_at); // written by the status UPDATE itself
    expect(row.approved_at).toEqual(row.logged); // same transaction time as the history entry

    const rejected = await grWithSerials(['SN-AT2'], 1);
    await ok(toApproval(rejected));
    await ok(grAct(approver, rejected, 'reject', { reason: 'x' }));
    expect(await approvedAt(rejected)).toBeNull();

    await expect(ds.query(`UPDATE goods_receipts SET approved_at = NULL WHERE id = $1`, [gr])).rejects.toThrow(/chk_goods_receipts_approved_at/);
    await expect(ds.query(`UPDATE goods_receipts SET approved_at = now() WHERE id = $1`, [rejected])).rejects.toThrow(/chk_goods_receipts_approved_at/);
    await expect(ds.query(`UPDATE goods_receipts SET approval_status = 'DRAFT' WHERE id = $1`, [gr])).rejects.toThrow(/chk_goods_receipts_approved_at/);
  });

  const unreconciled = async () => ds.query(RECONCILE_SQL);

  it('approving a GR creates one lot per line with source HĐ, responsible sales and approval time (C72, C71)', async () => {
    const gr = await grWithSerials(['SN-LOT1', 'SN-LOT2'], 4);
    await ok(toApproval(gr));
    expect(await ds.query(`SELECT 1 FROM inventory_lots l JOIN goods_receipt_lines g ON g.id = l.goods_receipt_line_id WHERE g.goods_receipt_id = $1`, [gr]))
      .toHaveLength(0); // a pending GR creates no lot
    await ok(grAct(approver, gr, 'approve'));

    const [expected] = await ds.query(
      `SELECT sc.id AS sc, sc.document_number AS "scNumber", sc.responsible_sales_user_id AS owner, g.approved_at, g.document_number
         FROM goods_receipts g JOIN goods_receipt_requests r ON r.id = g.goods_receipt_request_id
         JOIN purchase_orders po ON po.id = r.purchase_order_id
         JOIN purchase_order_lines pol ON pol.purchase_order_id = po.id
         JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
         JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
         JOIN sales_contracts sc ON sc.id = pr.sales_contract_id WHERE g.id = $1 LIMIT 1`, [gr]);
    expect(expected.owner).toBe(salesUserId);
    const lots = (await http().get('/inventories/lots?size=100').set(as(creator)).expect(200)).body.items
      .filter((l: { goodsReceiptId: number }) => l.goodsReceiptId === gr);
    expect(lots.map((l: { partNumber: string; receivedQuantity: string }) => [l.partNumber, Number(l.receivedQuantity)]).sort())
      .toEqual([['PN-BULK', 4], ['PN-SN', 2]]);
    for (const l of lots) {
      expect(l).toMatchObject({ warehouseCode: 'HCM', sourceSalesContractId: expected.sc, sourceSalesContractNumber: expected.scNumber, ownerUserId: salesUserId,
        goodsReceiptNumber: expected.document_number });
      expect(new Date(l.approvedAt)).toEqual(expected.approved_at); // same FIFO key as the GR
    }
    expect(await unreconciled()).toEqual([]);
  });

  it('lot traceability (C71): on hand / reserved / available and serial states per lot; INVENTORY.VIEW required; other warehouses hidden', async () => {
    const gr = await grWithSerials(['SN-TR1', 'SN-TR2'], 3);
    await ok(toApproval(gr));
    await ok(grAct(approver, gr, 'approve'));
    const lots = (await http().get('/inventories/lots?size=100').set(as(creator)).expect(200)).body.items.filter((l: { goodsReceiptId: number }) => l.goodsReceiptId === gr);
    const sn = lots.find((l: { isSerialTracked: boolean }) => l.isSerialTracked);
    const bulk = lots.find((l: { isSerialTracked: boolean }) => !l.isSerialTracked);
    expect([Number(sn.receivedQuantity), Number(sn.onHandQuantity), Number(sn.reservedQuantity), Number(sn.availableQuantity), sn.serialsInStock, sn.serialsReserved, sn.serialsIssued])
      .toEqual([2, 2, 0, 2, 2, 0, 0]);
    expect([Number(bulk.availableQuantity), bulk.serialsInStock]).toEqual([3, null]); // no serial counts for bulk goods
    expect(sn).toMatchObject({ productName: 'Router', warehouseCode: 'HCM' });

    // A user without INVENTORY.VIEW gets 403, not an empty list.
    const { hashPassword } = await import('./modules/identity/password');
    await ds.query(`INSERT INTO users (employee_code, username, password_hash, full_name) VALUES ('noinv', 'noinv', $1, 'No inventory')`, [await hashPassword('pw-noinv')]);
    const noInv = await login(app, 'noinv', 'pw-noinv');
    await http().get('/inventories/lots').set(as(noInv)).expect(403);
  });

  it('lots are scoped to the caller warehouses (04 §1)', async () => {
    const [{ id: hn }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id) SELECT 'HN-LOT', 'Hà Nội', id, (SELECT id FROM warehouse_groups WHERE is_project) FROM branches WHERE code = 'HCM' RETURNING id`);
    const [{ id: lotId }] = await ds.query(`SELECT id FROM inventory_lots LIMIT 1`);
    await ds.query(`UPDATE inventory_lots SET warehouse_id = $1 WHERE id = $2`, [hn, lotId]);
    try {
      const ids = (await http().get('/inventories/lots?size=100').set(as(creator)).expect(200)).body.items.map((l: { id: number }) => l.id);
      expect(ids).not.toContain(lotId);
    } finally {
      await ds.query(`UPDATE inventory_lots SET warehouse_id = $1 WHERE id = $2`, [hcmId, lotId]);
    }
  });

  it('concurrent approvals of different GRs for the same product each create their lot; balances reconcile', async () => {
    const before = await balance(bulkProductId);
    const grs: number[] = [];
    for (const sn of ['SN-C1', 'SN-C2']) {
      const gr = await grWithSerials([sn], 3);
      await ok(toApproval(gr));
      grs.push(gr);
    }
    const res = await Promise.all(grs.map((gr) => grAct(approver, gr, 'approve')));
    expect(res.map((r) => r.status)).toEqual([204, 204]);
    expect(await balance(bulkProductId)).toBe(before + 6);
    const [{ n }] = await ds.query(
      `SELECT COUNT(*)::int AS n FROM inventory_lots l JOIN goods_receipt_lines g ON g.id = l.goods_receipt_line_id WHERE g.goods_receipt_id = ANY($1)`, [grs]);
    expect(n).toBe(4);
    expect(await unreconciled()).toEqual([]);
  });

  it('a GR line cannot get a second lot (unique) and a lot needs positive quantity', async () => {
    const [lot] = await ds.query(`SELECT * FROM inventory_lots LIMIT 1`);
    await expect(ds.query(
      `INSERT INTO inventory_lots (warehouse_id, product_id, goods_receipt_line_id, purchase_requisition_line_id, source_sales_contract_id, owner_user_id, approved_at, received_quantity)
       VALUES ($1, $2, $3, $4, $5, $6, now(), 1)`, [lot.warehouse_id, lot.product_id, lot.goods_receipt_line_id, lot.purchase_requisition_line_id, lot.source_sales_contract_id, lot.owner_user_id],
    )).rejects.toThrow(/duplicate key/);
  });

  it('GRR rejects duplicate PO sources and quantities over the PO limit (DEC-19-01, B02)', async () => {
    const grr = await approvedGrr(1, 1);
    const [{ purchase_order_id: po }] = await ds.query(`SELECT purchase_order_id FROM goods_receipt_requests WHERE id = $1`, [grr]);
    const poLines = (await http().get(`/purchase-orders/${po}/lines`).set(as(creator))).body;
    const source = { sourceLineId: poLines[0].id, quantity: 1 };
    const duplicate = await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [source, source] }).expect(422);
    expect(duplicate.body.code).toBe('DUPLICATE_SOURCE_LINE');
    const res = await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [source] });
    expect(res.body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
  });
  it('continues receiving from an approved PO after its supplier and product become inactive', async () => {
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    const patch = (path: string, isActive: boolean) => http().patch(path).set(as(admin)).send({ isActive });
    let supplierId: number | undefined;
    try {
      const grr = await approvedGrr(1, 1, async id => {
        supplierId = id;
        expect((await patch(`/suppliers/${id}/status`, false)).status).toBe(204);
        await patch(`/products/${bulkProductId}/status`, false).expect(200);
      });
      const [source] = await ds.query(`SELECT l.purchase_requisition_line_id AS id FROM goods_receipt_requests r
        JOIN purchase_order_lines l ON l.purchase_order_id = r.purchase_order_id WHERE r.id = $1 LIMIT 1`, [grr]);
      const rejected = await post(creator, '/purchase-orders', { supplierId, lines: [{ sourceLineId: source.id, quantity: 1 }] }).expect(422);
      expect(rejected.body.code).toBe('SUPPLIER_NOT_FOUND');
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator)).expect(200)).body;
      expect(detail.lines).toHaveLength(2);
      const result = await patch(`/warehouses/${hcmId}/status`, false).expect(422);
      expect(result.body.code).toBe('WAREHOUSE_HAS_STOCK');
    } finally {
      if (supplierId !== undefined) await patch(`/suppliers/${supplierId}/status`, true).expect(204);
      await patch(`/products/${bulkProductId}/status`, true).expect(200);
    }
  });

  describe('INV2.5 inventory authorization (05 §I I-AU)', () => {
    const role = (username: string) => login(app, username, 'role-users-test');
    const get = (token: string, url: string) => http().get(url).set(as(token));
    const userId = async (username: string) => (await ds.query('SELECT id FROM users WHERE username = $1', [username]))[0].id as number;
    let other: number; // warehouse outside every role user's user_warehouses
    beforeAll(async () => {
      const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
      other = (await post(admin, '/warehouses', { code: 'W-AU', name: 'Kho ngoài phạm vi', branchId: (await ds.query(`SELECT id FROM branches WHERE code = 'HCM'`))[0].id, warehouseGroupId: await projectGroup(ds) }).expect(201)).body.id;
      await ds.query('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [approverId, other]); // approver candidate only
    });

    it('GRR source PO read (I-AU-01/02/15), creator outside the warehouse (I-AU-05), no implicit read (I-AU-06), W scope (I-AU-07)', async () => {
      const purchaser = await role('purchaser');
      const { po, poLines } = await donePo(1, 2);
      const body = { purchaseOrderId: po, warehouseId: other, lines: poLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) })) };
      // PO created by admin, outside purchaser's PO.VIEW (CREATOR/ORG_UNIT): treated as missing, nothing created.
      await get(purchaser, `/purchase-orders/${po}/lines-available-for-grr`).expect(404);
      await post(purchaser, '/goods-receipt-requests', body).expect(404);
      expect(await ds.query('SELECT 1 FROM goods_receipt_requests WHERE purchase_order_id = $1', [po])).toEqual([]);

      await ds.query('UPDATE purchase_orders SET created_by = $2 WHERE id = $1', [po, await userId('purchaser')]); // now readable (CREATOR)
      await get(purchaser, `/purchase-orders/${po}/lines-available-for-grr`).expect(200);
      const grr = (await post(purchaser, '/goods-receipt-requests', body).expect(201)).body.id;
      await post(purchaser, `/goods-receipt-requests/${grr}/submit`, { ...await grrContext(ds, grr), approverId }).expect(204);
      expect((await get(purchaser, '/goods-receipt-requests?size=100').expect(200)).body.items.map((d: { id: number }) => d.id)).toContain(grr);

      // Warehouse manager: GRR.VIEW W (HCM) + G; W-AU is not granted → hidden, 404.
      const keeper = await role('warehouse');
      expect((await get(keeper, '/goods-receipt-requests?size=100').expect(200)).body.items.map((d: { id: number }) => d.id)).not.toContain(grr);
      await get(keeper, `/goods-receipt-requests/${grr}`).expect(403);

      // Creator loses GRR.VIEW CREATOR: no implicit read as creator.
      const scopeRow = `(SELECT r.id FROM roles r WHERE r.code = 'PURCHASING'), (SELECT id FROM permissions WHERE code = 'GRR.VIEW')`;
      await ds.query(`DELETE FROM role_permission_scopes WHERE (role_id, permission_id) = (${scopeRow})`);
      try {
        await get(purchaser, `/goods-receipt-requests/${grr}`).expect(403);
        expect((await get(purchaser, '/goods-receipt-requests').expect(200)).body).toEqual({ items: [], total: 0, warehouses: [] });
      } finally {
        await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) VALUES (${scopeRow}, 'CREATOR')`);
      }
      await post(approver, `/goods-receipt-requests/${grr}/approve`, { ...await grrContext(ds, grr) }).expect(204);

      // GR source read (I-AU-04): warehouse staff reads GRRs of HCM only.
      const staff = await role('warehouse-staff');
      expect((await get(staff, '/goods-receipt-requests?eligibleFor=GR&size=100').expect(200)).body.items.map((d: { id: number }) => d.id)).not.toContain(grr);
      await post(staff, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(404);
      expect(await ds.query('SELECT 1 FROM goods_receipts WHERE goods_receipt_request_id = $1', [grr])).toEqual([]);
    });

    it('default roles act end to end: staff creates and declares, chief accountant approves as assignee (I-AU-09/11/12/14)', async () => {
      const [staff, keeper, chief] = [await role('warehouse-staff'), await role('warehouse'), await role('chief-accountant')];
      const grr = await approvedGrr(1, 1);
      await post(keeper, `/goods-receipt-requests/${grr}/approve`, { ...await grrContext(ds, grr) }).expect(403); // readable (W), not the assignee
      // COMMON-LIST-SOURCE-001: the GRR list filtered to GR sources, with the purchase type filter and the row flag.
      const sources = (await get(staff, '/goods-receipt-requests?eligibleFor=GR&size=100').expect(200)).body;
      expect(sources.items.find((d: { id: number }) => d.id === grr)).toMatchObject({ canCreateGr: true });
      expect(sources.warehouses.map((w: { id: number }) => w.id)).toEqual([hcmId]);
      const ids = async (filter: string) => (await get(staff, `/goods-receipt-requests?eligibleFor=GR&size=100&${filter}`).expect(200)).body.items.map((d: { id: number }) => d.id);
      expect(await ids(`warehouseId=${hcmId}&purchaseType=DOMESTIC`)).toContain(grr);
      expect(await ids('purchaseType=IMPORT')).not.toContain(grr);
      expect(await ids(`warehouseId=${hcmId + 999}`)).toEqual([]);
      const gr = (await post(staff, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      const detail = (await get(staff, `/goods-receipts/${gr}`).expect(200)).body;
      const sn = detail.details.find((d: { lineId: number }) => d.lineId === detail.lines.find((l: { isSerialTracked: boolean }) => l.isSerialTracked).id);
      await http().patch(`/goods-receipts/${gr}/details`).set(as(staff)).send({ version: detail.version, details: [{ id: sn.id, serialNumber: `AU-${gr}` }] }).expect(204);
      await get(chief, `/goods-receipts/${gr}`).expect(403); // not assigned yet
      await ok(grAct(staff, gr, 'submit', { reviewerId: await userId('warehouse'), approverId: await userId('chief-accountant') }));
      await get(chief, `/goods-receipts/${gr}`).expect(403); // the approval step is not open while the GR waits for review
      await ok(grAct(keeper, gr, 'review', { details: [] })); // warehouse manager: GR_REVIEW at HCM, GR.REVIEW ASSIGNED
      expect((await get(chief, '/goods-receipts?assignedToMe=true').expect(200)).body.items.map((d: { id: number }) => d.id)).toEqual([gr]);
      await get(chief, `/goods-receipt-requests/${grr}`).expect(403); // no GRR.VIEW (SG-09: source shown as reference only)
      // I-AU-14: the PNK shows the source code and status, without the link (id) or GRR data.
      expect((await get(chief, `/goods-receipts/${gr}`).expect(200)).body.source).toEqual({ id: null, documentNumber: expect.stringMatching(/^GRR-/), approvalStatus: 'APPROVED' });
      await ok(grAct(chief, gr, 'approve'));
      await get(chief, `/goods-receipts/${gr}`).expect(200); // ASSIGNED keeps the actor who approved (PO4 Refinement)
      await post(staff, '/goods-receipt-requests', {}).expect(403); // no GRR.CREATE
    });

    it('catalog scopes and default grants match 04 (I-AU-12): ADMIN ALL, no legacy create/approve on the warehouse manager', async () => {
      const rows: { role: string; permission: string; scopes: string[] }[] = await ds.query(`SELECT r.code AS role, p.code AS permission,
          coalesce(array_agg(s.scope_type ORDER BY s.scope_type) FILTER (WHERE s.scope_type IS NOT NULL), '{}') AS scopes
        FROM roles r JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
        LEFT JOIN role_permission_scopes s ON s.role_id = r.id AND s.permission_id = p.id
        WHERE p.code ~ '^GRR?\\.' AND p.code NOT LIKE '%.CONFIGURE' AND p.code NOT LIKE '%.VIEW_PRICE' -- INV2.6b: price-authorization spec
        GROUP BY r.code, p.code ORDER BY r.code, p.code`);
      const by = (code: string) => Object.fromEntries(rows.filter(r => r.role === code).map(r => [r.permission, r.scopes]));
      expect(by('ADMIN')).toEqual({ 'GR.APPROVE': ['ALL'], 'GR.CREATE': ['ALL'], 'GR.DECLARE_DETAILS': [], 'GR.DOSSIER_MANAGE': ['ALL'], 'GR.REASSIGN': ['ALL'], 'GR.REVIEW': ['ALL'], 'GR.VIEW': ['ALL'],
        'GRR.APPROVE': ['ALL'], 'GRR.CREATE': ['ALL'], 'GRR.DOSSIER_MANAGE': ['ALL'], 'GRR.REASSIGN': ['ALL'], 'GRR.VIEW': ['ALL'] });
      expect(by('PURCHASING')).toEqual({ 'GR.CREATE': ['CREATOR'], 'GR.DOSSIER_MANAGE': ['CREATOR'], 'GR.VIEW': ['CREATOR'], 'GRR.CREATE': ['CREATOR'], 'GRR.DOSSIER_MANAGE': ['CREATOR'], 'GRR.VIEW': ['CREATOR'] });
      expect(by('WAREHOUSE_STAFF')).toEqual({ 'GR.CREATE': ['CREATOR'], 'GR.DECLARE_DETAILS': [], 'GR.DOSSIER_MANAGE': ['CREATOR'], 'GR.VIEW': ['WAREHOUSE'], 'GRR.VIEW': ['WAREHOUSE'] });
      expect(by('WAREHOUSE_MANAGER')).toEqual({ 'GR.REVIEW': ['ASSIGNED'], 'GR.VIEW': ['ASSIGNED', 'WAREHOUSE'], 'GRR.APPROVE': ['ASSIGNED'],
        'GRR.VIEW': ['ASSIGNED', 'WAREHOUSE'] });
      for (const code of ['CHIEF_ACCOUNTANT', 'COO']) expect(by(code)).toEqual({ 'GR.APPROVE': ['ASSIGNED'], 'GR.VIEW': ['ASSIGNED'] });
    });

    it('a custom role granted GR.APPROVE + GR.VIEW G approves without code change (I-AU-13)', async () => {
      const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
      const [staff, pm] = [await role('warehouse-staff'), await role('pm')];
      const pmId = await userId('pm');
      await post(admin, '/admin/roles', { code: 'AU13_APPROVER', name: 'Duyệt PNK tùy chỉnh', permissions: ['GR.APPROVE', 'GR.VIEW'],
        scopes: { 'GR.APPROVE': ['ASSIGNED'], 'GR.VIEW': ['ASSIGNED'] }, userIds: [pmId] }).expect(201);
      const grr = await approvedGrr(1, 1);
      const gr = (await post(staff, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      const detail = (await get(staff, `/goods-receipts/${gr}`).expect(200)).body;
      const sn = detail.details.find((d: { lineId: number }) => d.lineId === detail.lines.find((l: { isSerialTracked: boolean }) => l.isSerialTracked).id);
      await http().patch(`/goods-receipts/${gr}/details`).set(as(staff)).send({ version: detail.version, details: [{ id: sn.id, serialNumber: `AU13-${gr}` }] }).expect(204);
      await grAssigneeAt(ds, gr, pmId, ['GR_APPROVE']);
      const version = (await get(staff, `/goods-receipts/${gr}`).expect(200)).body.version;
      expect((await get(staff, `/goods-receipts/${gr}/candidates?version=${version}&slot=APPROVAL`).expect(200)).body.approvers.map((u: { id: number }) => u.id)).toContain(pmId);
      await ok(grAct(staff, gr, 'submit', { reviewerId: await userId('warehouse'), approverId: pmId }));
      await ok(grAct(await role('warehouse'), gr, 'review', { details: [] }));
      await ok(grAct(pm, gr, 'approve'));
      expect(await status(gr)).toBe('APPROVED');
    });

    it('M4 is additive: legacy and custom grants are kept (fail-closed without scope), defaults added, down/up (I-DP-03, M9)', async () => {
      const name = 'InventoryAuthorization1735862400000';
      const grant = (roleCode: string, permission: string) => ds.query(`INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = $1 AND p.code = $2 ON CONFLICT DO NOTHING`, [roleCode, permission]);
      const scopes = async (roleCode: string, permission: string) => (await ds.query(`SELECT coalesce(array_agg(s.scope_type ORDER BY s.scope_type), '{}') AS s
        FROM role_permission_scopes s JOIN roles r ON r.id = s.role_id JOIN permissions p ON p.id = s.permission_id
        WHERE r.code = $1 AND p.code = $2`, [roleCode, permission]))[0].s;
      const version = async (code: string) => (await ds.query('SELECT version FROM roles WHERE code = $1', [code]))[0].version;
      // INV2.6c down stops on GRR workflow data (restore M0 instead); this suite's GRRs are fixtures, so clear their rounds.
      await ds.query(`DELETE FROM grr_notifications; DELETE FROM grr_workflow_nodes; UPDATE goods_receipt_requests SET approval_round = 0,
        invoice_number = NULL, invoice_series = NULL, invoice_date = NULL`); // INV2.6d P4 down keeps only PO defaults
      await clearGrWorkflow();
      await revertTo(ds, name);
      // Rollback safety: a scope administered after M4 (I-AU-13 role) blocks down instead of being lost.
      await expect(ds.undoLastMigration()).rejects.toThrow(/M4 down stopped: administered scope AU13_APPROVER>GR\.APPROVE>ASSIGNED/);
      await ds.query(`DELETE FROM role_permission_scopes WHERE role_id = (SELECT id FROM roles WHERE code = 'AU13_APPROVER')`);
      await ds.query(`DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE code = 'AU13_APPROVER')`);
      await ds.undoLastMigration();
      expect((await ds.query(`SELECT supported_scopes FROM permissions WHERE code = 'GRR.VIEW'`))[0].supported_scopes).toEqual([]);
      expect((await ds.query(`SELECT code FROM roles WHERE code IN ('WAREHOUSE_STAFF', 'CHIEF_ACCOUNTANT', 'COO') ORDER BY code`)).length).toBe(3); // in use: kept
      // A deployed system before M4: legacy warehouse grants, a custom role.
      await ds.query(`INSERT INTO roles (code, name) VALUES ('AU_CUSTOM', 'Tùy chỉnh')`);
      for (const p of ['GRR.CREATE', 'GR.APPROVE']) await grant('WAREHOUSE_MANAGER', p);
      await grant('AU_CUSTOM', 'GRR.VIEW');
      const [before, custom] = [await version('WAREHOUSE_MANAGER'), await version('AU_CUSTOM')];
      expect((await ds.runMigrations()).map(m => m.name)).toEqual([name, ...(await migrationNames(name)).after]);
      expect(await scopes('WAREHOUSE_MANAGER', 'GRR.CREATE')).toEqual([]); // kept, fail-closed until an Admin configures it
      expect(await scopes('AU_CUSTOM', 'GRR.VIEW')).toEqual([]);
      expect(await scopes('WAREHOUSE_MANAGER', 'GRR.VIEW')).toEqual(['ASSIGNED', 'WAREHOUSE']);
      expect(await scopes('PURCHASING', 'GRR.CREATE')).toEqual(['CREATOR']);
      expect(await scopes('ADMIN', 'GRR.VIEW')).toEqual(['ALL']);
      expect(await version('WAREHOUSE_MANAGER')).toBe(before + 7); // M4, P2, M5, INV3.1 price, INV3.5 update, W4 and INV5.5 GI price
      expect(await version('AU_CUSTOM')).toBe(custom); // custom role untouched
      // M4 report = INV4 checklist: exactly the grants left without scope, never widened to ALL or revoked.
      expect(await ds.query(M4_UNSCOPED_GRANTS_SQL, [Object.keys(INBOUND_SCOPES)])).toEqual([
        { role: 'AU_CUSTOM', roleActive: true, permission: 'GRR.VIEW', users: 0 },
        { role: 'WAREHOUSE_MANAGER', roleActive: true, permission: 'GR.APPROVE', users: 1 },
        { role: 'WAREHOUSE_MANAGER', roleActive: true, permission: 'GRR.CREATE', users: 1 },
      ]);
      expect((await ds.query(M4_ROLE_CODE_CONFLICT_SQL, [NEW_ROLES.map(r => r[0])])).map((r: { code: string }) => r.code))
        .toEqual(['CHIEF_ACCOUNTANT', 'COO', 'WAREHOUSE_STAFF']);
      // Admin-configured scopes survive a down/up of M4 only through the backup (down drops business scopes, as PO1): re-run adds defaults only.
      await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) SELECT r.id, p.id, 'CREATOR'
        FROM roles r, permissions p WHERE r.code = 'WAREHOUSE_MANAGER' AND p.code = 'GRR.CREATE'`);
      expect((await ds.runMigrations()).length).toBe(0);
      expect(await scopes('WAREHOUSE_MANAGER', 'GRR.CREATE')).toEqual(['CREATOR']);
    });
  });
  describe('INV2.6c GRR common workflow, reservation and PO progress (05 §I I-GRR, I-PG)', () => {
    const newGrr = (po: number, lines: { id: number }[], qty: number[]) => post(creator, '/goods-receipt-requests', {
      purchaseOrderId: po, warehouseId: hcmId, lines: lines.map((l, i) => ({ sourceLineId: l.id, quantity: qty[i] })) });
    const poLine = async (po: number) => (await http().get(`/purchase-orders/${po}`).set(as(creator))).body.lines[0];

    it('every non-canceled GRR holds PO quantity; cancel releases it; PO shows progress (GRR-LIMIT-01, 03 §2c)', async () => {
      const { po, poLines } = await donePo(5, 5);
      const draft = (await newGrr(po, poLines, [3, 5]).expect(201)).body.id;
      expect([Number((await poLine(po)).holdingQuantity), Number((await poLine(po)).remainingToRequest)]).toEqual([3, 2]);
      expect((await newGrr(po, [poLines[0]], [3]).expect(422)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
      const avail = (await http().get(`/purchase-orders/${po}/lines-available-for-grr`).set(as(creator)).expect(200)).body;
      expect(Number(avail.lines.find((l: { id: number }) => l.id === poLines[0].id).remaining)).toBe(2);
      await post(creator, `/goods-receipt-requests/${draft}/cancel`, { ...await grrContext(ds, draft), reason: 'sai' }).expect(204);
      expect([Number((await poLine(po)).holdingQuantity), Number((await poLine(po)).remainingToRequest)]).toEqual([0, 5]);
      const receipts = (await http().get(`/purchase-orders/${po}/receipts`).set(as(creator)).expect(200)).body;
      expect(JSON.stringify(receipts)).toContain(String(draft));
    });

    it('submit needs an eligible branch candidate other than the creator; reject needs a reason and notifies the creator', async () => {
      const { po, poLines } = await donePo(1, 1);
      const id = (await newGrr(po, poLines, [1, 1]).expect(201)).body.id;
      await post(creator, `/goods-receipt-requests/${id}/submit`, { ...await grrContext(ds, id), approverId: salesUserId }).expect(422);
      const cands = (await http().get(`/goods-receipt-requests/${id}/candidates`).query({ version: (await grrContext(ds, id)).version }).set(as(creator)).expect(200)).body;
      expect(JSON.stringify(cands)).toContain(String(approverId));
      await post(creator, `/goods-receipt-requests/${id}/submit`, { ...await grrContext(ds, id), approverId }).expect(204);
      const bell = (await http().get('/grr-notifications').set(as(approver)).expect(200)).body;
      expect(JSON.stringify(bell)).toContain('REQUEST_APPROVAL');
      expect((await post(approver, `/goods-receipt-requests/${id}/reject`, await grrContext(ds, id)).expect(400 as never)).status).toBe(400);
      await post(approver, `/goods-receipt-requests/${id}/reject`, { ...await grrContext(ds, id), reason: 'thiếu hồ sơ' }).expect(204);
      expect(JSON.stringify((await http().get('/grr-notifications').set(as(creator)).expect(200)).body)).toContain('REJECT');
      expect((await http().get(`/goods-receipt-requests/${id}`).set(as(creator)).expect(200)).body.approvalStatus).toBe('REJECTED');
    });

    it('an approved GRR with an active GR cannot be recalled or canceled (HAS_ACTIVE_CHILD_DOCUMENTS)', async () => {
      const grr = await approvedGrr(1, 1);
      await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201);
      const res = await post(creator, `/goods-receipt-requests/${grr}/cancel`, { ...await grrContext(ds, grr), reason: 'x' }).expect(409);
      expect(res.body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');
    });

    it('GRR-SRC-01: List PO eligibleFor=GRR shows a DONE PO until all its quantity is held', async () => {
      const { po, poLines } = await donePo(1, 1);
      const list = async () => (await http().get('/purchase-orders/list').query({ eligibleFor: 'GRR', page: 1, size: 100 }).set(as(creator)).expect(200)).body.items.map((x: { id: number }) => x.id);
      expect(await list()).toContain(po);
      await newGrr(po, poLines, [1, 1]).expect(201);
      expect(await list()).not.toContain(po);
    });

    const ctx = (id: number) => grrContext(ds, id);
    const act = async (token: string, id: number, action: string, body: object = {}) =>
      post(token, `/goods-receipt-requests/${id}/${action}`, { ...await ctx(id), ...body });
    const avail = async (po: number, line: number) => Number((await http().get(`/purchase-orders/${po}/lines-available-for-grr`).set(as(creator))
      .expect(200)).body.lines.find((l: { id: number }) => l.id === line)?.remaining ?? 0);
    const detail = async (id: number) => (await http().get(`/goods-receipt-requests/${id}`).set(as(creator)).expect(200)).body;
    const edit = async (id: number, quantity: number, extra: object = {}) => {
      const d = await detail(id);
      return http().patch(`/goods-receipt-requests/${id}`).set(as(creator))
        .send({ version: d.version, lines: [{ id: d.lines[0].id, sourceLineId: d.lines[0].sourceLineId, quantity }], ...extra });
    };

    it('GRR-01 / OUT-INV-08: only project group warehouses, on create, edit and submit; approve and GR unaffected (J-IN-01/02/04, J-WG-06)', async () => {
      const { po, poLines } = await donePo(1, 4);
      const [{ id: branchId }] = await ds.query(`SELECT id FROM branches WHERE code = 'HCM'`);
      // Groups by SQL here: WAREHOUSE_GROUP activity is append-only and would block this suite's rollback rehearsals.
      const dnGroup = (await ds.query(`INSERT INTO warehouse_groups (code, name) VALUES ('DN-IN', 'Kho doanh nghiệp') RETURNING id`))[0].id;
      const dn = (await post(creator, '/warehouses', { code: 'W-DN-IN', name: 'Kho DN', branchId, warehouseGroupId: dnGroup }).expect(201)).body.id;
      const [{ id: legacy }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id) VALUES ('W-LEGACY-IN', 'Kho chưa gán nhóm', $1) RETURNING id`, [branchId]);
      const create = (warehouseId: number) => post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId,
        lines: [{ sourceLineId: poLines[1].id, quantity: 1 }] });
      expect((await create(dn).expect(422)).body.code).toBe('WAREHOUSE_NOT_IN_PROJECT_GROUP'); // J-IN-01
      expect((await create(legacy).expect(422)).body.code).toBe('WAREHOUSE_NOT_IN_PROJECT_GROUP'); // J-IN-02
      const picker = (await http().get('/warehouses?activeOnly=true').set(as(creator)).expect(200)).body as { id: number; inProjectGroup: boolean }[];
      expect(picker.filter(w => w.inProjectGroup).map(w => w.id)).toEqual(expect.arrayContaining([hcmId]));
      expect(picker.find(w => w.id === dn)?.inProjectGroup).toBe(false);

      const id = (await create(hcmId).expect(201)).body.id;
      expect((await edit(id, 1, { warehouseId: dn })).body.code).toBe('WAREHOUSE_NOT_IN_PROJECT_GROUP');
      expect((await detail(id)).warehouseId).toBe(hcmId); // same transaction: nothing saved
      const pending = (await create(hcmId).expect(201)).body.id;
      await act(creator, pending, 'submit', { approverId }).then(r => expect(r.status).toBe(204));
      // HCM leaves the project group while a draft and a pending GRR exist there (simulated: the API refuses the move once used).
      await ds.query('UPDATE warehouses SET warehouse_group_id = $2 WHERE id = $1', [hcmId, dnGroup]);
      try {
        expect((await edit(id, 1)).body.code).toBe('WAREHOUSE_NOT_IN_PROJECT_GROUP'); // re-checked on edit
        expect((await act(creator, id, 'submit', { approverId })).body.code).toBe('WAREHOUSE_NOT_IN_PROJECT_GROUP'); // and on submit
        await act(approver, pending, 'approve').then(r => expect(r.status).toBe(204)); // existing documents carry on
        const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: pending }).expect(201)).body.id;
        expect((await http().get(`/goods-receipts/${gr}`).set(as(creator))).body.warehouseId).toBe(hcmId); // J-IN-04
        // J-WG-06: no project group configured → no new GRR, no fallback.
        await ds.query('UPDATE warehouses SET warehouse_group_id = (SELECT id FROM warehouse_groups WHERE is_project) WHERE id = $1', [hcmId]);
        await ds.query('UPDATE warehouse_groups SET is_project = false WHERE is_project');
        expect((await create(hcmId).expect(422)).body.code).toBe('PROJECT_WAREHOUSE_GROUP_REQUIRED');
      } finally {
        await ds.query(`UPDATE warehouse_groups SET is_project = true WHERE code = 'PROJECT'`);
        await ds.query(`UPDATE warehouses SET warehouse_group_id = (SELECT id FROM warehouse_groups WHERE code = 'PROJECT') WHERE id = $1`, [hcmId]);
      }
    });

    it('B23 persists and clears the planned GRR approver without starting workflow', async () => {
      const { po, poLines } = await donePo(1, 5);
      const { id } = (await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId,
        draftApproverId: approverId, lines: [{ sourceLineId: poLines[1].id, quantity: 2 }] }).expect(201)).body;
      const [{ id: alternate }] = await ds.query("SELECT id FROM users WHERE username = 'warehouse'");
      expect((await detail(id)).draftApproverId).toBe(approverId);
      for (const candidate of [alternate, null, approverId]) {
        expect((await edit(id, 2, { draftApproverId: candidate })).status).toBe(204);
        expect(await detail(id)).toMatchObject({ draftApproverId: candidate, approvalStatus: 'DRAFT', approvalRound: 0 });
      }
      expect(await ds.query('SELECT 1 FROM grr_workflow_nodes WHERE grr_id = $1', [id])).toEqual([]);
      expect(await ds.query('SELECT 1 FROM grr_notifications WHERE grr_id = $1', [id])).toEqual([]);
    });

    it('I-GRR-10…15, I-GRR-05: draft, rejected and recalled GRRs keep holding; edits release or reuse their own hold; resubmit opens a new round', async () => {
      const { po, poLines } = await donePo(1, 10);
      const bulk = poLines[1];
      const a = (await newGrr(po, [bulk], [6]).expect(201)).body.id;
      expect((await newGrr(po, [bulk], [5]).expect(422)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED'); // I-GRR-10
      expect(await avail(po, bulk.id)).toBe(4);
      expect((await act(creator, a, 'submit', { approverId })).status).toBe(204);
      expect((await act(creator, a, 'recall', { reason: 'Sửa số lượng' })).status).toBe(204); // I-GRR-12
      expect(await avail(po, bulk.id)).toBe(4);
      expect((await act(creator, a, 'submit', { approverId })).status).toBe(204);
      expect((await act(approver, a, 'reject', { reason: 'Thiếu chứng từ' })).status).toBe(204);
      await newGrr(po, [bulk], [5]).expect(422); // I-GRR-11: a rejected GRR still holds
      expect((await edit(a, 2)).status).toBe(204); // I-GRR-13
      expect(await avail(po, bulk.id)).toBe(8);
      expect((await edit(a, 10)).status).toBe(204); // I-GRR-15: own hold counted once
      expect(await avail(po, bulk.id)).toBe(0);
      expect(Number((await detail(a)).lines[0].availableQuantity)).toBe(10);
      expect((await edit(a, 11)).status).toBe(422);
      expect((await act(creator, a, 'submit', { approverId })).status).toBe(204); // I-GRR-05
      expect(await detail(a)).toMatchObject({ approvalStatus: 'WAITING_FOR_APPROVE', approvalRound: 3 });
      const history = (await http().get(`/goods-receipt-requests/${a}/history`).set(as(creator)).expect(200)).body;
      expect(JSON.stringify(history)).toContain('Thiếu chứng từ');
    });

    it('I-GRR-07: concurrent GRRs on one PO line never exceed the PO (row lock)', async () => {
      const { po, poLines } = await donePo(1, 10);
      const results = await Promise.all([newGrr(po, [poLines[1]], [6]), newGrr(po, [poLines[1]], [6])]);
      expect(results.map(r => r.status).sort()).toEqual([201, 422]);
      expect(await avail(po, poLines[1].id)).toBe(4);
    });

    it('I-GRR-06, I-GRR-09: the creator is never a candidate; reassignment moves the task to another eligible approver', async () => {
      const { po, poLines } = await donePo(1, 1);
      const id = (await newGrr(po, poLines, [1, 1]).expect(201)).body.id;
      const candidates = JSON.stringify((await http().get(`/goods-receipt-requests/${id}/candidates`).query({ version: (await ctx(id)).version }).set(as(creator)).expect(200)).body);
      expect(candidates).not.toContain(`"id":${salesUserId},`);
      expect((await act(creator, id, 'submit', { approverId: salesUserId })).status).toBe(422);
      expect((await act(creator, id, 'submit', { approverId })).status).toBe(204);
      const keeper = await login(app, 'warehouse', 'role-users-test');
      const keeperId = (await http().get('/auth/me').set(as(keeper))).body.id;
      const c = await ctx(id);
      const pool = (await http().get(`/goods-receipt-requests/${id}/reassignment-candidates`).query(c).set(as(creator)).expect(200)).body;
      expect(JSON.stringify(pool)).toContain(`"id":${keeperId}`);
      expect((await act(creator, id, 'reassign', { assigneeId: keeperId })).status).toBe(400); // reason required
      expect((await act(creator, id, 'reassign', { assigneeId: keeperId, reason: 'Người duyệt nghỉ phép' })).status).toBe(204);
      expect((await act(approver, id, 'approve')).status).toBe(403);
      expect(JSON.stringify((await http().get('/grr-notifications').set(as(approver))).body)).toContain('REASSIGNED_AWAY');
      expect((await act(keeper, id, 'approve')).status).toBe(204);
      expect((await detail(id)).approvalStatus).toBe('APPROVED');
    });

    it('I-GRR-03, I-CD-03, I-CD-10: moving a GRR to a branch without candidates: no candidate, submit refused, draft save allowed', async () => {
      const [{ id: branch }] = await ds.query(`INSERT INTO branches (code, name) VALUES ('T-HN', 'Chi nhánh Hà Nội') RETURNING id`);
      const [{ id: hn }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id) VALUES ('T-HN', 'Kho Hà Nội', $1, (SELECT id FROM warehouse_groups WHERE is_project)) RETURNING id`, [branch]);
      const { po, poLines } = await donePo(1, 1);
      const id = (await newGrr(po, poLines, [1, 1]).expect(201)).body.id;
      expect((await edit(id, 1, { draftApproverId: approverId })).status).toBe(204);
      const v = (await ctx(id)).version;
      expect((await http().get(`/goods-receipt-requests/${id}/candidates`).query({ version: v, warehouseId: hn }).set(as(creator)).expect(200)).body.approvers).toEqual([]);
      const d = await detail(id);
      const res = await http().patch(`/goods-receipt-requests/${id}`).set(as(creator)).send({ version: d.version, warehouseId: hn, submitApproverId: approverId,
        lines: d.lines.map((l: { id: number; sourceLineId: number; quantity: string }) => ({ id: l.id, sourceLineId: l.sourceLineId, quantity: Number(l.quantity) })) });
      expect(res.status).toBe(422);
      expect((await detail(id))).toMatchObject({ approvalStatus: 'DRAFT', warehouseId: hcmId, version: d.version });
      expect((await edit(id, 1, { warehouseId: hn })).status).toBe(204); // saving without submit is allowed (GRR-WF-03)
      expect(await detail(id)).toMatchObject({ warehouseId: hn, draftApproverId: null });
    });

    it('I-CD-06: a waiting approver who leaves GRR_APPROVE keeps the task but cannot approve; the creator recalls', async () => {
      const { po, poLines } = await donePo(1, 1);
      const id = (await newGrr(po, poLines, [1, 1]).expect(201)).body.id;
      expect((await act(creator, id, 'submit', { approverId })).status).toBe(204);
      const [removed] = await ds.query(`DELETE FROM workflow_candidate_members WHERE user_id = $1 AND group_id = (SELECT id FROM workflow_candidate_groups WHERE code = 'GRR_APPROVE') RETURNING group_id, user_id, branch_id, created_by`, [approverId]);
      try {
        expect((await detail(id))).toMatchObject({ assignedApproverId: approverId, pendingAssigneeEligible: false });
        expect((await act(approver, id, 'approve')).status).toBeGreaterThanOrEqual(400);
        expect((await act(creator, id, 'recall', { reason: 'Người duyệt không còn trong nhóm' })).status).toBe(204);
        expect((await detail(id)).approvalStatus).toBe('DRAFT');
      } finally {
        for (const r of removed) await ds.query('INSERT INTO workflow_candidate_members (group_id, user_id, branch_id, created_by) VALUES ($1, $2, $3, $4)', [r.group_id, r.user_id, r.branch_id, r.created_by]);
      }
    });

    it('I-GRR-08: lines and staged dossier files commit together and roll back together when submission fails', async () => {
      const { po, poLines } = await donePo(1, 4);
      const id = (await newGrr(po, [poLines[1]], [2]).expect(201)).body.id;
      const sessionKey = '3f1d8e0a-6c55-4f0e-9a2f-0d6b3c1a2b7e';
      const file = (await http().post(`/goods-receipt-requests/${id}/dossier/files/0?session=${sessionKey}`).set(as(creator))
        .attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF'), { filename: 'bien-ban-giao-hang.pdf', contentType: 'application/pdf' }).expect(201)).body;
      const dossier = { rows: [], sessionKey, added: [file.id] };
      expect((await edit(id, 3, { dossier, submitApproverId: salesUserId })).status).toBe(422);
      expect((await detail(id)).lines[0].quantity).toBe('2');
      expect((await http().get(`/goods-receipt-requests/${id}/dossier`).set(as(creator)).expect(200)).body.supplements).toEqual([]);
      expect((await edit(id, 3, { dossier })).status).toBe(204);
      expect((await detail(id)).lines[0].quantity).toBe('3');
      expect((await http().get(`/goods-receipt-requests/${id}/dossier`).set(as(creator)).expect(200)).body.supplements).toMatchObject([{ id: file.id }]);
    });

    it('I-PG-01/02/04/05: Đặt mua = Đã nhập + Đang giữ chưa nhập + Còn được lập; receipt status per line/PO from received only; a GR recall moves it back', async () => {
      const { po, poLines } = await donePo(1, 10);
      const bulk = poLines[1];
      const statuses = async () => {
        const view = (await http().get(`/purchase-orders/${po}`).set(as(creator)).expect(200)).body;
        return [view.receiptStatus, ...view.lines.map((l: { receiptStatus: string }) => l.receiptStatus)];
      };
      const listed = async (receipt: string) => (await http().get(`/purchase-orders/list?receipt=${receipt}&size=100`).set(as(creator)).expect(200))
        .body.items.some((row: { id: number }) => row.id === po);
      const a = (await newGrr(po, [bulk], [4]).expect(201)).body.id;
      expect((await act(creator, a, 'submit', { approverId })).status).toBe(204);
      expect((await act(approver, a, 'approve')).status).toBe(204);
      // I-PG-04: an approved GRR holds quantity but receives nothing.
      expect(await statuses()).toEqual(['NOT_RECEIVED', 'NOT_RECEIVED', 'NOT_RECEIVED']);
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: a }).expect(201)).body.id;
      await ok(toApproval(gr));
      await ok(grAct(approver, gr, 'approve'));
      const b = (await newGrr(po, [bulk], [3]).expect(201)).body.id;
      expect((await act(creator, b, 'submit', { approverId })).status).toBe(204);
      await newGrr(po, [bulk], [2]).expect(201);
      const progress = async () => {
        const line = (await http().get(`/purchase-orders/${po}`).set(as(creator)).expect(200)).body.lines.find((l: { id: number }) => l.id === bulk.id);
        return [line.quantity, line.receivedQuantity, line.holdingQuantity, line.remainingToRequest].map(Number);
      };
      expect(await progress()).toEqual([10, 4, 5, 1]);
      expect(await statuses()).toEqual(['PARTIALLY_RECEIVED', 'NOT_RECEIVED', 'PARTIALLY_RECEIVED']);
      expect([await listed('PARTIALLY_RECEIVED'), await listed('NOT_RECEIVED')]).toEqual([true, false]); // I-PG-05
      await ok(grAct(creator, gr, 'recall', { reason: 'Nhận nhầm hàng' }));
      expect(await progress()).toEqual([10, 0, 9, 1]);
      expect(await statuses()).toEqual(['NOT_RECEIVED', 'NOT_RECEIVED', 'NOT_RECEIVED']);
      expect([await listed('PARTIALLY_RECEIVED'), await listed('NOT_RECEIVED')]).toEqual([false, true]);
    });

    it('I-PG-04: a line received in full is RECEIVED while the PO stays PARTIALLY_RECEIVED', async () => {
      const { po, poLines } = await donePo(1, 4);
      const id = (await newGrr(po, [poLines[1]], [4]).expect(201)).body.id;
      expect((await act(creator, id, 'submit', { approverId })).status).toBe(204);
      expect((await act(approver, id, 'approve')).status).toBe(204);
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: id }).expect(201)).body.id;
      await ok(toApproval(gr));
      await ok(grAct(approver, gr, 'approve'));
      const view = (await http().get(`/purchase-orders/${po}`).set(as(creator)).expect(200)).body;
      expect([view.receiptStatus, ...view.lines.map((l: { receiptStatus: string }) => l.receiptStatus)]).toEqual(['PARTIALLY_RECEIVED', 'NOT_RECEIVED', 'RECEIVED']);
    });

    it('I-GRR-19, I-AU-03, I-PG-03: PO sources and receipts follow the reader scope; an unreadable PO is 404', async () => {
      const { po } = await donePo(1, 1);
      const sales = await login(app, 'purchaser', 'role-users-test'); // PO.VIEW, but only own POs
      await http().get(`/purchase-orders/${po}/lines-available-for-grr`).set(as(sales)).expect(404);
      const sources = (await http().get('/purchase-orders/list').query({ eligibleFor: 'GRR', size: 100 }).set(as(sales)).expect(200)).body;
      expect(sources.items.map((x: { id: number }) => x.id)).not.toContain(po);
      expect((await http().get(`/purchase-orders/${po}/receipts`).set(as(sales))).status).toBe(404);
      const receipts = (await http().get(`/purchase-orders/${po}/receipts`).set(as(creator)).expect(200)).body;
      expect(receipts).toEqual({ items: [] });
    });

    it('R03, I-REF-01/02, I-PG-03: GRR detail carries the creator role, PR ids and its current PNK even when the reader cannot open it (403)', async () => {
      const grr = await approvedGrr(1, 1);
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      const own = (await http().get(`/goods-receipt-requests/${grr}`).set(as(creator)).expect(200)).body;
      expect(own.creatorRole).toBeTruthy();
      expect(own.lines.every((l: { prId: unknown }) => typeof l.prId === 'number')).toBe(true);
      expect(own.receipt).toMatchObject({ id: gr, approvalStatus: 'DRAFT' });
      const po = own.purchaseOrderId;
      expect((await http().get(`/purchase-orders/${po}/receipts`).set(as(creator)).expect(200)).body.items)
        .toMatchObject([{ id: grr, receiptId: gr, receiptNumber: own.receipt.documentNumber }]);
      // The GRR creator with GR.VIEW CREATOR only still sees the admin's PNK as a reference; opening it is 403 (I-REF-02).
      const purchaser = await login(app, 'purchaser', 'role-users-test');
      await ds.query('UPDATE goods_receipt_requests SET created_by = (SELECT id FROM users WHERE username = $2) WHERE id = $1', [grr, 'purchaser']);
      expect((await http().get(`/goods-receipt-requests/${grr}`).set(as(purchaser)).expect(200)).body.receipt).toMatchObject({ id: gr });
      await http().get(`/goods-receipts/${gr}`).set(as(purchaser)).expect(403);
      expect((await post(purchaser, `/goods-receipt-requests/${grr}/recall`, { ...await grrContext(ds, grr), reason: 'x' })).body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');
    });
  });

  describe('INV2.6d purchase type and GRR finance (05 §I.9 I-PT, §I.10 I-GRF)', () => {
    const get = (token: string, url: string) => http().get(url).set(as(token));
    const detail = async (id: number, token = creator) => (await get(token, `/goods-receipt-requests/${id}`).expect(200)).body;
    const ctx = (id: number) => grrContext(ds, id);
    const patch = async (id: number, body: object, token = creator) => http().patch(`/goods-receipt-requests/${id}`).set(as(token))
      .send({ version: (await ctx(id)).version, ...body });
    const linesOf = (d: { lines: { id: number; sourceLineId: number; quantity: string }[] }, change: Record<number, object> = {}) =>
      d.lines.map((l, i) => ({ id: l.id, sourceLineId: l.sourceLineId, quantity: Number(l.quantity), ...change[i] }));
    const IMPORT_DOCS = { invoiceNumber: 'CI-2026-01', invoiceDate: '2026-12-02', customsDeclarationNumber: '106000123450',
      customsDeclarationDate: '2026-12-03', customsTypeCode: 'A11' };
    /** DONE IMPORT PO in USD (Test fixture: currency set on the DONE PO; unit price 100 from the PR fixture). */
    const importPo = async (qtySn: number, qtyBulk: number) => {
      const res = await donePo(qtySn, qtyBulk, { purchaseType: 'IMPORT' });
      await ds.query(`UPDATE purchase_orders SET currency_code = 'USD', currency_decimal_places = 2, exchange_rate = 25000.5,
        exchange_rate_source = 'MANUAL' WHERE id = $1`, [res.po]);
      return res;
    };
    const newGrr = (po: number, lines: { id: number; quantity: string }[], extra: object = {}, token = creator) => post(token, '/goods-receipt-requests', {
      purchaseOrderId: po, warehouseId: hcmId, lines: lines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) })), ...extra });

    it('I-IVF-01…05: prices each lot from the source, sums before rounding, protects price/scope and removes value on recall', async () => {
      const [{ id: warehouseId }] = await ds.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id)
        SELECT 'INV31', 'Kho UAT tồn lô', branch_id, warehouse_group_id FROM warehouses WHERE id = $1 RETURNING id`, [hcmId]);
      await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id)
        SELECT id, $1 FROM users WHERE username = $2`, [warehouseId, process.env.SEED_ADMIN_USERNAME]);
      const receiveImport = async (exchangeRate: string) => {
        const { po, poLines } = await importPo(1, 3);
        await ds.query('UPDATE purchase_order_lines SET unit_price = 10.0049 WHERE id = $1', [poLines[1].id]);
        const grr = (await newGrr(po, [poLines[1]], { ...IMPORT_DOCS, warehouseId }).expect(201)).body.id;
        await ok(patch(grr, { exchangeRate, importVatAmount: '80000',
          lines: linesOf(await detail(grr), { 0: { importDutyAmount: '1' } }) }));
        await ok(post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId }));
        await ok(post(approver, `/goods-receipt-requests/${grr}/approve`, await ctx(grr)));
        const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
        await ok(toApproval(gr));
        await ok(grAct(approver, gr, 'approve'));
        return gr;
      };
      const a = await receiveImport('25000.54');
      const b = await receiveImport('25001.54');
      const balancePath = `/inventories?warehouseId=${warehouseId}&q=pn-bulk`;
      const lotsPath = `/inventories/lots?warehouseId=${warehouseId}&q=pn-bulk&sort=goodsReceiptNumber&dir=desc`;
      const historyPath = `/inventories/transactions?warehouseId=${warehouseId}&q=PN-BULK`;
      const list = async (url: string, token = creator) => (await get(token, url).expect(200)).body;
      const lots = await list(lotsPath);
      expect(lots).toMatchObject({ total: 2, canViewPrice: true, items: [
        { goodsReceiptId: b, currencyCode: 'USD', unitPrice: '10.0049', exchangeRate: '25001.54', receiptUnitPriceVnd: '250138', stockValue: '750415' },
        { goodsReceiptId: a, currencyCode: 'USD', unitPrice: '10.0049', exchangeRate: '25000.54', receiptUnitPriceVnd: '250128', stockValue: '750385' },
      ] });
      expect(await list(lotsPath + '&page=2')).toMatchObject({ items: [], total: 2 });
      expect(await list(balancePath)).toMatchObject({ total: 1, items: [{ onHandQuantity: '6', stockValue: '1500799' }] });
      const movements = await list(historyPath);
      expect(movements).toMatchObject({ total: 2, items: [
        { documentId: b, movementType: 'IN', sourceDocumentType: 'GR', quantity: '3' },
        { documentId: a, movementType: 'IN', sourceDocumentType: 'GR', quantity: '3' },
      ] });
      expect(await list(historyPath + '&page=2')).toMatchObject({ total: 2, items: [] });
      expect(await list(historyPath + '&sort=documentNumber&dir=asc')).toMatchObject({ items: [{ documentId: a }, { documentId: b }] });
      expect(await list(historyPath + '&from=2000-01-01&to=2000-01-01')).toMatchObject({ total: 0, items: [] });
      await get(creator, historyPath + '&to=2026-02-31').expect(400);

      const staff = await login(app, 'warehouse-staff', 'role-users-test');
      expect(await list(historyPath, staff)).toEqual({ canViewPrice: false, total: 0, items: [] });
      expect(await list(lotsPath, staff)).toEqual({ canViewPrice: false, total: 0, items: [] });
      expect(await list(balancePath, staff)).toEqual({ canViewPrice: false, total: 0, items: [] });
      await ds.query(`INSERT INTO user_warehouses (user_id, warehouse_id)
        SELECT id, $1 FROM users WHERE username = 'warehouse-staff'`, [warehouseId]);
      const unpriced = await list(lotsPath + '&sort=stockValue', staff);
      expect(unpriced).toMatchObject({ canViewPrice: false, total: 2 });
      for (const row of unpriced.items) {
        for (const key of ['currencyCode', 'unitPrice', 'exchangeRate', 'receiptUnitPriceVnd', 'stockValue']) {
          expect(row).not.toHaveProperty(key);
        }
      }
      expect((await list(balancePath, staff)).items[0]).not.toHaveProperty('stockValue');
      const chief = await login(app, 'chief-accountant', 'role-users-test');
      await get(chief, lotsPath).expect(403);
      await get(chief, balancePath).expect(403);
      await get(chief, historyPath).expect(403);
      const staffHistory = await list(historyPath, staff);
      expect(staffHistory).toMatchObject({ total: 2, items: [{ documentId: b }, { documentId: a }] });
      for (const row of staffHistory.items) {
        expect(Object.keys(row).sort()).toEqual(['createdAt', 'documentId', 'documentNumber', 'id', 'movementType',
          'partNumber', 'productId', 'productName', 'quantity', 'sourceDocumentType', 'uom', 'warehouseCode',
          'warehouseId', 'warehouseName'].sort());
      }

      await ok(grAct(creator, b, 'recall', { reason: 'I-IVF-05' }));
      expect(await list(lotsPath)).toMatchObject({ total: 1, items: [{ goodsReceiptId: a, stockValue: '750385' }] });
      expect(await list(balancePath)).toMatchObject({ items: [{ onHandQuantity: '3', stockValue: '750385' }] });
      expect((await get(creator, `/goods-receipts/${b}`).expect(200)).body.history[0]).toMatchObject({ action: 'RECALL' });
      expect(await list(historyPath)).toMatchObject({ total: 1, items: [{ documentId: a }] });
      expect(await list(historyPath + '&lotId=' + lots.items[0].id)).toMatchObject({ total: 0, items: [] });
      expect(await ds.query('SELECT movement_type FROM inventory_transactions WHERE warehouse_id = $1', [warehouseId]))
        .toEqual([{ movement_type: 'IN' }]);
    });
    /** Removes GRR.VIEW_PRICE from the non-admin roles of `username` for the duration of `fn` (grants are read per request). */
    async function withoutGrrPrice<T>(username: string, fn: () => Promise<T>): Promise<T> {
      const [removed]: [{ role_id: number; permission_id: number }[]] = await ds.query(`DELETE FROM role_permissions rp USING permissions p, roles r
        WHERE p.id = rp.permission_id AND p.code = 'GRR.VIEW_PRICE' AND r.id = rp.role_id AND r.code <> 'ADMIN'
          AND rp.role_id IN (SELECT ur.role_id FROM user_roles ur JOIN users u ON u.id = ur.user_id WHERE u.username = $1)
        RETURNING rp.role_id, rp.permission_id`, [username]);
      try { return await fn(); } finally {
        for (const r of removed) await ds.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [r.role_id, r.permission_id]);
      }
    }

    it('I-PT-01/03/04/05: PO defaults to DOMESTIC, IMPORT is chosen on the PO; the GRR inherits it and never accepts it', async () => {
      const { po: domestic } = await donePo(1, 1);
      expect((await get(creator, `/purchase-orders/${domestic}`).expect(200)).body.purchaseType).toBe('DOMESTIC');
      const { po, poLines } = await donePo(1, 1, { purchaseType: 'IMPORT' });
      expect((await get(creator, `/purchase-orders/${po}`).expect(200)).body.purchaseType).toBe('IMPORT');
      expect((await get(creator, '/purchase-orders/list?size=100').expect(200)).body.items.find((d: { id: number }) => d.id === po).purchaseType).toBe('IMPORT');
      expect((await newGrr(po, poLines, { ...IMPORT_DOCS, purchaseType: 'DOMESTIC' })).status).toBe(400); // PURCHASE-TYPE-05
      const grr = (await newGrr(po, poLines, IMPORT_DOCS).expect(201)).body.id;
      expect((await detail(grr)).purchaseType).toBe('IMPORT');
      expect((await get(creator, '/goods-receipt-requests?size=100').expect(200)).body.items.find((d: { id: number }) => d.id === grr).purchaseType).toBe('IMPORT');
      expect(await ds.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name IN ('goods_receipt_requests', 'goods_receipts')
        AND column_name = 'purchase_type'`)).toEqual([{ n: 0 }]); // ADR-0020 §9: read through the PO, never copied
    });

    it('I-PT-02: the purchase type changes only while the PO is editable, recorded as an edit', async () => {
      const { po } = await donePo(1, 1, {}, true);
      const editPo = async (id: number, purchaseType: string) => {
        const d = (await get(creator, `/purchase-orders/${id}`).expect(200)).body;
        return http().patch(`/purchase-orders/${id}`).set(as(creator)).send({ version: d.version, purchaseType,
          lines: d.lines.map((l: { id: number; sourceLineId: number; quantity: string }) => ({ id: l.id, sourceLineId: l.sourceLineId, quantity: Number(l.quantity) })) });
      };
      expect((await editPo(po, 'IMPORT')).status).toBe(204);
      const d = (await get(creator, `/purchase-orders/${po}`).expect(200)).body;
      expect([d.purchaseType, d.history.some((h: { action: string }) => h.action === 'EDIT')]).toEqual(['IMPORT', true]);
      expect((await editPo(po, 'SOMETHING')).status).toBe(400);
      const { po: done } = await donePo(1, 1);
      expect((await editPo(done, 'IMPORT')).status).toBeGreaterThanOrEqual(400);
      expect((await get(creator, `/purchase-orders/${done}`).expect(200)).body.purchaseType).toBe('DOMESTIC');
    });

    it('I-GRF-01, I-GRF-10, I-GRF-12, I-GRF-22: DOMESTIC inherits the PO rate and VAT rate; VAT invoice required on submit; approver edits the rate when approving', async () => {
      const { po, poLines } = await donePo(1, 2);
      const poDetail = (await get(creator, `/purchase-orders/${po}`).expect(200)).body;
      const grr = (await newGrr(po, poLines, { ...GRR_TEST_INVOICE, invoiceNumber: null }).expect(201)).body.id; // draft without invoice is allowed
      let d = await detail(grr);
      expect(d).toMatchObject({ canViewPrice: true, canEditFinance: true, financeComplete: true, invoiceNumber: null });
      expect(d.finance).toMatchObject({ currencyCode: poDetail.currencyCode, exchangeRate: poDetail.exchangeRate });
      expect(d.lines.map((l: { finance: { taxRate: string; unitPrice: string } }) => [l.finance.taxRate, l.finance.unitPrice]))
        .toEqual(poDetail.lines.map((l: { taxRate: string; unitPrice: string }) => [String(Number(l.taxRate)), l.unitPrice]));
      expect((await patch(grr, { lines: linesOf(d), exchangeRate: '2' })).body.code).toBe('FINANCE_FIELD_NOT_EDITABLE'); // DOMESTIC rate fixed
      const submit = await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId });
      expect([submit.status, submit.body.code, submit.body.detail]).toEqual([422, 'GRR_DOCINFO_REQUIRED', expect.stringContaining('invoiceNumber')]);
      await patch(grr, { lines: linesOf(d), invoiceNumber: 'HD-01' }).then(r => expect(r.status).toBe(204));
      await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId }).expect(204);
      d = await detail(grr, approver);
      expect(d.canEditFinance).toBe(Boolean(d.canViewPrice)); // assigned approver
      const before = await ds.query('SELECT tax_rate FROM purchase_order_lines WHERE purchase_order_id = $1 ORDER BY id', [po]);
      await post(approver, `/goods-receipt-requests/${grr}/approve`, { ...await ctx(grr), lines: [{ id: d.lines[0].id, taxRate: '8' }] }).expect(204);
      d = await detail(grr);
      expect([d.approvalStatus, d.financeComplete, d.lines[0].finance.taxRate]).toEqual(['APPROVED', true, '8']);
      expect(await ds.query('SELECT tax_rate FROM purchase_order_lines WHERE purchase_order_id = $1 ORDER BY id', [po])).toEqual(before); // PQ09: PO unchanged
      const history = (await get(creator, `/goods-receipt-requests/${grr}/history`).expect(200)).body.items;
      expect(JSON.stringify(history.filter((h: { action: string }) => h.action === 'APPROVE'))).not.toMatch(/taxRate|"8"/); // PRICE-AUTH-06
    });

    it('I-GRF-02, I-GRF-03, I-GRF-13: IMPORT starts undeclared (null ≠ 0); formulas round per line; customs or a reason is required on submit', async () => {
      const { po, poLines } = await importPo(3, 1);
      const grr = (await newGrr(po, poLines, { invoiceNumber: 'CI-1', invoiceDate: '2026-12-02' }).expect(201)).body.id;
      let d = await detail(grr);
      expect(d).toMatchObject({ purchaseType: 'IMPORT', hasCustomsDeclaration: true, financeComplete: false });
      expect(d.finance).toMatchObject({ currencyCode: 'USD', exchangeRate: '25000.5', importVatAmount: null, importValue: null, totalWithTax: null });
      expect(d.lines.map((l: { finance: { importDutyAmount: string | null } }) => l.finance.importDutyAmount)).toEqual([null, null]);
      expect((await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId })).body.detail)
        .toMatch(/customsDeclarationNumber, customsDeclarationDate, customsTypeCode/);
      await patch(grr, { lines: linesOf(d), hasCustomsDeclaration: false }).then(r => expect(r.status).toBe(204));
      expect((await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId })).body.detail).toMatch(/noDeclarationReason/);
      expect((await patch(grr, { lines: linesOf(d, { 0: { taxRate: '10' } }) })).body.code).toBe('FINANCE_FIELD_NOT_EDITABLE'); // I-PRC-16
      expect((await patch(grr, { lines: linesOf(d), importVatAmount: '-1' })).status).toBe(400);
      expect((await patch(grr, { lines: linesOf(d), exchangeRate: '25000.123456789' })).status).toBe(400); // > 8 decimals
      await patch(grr, { lines: linesOf(d, { 0: { importDutyAmount: '0' }, 1: { importDutyAmount: '125000' } }), exchangeRate: '25100.33333333',
        importVatAmount: '850000', noDeclarationReason: 'Hàng mẫu' }).then(r => expect(r.status).toBe(204));
      d = await detail(grr);
      // 3 × 100 × 25100.33333333 = 7530099.999999 → 7530100; 1 × 100 × rate = 2510033.333333 → 2510033 (per line, then Σ).
      expect(d.lines.map((l: { finance: object }) => l.finance)).toEqual([
        expect.objectContaining({ amount: '300.00', convertedAmount: '7530100', importDutyAmount: '0', importValue: '7530100' }),
        expect.objectContaining({ amount: '100.00', convertedAmount: '2510033', importDutyAmount: '125000', importValue: '2635033' }),
      ]);
      expect(d.finance).toMatchObject({ convertedAmount: '10040133', importDutyTotal: '125000', importValue: '10165133', vatTotal: '850000', totalWithTax: '11015133' });
      expect(d.financeComplete).toBe(true);
      await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId }).expect(204);
    });

    it('GRR-FIN-03 / PURCHASE-TYPE-02: a foreign-currency DOMESTIC GRR computes amount by §1d in the PO currency and VND VAT without intermediate rounding (BA G1)', async () => {
      const { po, poLines } = await donePo(3, 1);
      await ds.query(`UPDATE purchase_orders SET currency_code = 'USD', currency_decimal_places = 2, exchange_rate = 25000.5,
        exchange_rate_source = 'MANUAL' WHERE id = $1`, [po]);
      const grr = (await newGrr(po, poLines, GRR_TEST_INVOICE).expect(201)).body.id;
      await patch(grr, { lines: linesOf(await detail(grr), { 0: { taxRate: '10' }, 1: { taxRate: '8' } }) }).then(r => expect(r.status).toBe(204));
      const d = await detail(grr);
      // 300.00 USD × 10% = 30.00 USD → × 25000.5 = 750015 VND; 100.00 × 8% = 8.00 → 200004 (VAT never computed on the VND amount).
      expect(d.lines.map((l: { finance: object }) => l.finance)).toEqual([
        expect.objectContaining({ amount: '300.00', convertedAmount: '7500150', importValue: '7500150', vatAmount: '750015' }),
        expect.objectContaining({ amount: '100.00', convertedAmount: '2500050', importValue: '2500050', vatAmount: '200004' }),
      ]);
      expect(d.finance).toMatchObject({ amount: '400.00', importValue: '10000200', vatTotal: '950019', totalWithTax: '10950219' });
      // BA G1: VND VAT = ROUND(qty × price × rate × rate%) with no intermediate rounding: 10.0049 × 25000.5 × 8% = 20010.20… → 20010
      // (rounding the USD VAT first would give 0.80 × 25000.5 = 20000). Totals stay Σ lines.
      await ds.query('UPDATE purchase_order_lines SET unit_price = 10.0049 WHERE id = $1', [poLines[1].id]);
      const odd = await detail(grr);
      expect(odd.lines[1].finance).toMatchObject({ amount: '10.00', convertedAmount: '250128', vatAmount: '20010' });
      expect(odd.finance).toMatchObject({ importValue: '7750278', vatTotal: '770025', totalWithTax: '8520303' });
    });

    it('I-GRF-16, I-GRF-18, I-GRF-19: quantity, line and rate changes reset the import duties and VAT to null', async () => {
      const { po, poLines } = await importPo(2, 4);
      const grr = (await newGrr(po, poLines, { ...IMPORT_DOCS, importVatAmount: '500', lines: poLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity), importDutyAmount: '10' })) }).expect(201)).body.id;
      const duties = async () => { const x = await detail(grr); return [x.lines.map((l: { finance: { importDutyAmount: string | null } }) => l.finance.importDutyAmount), x.finance.importVatAmount]; };
      expect(await duties()).toEqual([['10', '10'], '500']);
      let d = await detail(grr);
      expect((await patch(grr, { lines: linesOf(d, { 1: { quantity: 3 } }) })).status).toBe(204); // I-GRF-16
      expect(await duties()).toEqual([['10', null], null]);
      expect((await patch(grr, { lines: linesOf(await detail(grr), { 1: { importDutyAmount: '7' } }), importVatAmount: '400' })).status).toBe(204);
      d = await detail(grr);
      expect((await patch(grr, { lines: linesOf(d).slice(0, 1) })).status).toBe(204); // I-GRF-18: removing a line
      expect(await duties()).toEqual([['10'], null]);
      expect((await patch(grr, { lines: linesOf(await detail(grr)), importVatAmount: '400' })).status).toBe(204);
      expect((await patch(grr, { lines: linesOf(await detail(grr)), exchangeRate: '25000.5' })).status).toBe(204); // same rate: nothing resets
      expect(await duties()).toEqual([['10'], '400']);
      expect((await patch(grr, { lines: linesOf(await detail(grr)), exchangeRate: '26000' })).status).toBe(204); // I-GRF-19
      expect(await duties()).toEqual([[null], null]);
    });

    it('I-GRF-04, I-GRF-20, I-GRF-21, I-GRF-23: a creator without GRR.VIEW_PRICE works without prices; finance fields are 403; resets still run', async () => {
      const { po, poLines } = await importPo(1, 2);
      await ds.query(`UPDATE purchase_orders SET created_by = (SELECT id FROM users WHERE username = 'purchaser') WHERE id = $1`, [po]);
      const purchaser = await login(app, 'purchaser', 'role-users-test');
      await withoutGrrPrice('purchaser', async () => {
        const avail = (await get(purchaser, `/purchase-orders/${po}/lines-available-for-grr`).expect(200)).body;
        expect([avail.canViewPrice, avail.purchaseOrder.finance, avail.purchaseOrder.purchaseType, 'finance' in avail.lines[0]]).toEqual([false, null, 'IMPORT', false]);
        expect((await newGrr(po, poLines, { ...IMPORT_DOCS, exchangeRate: '1' }, purchaser)).status).toBe(403);
        const grr = (await newGrr(po, poLines, IMPORT_DOCS, purchaser).expect(201)).body.id;
        await ds.query('UPDATE goods_receipt_request_lines SET import_duty_amount = 5 WHERE goods_receipt_request_id = $1', [grr]);
        await ds.query('UPDATE goods_receipt_requests SET import_vat_amount = 9 WHERE id = $1', [grr]);
        const d = await detail(grr, purchaser);
        expect(d).toMatchObject({ canViewPrice: false, canEditFinance: false, financeComplete: true, finance: null, ...IMPORT_DOCS, purchaseType: 'IMPORT' });
        expect(JSON.stringify(d.lines)).not.toMatch(/unitPrice|importDuty|taxRate|amount/i);
        expect((await patch(grr, { lines: linesOf(d, { 0: { importDutyAmount: '1' } }) }, purchaser)).status).toBe(403);
        expect((await patch(grr, { lines: linesOf(d, { 1: { quantity: 1 } }) }, purchaser)).status).toBe(204); // I-GRF-20
        expect(await ds.query(`SELECT l.import_duty_amount AS duty, g.import_vat_amount AS vat FROM goods_receipt_request_lines l
          JOIN goods_receipt_requests g ON g.id = l.goods_receipt_request_id WHERE g.id = $1 ORDER BY l.id`, [grr]))
          .toEqual([{ duty: '5', vat: null }, { duty: null, vat: null }]);
        expect((await detail(grr, purchaser)).financeComplete).toBe(false);
      });
    });

    it('I-GRF-05…09: approval completes finance in one transaction; invalid or stale input saves nothing; without the price key an incomplete GRR is only rejectable', async () => {
      const { po, poLines } = await importPo(1, 1);
      const grr = (await newGrr(po, poLines, IMPORT_DOCS).expect(201)).body.id;
      const keeperId = (await ds.query(`SELECT id FROM users WHERE username = 'warehouse'`))[0].id;
      const keeper = await login(app, 'warehouse', 'role-users-test'); // Thủ kho: GRR_APPROVE at HCM, GRR.VIEW_PRICE by default
      await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await ctx(grr), approverId: keeperId }).expect(204);
      const lineIds = (await detail(grr)).lines.map((l: { id: number }) => l.id);
      const state = async () => (await ds.query(`SELECT g.approval_status AS s, g.import_vat_amount AS vat, array_agg(l.import_duty_amount ORDER BY l.id) AS duty
        FROM goods_receipt_requests g JOIN goods_receipt_request_lines l ON l.goods_receipt_request_id = g.id WHERE g.id = $1 GROUP BY g.id`, [grr]))[0];
      const pending = { s: 'WAITING_FOR_APPROVE', vat: null, duty: [null, null] };
      const full = { importVatAmount: '100', lines: lineIds.map((id: number) => ({ id, importDutyAmount: '0' })) };
      // I-GRF-08: without GRR.VIEW_PRICE, incomplete → blocked with no field or value named; a finance payload → 403.
      await withoutGrrPrice('warehouse', async () => {
        const blocked = await post(keeper, `/goods-receipt-requests/${grr}/approve`, await ctx(grr));
        expect([blocked.status, blocked.body.code, blocked.body.detail]).toEqual([422, 'GRR_FINANCE_INCOMPLETE', 'Financial information is incomplete']);
        expect((await post(keeper, `/goods-receipt-requests/${grr}/approve`, { ...await ctx(grr), ...full })).status).toBe(403);
        expect((await detail(grr, keeper))).toMatchObject({ canViewPrice: false, canEditFinance: false, financeComplete: false, finance: null });
      });
      expect(await state()).toEqual(pending);
      // I-GRF-06: invalid value or stale version → nothing saved, status unchanged.
      expect((await post(keeper, `/goods-receipt-requests/${grr}/approve`, { ...await ctx(grr), ...full, importVatAmount: '1.5' })).status).toBe(400);
      expect((await post(keeper, `/goods-receipt-requests/${grr}/approve`, { ...await ctx(grr), ...full, version: 1 })).status).toBe(409);
      expect((await post(keeper, `/goods-receipt-requests/${grr}/approve`, { ...await ctx(grr), lines: full.lines })).body.code).toBe('GRR_FINANCE_INCOMPLETE');
      expect(await state()).toEqual(pending);
      // I-GRF-09: reject takes no finance payload.
      expect((await post(keeper, `/goods-receipt-requests/${grr}/reject`, { ...await ctx(grr), ...full, reason: 'x' })).status).toBe(400);
      // I-GRF-05: finance + approval in one transaction.
      await post(keeper, `/goods-receipt-requests/${grr}/approve`, { ...await ctx(grr), ...full }).expect(204);
      expect(await state()).toEqual({ s: 'APPROVED', vat: '100', duty: [0, 0] });
      expect((await detail(grr)).canEditFinance).toBe(false); // GRR-FIN-09: no edit after approval
    });

    it('I-PT-05, P3/P4 rollback (runbook INV2.6a §7): down stops on IMPORT POs and entered GRR data; up keeps PO figures and makes every PO DOMESTIC', async () => {
      const name = 'PurchaseTypeGrrFinance1736121600000';
      await clearGrWorkflow();
      await revertTo(ds, name);
      const poMoney = () => ds.query(`SELECT md5(string_agg(concat_ws('|', d.id, d.version, d.exchange_rate, d.currency_code, l.id, l.unit_price, l.tax_rate, l.quantity), ',' ORDER BY d.id, l.id)) AS h,
        count(DISTINCT d.id)::int AS n FROM purchase_orders d JOIN purchase_order_lines l ON l.purchase_order_id = d.id`);
      await expect(ds.undoLastMigration()).rejects.toThrow(/P3 down stops/);
      await ds.query(`UPDATE purchase_orders SET purchase_type = 'DOMESTIC'`);
      await expect(ds.undoLastMigration()).rejects.toThrow(/P4 down stops/);
      // Test fixture only: clear what the GRRs hold so the guard lets down through (a real system restores instead).
      await ds.query(`UPDATE goods_receipt_requests g SET exchange_rate = po.exchange_rate, import_vat_amount = NULL, has_customs_declaration = true,
        invoice_number = NULL, invoice_series = NULL, invoice_date = NULL, customs_declaration_number = NULL, customs_declaration_date = NULL,
        customs_type_code = NULL, no_declaration_reason = NULL FROM purchase_orders po WHERE po.id = g.purchase_order_id;
        UPDATE goods_receipt_request_lines SET import_duty_amount = NULL, tax_rate = NULL`);
      const before = await poMoney();
      await ds.undoLastMigration();
      expect(await ds.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name IN ('purchase_type', 'import_duty_amount', 'invoice_number')`)).toEqual([{ n: 0 }]);
      await ds.runMigrations();
      expect(await poMoney()).toEqual(before); // PURCHASE-TYPE-06: no figure or version changes
      expect(await ds.query(`SELECT purchase_type AS t, count(*)::int AS n FROM purchase_orders GROUP BY 1`)).toEqual([{ t: 'DOMESTIC', n: before[0].n }]);
    });
  });
  describe('INV2.7 BA follow-up: storage location and warranty per detail (STORAGE-LOC-001, GR-DET-04..06)', () => {
    let admin: string;
    let a1: number, a2: number, off: number, other: number;
    beforeAll(async () => {
      admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
      const hcmBranch = (await ds.query(`SELECT id FROM branches WHERE code = 'HCM'`))[0].id;
      const w2 = (await post(admin, '/warehouses', { code: 'W-LOC', name: 'Second warehouse', branchId: hcmBranch, warehouseGroupId: await projectGroup(ds) }).expect(201)).body.id;
      a1 = (await post(admin, '/storage-locations', { warehouseId: hcmId, code: 'A-01', name: 'Kệ A1' }).expect(201)).body.id;
      a2 = (await post(admin, '/storage-locations', { warehouseId: hcmId, code: 'A-02', name: 'Kệ A2', description: 'Tầng 2' }).expect(201)).body.id;
      off = (await post(admin, '/storage-locations', { warehouseId: hcmId, code: 'Z-OLD', name: 'Cũ' }).expect(201)).body.id;
      await http().patch(`/storage-locations/${off}/status`).set(as(admin)).send({ isActive: false }).expect(204);
      other = (await post(admin, '/storage-locations', { warehouseId: w2, code: 'A-01', name: 'Same code, other warehouse' }).expect(201)).body.id;
    });

    it('keeps codes unique per warehouse, case-insensitive', async () => {
      const dup = await post(admin, '/storage-locations', { warehouseId: hcmId, code: 'a-01', name: 'Dup' });
      expect(dup.status).toBe(409);
      expect(other).toBeGreaterThan(0); // the same code in another warehouse is fine
    });

    it('offers only the Active locations of the receiving warehouse to the GR selector', async () => {
      const rows = (await http().get(`/storage-locations?warehouseId=${hcmId}&activeOnly=true`).set(as(approver)).expect(200)).body;
      expect(rows.map((r: { code: string }) => r.code)).toEqual(['A-01', 'A-02']);
    });

    async function saveDetails(gr: number, details: object[]) {
      const version = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body.version;
      return http().patch(`/goods-receipts/${gr}/details`).set(as(creator)).send({ version, details });
    }

    it('INV3.5 I-CUR-01–03 separates current information from PNK and removes it with the recalled round', async () => {
      const gr = await grWithSerials(['INV35-STOCK-1', 'INV35-STOCK-2'], 3);
      const getGr = () => http().get(`/goods-receipts/${gr}`).set(as(creator)).expect(200);
      const original = (await getGr()).body.details.find((row: { serialNumber: string }) => row.serialNumber === 'INV35-STOCK-1');
      expect((await saveDetails(gr, [{ id: original.id, storageLocationId: a1 }])).status).toBe(204);
      await ok(toApproval(gr));
      await ok(grAct(approver, gr, 'approve'));
      const lookup = async (serial: string) => (await http().get('/inventories/serial-lookup').query({ q: serial }).set(as(admin)).expect(200)).body[0].id as number;
      const serialId = await lookup('INV35-STOCK-1');
      const otherSerialId = await lookup('INV35-STOCK-2');
      const [{ id: lotId }] = await ds.query(`SELECT l.id FROM inventory_lots l JOIN goods_receipt_lines r ON r.id = l.goods_receipt_line_id
        WHERE r.goods_receipt_id = $1 AND l.product_id = $2`, [gr, bulkProductId]);
      const snPath = `/inventories/serials/${serialId}/information`;
      const lotPath = `/inventories/lots/${lotId}/information`;
      const get = (path: string, user = admin) => http().get(path).set(as(user));
      const patch = (path: string, body: object, user = admin) => http().patch(path).set(as(user)).send(body);
      const pm = await login(app, 'pm', 'role-users-test');
      const staff = await login(app, 'warehouse-staff', 'role-users-test');
      const [{ warehouse_id: outside }] = await ds.query('SELECT warehouse_id FROM storage_locations WHERE id = $1', [other]);
      const originalStock = (await get(`/inventories/lots?lotId=${lotId}`).expect(200)).body;
      const receiptBefore = (await getGr()).body.details;
      const trace = `/inventories/serial-lookup?serialId=${serialId}`;
      const location = (await post(admin, '/storage-locations', { warehouseId: hcmId, code: 'INV35-ONLY', name: 'Vị trí tồn' }).expect(201)).body.id;
      await get(`/goods-receipts/${gr}`, pm).expect(403);
      expect((await get(trace, pm).expect(200)).body).toMatchObject({ storageLocation: 'Kệ A1', goodsReceipt: { id: gr } });
      await patch(snPath, { storageLocationId: location }, pm).expect(403);
      await patch(snPath, { storageLocationId: other }, staff).expect(422);
      await patch(snPath, { storageLocationId: off }, staff).expect(422);
      await patch(snPath, { warrantyEndDate: '2026-12-01' }, staff).expect(422);
      await patch(snPath, { warrantyStartDate: '2026-02-30' }, staff).expect(400);
      await patch(snPath, { quantity: 3 }, staff).expect(400);
      expect((await get(snPath + '/history', pm).expect(200)).body).toEqual([]);
      const dates = { warrantyStartDate: '2026-12-13', warrantyEndDate: '2027-12-13' };
      await Promise.all([patch(snPath, { storageLocationId: location }, staff).expect(204), patch(snPath, dates, staff).expect(204)]);
      await patch(lotPath, { storageLocationId: a2, ...dates }, staff).expect(204);
      await patch(snPath, dates, staff).expect(204); // retry is a no-op
      expect((await get(trace, pm).expect(200)).body).toMatchObject({ storageLocation: 'Vị trí tồn', ...dates });
      expect((await get(`/inventories/serial-lookup?serialId=${otherSerialId}`, pm).expect(200)).body).toMatchObject({ warrantyStartDate: null });
      const entries = (await get(snPath + '/history', pm).expect(200)).body;
      expect(entries).toHaveLength(2);
      expect(entries[0].id).toBeGreaterThan(entries[1].id);
      expect(entries.flatMap((entry: { changes: unknown[] }) => entry.changes)).toContainEqual({
        field: 'storageLocationId', before: 'A-01 · Kệ A1', after: 'INV35-ONLY · Vị trí tồn',
      });
      expect((await get(`/inventories/lots?lotId=${lotId}`).expect(200)).body).toEqual(originalStock);
      expect((await getGr()).body.details).toEqual(receiptBefore);

      const [{ id: staffId }] = await ds.query("SELECT id FROM users WHERE username = 'warehouse-staff'");
      await ds.query('DELETE FROM user_warehouses WHERE user_id = $1 AND warehouse_id = $2', [staffId, hcmId]);
      try {
        await get(snPath + '/history', staff).expect(404);
        await patch(snPath, { storageLocationId: null }, staff).expect(404);
      } finally {
        await ds.query('INSERT INTO user_warehouses VALUES ($1, $2)', [staffId, hcmId]);
      }
      await patch(snPath, { storageLocationId: null, warrantyStartDate: null, warrantyEndDate: null }, staff).expect(204);
      expect((await get(trace, pm).expect(200)).body).toMatchObject({ storageLocation: null, warrantyStartDate: null, warrantyEndDate: null });

      await ok(grAct(creator, gr, 'recall', { reason: 'INV3.5 kiểm vòng nhập' }));
      await get(snPath + '/history').expect(404);
      await get(lotPath + '/history').expect(404);
      expect(await ds.query('SELECT id FROM inventory_information_history WHERE id = ANY($1)', [entries.map((entry: { id: number }) => entry.id)])).toEqual([]);
      expect((await getGr()).body.details).toEqual(receiptBefore);
      expect((await patch(`/storage-locations/${location}`, { warehouseId: outside, code: 'INV35-ONLY', name: 'Vị trí tồn' })).body.code)
        .toBe('STORAGE_LOCATION_WAREHOUSE_LOCKED');
      expect((await saveDetails(gr, [{ id: original.id, storageLocationId: a2 }])).status).toBe(204);
      await ok(toApproval(gr));
      await ok(grAct(approver, gr, 'approve'));
      const newSerialId = await lookup('INV35-STOCK-1');
      expect(newSerialId).not.toBe(serialId);
      expect((await get(`/inventories/serial-lookup?serialId=${newSerialId}`, pm).expect(200)).body).toMatchObject({ storageLocation: 'Kệ A2', warrantyStartDate: null });
      expect((await get(`/inventories/serials/${newSerialId}/information/history`, pm).expect(200)).body).toEqual([]);
    });

    it('validates location and warranty on save, records before/after and locks the warehouse of a used location', async () => {
      const gr = await grWithSerials(['SN-LOC-1'], 2);
      const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
      const [sn] = detail.details.filter((d: { serialNumber: string | null }) => d.serialNumber);
      const bulk = detail.details.find((d: { serialNumber: string | null }) => !d.serialNumber);
      for (const [loc, code] of [[off, 'STORAGE_LOCATION_INVALID'], [other, 'STORAGE_LOCATION_INVALID']] as const) {
        const res = await saveDetails(gr, [{ id: sn.id, storageLocationId: loc }]);
        expect(res.body).toMatchObject({ code, fieldIssue: { index: sn.id, field: 'storageLocationId' } });
      }
      expect((await saveDetails(gr, [{ id: sn.id, warrantyStartDate: '2026-12-01' }])).body)
        .toMatchObject({ code: 'GR_WARRANTY_INCOMPLETE', fieldIssue: { index: sn.id } });
      expect((await saveDetails(gr, [{ id: bulk.id, warrantyStartDate: '2026-12-01', warrantyEndDate: '2026-11-30' }])).body)
        .toMatchObject({ code: 'GR_WARRANTY_RANGE', fieldIssue: { index: bulk.id, field: 'warrantyEndDate' } });
      expect((await saveDetails(gr, [{ id: sn.id, storageLocationId: a1, warrantyStartDate: '2026-12-01', warrantyEndDate: '2028-11-30' },
        { id: bulk.id, storageLocationId: a2 }])).status).toBe(204);
      const after = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body.details;
      expect(after.find((d: { id: number }) => d.id === sn.id)).toMatchObject({ storageLocationId: a1, storageLocationCode: 'A-01',
        warrantyStartDate: '2026-12-01', warrantyEndDate: '2028-11-30' });
      const [{ metadata }] = await ds.query(`SELECT metadata FROM approval_histories WHERE document_type = 'GR' AND document_id = $1
        AND action = 'DECLARE_DETAILS' ORDER BY id DESC LIMIT 1`, [gr]);
      expect(JSON.stringify(metadata)).toContain('A-01');
      const locked = await http().patch(`/storage-locations/${a1}`).set(as(admin)).send({ warehouseId: (await ds.query(`SELECT warehouse_id AS w FROM storage_locations WHERE id = $1`, [other]))[0].w, code: 'A-01', name: 'Kệ A1' });
      expect(locked.body.code).toBe('STORAGE_LOCATION_WAREHOUSE_LOCKED');
      await http().patch(`/storage-locations/${a1}`).set(as(admin)).send({ warehouseId: hcmId, code: 'A-01', name: 'Kệ A1 mới' }).expect(204);
      // Deactivating keeps the stored reference and its history; the location is no longer offered.
      await http().patch(`/storage-locations/${a1}/status`).set(as(admin)).send({ isActive: false }).expect(204);
      const kept = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body.details.find((d: { id: number }) => d.id === sn.id);
      expect(kept).toMatchObject({ storageLocationId: a1, storageLocationActive: false });
      expect((await saveDetails(gr, [{ id: bulk.id, storageLocationId: a1 }])).body.code).toBe('STORAGE_LOCATION_INVALID');
      await http().patch(`/storage-locations/${a1}/status`).set(as(admin)).send({ isActive: true }).expect(204);
      const history = (await http().get(`/storage-locations/${a1}/history`).set(as(admin)).expect(200)).body;
      expect(JSON.stringify(history)).toContain('LOCATION_DISABLED');
    });

    it('notifies the final approver only when the GR reaches the approval step (BA03, GR-WF-04)', async () => {
      const chief = await login(app, 'chief-accountant', 'role-users-test'); // GR_APPROVE candidate of the Test fixture
      const chiefId = (await http().get('/auth/me').set(as(chief))).body.id;
      const gr = await grWithSerials(['SN-BA03'], 1);
      await ok(submitGr(gr, approverId, chiefId));
      const tasks = async () => (await http().get('/gr-notifications').set(as(chief)).expect(200)).body
        .filter((n: { grId: number }) => n.grId === gr);
      expect(await tasks()).toEqual([]);
      await ok(grAct(approver, gr, 'review', { details: [] }));
      expect((await tasks()).map((n: { action: string }) => n.action)).toEqual(['REQUEST_APPROVAL']);
    });

    it('rejects a serial repeated inside the GR on save with the field issue (BA02, BA05)', async () => {
      const gr = await grWithSerials(['SN-HALF'], 1, 2); // one of two declared: saved (GR-DET-06)
      const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
      const sns = detail.details.filter((d: { lineId: number }) =>
        detail.lines.find((l: { id: number; isSerialTracked: boolean }) => l.id === d.lineId).isSerialTracked);
      const res = await saveDetails(gr, [{ id: sns[1].id, serialNumber: 'sn-half' }]);
      expect(res.body).toMatchObject({ code: 'GR_SERIAL_DUPLICATE', fieldIssue: { index: sns[1].id, field: 'serialNumber' } });
    });
  });
  describe('INV2.7 list source selection and row actions (COMMON-LIST-SOURCE-001, COMMON-ROW-ACTION-001, 05 I-LST)', () => {
    type Row = { id: number; version: number; approvalRound: number; step: string; canRecall: boolean; canCancel: boolean; canCreateGr?: boolean; canCreateGrr?: boolean };
    const grrRow = async (token: string, id: number, query = '') =>
      ((await http().get(`/goods-receipt-requests?size=100${query}`).set(as(token)).expect(200)).body.items as Row[]).find(r => r.id === id);
    const poRow = async (token: string, id: number, query = '') =>
      ((await http().get(`/purchase-orders/list?size=100${query}`).set(as(token)).expect(200)).body.items as Row[]).find(r => r.id === id);
    const newGrr = (po: number, lines: { id: number }[]) => post(creator, '/goods-receipt-requests', {
      purchaseOrderId: po, warehouseId: hcmId, lines: lines.map(l => ({ sourceLineId: l.id, quantity: 1 })) });
    /** I-LST-02: the list row carries the detail's Thu hồi/Hủy flags and the ActionContext of the row. */
    const sameAsDetail = async (kind: 'grr' | 'po', token: string, id: number) => {
      const path = kind === 'grr' ? 'goods-receipt-requests' : 'purchase-orders';
      const detail = (await http().get(`/${path}/${id}`).set(as(token)).expect(200)).body;
      const row = kind === 'grr' ? await grrRow(token, id) : await poRow(token, id);
      const context = kind === 'grr' ? await grrContext(ds, id) : await poContext(ds, id);
      expect(row).toMatchObject({ canRecall: detail.canRecall, canCancel: detail.canCancel, version: context.version, approvalRound: context.round, step: context.step });
      return row!;
    };

    it('GRR rows: flags equal the detail in every state; canCreateGr follows GR_SOURCE_OPEN; eligibleFor=GR filters', async () => {
      const { po, poLines } = await donePo(1, 1);
      const draft = (await newGrr(po, poLines).expect(201)).body.id;
      expect(await sameAsDetail('grr', creator, draft)).toMatchObject({ canRecall: false, canCancel: true, canCreateGr: false, step: 'CREATE' });
      await post(creator, `/goods-receipt-requests/${draft}/submit`, { ...await grrContext(ds, draft), approverId }).expect(204);
      expect(await sameAsDetail('grr', creator, draft)).toMatchObject({ canRecall: true, canCancel: false, step: 'APPROVAL' });
      expect(await grrRow(approver, draft)).toMatchObject({ canRecall: false, canCancel: false }); // not the creator
      await post(approver, `/goods-receipt-requests/${draft}/approve`, await grrContext(ds, draft)).expect(204);
      expect(await sameAsDetail('grr', creator, draft)).toMatchObject({ canRecall: true, canCancel: true, canCreateGr: true, step: 'CLOSED' });
      expect(await grrRow(creator, draft, '&eligibleFor=GR')).toBeTruthy();
      await post(creator, '/goods-receipts', { goodsReceiptRequestId: draft }).expect(201);
      expect(await sameAsDetail('grr', creator, draft)).toMatchObject({ canRecall: false, canCancel: false, canCreateGr: false });
      expect(await grrRow(creator, draft, '&eligibleFor=GR')).toBeUndefined();
      expect(await grrRow(creator, draft)).toBeTruthy(); // the unfiltered list still shows it
      await http().get('/goods-receipt-requests?eligibleFor=GRR').set(as(creator)).expect(400);
    });

    it('PO rows: flags equal the detail; canCreateGrr follows OPEN_PO; Thu hồi/Hủy from a stale list row is refused (409)', async () => {
      const { po, poLines } = await donePo(1, 1);
      expect(await sameAsDetail('po', creator, po)).toMatchObject({ canRecall: false, canCancel: true, canCreateGrr: true, step: 'CLOSED' });
      expect(await poRow(creator, po, '&eligibleFor=GRR')).toBeTruthy();
      const stale = (await poRow(creator, po))!;
      const grr = (await newGrr(po, poLines).expect(201)).body.id;
      expect(await sameAsDetail('po', creator, po)).toMatchObject({ canCancel: false, canCreateGrr: false });
      expect(await poRow(creator, po, '&eligibleFor=GRR')).toBeUndefined();
      // The list row the user saw still offers Hủy; the backend re-checks the child document (no list rule).
      const res = await post(creator, `/purchase-orders/${po}/cancel`, { version: stale.version, round: stale.approvalRound, step: stale.step, reason: 'x' }).expect(409);
      expect(res.body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');
      // GRR Hủy with the context of its list row, then the same (now stale) context again → 409, nothing retried.
      const row = (await grrRow(creator, grr))!;
      const body = { version: row.version, round: row.approvalRound, step: row.step, reason: 'x' };
      await post(creator, `/goods-receipt-requests/${grr}/cancel`, body).expect(204);
      expect((await post(creator, `/goods-receipt-requests/${grr}/cancel`, body).expect(409)).body.code).toBe('STALE_WORKFLOW_CONTEXT');
      expect(await poRow(creator, po)).toMatchObject({ canCancel: true, canCreateGrr: true });
      const draftPo = (await donePo(1, 1, {}, true)).po;
      expect(await sameAsDetail('po', creator, draftPo)).toMatchObject({ canRecall: false, canCancel: true, canCreateGrr: false, step: 'CREATE' });
    });

    it('GR rows (BA01): Thu hồi/Hủy flags equal the detail; Thu hồi from the list row context works, stale context → 409', async () => {
      const grRow = async (token: string, id: number) =>
        ((await http().get('/goods-receipts?size=100').set(as(token)).expect(200)).body.items as Row[]).find(r => r.id === id);
      const sameGr = async (token: string, id: number) => {
        const detail = (await http().get(`/goods-receipts/${id}`).set(as(token)).expect(200)).body;
        const row = (await grRow(token, id))!;
        const context = await grContext(ds, id);
        expect(row).toMatchObject({ canRecall: detail.canRecall, canCancel: detail.canCancel, version: context.version, approvalRound: context.round, step: context.step });
        return row;
      };
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: await approvedGrr(1, 1) }).expect(201)).body.id;
      expect(await sameGr(creator, gr)).toMatchObject({ canRecall: false, canCancel: true, step: 'CREATE' });
      await ok(submitGr(gr));
      const row = await sameGr(creator, gr);
      expect(row).toMatchObject({ canRecall: true, canCancel: false, step: 'REVIEW' });
      expect(await grRow(approver, gr)).toMatchObject({ canRecall: false, canCancel: false }); // not the creator (admin fixture user)
      const body = { version: row.version, round: row.approvalRound, step: row.step, reason: 'x' };
      await post(creator, `/goods-receipts/${gr}/recall`, body).expect(204);
      expect((await post(creator, `/goods-receipts/${gr}/recall`, body).expect(409)).body.code).toBe('STALE_WORKFLOW_CONTEXT');
      expect(await sameGr(creator, gr)).toMatchObject({ canRecall: false, canCancel: true, step: 'CREATE' });
    });

    it('removed Source Page endpoints are gone', async () => {
      await http().get('/goods-receipt-requests/source-purchase-orders').set(as(creator)).expect(400); // now /:id with a non-numeric id
      await http().get('/goods-receipts/source-requests').set(as(creator)).expect(400);
    });
  });

  it('GR10: Gửi xem xét saves the unsaved details with the submit in one transaction; an error leaves nothing', async () => {
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: await approvedGrr(2, 1) }).expect(201)).body.id;
    await grAssigneeAt(ds, gr, approverId);
    const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    const serial = detail.details.filter((d: { lineId: number }) => detail.lines.find((l: { id: number; isSerialTracked: boolean }) => l.id === d.lineId).isSerialTracked);
    const duplicate = [{ id: serial[0].id, serialNumber: 'SN-GR10' }, { id: serial[1].id, serialNumber: 'sn-gr10' }];
    const failed = await grAct(creator, gr, 'submit', { reviewerId: approverId, approverId, details: duplicate });
    expect(failed.body.code).toBe('GR_SERIAL_DUPLICATE');
    const kept = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    expect(kept).toMatchObject({ approvalStatus: 'DRAFT', version: detail.version });
    expect(kept.details.every((d: { serialNumber: string | null }) => d.serialNumber === null)).toBe(true);
    expect((await grAct(creator, gr, 'submit', { reviewerId: approverId, approverId, details: [{ id: serial[0].id, serialNumber: 'SN-GR10' }] })).status).toBe(204);
    const sent = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
    expect(sent.approvalStatus).toBe('WAITING_FOR_REVIEW');
    expect(sent.details.map((d: { serialNumber: string | null }) => d.serialNumber)).toContain('SN-GR10');
  });

  it('INB-DESC-01 (I-GRR-DESC-01..03): ĐNNK and PNK keep their own optional Diễn giải, ≤ 1,000 chars, never inherited', async () => {
    const { po, poLines } = await donePo(1, 1);
    const lines = poLines.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) }));
    const tooLong = await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines, description: 'x'.repeat(1001) });
    expect(tooLong.status).toBe(400);
    const grr = (await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines, description: '  Nhập đợt 1  ' }).expect(201)).body.id;
    const read = async () => (await http().get(`/goods-receipt-requests/${grr}`).set(as(creator)).expect(200)).body;
    const created = await read();
    expect(created.description).toBe('Nhập đợt 1');
    // Omitted = unchanged (other edits keep it); a value replaces it; 1,000 characters is accepted.
    const saved = created.lines.map((l: { id: number; sourceLineId: number; quantity: string }) => ({ id: l.id, sourceLineId: l.sourceLineId, quantity: Number(l.quantity) }));
    await http().patch(`/goods-receipt-requests/${grr}`).set(as(creator)).send(grrInvoiced('/goods-receipt-requests', { version: created.version, warehouseId: hcmId, lines: saved })).expect(204);
    expect((await read()).description).toBe('Nhập đợt 1');
    const max = 'y'.repeat(1000);
    await http().patch(`/goods-receipt-requests/${grr}`).set(as(creator)).send(grrInvoiced('/goods-receipt-requests', { version: (await read()).version, warehouseId: hcmId, lines: saved, description: max })).expect(204);
    expect((await read()).description).toBe(max);
    await approveDoc('goods-receipt-requests', grr);
    // PNK: the Create form and a created PNK start empty (not the ĐNNK text); Lưu sets, blank clears; over the limit is refused.
    expect((await http().get(`/goods-receipts/new?grrId=${grr}`).set(as(creator)).expect(200)).body.description ?? null).toBeNull();
    const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
    const grRead = async () => (await http().get(`/goods-receipts/${gr}`).set(as(creator)).expect(200)).body;
    expect((await grRead()).description).toBeNull();
    const patch = async (body: object) => http().patch(`/goods-receipts/${gr}/details`).set(as(creator)).send({ version: (await grRead()).version, details: [], ...body });
    expect((await patch({ description: 'z'.repeat(1001) })).status).toBe(400);
    expect((await patch({ description: 'Kiểm đếm tại cổng' })).status).toBe(204);
    expect((await grRead()).description).toBe('Kiểm đếm tại cổng');
    expect((await patch({ description: '   ' })).status).toBe(204);
    expect((await grRead()).description).toBeNull();
    expect((await read()).description).toBe(max); // the ĐNNK keeps its own text
  });

  describe('INV2.7 GR03 Create form (GR-CREATE-01, 05 I-GR-02a)', () => {
    const count = async (grr: number) => (await ds.query('SELECT count(*)::int AS n FROM goods_receipts WHERE goods_receipt_request_id = $1', [grr]))[0].n;
    const sequence = async () => (await ds.query(`SELECT COALESCE(max(last_value), 0) AS v FROM document_sequences WHERE document_type = 'GR'`))[0].v;
    // BA02: the preview is read-only: no insert/rollback, so no ID of any GR table is consumed either.
    const ids = async () => (await ds.query(`SELECT (SELECT last_value FROM goods_receipts_id_seq) AS gr, (SELECT last_value FROM goods_receipt_details_id_seq) AS detail`))[0];
    const eligible = () => ds.query(`INSERT INTO workflow_candidate_members (group_id, user_id, branch_id, created_by)
      SELECT g.id, $1, w.branch_id, $1 FROM workflow_candidate_groups g CROSS JOIN warehouses w WHERE g.code IN ('GR_REVIEW', 'GR_APPROVE') AND w.id = $2
      ON CONFLICT DO NOTHING`, [approverId, hcmId]);

    it('opening the form previews the inherited PNK without creating anything; candidates and dossier template work before saving', async () => {
      const grr = await approvedGrr(2, 1);
      const before = await sequence();
      const idsBefore = await ids();
      const form = (await http().get(`/goods-receipts/new?grrId=${grr}`).set(as(creator)).expect(200)).body;
      expect(form).toMatchObject({ id: 0, documentNumber: '', approvalStatus: 'DRAFT', history: [] });
      expect(form.details).toHaveLength(3); // 2 serial units + 1 bulk row
      expect(form.lines.every((l: { grrLineId: number }) => l.grrLineId > 0)).toBe(true);
      await eligible();
      const candidates = (await http().get(`/goods-receipts/new/candidates?grrId=${grr}`).set(as(creator)).expect(200)).body;
      expect(candidates.reviewers.map((u: { id: number }) => u.id)).toContain(approverId);
      await http().get(`/goods-receipts/catalog/dossier?grrId=${grr}`).set(as(creator)).expect(200);
      expect(await count(grr)).toBe(0);
      expect(await sequence()).toBe(before);
      expect(await ids()).toEqual(idsBefore);
    });

    it('Lưu creates a Draft with the declared details; a second create is refused', async () => {
      const grr = await approvedGrr(1, 1);
      const form = (await http().get(`/goods-receipts/new?grrId=${grr}`).set(as(creator))).body;
      const serialLine = form.lines.find((l: { isSerialTracked: boolean }) => l.isSerialTracked);
      const res = await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr,
        details: [{ sourceLineId: serialLine.grrLineId, unit: 1, serialNumber: 'SN-CREATE-1' }] }).expect(201);
      const saved = (await http().get(`/goods-receipts/${res.body.id}`).set(as(creator))).body;
      expect(saved.approvalStatus).toBe('DRAFT');
      expect(saved.details.map((d: { serialNumber: string | null }) => d.serialNumber)).toContain('SN-CREATE-1');
      expect((await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr })).body.code).toBe('GR_ALREADY_EXISTS');
      expect((await http().get(`/goods-receipts/new?grrId=${grr}`).set(as(creator))).body.code).toBe('GR_ALREADY_EXISTS');
    });

    it('Gửi xem xét creates and submits in one transaction; a failing submit or detail leaves no PNK', async () => {
      const grr = await approvedGrr(1, 1);
      await eligible();
      const lines = (await http().get(`/goods-receipts/new?grrId=${grr}`).set(as(creator))).body.lines as { grrLineId: number; isSerialTracked: boolean }[];
      const [line, bulk] = [lines.find(l => l.isSerialTracked)!, lines.find(l => !l.isSerialTracked)!];
      expect((await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr, submitReviewerId: 999999, submitApproverId: approverId })).body.code).toBe('WORKFLOW_NO_ELIGIBLE_CANDIDATE');
      const dup = await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr,
        details: [{ sourceLineId: line.grrLineId, unit: 1, serialNumber: 'X' }, { sourceLineId: bulk.grrLineId, unit: 1, warrantyStartDate: '2026-12-01' }] });
      expect(dup.body).toMatchObject({ code: 'GR_WARRANTY_INCOMPLETE', fieldIssue: { index: 1 } }); // the position in the request
      expect(await count(grr)).toBe(0);
      const res = await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr, submitReviewerId: approverId, submitApproverId: approverId }).expect(201);
      expect((await http().get(`/goods-receipts/${res.body.id}`).set(as(creator))).body.approvalStatus).toBe('WAITING_FOR_REVIEW');
    });
  });

  /** INV4 G5: acceptance cases that only had indirect evidence (content check of the unmapped 05 §I IDs). */
  describe('INV4 acceptance traceability (05 §I I-GRR-01/02, I-GR-01/09/15/16/19, I-AU-08)', () => {
    it('I-GRR-01/02: a ĐNNK needs a warehouse; it is not sent without an approver', async () => {
      const { po, poLines } = await donePo(1, 1);
      const lines = poLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) }));
      await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, lines }).expect(400);
      const grr = (await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines }).expect(201)).body.id;
      expect((await post(creator, `/goods-receipt-requests/${grr}/submit`, await grrContext(ds, grr))).status).toBe(400);
      expect((await ds.query('SELECT approval_status FROM goods_receipt_requests WHERE id = $1', [grr]))[0].approval_status).toBe('DRAFT');
    });

    it('I-GR-01: the PNK inherits lines, quantities and warehouse; the API accepts none of them', async () => {
      const grr = await approvedGrr(2, 3);
      await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr, warehouseId: hcmId + 1 }).expect(400);
      await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr, lines: [] }).expect(400);
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      const [source, copy] = [await ds.query(`SELECT warehouse_id AS w, (SELECT array_agg(quantity::text ORDER BY id) FROM goods_receipt_request_lines WHERE goods_receipt_request_id = $1) AS q
        FROM goods_receipt_requests WHERE id = $1`, [grr]), await ds.query(`SELECT warehouse_id AS w, (SELECT array_agg(quantity::text ORDER BY goods_receipt_request_line_id) FROM goods_receipt_lines WHERE goods_receipt_id = $1) AS q
        FROM goods_receipts WHERE id = $1`, [gr])];
      expect(copy).toEqual(source);
    });

    it('I-GR-15/16/09: reject at review notifies the creator; recall from either step returns to Draft and a resubmit reviews again; a stale review is 409', async () => {
      const gr = await grWithSerials(['TC-1'], 1);
      await ok(submitGr(gr));
      await ok(grAct(approver, gr, 'reject', { reason: 'Thiếu SN' }));
      expect(await status(gr)).toBe('REJECTED');
      expect(JSON.stringify((await http().get('/gr-notifications').set(as(creator)).expect(200)).body)).toContain('Thiếu SN');

      await ok(submitGr(gr));
      await ok(grAct(creator, gr, 'recall', { reason: 'Từ Chờ xem xét' }));
      expect(await status(gr)).toBe('DRAFT');
      await ok(toApproval(gr));
      expect(await status(gr)).toBe('WAITING_FOR_APPROVE');
      const stale = await grContext(ds, gr);
      await ok(grAct(creator, gr, 'recall', { reason: 'Từ Chờ duyệt' }));
      await ok(submitGr(gr));
      expect(await status(gr)).toBe('WAITING_FOR_REVIEW'); // the new round runs Xem xét again
      expect((await post(approver, `/goods-receipts/${gr}/review`, { ...stale, details: [] })).status).toBe(409);
      expect(await status(gr)).toBe('WAITING_FOR_REVIEW');
    });

    it('I-GR-19: two simultaneous Xem xét and two simultaneous Duyệt on one PNK: one succeeds each time, stock written once', async () => {
      const gr = await grWithSerials(['TC-19'], 2);
      await ok(submitGr(gr));
      const reviews = await Promise.all([0, 1].map(async () => grAct(approver, gr, 'review', { details: [] })));
      expect(reviews.map(r => r.status).sort()).toEqual([204, 409]);
      const approvals = await Promise.all([0, 1].map(async () => grAct(approver, gr, 'approve')));
      expect(approvals.map(r => r.status).sort()).toEqual([204, 409]);
      const [{ lots, movements }] = await ds.query(`SELECT (SELECT count(*)::int FROM inventory_lots l JOIN goods_receipt_lines r ON r.id = l.goods_receipt_line_id WHERE r.goods_receipt_id = $1) AS lots,
        (SELECT count(*)::int FROM inventory_transactions t JOIN goods_receipt_lines r ON r.id = t.source_line_id WHERE t.source_document_type = 'GR' AND r.goods_receipt_id = $1) AS movements`, [gr]);
      expect([lots, movements]).toEqual([2, 2]);
    });

    it('I-AU-08: list, detail, notes, history and dossier of ĐNNK/PNK answer as the read permission does', async () => {
      const gr = await grWithSerials(['TC-08'], 1);
      const [{ grr }] = await ds.query('SELECT goods_receipt_request_id AS grr FROM goods_receipts WHERE id = $1', [gr]);
      const codes = async (token: string, base: string, id: number) =>
        Promise.all(['', '/notes', '/history', '/dossier'].map(async sub => (await http().get(`/${base}/${id}${sub}`).set(as(token))).status));
      const [staff, pm] = [await login(app, 'warehouse-staff', 'role-users-test'), await login(app, 'pm', 'role-users-test')];
      expect(await codes(staff, 'goods-receipts', gr)).toEqual([200, 200, 200, 200]); // GR.VIEW W at HCM
      expect(await codes(staff, 'goods-receipt-requests', grr)).toEqual([200, 200, 200, 200]); // GRR.VIEW W at HCM
      for (const base of ['goods-receipts', 'goods-receipt-requests']) {
        const id = base === 'goods-receipts' ? gr : grr;
        const denied = await codes(pm, base, id);
        expect(new Set(denied).size).toBe(1); // same answer everywhere
        expect([403, 404]).toContain(denied[0]);
        expect((await http().get(`/${base}?size=100`).set(as(pm))).body.items ?? []).not.toContainEqual(expect.objectContaining({ id }));
      }
    });
  });

  /**
   * INV4 G5: INV3.4 trace evidence was manual REST on Test; this keeps I-TR-02/05/06 in the regression suite. Two PR lines
   * of one product run through one PO, ĐNNK and PNK.
   */
  describe('INV4 line trace regression (05 §I I-TR-02/05/06)', () => {
    it('two PR lines of one product trace apart; PR, PO, PNK, lot and SN entries reach the same root; unreadable roots are 404', async () => {
      const cust = (await post(creator, '/customers', { code: `C-TR-${Date.now()}`, name: 'Khách truy vết' }).expect(201)).body.id;
      const sc = (await post(creator, '/sales-contracts', scBody({ customerId: cust, responsibleSalesUserId: salesUserId,
        lines: [{ itemCode: 'TR-A', itemName: 'Router A', unitOfMeasureId: pcs, quantity: 5 }, { itemCode: 'TR-B', itemName: 'Router B', unitOfMeasureId: pcs, quantity: 5 }] })).expect(201)).body.id;
      await attachContractFile(ds, sc);
      await activateContract(app, ds, creator, sc);
      const scLines = (await http().get(`/sales-contracts/${sc}/lines`).set(as(creator))).body;
      const pr = (await post(creator, '/purchase-requisitions', { salesContractId: sc, lines: [
        { salesContractLineId: scLines[0].id, productId: snProductId, quantity: 1 },
        { salesContractLineId: scLines[1].id, productId: snProductId, quantity: 2 }] }).expect(201)).body.id;
      await approveDoc('purchase-requisitions', pr);
      const prLines: { id: number; quantity: string }[] = (await http().get(`/purchase-requisitions/${pr}/lines`).set(as(creator))).body;
      const po = (await post(creator, '/purchase-orders', { supplierId: prFixturePrice.supplierId,
        lines: prLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) })) }).expect(201)).body.id;
      await approveDoc('purchase-orders', po);
      const poLines: { id: number; quantity: string }[] = (await http().get(`/purchase-orders/${po}/lines`).set(as(creator))).body;
      const grr = (await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId,
        lines: poLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) })) }).expect(201)).body.id;
      await approveDoc('goods-receipt-requests', grr);
      const gr = (await post(creator, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
      const detail = (await http().get(`/goods-receipts/${gr}`).set(as(creator))).body;
      const serials = ['TR-A-1', 'TR-B-1', 'TR-B-2'];
      await http().patch(`/goods-receipts/${gr}/details`).set(as(creator))
        .send({ version: detail.version, details: detail.details.map((d: { id: number }, i: number) => ({ id: d.id, serialNumber: serials[i] })) }).expect(204);
      await ok(toApproval(gr));
      await ok(grAct(approver, gr, 'approve'));

      type Node = { node: { kind: string; id: number; quantity: string | null }; stock?: { id: number; serials: { id: number; serialNumber: string }[] }[] };
      const trace = async (entry: string, id: number, token = creator) =>
        (await http().get('/inventories/line-trace').query({ entry, id }).set(as(token)).expect(200)).body as Node[];
      const summary = (nodes: Node[]) => nodes.map(n => `${n.node.kind}:${n.node.id}:${Number(n.node.quantity)}`
        + (n.stock ? `:${n.stock.flatMap(l => l.serials.map(sn => sn.serialNumber)).sort().join('+')}` : ''));

      // I-TR-02: one product, two PR lines → two flows, each with its own quantity and its own SNs.
      const [a, b] = [await trace('PR', prLines[0].id), await trace('PR', prLines[1].id)];
      expect(summary(a)).toEqual(expect.arrayContaining([`PO:${po}:1`, `GRR:${grr}:1`, `GR:${gr}:1:TR-A-1`]));
      expect(summary(b)).toEqual(expect.arrayContaining([`PO:${po}:2`, `GRR:${grr}:2`, `GR:${gr}:2:TR-B-1+TR-B-2`]));

      // I-TR-05: PO line, PNK line, lot and SN of the second flow lead to the same PR-line root.
      const [grLine] = await ds.query(`SELECT grl.id FROM goods_receipt_lines grl JOIN goods_receipt_request_lines rl ON rl.id = grl.goods_receipt_request_line_id
        WHERE grl.goods_receipt_id = $1 AND rl.purchase_order_line_id = $2`, [gr, poLines[1].id]);
      const lot = b.find(n => n.node.kind === 'GR')!.stock![0];
      for (const [entry, id] of [['PO', poLines[1].id], ['GR', grLine.id], ['LOT', lot.id], ['SN', lot.serials[0].id]] as const) {
        expect(summary(await trace(entry, id))).toEqual(summary(b));
      }

      // I-TR-06: a reader who cannot open the PR (or the PO) behind the entry gets 404, not a partial flow.
      const staff = await login(app, 'warehouse-staff', 'role-users-test');
      await http().get('/inventories/line-trace').query({ entry: 'PR', id: prLines[0].id }).set(as(staff)).expect(404);
      await http().get('/inventories/line-trace').query({ entry: 'PO', id: poLines[0].id }).set(as(staff)).expect(404);
      await http().get('/inventories/line-trace').query({ entry: 'XX', id: 1 }).set(as(creator)).expect(404);
    });
  });

  /**
   * INV4 G3: release rehearsal on the representative data this suite leaves (HĐ, PR, PO, ĐNNK, PNK, stock, lots, SNs,
   * current information). Upgrade and rollback are told apart: M6 preflights stop on pending legacy documents; the INV3.5
   * down guard refuses while current information exists (contract: restore the M0 backup); otherwise down/up keeps figures.
   */
  describe('INV4 release rehearsal (05 §I I-MG-02/03/04, M6, M9)', () => {
    const figures = async () => ({
      counts: (await ds.query(`SELECT (SELECT count(*) FROM sales_contracts)::int AS sc, (SELECT count(*) FROM purchase_requisitions)::int AS pr,
        (SELECT count(*) FROM purchase_orders)::int AS po, (SELECT count(*) FROM goods_receipt_requests)::int AS grr,
        (SELECT count(*) FROM goods_receipts)::int AS gr, (SELECT count(*) FROM goods_receipt_details)::int AS details,
        (SELECT count(*) FROM inventory_lots)::int AS lots, (SELECT count(*) FROM inventory_serials)::int AS serials,
        (SELECT count(*) FROM inventory_transactions)::int AS movements,
        (SELECT COALESCE(sum(on_hand_quantity), 0)::text FROM inventories) AS on_hand,
        (SELECT COALESCE(sum(reserved_quantity), 0)::text FROM inventories) AS reserved,
        (SELECT string_agg(approval_status || ':' || n, ',' ORDER BY approval_status) FROM (SELECT approval_status, count(*) AS n FROM goods_receipts GROUP BY 1) x) AS gr_status`))[0],
      unreconciled: await ds.query(RECONCILE_SQL),
    });
    /** Runs a migration's up() in a transaction that is always rolled back: only its preflight is observed. */
    const upRolledBack = async (migration: { up(q: QueryRunner): Promise<void> }) => {
      const q = ds.createQueryRunner();
      await q.startTransaction();
      try { await migration.up(q); return 'no error'; } catch (e) { return (e as Error).message; } finally { await q.rollbackTransaction(); await q.release(); }
    };

    it('I-MG-03: the M6 preflights stop on a pending ĐNNK or PNK and change nothing', async () => {
      const { po, poLines } = await donePo(1, 1);
      const grr = (await post(creator, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId,
        lines: poLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) })) }).expect(201)).body.id;
      await post(creator, `/goods-receipt-requests/${grr}/submit`, { ...await grrContext(ds, grr), approverId }).expect(204);
      const gr = await grWithSerials(['RH-M6-1'], 1);
      await ok(toApproval(gr));
      expect(await status(gr)).toBe('WAITING_FOR_APPROVE');
      const before = await figures();
      expect(await upRolledBack(new GrrCommonWorkflow1736035200000())).toBe('GRR workflow migration requires no GRR in WAITING_FOR_APPROVE (M6, Q10: reset Dev/Test)');
      expect(await upRolledBack(new GrCommonWorkflow1736208000000())).toBe('GR workflow migration requires no GR in WAITING_FOR_APPROVE (M6, Q10: reset Dev/Test)');
      expect(await figures()).toEqual(before);
      await ok(grAct(approver, gr, 'approve'));
    });

    it('I-MG-02/04, M9: INV3 down refuses while current information exists; without it down → up keeps HĐ…SN figures and reconciles', async () => {
      // Representative INV3.5 state: the warranty of an SN in stock updated at Inventory (I-CUR-02).
      const [{ id: serialId }] = await ds.query(`SELECT id FROM inventory_serials WHERE serial_number = 'RH-M6-1'`);
      await http().patch(`/inventories/serials/${serialId}/information`).set(as(creator))
        .send({ warrantyStartDate: '2026-12-13', warrantyEndDate: '2027-12-13' }).expect(204);
      const before = await figures();
      expect(before.unreconciled).toEqual([]);
      expect(before.counts.serials).toBeGreaterThan(0);
      const { before: inv3, after: later } = await migrationNames('InventoryViewPrice1736553600000');
      await revertTo(ds, 'InventoryCurrentInformation1736640000000'); // newer migrations hold no INV3 data
      await expect(ds.undoLastMigration()).rejects.toThrow(/restore a backup instead/);
      expect(await figures()).toEqual(before);

      // Rehearsal copy only (a released system restores M0): drop the INV3.5 records, then roll both INV3 migrations back.
      await ds.query('DELETE FROM inventory_current_information; DELETE FROM storage_location_usage u WHERE NOT EXISTS (SELECT 1 FROM goods_receipt_details d WHERE d.storage_location_id = u.location_id)');
      await revertTo(ds, inv3.at(-1)!);
      expect(await figures()).toEqual(before);
      expect((await ds.runMigrations()).map(m => m.name)).toEqual(['InventoryViewPrice1736553600000', ...later]);
      expect(await figures()).toEqual(before);
    });
  });

  // Last on purpose: a successful group edit appends WAREHOUSE_GROUP activity, which blocks the rollback rehearsals above.
  it('J-WG-13 (BA UAT): a used group keeps its code; name and description stay editable', async () => {
    const admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    const [group] = await ds.query('SELECT id, code FROM warehouse_groups WHERE is_project');
    const edit = (body: object) => http().patch(`/warehouse-groups/${group.id}`).set(as(admin)).send(body);
    expect((await http().get('/warehouse-groups').set(as(admin)).expect(200)).body.find((g: { id: number }) => g.id === group.id).codeLocked).toBe(true);
    expect((await edit({ code: `${group.code}-X`, name: 'Đổi' }).expect(422)).body.code).toBe('WAREHOUSE_GROUP_CODE_LOCKED');
    await edit({ code: group.code, name: 'Nhóm kho dự án (đổi tên)', description: 'Mô tả mới' }).expect(204);
    expect((await ds.query('SELECT code, name, description FROM warehouse_groups WHERE id = $1', [group.id]))[0])
      .toEqual({ code: group.code, name: 'Nhóm kho dự án (đổi tên)', description: 'Mô tả mới' });
  });
});
