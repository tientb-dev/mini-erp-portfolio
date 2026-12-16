import { grContext, grrContext } from './test-utils';
import { grrInvoiced } from './test-utils';
import { scBody, activateContract } from './test-utils';
import { completePo, poContext, readyPo } from './test-utils';
import { waitForBlockedBackend } from './oa3-test-locks';
import { lockGrantsExclusive } from './modules/identity/authorization';
import { pricedPr, pmAssignment, prPickerPath, setPrCandidateGroup, attachContractFile } from './test-utils';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CommonDocumentRecords1732492800000 } from './database/migrations/1732492800000-CommonDocumentRecords';
import { PurchaseRequisitionDetails1733097600000 } from './database/migrations/1733097600000-PurchaseRequisitionDetails';
import { appendActivity } from './modules/document-records/document-records';
import { bootTestApp, login, PCS_UOM_ID as pcs } from './test-utils';
import { prContext, prSubmission, prFixturePrice } from './test-utils';

/** HĐ lifecycle, PR/PO/GRR workflow actions and role permissions, against real PostgreSQL. */
describe('Sales contracts and procurement documents (integration)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let approver: string;
  let approverId: number;
  let hcmId: number;
  let productId: number;
  let customerId: number;
  let supplierId: number;

  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const post = (t: string, url: string, raw: object = {}, body: object = grrInvoiced(url, raw)) => http().post(url).set(as(t)).send((/^\/purchase-requisitions(?:\/save-new)?$/.test(url) && 'lines' in body && Array.isArray(body.lines)) ? pricedPr({ ...body, lines: body.lines }) : body);
  const get = (t: string, url: string) => http().get(url).set(as(t));

  beforeAll(async () => {
    process.env.SEED_ROLE_USERS_PASSWORD = 'role-users-test';
    ({ app, ds } = await bootTestApp());
    await ds.query(`INSERT INTO user_roles (user_id, role_id)
      SELECT u.id, r.id FROM users u CROSS JOIN roles r WHERE u.username = $1 AND r.code = 'SALES'`, [process.env.SEED_ADMIN_USERNAME]);
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    approver = await login(app, process.env.SEED_APPROVER_USERNAME!, process.env.SEED_APPROVER_PASSWORD!);
    approverId = (await get(approver, '/auth/me')).body.id;
    [{ id: hcmId }] = await ds.query(`SELECT id FROM warehouses WHERE code = 'HCM'`);
    const [{ id: pcs }] = await ds.query(`SELECT id FROM units_of_measure WHERE code = 'PCS'`);
    productId = (await post(admin, '/products', { brandId: 1, partNumber: 'PN-P1', name: 'Switch', unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
    customerId = (await post(admin, '/customers', { code: 'C1', name: 'Customer 1' }).expect(201)).body.id;
    supplierId = (await post(admin, '/suppliers', { code: 'S1', name: 'Supplier 1' }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  async function activeContract(qty = 10, salesId?: number) {
    const adminId = (await get(admin, '/auth/me')).body.id as number;
    const sc = (await post(admin, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: salesId ?? adminId, lines: [{ itemCode: 'SW', itemName: 'Switch 24 port', unitOfMeasureId: pcs, quantity: qty }] })).expect(201)).body.id;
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
    const context = path === 'goods-receipt-requests' ? await grrContext(ds, id) : {};
    await post(admin, `/${path}/${id}/submit`, { ...context, approverId }).expect(204);
    await post(approver, `/${path}/${id}/approve`, path === 'goods-receipt-requests' ? await grrContext(ds, id) : {}).expect(204);
  }

  it('paginates scoped PRs with stable sorting, search and inclusive business dates', async () => {
    const { sc, lineId } = await activeContract();
    const contract = (await get(admin, `/sales-contracts/${sc}`).expect(200)).body;
    const endpoint = '/purchase-requisitions';
    for (let i = 0; i < 26; i++) {
      await post(admin, endpoint, {
        salesContractId: sc, name: 'Phase-three paging ' + String(i).padStart(2, '0'), requisitionDate: '2026-11-20',
        lines: [{ productId, salesContractLineId: lineId, quantity: 1 }],
      }).expect(201);
    }
    const query = `q=PHASE-THREE+PAGING&sort=name&direction=asc&from=2026-11-20&to=2026-11-20&size=25`;
    const first = (await get(admin, `${endpoint}?page=1&${query}`).expect(200)).body;
    const second = (await get(admin, `${endpoint}?page=2&${query}`).expect(200)).body;
    expect(first.total).toBe(26);
    expect(first.items).toHaveLength(25);
    expect(first.items[0].name).toBe('Phase-three paging 00');
    expect(second.items.map((item: { name: string }) => item.name)).toEqual(['Phase-three paging 25']);
    expect((await get(admin, `${endpoint}?page=1&q=${contract.documentNumber}`).expect(200)).body.total).toBe(26);
    expect((await get(admin, `${endpoint}?page=1&salesContractId=${sc}&from=2026-11-21`).expect(200)).body.total).toBe(0);
    await get(admin, `${endpoint}?page=1&sort=total`).expect(400);
    await get(admin, `${endpoint}?page=1&from=2026-11-21&to=2026-11-20`).expect(422);
    expect((await get(admin, `${endpoint}?salesContractId=${sc}`).expect(200)).body).toHaveLength(26);
    const sales = await login(app, 'sales', 'role-users-test');
    expect((await get(sales, `${endpoint}?page=1&${query}`).expect(200)).body).toEqual({ items: [], total: 0 });
    expect((await get(sales, '/purchase-requisitions/catalog/contracts?q=' + contract.documentNumber).expect(200)).body).toEqual([]);
  });

  it('returns only active catalog picker rows with scoped search and brand filters', async () => {
    await ds.query("INSERT INTO temporary_products (code, name, is_active) VALUES ('PICKER-ON','Picker active',true),('PICKER-OFF','Picker inactive',false)");
    expect((await get(admin, '/product-picker/temporary?page=1&q=picker').expect(200)).body).toMatchObject({
      total: 1, items: [{ code: 'PICKER-ON' }],
    });
    expect((await get(admin, '/product-picker/main?page=1&q=pn-p1&brandId=1').expect(200)).body).toMatchObject({
      total: 1, items: [{ code: 'PN-P1', brandId: 1, unitOfMeasureId: pcs }],
    });
    expect((await get(admin, '/product-picker/main?page=1&q=pn-p1&brandId=999999').expect(200)).body).toEqual({ total: 0, items: [] });
  });

  it('refreshes the catalog exchange rate only on explicit request and retains currency code and precision', async () => {
    const { sc, lineId } = await activeContract();
    const [{ id: currencyId }] = await ds.query(
      "INSERT INTO currencies (code, name, exchange_rate, decimal_places) VALUES ('EUR', 'Euro fixture', 27000, 2) RETURNING id");
    const row = { productId, salesContractLineId: lineId, quantity: '999999999.99' };
    const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc, currencyId, lines: [row] }).expect(201)).body;
    const path = '/purchase-requisitions/' + id;
    const draft = (await get(admin, path).expect(200)).body;
    expect(draft.lines[0].quantity).toBe(row.quantity);
    await ds.query("UPDATE currencies SET code = 'GBP', exchange_rate = 28000, decimal_places = 3 WHERE id = $1", [currencyId]);
    const update = (version: number, refreshCatalogExchangeRate?: boolean) => http().patch(path).set(as(admin))
      .send({ version, refreshCatalogExchangeRate, lines: [{ ...row, id: draft.lines[0].id }] }).expect(204);
    await update(draft.version);
    const unchanged = (await get(admin, path).expect(200)).body;
    expect(unchanged).toMatchObject({ currencyCode: 'EUR', exchangeRate: '27000', currencyDecimalPlaces: 2 });
    await update(unchanged.version, true);
    expect((await get(admin, path).expect(200)).body).toMatchObject({ currencyCode: 'EUR', exchangeRate: '28000', currencyDecimalPlaces: 2 });
  });

  it('upgrades a legacy PR without inventing financial data or replacing source IDs', async () => {
    const { sc, lineId } = await activeContract();
    const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc,
      lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body;
    const runner = ds.createQueryRunner();
    const migration = new PurchaseRequisitionDetails1733097600000();
    await runner.startTransaction();
    try {
      await migration.down(runner);
      const [legacy] = await runner.query('SELECT id, product_id, sales_contract_line_id, snapshot_code FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [id]);
      await migration.up(runner);
      const [upgraded] = await runner.query('SELECT * FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [id]);
      expect(upgraded).toMatchObject({ ...legacy, temporary_product_id: null, supplier_id: null, brand_id: null, unit_price: null, tax_rate_id: null });
      const [header] = await runner.query('SELECT currency_id, exchange_rate FROM purchase_requisitions WHERE id = $1', [id]);
      expect(header).toEqual({ currency_id: null, exchange_rate: null });
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('keeps independent mixed lines and snapshots and exposes only main PO sources', async () => {
    const { sc, lineId } = await activeContract();
    const [{ id: temporaryProductId }] = await ds.query(
      "INSERT INTO temporary_products (code, name) VALUES ('PR19-TEMP', 'Temporary fixture') RETURNING id");
    const [{ id: currencyId }] = await ds.query(
      "INSERT INTO currencies (code, name, exchange_rate, decimal_places) VALUES ('USD', 'US Dollar', 25000, 2) RETURNING id");
    const [{ id: taxRateId }] = await ds.query(
      "INSERT INTO tax_rates (code, name, rate) VALUES ('PR19-TEN', 'Ten percent fixture', 10) RETURNING id");
    const main = { salesContractLineId: lineId, productId, quantity: 2, unitPrice: '10.01' };
    const temporary = { salesContractLineId: lineId, temporaryProductId, brandId: 1, unitOfMeasureId: pcs, quantity: 1, unitPrice: '3.50', taxRateId };
    const response = await post(admin, '/purchase-requisitions', {
      salesContractId: sc, requisitionDate: '2026-11-20', currencyId, exchangeRateSource: 'MANUAL', exchangeRate: '25001.12345678',
      lines: [main, main, temporary],
    }).expect(201);
    const path = `/purchase-requisitions/${response.body.id}`;
    await ds.query('UPDATE currencies SET exchange_rate = 26000, decimal_places = 3 WHERE id = $1', [currencyId]);
    await ds.query('UPDATE temporary_products SET name = $2, is_active = false WHERE id = $1', [temporaryProductId, 'Renamed fixture']);
    await ds.query('UPDATE tax_rates SET rate = 8, is_active = false WHERE id = $1', [taxRateId]);
    const { version, lines } = (await get(admin, path).expect(200)).body;
    await http().patch(path).set(as(admin)).send({ version, lines: [
      { ...main, id: lines[0].id }, { ...main, id: lines[1].id }, { ...temporary, id: lines[2].id },
    ] }).expect(204);
    await approved('purchase-requisitions', response.body.id);
    const detail = (await get(admin, path).expect(200)).body;
    expect(detail).toMatchObject({ approvalStatus: 'DONE', currencyCode: 'USD', currencyDecimalPlaces: 2,
      exchangeRate: '25001.12345678', requisitionDate: '2026-11-20', subtotal: '43.54', taxTotal: '0.35', total: '43.89' });
    expect(detail.lines.map((line: { id: number; sourceType: string }) => [line.id, line.sourceType]))
      .toEqual([[lines[0].id, 'MAIN'], [lines[1].id, 'MAIN'], [lines[2].id, 'TEMPORARY']]);
    expect(detail.lines[2]).toMatchObject({ productName: 'Temporary fixture', temporaryProductId, taxRate: '10.0000', taxAmount: '0.35' });
    const available = (await get(admin, '/purchase-needs').expect(200)).body.map((line: { id: number }) => line.id);
    expect(available).toContain(lines[0].id);
    expect(available).toContain(lines[2].id); // PO2: temporary items may be ordered (spec §5)
    const po = (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: lines.slice(0, 2).map((line: { id: number }) => ({
      sourceLineId: line.id, quantity: 2,
    })) }).expect(201)).body.id;
    await approved('purchase-orders', po);
    // CT1 revised (PROD5.2a): main lines on a DONE PO are GIR sources although the temporary line is not ordered yet.
    expect((await get(admin, `/sales-contracts/${sc}/gir-pr-lines`).expect(200)).body.map((line: { id: number }) => line.id)).toEqual([lines[0].id, lines[1].id]);
    const tempPo = (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: lines[2].id, quantity: 1 }] }).expect(201)).body.id;
    await approved('purchase-orders', tempPo);
    const tempLine = (await get(admin, `/purchase-orders/${tempPo}`).expect(200)).body.lines[0];
    expect(tempLine).toMatchObject({ sourceType: 'TEMPORARY', productName: 'Temporary fixture' });
    // The temporary line itself stays out of GIR sources until it has a main product (CT1-06).
    expect((await get(admin, `/sales-contracts/${sc}/gir-pr-lines`).expect(200)).body.map((line: { id: number }) => line.id)).toEqual([lines[0].id, lines[1].id]);
    const grrInput = { sourceLineId: tempLine.id, quantity: 1 };
    const grrId = (await post(admin, '/goods-receipt-requests', {
      purchaseOrderId: tempPo, warehouseId: hcmId, lines: [grrInput],
    }).expect(201)).body.id;
    const grrPath = '/goods-receipt-requests/' + grrId;
    expect((await post(admin, grrPath + '/submit', { ...await grrContext(ds, grrId), approverId }).expect(422)).body.code).toBe('GRR_LINE_NOT_MAPPED');
    expect((await get(admin, `/sales-contracts/${sc}/gir-pr-lines`).expect(200)).body.map((line: { id: number }) => line.id)).toEqual([lines[0].id, lines[1].id]);
    const grr = (await get(admin, grrPath).expect(200)).body;
    const change = { fromProductId: null, productId, reason: 'Receive official item' };
    await http().patch(grrPath).set(as(admin)).send({ version: grr.version,
      lines: [{ ...grrInput, id: grr.lines[0].id, productChange: change }] }).expect(204);
    expect((await get(admin, grrPath).expect(200)).body).toMatchObject({
      lines: [{ productId, productChangeReason: change.reason }],
      history: expect.arrayContaining([expect.objectContaining({ action: 'CHANGE_PRODUCT', reason: change.reason })]),
    });
    expect((await get(admin, `/purchase-orders/${tempPo}`).expect(200)).body.lines[0]).toMatchObject({ productId, partNumber: 'PN-P1' });
    const resolvedGrr = (await get(admin, grrPath).expect(200)).body;
    expect((await http().patch(grrPath).set(as(admin)).send({ version: resolvedGrr.version,
      lines: [{ ...grrInput, id: grr.lines[0].id, productChange: { ...change, fromProductId: productId, productId: productId + 100 } }],
    }).expect(422)).body.code).toBe('PRODUCT_CHANGE_INVALID');
    await post(admin, grrPath + '/submit', { ...await grrContext(ds, grrId), approverId }).expect(204);
    await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [temporary] }).expect(422);
  });

  it('PO5 serializes mapping, keeps each PO commercial line, and freezes canceled documents before releasing', async () => {
    const { sc, lineId } = await activeContract();
    const [{ id: temporaryProductId }] = await ds.query(
      "INSERT INTO temporary_products (code, name) VALUES ('PO5-TMP','PO5 temporary') RETURNING id");
    const alternate = (await post(admin, '/products', { brandId: 1, partNumber: 'PO5-B', name: 'PO5 B',
      unitOfMeasureId: pcs, isSerialTracked: false }).expect(201)).body.id;
    const [{ id: otherUom }] = await ds.query("INSERT INTO units_of_measure (code, name) VALUES ('PO5U', 'Other UoM') RETURNING id");
    const wrongUom = (await post(admin, '/products', { brandId: 1, partNumber: 'PO5-UOM', name: 'PO5 other UoM',
      unitOfMeasureId: otherUom, isSerialTracked: false }).expect(201)).body.id;
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [
      { salesContractLineId: lineId, temporaryProductId, brandId: 1, unitOfMeasureId: pcs, quantity: 10 },
      { salesContractLineId: lineId, productId, quantity: 1 },
    ] }).expect(201)).body.id;
    await approved('purchase-requisitions', pr);
    const [{ usedQuantity: initialUsed, ...initialPr }, otherPrLine] = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body.lines;
    expect(Number(initialUsed)).toBe(0);
    const makePo = async (quantity: number) => (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId,
      lines: [{ sourceLineId: initialPr.id, quantity, orderDescription: 'Commercial description' }],
    }).expect(201)).body.id as number;
    const detail = async (id: number) => (await get(admin, `/purchase-orders/${id}`).expect(200)).body;
    const change = async (id: number, fromProductId: number | null, to: number, quantity?: number) => {
      const po = await detail(id);
      return http().patch(`/purchase-orders/${id}`).set(as(admin)).send({ version: po.version, lines: [
        { id: po.lines[0].id, quantity: quantity ?? Number(po.lines[0].quantity), productChange: { fromProductId, productId: to, reason: 'PO5 reason' } },
      ] });
    };
    const cancel = async (id: number) => post(admin, `/purchase-orders/${id}/cancel`,
      { ...await poContext(ds, id), reason: 'Release quantity' }).expect(204);
    const done = await makePo(4);
    const one = await makePo(3);
    const two = await makePo(3);
    await approved('purchase-orders', done);
    expect((await change(one, null, wrongUom)).body.code).toBe('PRODUCT_UOM_MISMATCH');
    expect((await change(one, null, productId, 4)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
    expect((await detail(done)).lines[0].productId).toBeNull();
    const [first, second] = await Promise.all([change(one, null, productId), change(two, null, alternate)]);
    expect([first.status, second.status].sort()).toEqual([204, 409]);
    const winner = first.status === 204 ? one : two;
    const other = winner === one ? two : one;
    const mapped = winner === one ? productId : alternate;
    const replacement = mapped === productId ? alternate : productId;
    const before = (await detail(done)).lines[0];
    expect(before).toMatchObject({ productId: mapped, orderDescription: 'Commercial description', productChangeReason: 'PO5 reason' });
    expect(Number(before.quantity)).toBe(4);
    await ds.query('UPDATE products SET name = $2 WHERE id = $1', [mapped, 'Catalog updated after mapping']);
    expect((await detail(done)).lines[0].productName).toBe(before.productName);
    await ds.query('UPDATE products SET name = $2 WHERE id = $1', [mapped, before.productName]);
    expect((await change(other, mapped, replacement)).status).toBe(204);
    expect((await detail(other)).lines[0].productId).toBe(replacement);
    await cancel(winner);
    expect((await detail(done)).lines[0].productId).toBe(mapped);
    await cancel(done);
    expect(await ds.query('SELECT 1 FROM purchase_requisition_line_products WHERE purchase_requisition_line_id = $1', [initialPr.id])).toHaveLength(0);
    const fresh = await makePo(4);
    expect((await detail(fresh)).lines[0].partNumber).toBe('PO5-TMP');
    expect((await change(fresh, null, replacement)).status).toBe(204);
    expect((await detail(done)).lines[0]).toMatchObject({ productId: mapped, partNumber: before.partNumber, productName: before.productName });
    const { usedQuantity: finalUsed, ...finalPr } = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body.lines[0];
    expect(finalPr).toEqual(initialPr);
    expect(Number(finalUsed)).toBe(7);
    await http().patch(`/purchase-orders/${fresh}`).set(as(admin)).send({ version: (await detail(fresh)).version,
      lines: [{ sourceLineId: otherPrLine.id, quantity: 1 }],
    }).expect(204);
    expect(await ds.query('SELECT 1 FROM purchase_requisition_line_products WHERE purchase_requisition_line_id = $1', [initialPr.id])).toHaveLength(0);
  });

  it('validates draft and submit at their respective boundaries', async () => {
    const { sc, lineId } = await activeContract();
    const other = await activeContract();
    const path = '/purchase-requisitions';
    // PO3 refinement: every active supplier, whatever the brand.
    const supplierPicker = `${path}/catalog/suppliers?salesContractId=`;
    expect((await get(admin, supplierPicker + sc).expect(200)).body).toEqual(expect.arrayContaining([
      { id: 900001, code: 'PR-TEST', name: 'PR fixture supplier' }, expect.objectContaining({ id: supplierId }),
    ]));
    await get(admin, supplierPicker + 999999).expect(404);
    const main = { salesContractLineId: lineId, productId, quantity: 1 };
    const create = (overrides: object = {}) => post(admin, path, { salesContractId: sc, lines: [main], ...overrides });
    for (const category of ['SALES_GOODS', 'MATERIAL']) {
      await create({ salesContractId: undefined, category }).expect(400);
      await post(admin, `${path}/save-new`, { category, requestKey: randomUUID(), submit: true, lines: [main] }).expect(400);
    }
    expect((await create({ lines: [{ ...main, salesContractLineId: other.lineId }] }).expect(422)).body.code).toBe('SALES_CONTRACT_LINE_MISMATCH');
    const anySupplier = (await create({ lines: [{ ...main, supplierId }] }).expect(201)).body.id; // no brand link required
    expect((await get(admin, `${path}/${anySupplier}`).expect(200)).body.lines[0]).toMatchObject({ supplierId });
    expect((await create({ exchangeRateSource: 'MANUAL', exchangeRate: '2' }).expect(422)).body.code).toBe('PR_INVALID_EXCHANGE_RATE');
    expect((await create({ exchangeRateSource: 'MANUAL', exchangeRate: '1.000000001' }).expect(422)).body.code).toBe('PR_INVALID_EXCHANGE_RATE');
    expect((await create({ lines: [{ ...main, unitPrice: '-1' }] }).expect(422)).body.code).toBe('PR_INVALID_UNIT_PRICE');
    expect((await create({ lines: [{ ...main, unitPrice: '1.12345' }] }).expect(422)).body.code).toBe('PR_INVALID_UNIT_PRICE');
    expect((await create({ lines: [{ ...main, quantity: 1.2345 }] }).expect(422)).body.code).toBe('PR_INVALID_LINE');
    const draft = (await create({ name: null, lines: [{ ...main, unitPrice: '0' }] }).expect(201)).body.id;
    expect((await get(admin, `${path}/${draft}`).expect(200)).body).toMatchObject({ name: null, currencyCode: 'VND', exchangeRate: '1' });
    const submit = async (id: number) => post(admin, `${path}/${id}/submit`, await prSubmission(ds, id));
    expect((await submit(draft)).body.code).toBe('PR_HEADER_INCOMPLETE');
    const { id: zeroPrice } = (await create({ lines: [{ ...main, unitPrice: '0' }] }).expect(201)).body;
    expect((await submit(zeroPrice)).body.code).toBe('PR_LINE_INCOMPLETE');
    const { id: taxRateId } = (await post(admin, '/tax-rates', { code: 'PR19-HALF', name: 'Half tax fixture', rate: '50.00' }).expect(201)).body;
    const halfUp = { ...main, quantity: 1.250, unitPrice: '0.4000', taxRateId };
    const { id: rounded } = (await create({ lines: [halfUp, halfUp] }).expect(201)).body;
    expect((await submit(rounded)).status).toBe(204);
    const detail = (await get(admin, `${path}/${rounded}`).expect(200)).body;
    expect(detail).toMatchObject({ subtotal: '2', taxTotal: '2', total: '4' });
    expect(detail.lines[0]).toMatchObject({ unitPrice: '0.4', subtotal: '1', taxAmount: '1', total: '2' });
    await post(admin, '/tax-rates', { code: 'PR19-EXCESS', name: 'Excess precision', rate: '5.125' }).expect(422);
    // AO3.1 F06: no tax rate is missing data; VAT 0% is a chosen value and submits with zero tax.
    const { id: noTax } = (await create({ lines: [{ ...main, taxRateId: null }] }).expect(201)).body;
    expect((await submit(noTax)).body).toMatchObject({ code: 'PR_LINE_INCOMPLETE', fieldIssue: { index: 0, field: 'taxRateId' } });
    const { id: vat0 } = (await post(admin, '/tax-rates', { code: 'AO31-VAT0', name: 'VAT 0%', rate: '0' }).expect(201)).body;
    const { id: zeroTax } = (await create({ lines: [{ ...main, unitPrice: '10', taxRateId: vat0 }] }).expect(201)).body;
    expect((await submit(zeroTax)).status).toBe(204);
    expect((await get(admin, `${path}/${zeroTax}`).expect(200)).body.lines[0]).toMatchObject({ taxRate: '0.0000', taxAmount: '0', total: '10' });
    const [{ id: temporaryProductId }] = await ds.query(
      "INSERT INTO temporary_products (code, name) VALUES ('PR19-MAT', 'Material fixture') RETURNING id");
    const { id } = (await create({ category: 'MATERIAL', lines: [{ temporaryProductId, brandId: 1, unitOfMeasureId: pcs, quantity: 1 }] }).expect(201)).body;
    await approved('purchase-requisitions', id);
    expect((await get(admin, `${path}/${id}`).expect(200)).body.approvalStatus).toBe('DONE');
  });


  it('atomically submits a new or edited PR and deduplicates concurrent creation', async () => {
    const { sc, lineId } = await activeContract();
    const [{ approverId, receiverId }] = await ds.query(`SELECT
      (SELECT id FROM users WHERE username = 'sales-head') AS "approverId",
      (SELECT id FROM users WHERE username = 'purchaser') AS "receiverId"`);
    const path = '/purchase-requisitions';
    const payload = { salesContractId: sc, requestKey: `a${randomUUID().slice(1)}`, submit: true, approverId, receiverId,
      lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] };
    await ds.query(`CREATE FUNCTION phase41_fail_task() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'phase41 rollback fixture'; END $$;
      CREATE TRIGGER phase41_fail_task BEFORE INSERT ON pr_notifications
      FOR EACH ROW EXECUTE FUNCTION phase41_fail_task()`);
    try {
      await post(admin, `${path}/save-new`, payload).expect(500);
      expect(await ds.query('SELECT id FROM purchase_requisitions WHERE sales_contract_id = $1', [sc])).toEqual([]);
      const draft = (await post(admin, `${path}/save-new`, { ...payload, requestKey: randomUUID(), submit: false }).expect(201)).body;
      const prior = (await get(admin, `${path}/${draft.id}`).expect(200)).body;
      const update = { version: prior.version, round: 0, step: 'CREATE', approverId, receiverId,
        lines: [{ ...payload.lines[0], id: prior.lines[0].id, quantity: 3 }] };
      const save = () => http().patch(`${path}/${draft.id}/submit-edited`).set(as(admin)).send(pricedPr(update));
      await save().expect(500);
      const unchanged = (await get(admin, `${path}/${draft.id}`).expect(200)).body;
      expect(unchanged).toMatchObject({ approvalStatus: 'DRAFT', version: prior.version, lines: prior.lines, history: prior.history });
      await ds.query('DROP TRIGGER phase41_fail_task ON pr_notifications');
      await save().expect(204);
      const submitted = (await get(admin, `${path}/${draft.id}`).expect(200)).body;
      expect(submitted).toMatchObject({ approvalStatus: 'WAITING_FOR_APPROVE', approvalRound: 1, lines: [{ quantity: '3' }] });
    } finally {
      await ds.query('DROP TRIGGER IF EXISTS phase41_fail_task ON pr_notifications; DROP FUNCTION phase41_fail_task()');
    }
    const [first, retry] = await Promise.all([
      post(admin, `${path}/save-new`, payload).expect(201),
      post(admin, `${path}/save-new`, { ...payload, requestKey: payload.requestKey.toUpperCase() }).expect(201),
    ]);
    expect(retry.body).toEqual(first.body);
    const created = (await get(admin, `${path}/${first.body.id}`).expect(200)).body;
    expect(created).toMatchObject({ approvalStatus: 'WAITING_FOR_APPROVE', approvalRound: 1 });
    expect(await ds.query('SELECT id FROM pr_notifications WHERE pr_id = $1', [created.id])).toHaveLength(1);
    await post(admin, `${path}/save-new`, { ...payload, submit: false }).expect(409);
  });

  it('Phase 1: migrates legacy PR notes and history without changing their identity', async () => {
    const { sc, lineId } = await activeContract();
    const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body;
    const runner = ds.createQueryRunner();
    await runner.startTransaction();
    try {
      // The rollback cannot represent later activity metadata or longer target types. Isolate the legacy data in this test transaction.
      await runner.query(`ALTER TABLE approval_histories DISABLE TRIGGER protect_document_activity_rows;
        DELETE FROM approval_histories
          WHERE document_type NOT IN ('PR', 'PO', 'GRR', 'GR', 'GIR', 'GI') OR metadata IS NOT NULL;
        ALTER TABLE approval_histories ENABLE TRIGGER protect_document_activity_rows`);
      const migration = new CommonDocumentRecords1732492800000();
      await migration.down(runner);
      await runner.query(`INSERT INTO pr_notes (id, pr_id, author_id, body, created_at)
        VALUES (9, $1, $2, 'legacy note', '2026-11-01T00:00:00Z')`, [id, approverId]);
      const history = await runner.query(`INSERT INTO approval_histories (document_type, document_id, action, actor_id)
        VALUES ('PO', 1, 'APPROVE', $1) RETURNING id`, [approverId]);
      await migration.up(runner);
      const [note] = await runner.query('SELECT * FROM document_notes WHERE id = 9');
      expect(note).toMatchObject({ target_type: 'PR', target_id: id, author_id: approverId, body: 'legacy note',
        created_at: new Date('2026-11-01T00:00:00Z') });
      expect(await runner.query('SELECT id FROM approval_histories WHERE id = $1', [history[0].id])).toEqual(history);
      const [next] = await runner.query(`INSERT INTO document_notes (target_type, target_id, author_id, body)
        VALUES ('PR', $1, $2, 'new note') RETURNING id`, [id, approverId]);
      expect(next.id).toBeGreaterThan(9);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('Phase 1: paginates PR records newest first and enforces the PR read scope', async () => {
    const { sc, lineId } = await activeContract();
    const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body;
    const path = `/purchase-requisitions/${id}`;
    const outsider = await login(app, 'sales', 'role-users-test');
    const head = await login(app, 'sales-head', 'role-users-test');
    // OA3.3b: Sales holds PR.VIEW C/R/G; a PR outside that scope answers like an unknown id (BA-OA3-07).
    await get(outsider, `${path}/notes`).expect(403);
    await get(outsider, `${path}/history`).expect(403);
    await post(outsider, `${path}/notes`, { body: 'outside scope' }).expect(403);
    await get(admin, '/purchase-requisitions/999999/history').expect(404);
    await get(admin, '/purchase-requisitions/999999/notes').expect(404);
    await post(admin, '/purchase-requisitions/999999/notes', { body: 'missing' }).expect(404);
    await approved('purchase-requisitions', id);
    await post(head, `${path}/notes`, { body: 'done note' }).expect(204);
    await ds.query(`INSERT INTO document_notes (target_type, target_id, author_id, body)
      SELECT 'PR', $1, $2, 'note ' || n FROM generate_series(1, 25) n`, [id, approverId]);
    await ds.query(`INSERT INTO document_notes (target_type, target_id, author_id, body)
      VALUES ('PO', $1, $2, 'other target')`, [id, approverId]);
    await expect(ds.query(`INSERT INTO document_notes (target_type, target_id, author_id, body)
      VALUES ('UNKNOWN', $1, $2, 'unsupported target')`, [id, approverId])).rejects.toThrow(/check constraint/);
    for (let i = 0; i < 23; i++) {
      await appendActivity(ds.manager, 'PR', id, 'EDIT', approverId, 'fixture reason', { round: 1, metadata: { i } });
    }
    for (const kind of ['notes', 'history']) {
      const first = (await get(head, `${path}/${kind}`).expect(200)).body;
      if (kind === 'notes') await post(head, `${path}/notes`, { body: 'arrived after page one' }).expect(204);
      else await appendActivity(ds.manager, 'PR', id, 'EDIT', approverId);
      const second = (await get(head, `${path}/${kind}?before=${first.nextCursor}`).expect(200)).body;
      expect(first.items).toHaveLength(25);
      expect(second.items).toHaveLength(1);
      expect(second.nextCursor).toBeNull();
      expect(JSON.stringify([first.items, second.items])).not.toMatch(/other target|arrived after page one/);
      const ids = [...first.items, ...second.items].map((item: { id: number }) => item.id);
      expect(ids).toEqual([...new Set(ids)].sort((a, b) => b - a));
      if (kind === 'history') {
        expect(first.items[0]).toMatchObject({ reason: 'fixture reason', metadata: null });
        const visible = (await get(admin, `${path}/history`).expect(200)).body.items;
        expect(visible).toContainEqual(expect.objectContaining({ id: first.items[0].id, metadata: { i: 22 } }));
      }
    }
    await expect(ds.query(`UPDATE approval_histories SET reason = 'tampered' WHERE document_type = 'PR' AND document_id = $1`, [id])).rejects.toThrow('append-only');
    await expect(ds.query(`DELETE FROM approval_histories WHERE document_type = 'PR' AND document_id = $1`, [id])).rejects.toThrow('append-only');
    await expect(ds.query('TRUNCATE approval_histories')).rejects.toThrow('append-only');
  });

  it('HĐ: unknown customer is rejected; detail returns lines; cancel blocked while a PR is not canceled (03 §9.1)', async () => {
    expect((await post(admin, '/sales-contracts', scBody({ customerId: 999999, responsibleSalesUserId: (await get(admin, '/auth/me')).body.id, lines: [{ itemCode: 'X', itemName: 'X', unitOfMeasureId: pcs, quantity: 1 }] }))).body.code).toBe('CUSTOMER_NOT_FOUND');
    const { sc, lineId } = await activeContract();
    const detail = (await get(admin, `/sales-contracts/${sc}`).expect(200)).body;
    expect(detail).toMatchObject({ status: 'ACTIVE', customerName: 'Customer 1' });
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 2 }] }).expect(201)).body.id;
    expect((await post(admin, `/sales-contracts/${sc}/cancel`, { version: (await get(admin, `/sales-contracts/${sc}`)).body.version, reason: "Customer withdrew" }).expect(409)).body.code).toBe('SALES_CONTRACT_IN_USE');
    // COMMON-ROW-ACTION-001: the list row carries the detail's Hủy rule (cancelBlockReason).
    expect((await get(admin, '/sales-contracts?page=1&pageSize=100')).body.items.find((r: { id: number }) => r.id === sc)).toMatchObject({ canCancel: false });
    expect((await get(admin, `/sales-contracts/${sc}`)).body).toMatchObject({ canCancel: false, cancelBlockedReason: 'SALES_CONTRACT_IN_USE' });
    await post(admin, `/purchase-requisitions/${pr}/cancel`, { ...await prContext(ds, pr), reason: 'HĐ đổi' }).expect(204);
    expect((await get(admin, '/sales-contracts?page=1&pageSize=100')).body.items.find((r: { id: number }) => r.id === sc)).toMatchObject({ canCancel: true });
    await post(admin, `/sales-contracts/${sc}/cancel`, { version: (await get(admin, `/sales-contracts/${sc}`)).body.version, reason: "Customer withdrew" }).expect(204);
    expect((await post(admin, `/sales-contracts/${sc}/cancel`, { version: (await get(admin, `/sales-contracts/${sc}`)).body.version, reason: "Customer withdrew" }).expect(409)).body.code).toBe('INVALID_STATUS');
  });

  it('OA6.3a: the proposal permissions are gone from the catalog, roles and sessions', async () => {
    const legacy = ['SALES_CONTRACT.PROPOSE_PRODUCT', 'SALES_CONTRACT.CONFIRM_PRODUCT'];
    expect(await ds.query('SELECT code FROM permissions WHERE code = ANY($1)', [legacy])).toEqual([]);
    for (const username of ['sales', 'pm']) {
      const token = await login(app, username, 'role-users-test');
      expect((await get(token, '/auth/me').expect(200)).body.permissions).not.toEqual(expect.arrayContaining([expect.stringMatching(/_PRODUCT$/)]));
    }
    const catalog = (await get(admin, '/admin/permissions').expect(200)).body;
    expect(JSON.stringify(catalog)).not.toMatch(/PROPOSE_PRODUCT|CONFIRM_PRODUCT/);
    const sales = await login(app, 'sales', 'role-users-test');
    await post(sales, '/purchase-requisitions', { salesContractId: 1, lines: [] }).expect(400);
  });

  it('PR: list/detail, reject needs a reason, rejected PR can be canceled', async () => {
    const { sc, lineId } = await activeContract();
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 3 }] }).expect(201)).body.id;
    await post(admin, `/purchase-requisitions/${pr}/submit`, await prSubmission(ds, pr)).expect(204);
    expect((await get(await login(app, 'sales-head', 'role-users-test'), '/purchase-requisitions?assignedToMe=true').expect(200)).body.map((r: { id: number }) => r.id)).toContain(pr);
    await post(await login(app, 'sales-head', 'role-users-test'), `/purchase-requisitions/${pr}/reject`, await prContext(ds, pr)).expect(400);
    await post(await login(app, 'sales-head', 'role-users-test'), `/purchase-requisitions/${pr}/reject`, { ...await prContext(ds, pr), reason: 'Sai số lượng' }).expect(204);
    const detail = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body;
    expect(detail).toMatchObject({ approvalStatus: 'REJECTED', salesContractNumber: expect.stringMatching(/^SC-/) });
    expect(detail.lines[0]).toMatchObject({ partNumber: 'PN-P1', ref: 'Switch 24 port' });
    expect(detail.history.map((h: { action: string }) => h.action)).toEqual(['REJECT', 'SUBMIT']);
    // BA-C3-07 (B22): Hủy PR needs a reason in every cancelable status, Bị từ chối included; the cancel rule is unchanged.
    expect(detail).toMatchObject({ canCancel: true, canRecall: false, step: expect.any(String) });
    const row = (await get(admin, `/purchase-requisitions?page=1&size=100`).expect(200)).body.items.find((r: { id: number }) => r.id === pr);
    expect(row).toMatchObject({ canCancel: true, canRecall: false, approvalRound: detail.approvalRound, step: detail.step });
    await post(admin, `/purchase-requisitions/${pr}/cancel`, await prContext(ds, pr)).expect(400);
    expect((await post(admin, `/purchase-requisitions/${pr}/cancel`, { ...await prContext(ds, pr), reason: '   ' }).expect(422)).body.code)
      .toBe('REASON_REQUIRED');
    await post(admin, `/purchase-requisitions/${pr}/cancel`, { ...await prContext(ds, pr), reason: 'Sai nhu cầu' }).expect(204);
    const canceled = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body;
    expect(canceled).toMatchObject({ approvalStatus: 'CANCELED', canCancel: false, canRecall: false });
    expect(canceled.history[0]).toMatchObject({ action: 'CANCEL', reason: 'Sai nhu cầu' });
  });

  it('PR18: snapshots both assignments, recalls either step, blocks PO until receipt, and preserves rounds', async () => {
    const { sc, lineId } = await activeContract();
    const salesHead = await login(app, 'sales-head', 'role-users-test');
    const receiver = await login(app, 'purchaser', 'role-users-test');
    const detailUrl = '/purchase-requisitions';
    const { id } = (await post(admin, detailUrl, { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 3 }] }).expect(201)).body;
    const path = `${detailUrl}/${id}`;
    const sourceLineId = (await get(admin, path)).body.lines[0].id;
    const purchase = () => post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId, quantity: 1 }] });

    await post(admin, `${path}/submit`, await prSubmission(ds, id)).expect(204);
    await post(approver, `${path}/approve`, await prContext(ds, id)).expect(403);
    // COMMON-ACTION-AVAIL-001: Thu hồi comes from the backend for the creator only, on the list and the detail alike.
    expect((await get(admin, path)).body).toMatchObject({ canRecall: true, canCancel: false, step: 'APPROVAL' });
    expect((await get(admin, '/purchase-requisitions?page=1&size=100')).body.items.find((r: { id: number }) => r.id === id)).toMatchObject({ canRecall: true, canCancel: false });
    expect((await get(approver, path)).body).toMatchObject({ canRecall: false, canCancel: false });
    await post(admin, `${path}/recall`, { ...await prContext(ds, id), reason: 'Sửa vòng 1' }).expect(204);
    await post(admin, `${path}/submit`, await prSubmission(ds, id)).expect(204);
    await post(salesHead, `${path}/approve`, await prContext(ds, id)).expect(204);
    await purchase().expect(422);
    await post(admin, `${path}/recall`, { ...await prContext(ds, id), reason: 'Sửa vòng 2' }).expect(204);
    await post(admin, `${path}/submit`, await prSubmission(ds, id)).expect(204);
    await post(salesHead, `${path}/approve`, await prContext(ds, id)).expect(204);
    await post(receiver, `${path}/reject`, { ...await prContext(ds, id), reason: 'Sai nguồn hàng' }).expect(204);
    await post(admin, `${path}/submit`, await prSubmission(ds, id)).expect(204);
    await post(salesHead, `${path}/approve`, await prContext(ds, id)).expect(204);
    await post(salesHead, `${path}/approve`, await prContext(ds, id)).expect(409);
    await post(receiver, `${path}/receive`, await prContext(ds, id)).expect(204);
    await purchase().expect(201);
    await post(admin, `${path}/recall`, { ...await prContext(ds, id), reason: 'X' }).expect(409);

    await post(receiver, `${path}/notes`, { body: 'Đã tiếp nhận' }).expect(204);
    const detail = (await get(admin, path).expect(200)).body;
    expect(detail.approvalStatus).toBe('DONE');
    expect(detail.notes).toMatchObject([{ body: 'Đã tiếp nhận' }]);
    expect(detail.nodes.filter((node: { invalidatedAt: string | null }) => node.invalidatedAt)).toHaveLength(4);
    expect(detail.history[0]).toMatchObject({ action: 'RECEIVE', round: 4, previousStatus: 'WAITING_FOR_RECEIPT', nextStatus: 'DONE' });
    for (const [actor, round] of [[salesHead, 1], [receiver, 2]] as const) {
      const notifications = (await get(actor, '/pr-notifications').expect(200)).body;
      expect(notifications.filter((n: { prId: number; action: string }) => n.prId === id && n.action === 'RECALL'))
        .toEqual([expect.objectContaining({ round })]);
    }
  });

  it('PR18: admin configures the PM route, and only the assigned PM can submit', async () => {
    const { sc } = await activeContract();
    const pm = await login(app, 'pm', 'role-users-test');
    const pmHead = await login(app, 'pm-head', 'role-users-test');
    const receiver = await login(app, 'purchaser', 'role-users-test');
    const pmId = (await get(pm, '/auth/me')).body.id;
    const approverId = (await get(pmHead, '/auth/me')).body.id;
    const requestBody = { salesContractId: sc, category: 'MATERIAL', lines: [{ productId, quantity: 1 }] };
    // OA6.5a: Chốt requires a PM (the fixture assigns pm); hand it to admin first so pm starts unassigned.
    await http().put(`/sales-contracts/${sc}/responsible-pm`).set(as(admin)).send(await pmAssignment(ds, sc, (await get(admin, '/auth/me')).body.id)).expect(204);
    await post(pm, '/purchase-requisitions', requestBody).expect(403);
    await post(receiver, '/purchase-requisitions', requestBody).expect(403);
    const pmPath = `/sales-contracts/${sc}/responsible-pm`;
    await http().put(pmPath).set(as(pm)).send(await pmAssignment(ds, sc, pmId)).expect(403);
    await http().put(pmPath).set(as(admin)).send(await pmAssignment(ds, sc, pmId)).expect(204);
    const { id } = (await post(pm, '/purchase-requisitions', requestBody).expect(201)).body;
    const path = `/purchase-requisitions/${id}`;

    const candidates = (await get(pm, await prPickerPath(ds, path)).expect(200)).body;
    expect(candidates.approvers.map((user: { id: number }) => user.id)).toEqual([approverId]);
    await get(receiver, await prPickerPath(ds, path)).expect(403);
    await get(admin, '/pr-workflow/candidates').expect(404);
    await get(admin, '/pr-workflow/routes').expect(404);
    await request(app.getHttpServer()).put('/pr-workflow/routes/SALES').set('Authorization', `Bearer ${admin}`).send({ userIds: [] }).expect(404);
    const outside = await login(app, 'sales', 'role-users-test');
    await get(outside, await prPickerPath(ds, path)).expect(403); // PR.VIEW scope does not cover it (OA3.3b)
    await get(outside, `/purchase-requisitions/assignment-candidates?salesContractId=${sc}&route=PM`).expect(403);
    await post(pm, `${path}/submit`, await prSubmission(ds, id, 'SALES')).expect(422);
    await setPrCandidateGroup(app, ds, admin, 'PM', []);
    expect((await post(pm, `${path}/submit`, await prSubmission(ds, id, 'PM')).expect(422)).body.code).toBe('PR_CANDIDATE_NOT_ELIGIBLE');
    await setPrCandidateGroup(app, ds, admin, 'PM', [approverId]);
    await post(pm, `${path}/submit`, await prSubmission(ds, id, 'PM')).expect(204);
    await post(receiver, `${path}/approve`, await prContext(ds, id)).expect(403);
    await post(pmHead, `${path}/approve`, await prContext(ds, id)).expect(204);
    await post(receiver, `${path}/receive`, await prContext(ds, id)).expect(204);
    expect((await get(pm, path).expect(200)).body.approvalStatus).toBe('DONE');
  });

  it('Phase 2: serializes duplicate approval and revalidates the current assignee and grants', async () => {
    const { sc, lineId } = await activeContract();
    const head = await login(app, 'sales-head', 'role-users-test');
    const headId = (await get(head, '/auth/me')).body.id;
    const creatorId = (await get(admin, '/auth/me')).body.id;
    const original = await ds.query(`SELECT member.user_id FROM workflow_candidate_members member JOIN workflow_candidate_groups g ON g.id = member.group_id WHERE g.code = 'PR_RECEIVE'`);
    const receiverIds = original.map((row: { user_id: number }) => row.user_id);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'PURCHASING'`, [headId]);
    const configure = (pool: string, userIds: number[]) => setPrCandidateGroup(app, ds, admin, pool, userIds);
    try {
      await configure('SALES', [headId, creatorId]);
      await configure('RECEIPT', [headId, creatorId]);
      const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc,
        lines: [{ salesContractLineId: lineId, productId, quantity: 1 }], approverId: headId, receiverId: headId }).expect(201)).body;
      const path = `/purchase-requisitions/${id}`;
      expect((await get(admin, path)).body).toMatchObject({ draftApproverId: headId, draftReceiverId: headId });
      expect((await get(admin, await prPickerPath(ds, path))).body.approvers.map((u: { id: number }) => u.id)).toEqual([headId]);
      const submitContext = { ...await prContext(ds, id), approverId: headId, receiverId: headId };
      await post(admin, `${path}/submit`, { ...submitContext, approverId: creatorId }).expect(422);
      await post(admin, `${path}/submit`, { ...submitContext, receiverId: creatorId }).expect(422);
      await post(admin, `${path}/submit`, {}).expect(400);
      await post(admin, `${path}/submit`, submitContext).expect(204);
      await post(admin, `${path}/submit`, submitContext).expect(409);
      const approvalContext = await prContext(ds, id);
      for (const stale of [{ version: 1 }, { round: 0 }, { step: 'RECEIPT' }]) {
        const response = await post(head, `${path}/approve`, { ...approvalContext, ...stale }).expect(409);
        expect(response.body.code).toBe('STALE_WORKFLOW_CONTEXT');
      }
      const outcomes = await Promise.all([post(head, `${path}/approve`, approvalContext), post(head, `${path}/approve`, approvalContext)]);
      expect(outcomes.map(result => result.status).sort()).toEqual([204, 409]);
      const receiptContext = await prContext(ds, id);
      await post(head, `${path}/approve`, receiptContext).expect(409);
      await configure('RECEIPT', []);
      await post(head, `${path}/receive`, receiptContext).expect(403);
      expect((await get(admin, path)).body).toMatchObject({ approvalStatus: 'WAITING_FOR_RECEIPT', assignedApproverId: headId });
      await configure('RECEIPT', [headId]);
      await ds.query('UPDATE users SET is_active = false WHERE id = $1', [headId]);
      await post(head, `${path}/receive`, receiptContext).expect(401);
      await ds.query('UPDATE users SET is_active = true WHERE id = $1', [headId]);
      await ds.query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = (SELECT id FROM roles WHERE code = 'PURCHASING')`, [headId]);
      await post(head, `${path}/receive`, receiptContext).expect(403);
      await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'PURCHASING'`, [headId]);

      await ds.query(`CREATE FUNCTION fail_pr_receive_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'notification fixture failure'; END $$;
        CREATE TRIGGER fail_pr_receive_fixture BEFORE INSERT ON pr_notifications
        FOR EACH ROW WHEN (NEW.action = 'RECEIVE') EXECUTE FUNCTION fail_pr_receive_fixture()`);
      try {
        const before = (await get(admin, path)).body;
        await post(head, `${path}/receive`, receiptContext).expect(500);
        expect((await get(admin, path)).body).toEqual(before);
        expect(await ds.query("SELECT id FROM pr_notifications WHERE pr_id = $1 AND action = 'RECEIVE'", [id])).toEqual([]);
      } finally {
        await ds.query('DROP TRIGGER fail_pr_receive_fixture ON pr_notifications; DROP FUNCTION fail_pr_receive_fixture()');
      }
      await ds.query(`CREATE FUNCTION fail_pr_history_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'history fixture failure'; END $$;
        CREATE TRIGGER fail_pr_history_fixture BEFORE INSERT ON approval_histories
        FOR EACH ROW WHEN (NEW.document_type = 'PR' AND NEW.action = 'RECEIVE') EXECUTE FUNCTION fail_pr_history_fixture()`);
      try {
        const before = (await get(admin, path)).body;
        await post(head, `${path}/receive`, receiptContext).expect(500);
        expect((await get(admin, path)).body).toEqual(before);
        expect(await ds.query("SELECT id FROM pr_notifications WHERE pr_id = $1 AND action = 'RECEIVE'", [id])).toEqual([]);
      } finally {
        await ds.query('DROP TRIGGER fail_pr_history_fixture ON approval_histories; DROP FUNCTION fail_pr_history_fixture()');
      }
      await post(head, `${path}/receive`, receiptContext).expect(204);
      expect((await get(admin, path)).body.approvalStatus).toBe('DONE');
    } finally {
      await ds.query('UPDATE users SET is_active = true WHERE id = $1', [headId]);
      await configure('SALES', [headId]);
      await configure('RECEIPT', receiverIds);
      await ds.query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = (SELECT id FROM roles WHERE code = 'PURCHASING')`, [headId]);
    }
  });

  it('Phase 2: draft and submit enforce the PR line invariant', async () => {
    const { sc, lineId } = await activeContract();
    const line = { salesContractLineId: lineId, productId, quantity: 1 };
    await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [] }).expect(400);
    await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [line, { ...line, quantity: 0 }] }).expect(400);
    const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [line] }).expect(201)).body;
    await ds.query('DELETE FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [id]);
    const response = await post(admin, `/purchase-requisitions/${id}/submit`, await prSubmission(ds, id)).expect(422);
    expect(response.body.code).toBe('PR_LINES_REQUIRED');
  });

  it('Phase 3: enforces the reassignment matrix and preserves the current round and document scope', async () => {
    const { sc, lineId } = await activeContract();
    const head = await login(app, 'sales-head', 'role-users-test');
    const replacement = await login(app, 'pm-head', 'role-users-test');
    const receiver = await login(app, 'purchaser', 'role-users-test');
    const headId = (await get(head, '/auth/me')).body.id;
    const replacementId = (await get(replacement, '/auth/me')).body.id;
    const receiverId = (await get(receiver, '/auth/me')).body.id;
    const creatorId = (await get(admin, '/auth/me')).body.id;
    const configure = (pool: string, userIds: number[]) => setPrCandidateGroup(app, ds, admin, pool, userIds);
    await configure('SALES', [headId, replacementId]);
    await configure('RECEIPT', [receiverId, approverId]);
    try {
      const { id } = (await post(admin, '/purchase-requisitions', {
        salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }],
      }).expect(201)).body;
      const path = `/purchase-requisitions/${id}`;
      const reassign = async (actor: string, assigneeId: number, reason = 'Handover') =>
        post(actor, `${path}/reassign`, { ...await prContext(ds, id), assigneeId, reason });
      expect((await reassign(admin, replacementId)).status).toBe(409);
      await post(admin, `${path}/submit`, await prSubmission(ds, id)).expect(204);
      expect((await reassign(head, replacementId)).status).toBe(403);
      await get(head, await prPickerPath(ds, path, true)).expect(403);
      expect((await reassign(receiver, replacementId)).status).toBe(403);
      const options = (await get(admin, await prPickerPath(ds, path, true)).expect(200)).body;
      expect(options.current.id).toBe(headId);
      expect(options.candidates.map((user: { id: number }) => user.id)).toEqual([replacementId]);
      expect((await reassign(admin, headId)).body.code).toBe('PR_SAME_ASSIGNEE');
      expect((await reassign(admin, creatorId)).body.code).toBe('PR_CANDIDATE_NOT_ELIGIBLE');
      expect((await reassign(admin, receiverId)).body.code).toBe('PR_CANDIDATE_NOT_ELIGIBLE');
      expect((await reassign(admin, replacementId, '  ')).body.code).toBe('REASON_REQUIRED');
      const approval = await prContext(ds, id);
      for (const stale of [{ version: 1 }, { round: 0 }, { step: 'RECEIPT' }]) {
        expect((await post(admin, `${path}/reassign`, { ...approval, ...stale, assigneeId: replacementId, reason: 'Handover' })
          .expect(409)).body.code).toBe('STALE_WORKFLOW_CONTEXT');
      }
      expect((await reassign(admin, replacementId)).status).toBe(204);
      const detail = (await get(admin, path)).body;
      expect(detail).toMatchObject({ approvalStatus: 'WAITING_FOR_APPROVE', approvalRound: 1, version: approval.version + 1,
        assignedApproverId: replacementId, history: expect.arrayContaining([expect.objectContaining({
          action: 'REASSIGN', actorId: creatorId, previousStatus: 'WAITING_FOR_APPROVE', nextStatus: 'WAITING_FOR_APPROVE',
          reason: 'Handover', round: 1, createdAt: expect.any(String),
          metadata: { step: 'APPROVAL', from: { id: headId, fullName: expect.any(String) }, to: { id: replacementId, fullName: expect.any(String) } },
        })]) });
      await get(head, path).expect(403);
      await post(head, `${path}/notes`, { body: 'Reassigned away' }).expect(403);
      await post(head, `${path}/approve`, await prContext(ds, id)).expect(403);
      const notifications = async (actor: string) => (await get(actor, '/pr-notifications')).body.filter((n: { prId: number }) => n.prId === id);
      expect(await notifications(head)).toEqual([]);
      expect(await ds.query('SELECT action, resolved_at FROM pr_notifications WHERE pr_id = $1 AND recipient_id = $2 ORDER BY id', [id, headId]))
        .toEqual([{ action: 'REQUEST_APPROVAL', resolved_at: expect.any(Date) }, { action: 'REASSIGNED_AWAY', resolved_at: null }]);
      expect(await notifications(replacement)).toEqual([expect.objectContaining({ action: 'REQUEST_APPROVAL', resolvedAt: null })]);

      // Reading the PR does not grant reassignment. The same actor with PR.REASSIGN can reassign.
      // ADMIN grants are protected (ADR-0018), so the actor temporarily holds a PR.VIEW-only role instead of ADMIN.
      const [{ id: viewerRole }] = await ds.query(`INSERT INTO roles (code, name) VALUES ('PR_VIEW_ONLY', 'PR view only') RETURNING id`);
      await ds.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = 'PR.VIEW'`, [viewerRole]);
      await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) SELECT $1, id, 'ALL' FROM permissions WHERE code = 'PR.VIEW'`, [viewerRole]);
      await ds.query(`UPDATE user_roles SET role_id = $2 WHERE user_id = $1 AND role_id = (SELECT id FROM roles WHERE code = 'ADMIN')`, [approverId, viewerRole]);
      try {
        expect((await reassign(approver, headId)).status).toBe(403);
      } finally {
        await ds.query(`UPDATE user_roles SET role_id = (SELECT id FROM roles WHERE code = 'ADMIN') WHERE user_id = $1 AND role_id = $2`, [approverId, viewerRole]);
      }
      expect((await reassign(approver, headId)).status).toBe(204);
      await post(head, `${path}/approve`, await prContext(ds, id)).expect(204);
      expect(await notifications(admin)).toEqual([expect.objectContaining({ action: 'APPROVE', taskStep: null })]);
      expect(await notifications(receiver)).toEqual([expect.objectContaining({ action: 'REQUEST_RECEIPT', taskStep: 'RECEIPT', resolvedAt: null })]);
      await configure('RECEIPT', [approverId]);
      expect((await reassign(receiver, approverId)).status).toBe(403);
      expect((await get(admin, path)).body.assignedApproverId).toBe(receiverId);
      await configure('RECEIPT', [receiverId, approverId]);
      expect((await reassign(receiver, approverId)).status).toBe(204);
      await post(receiver, `${path}/receive`, await prContext(ds, id)).expect(403);
      expect((await reassign(admin, receiverId)).status).toBe(204);
      expect((await get(admin, path)).body).toMatchObject({ approvalStatus: 'WAITING_FOR_RECEIPT', approvalRound: 1 });
      await post(receiver, `${path}/receive`, await prContext(ds, id)).expect(204);
      expect((await reassign(admin, approverId)).status).toBe(409);
      expect(await notifications(admin)).toEqual(expect.arrayContaining([expect.objectContaining({ action: 'RECEIVE', taskStep: null })]));
      const rejected = (await post(admin, '/purchase-requisitions', { salesContractId: sc,
        lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body.id as number;
      await post(admin, `/purchase-requisitions/${rejected}/submit`, await prSubmission(ds, rejected)).expect(204);
      await post(head, `/purchase-requisitions/${rejected}/reject`, { ...await prContext(ds, rejected), reason: 'Rejected fixture' }).expect(204);
      await post(admin, `/purchase-requisitions/${rejected}/reassign`, {
        ...await prContext(ds, rejected), assigneeId: replacementId, reason: 'Handover',
      }).expect(409);
    } finally {
      await configure('SALES', [headId]);
      await configure('RECEIPT', [receiverId]);
    }
  });

  it('Phase 3: reassignment rolls back on notification failure and serializes with either decision step', async () => {
    const { sc, lineId } = await activeContract();
    const head = await login(app, 'sales-head', 'role-users-test');
    const receiver = await login(app, 'purchaser', 'role-users-test');
    const headId = (await get(head, '/auth/me')).body.id;
    const receiverId = (await get(receiver, '/auth/me')).body.id;
    const configure = (pool: string, userIds: number[]) => setPrCandidateGroup(app, ds, admin, pool, userIds);
    await configure('SALES', [headId, approverId]);
    await configure('RECEIPT', [receiverId, approverId]);
    try {
      for (const action of ['approve', 'receive'] as const) {
        const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc,
          lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body;
        const path = `/purchase-requisitions/${id}`;
        await post(admin, `${path}/submit`, await prSubmission(ds, id)).expect(204);
        if (action === 'receive') await post(head, `${path}/approve`, await prContext(ds, id)).expect(204);
        const context = await prContext(ds, id);
        const request = { ...context, assigneeId: approverId, reason: 'Concurrent fixture' };
        const notifications = () => ds.query('SELECT * FROM pr_notifications WHERE pr_id = $1 ORDER BY id', [id]);
        if (action === 'approve') {
          await ds.query(`CREATE FUNCTION fail_pr_reassign_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'reassign notification fixture failure'; END $$;
            CREATE TRIGGER fail_pr_reassign_fixture BEFORE INSERT ON pr_notifications
            FOR EACH ROW WHEN (NEW.action = 'REASSIGNED_AWAY') EXECUTE FUNCTION fail_pr_reassign_fixture()`);
          try {
            const beforeNotes = await notifications();
            const before = (await get(admin, path)).body;
            await post(admin, `${path}/reassign`, request).expect(500);
            expect((await get(admin, path)).body).toEqual(before);
            expect(await notifications()).toEqual(beforeNotes);
          } finally {
            await ds.query('DROP TRIGGER fail_pr_reassign_fixture ON pr_notifications; DROP FUNCTION fail_pr_reassign_fixture()');
          }
        }
        const [transfer, decision] = await Promise.all([
          post(admin, `${path}/reassign`, request), post(action === 'approve' ? head : receiver, `${path}/${action}`, context),
        ]);
        if (transfer.status === 204) expect(decision.status).toBe(action === 'approve' ? 403 : 403);
        else expect([transfer.status, decision.status]).toEqual([409, 204]);
        const detail = (await get(admin, path)).body;
        expect(detail).toMatchObject({ version: context.version + 1, approvalRound: context.round,
          approvalStatus: transfer.status === 204
            ? (action === 'approve' ? 'WAITING_FOR_APPROVE' : 'WAITING_FOR_RECEIPT')
            : (action === 'approve' ? 'WAITING_FOR_RECEIPT' : 'DONE') });
        await post(admin, `${path}/reassign`, request).expect(409);
        const tasks = (await notifications()).filter((n: { task_step: string | null; resolved_at: Date | null }) => n.task_step && !n.resolved_at);
        if (transfer.status === 204) expect(tasks).toEqual([expect.objectContaining({ recipient_id: approverId })]);
        else if (action === 'approve') expect(tasks).toEqual([expect.objectContaining({ recipient_id: receiverId, task_step: 'RECEIPT' })]);
        else expect(tasks).toEqual([]);
      }
    } finally {
      await configure('SALES', [headId]);
      await configure('RECEIPT', [receiverId]);
    }
  });

  it('PO3 needs list ignores PR scope for PO.CREATE; the PR link and source references follow PR VIEW', async () => {
    const { sc, lineId } = await activeContract();
    const { id: pr } = (await post(admin, '/purchase-requisitions', {
      salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 5 }],
    }).expect(201)).body;
    await approved('purchase-requisitions', pr);
    const sourceLineId = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body.lines[0].id;
    const purchaser = await login(app, 'purchaser', 'role-users-test');
    const picker = '/purchase-needs';
    const input = { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId, quantity: 1 }] };
    expect((await get(purchaser, picker).expect(200)).body).toContainEqual(expect.objectContaining({ id: sourceLineId, prId: pr }));
    const { id: po } = (await post(purchaser, '/purchase-orders', input).expect(201)).body;
    const path = `/purchase-orders/${po}`;
    const candidates = `${path}/candidates?version=${(await poContext(ds, po)).version}`;
    await get(purchaser, candidates).expect(200);
    await get(admin, candidates).expect(403); // readable (PO.VIEW ALL) but outside PO.CREATE scope
    const head = await login(app, 'sales-head', 'role-users-test');
    const prForHead = (await get(head, `/purchase-requisitions/${pr}`).expect(200)).body;
    expect(prForHead.children).toEqual([]);
    const { documentNumber: scNumber } = (await get(admin, `/sales-contracts/${sc}`).expect(200)).body;
    // COMMON-DOC-REF-001: number, customer and link id stay; the HĐ page answers 403. HĐ line detail stays hidden.
    expect(prForHead).toMatchObject({ salesContractId: sc, salesContractNumber: scNumber, customerName: 'Customer 1' });
    expect(prForHead.lines[0]).toMatchObject({ salesContractLineId: null, sourceLineId: null, ref: null, productId });
    expect((await get(head, `/purchase-requisitions?page=1&q=${encodeURIComponent(scNumber)}&sort=customerName`).expect(200)).body)
      .toMatchObject({ total: 1, items: [{ id: pr, salesContractId: sc, salesContractNumber: scNumber, customerName: 'Customer 1' }] });
    expect((await get(head, `/purchase-requisitions?page=1&salesContractId=${sc}`).expect(200)).body).toEqual({ items: [], total: 0 });
    await appendActivity(ds.manager, 'PR', pr, 'EDIT', approverId, undefined, { metadata: { sourceContractId: sc, customerName: 'Customer 1' } });
    expect((await get(head, `/purchase-requisitions/${pr}/history`).expect(200)).body.items[0].metadata).toBeNull();
    expect((await get(head, `/purchase-requisitions/${pr}`).expect(200)).body.history[0].metadata).toBeNull();
    expect(prForHead.lines[0]).not.toHaveProperty('usedQuantity');
    const detail = (await get(purchaser, path).expect(200)).body;
    const [grant] = await ds.query(`SELECT rp.role_id, rp.permission_id FROM role_permissions rp
      JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
      WHERE r.code = 'PURCHASING' AND p.code = 'PR.VIEW'`);
    try {
      await ds.query(`DELETE FROM role_permission_scopes WHERE role_id = $1 AND permission_id = $2`, [grant.role_id, grant.permission_id]);
      await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) VALUES ($1, $2, 'CREATOR')`, [grant.role_id, grant.permission_id]);
      expect((await get(purchaser, picker).expect(200)).body).toContainEqual(expect.objectContaining({ id: sourceLineId, prId: pr }));
      await post(purchaser, '/purchase-orders', input).expect(201);
      await http().patch(path).set(as(purchaser)).send({
        ...input, version: detail.version, lines: [{ ...input.lines[0], id: detail.lines[0].id }],
      }).expect(204);
      expect((await get(purchaser, path).expect(200)).body.lines[0]).toMatchObject({ sourceLineId: null, prId: pr, ref: prForHead.documentNumber });
      await get(purchaser, `/purchase-requisitions/${pr}`).expect(403); // I-REF-02: the link is shown, the PR page refuses
      expect((await get(purchaser, path + '/lines').expect(200)).body[0].purchaseRequisitionLineId).toBeNull();
      await ds.query(`DELETE FROM role_permissions WHERE role_id = $1 AND permission_id = $2`, [grant.role_id, grant.permission_id]);
      const current = (await get(purchaser, path).expect(200)).body;
      await http().patch(path).set(as(purchaser)).send({
        supplierId: prFixturePrice.supplierId, version: current.version, lines: [{ id: detail.lines[0].id, quantity: 2 }],
      }).expect(204);
      await readyPo(ds, po);
      await post(purchaser, path + '/submit', { ...await poContext(ds, po), approverId }).expect(204);
      expect((await get(purchaser, picker).expect(200)).body).toContainEqual(expect.objectContaining({ id: sourceLineId, prId: pr, remaining: '2' }));
      await post(purchaser, '/purchase-orders', input).expect(201);
    } finally {
      await ds.query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [grant.role_id, grant.permission_id]);
      await ds.query(`DELETE FROM role_permission_scopes WHERE role_id = $1 AND permission_id = $2`, [grant.role_id, grant.permission_id]);
      await ds.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) VALUES ($1, $2, 'ALL')`, [grant.role_id, grant.permission_id]);
    }
  });

  it('PO3 serializes PO creation behind a concurrent PO.CREATE revocation', async () => {
    const { sc, lineId } = await activeContract();
    const { id: pr } = (await post(admin, '/purchase-requisitions', {
      salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 5 }],
    }).expect(201)).body;
    await approved('purchase-requisitions', pr);
    const sourceLineId = (await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body.lines[0].id;
    const purchaser = await login(app, 'purchaser', 'role-users-test');
    const picker = '/purchase-needs';
    expect((await get(purchaser, picker).expect(200)).body).toContainEqual(expect.objectContaining({ id: sourceLineId }));
    const [grant] = await ds.query(`SELECT r.id AS role_id, p.id AS permission_id FROM roles r CROSS JOIN permissions p
      WHERE r.code = 'PURCHASING' AND p.code = 'PO.CREATE'`);
    const writer = ds.createQueryRunner();
    await writer.connect();
    await writer.startTransaction();
    let pending: PromiseLike<request.Response> | undefined;
    try {
      await lockGrantsExclusive(writer.manager);
      const [{ pid }] = await writer.query('SELECT pg_backend_pid() AS pid');
      await writer.query('DELETE FROM role_permissions WHERE role_id = $1 AND permission_id = $2', [grant.role_id, grant.permission_id]);
      pending = post(purchaser, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId, quantity: 1 }] }).then(response => response);
      await waitForBlockedBackend(ds, pid, 'grant-read');
      await writer.commitTransaction();
      expect((await pending).status).toBe(403);
      expect(await ds.query('SELECT 1 FROM purchase_order_lines WHERE purchase_requisition_line_id = $1', [sourceLineId])).toEqual([]);
    } finally {
      if (writer.isTransactionActive) await writer.rollbackTransaction();
      await writer.release();
      await pending;
      await ds.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [grant.role_id, grant.permission_id]);
      await ds.query("INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) VALUES ($1, $2, 'CREATOR') ON CONFLICT DO NOTHING", [grant.role_id, grant.permission_id]);
    }
  });

  it('Approved PR/PO/GRR: recall or cancel only without non-canceled child documents (03 §6)', async () => {
    const { sc, lineId } = await activeContract();
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 5 }] }).expect(201)).body.id;
    await approved('purchase-requisitions', pr);
    const avail = (await get(admin, '/purchase-needs').expect(200)).body.find((l: { prNumber: string }) => l.prNumber.startsWith('PR-'));
    const beforePo = (await get(admin, `/purchase-requisitions/${pr}`)).body;
    expect(beforePo).toMatchObject({ canCancel: true, canEdit: false });
    const prLine = beforePo.lines[0].id;
    expect(Number((await get(admin, '/purchase-needs')).body.find((l: { id: number }) => l.id === prLine).remaining)).toBe(5);
    expect(avail).toBeDefined();

    const po = (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: prLine, quantity: 5 }] }).expect(201)).body.id;
    expect((await get(admin, `/purchase-requisitions/${pr}`)).body.canCancel).toBe(false);
    // List and detail share prWorkflow.leaveFlags: a live PO hides Hủy on both (A06).
    expect((await get(admin, '/purchase-requisitions?page=1&size=100')).body.items.find((r: { id: number }) => r.id === pr)).toMatchObject({ canCancel: false, canRecall: false });
    expect((await post(admin, `/purchase-requisitions/${pr}/cancel`, { ...await prContext(ds, pr), reason: 'Đổi nhà cung cấp' }).expect(409)).body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');
    await approved('purchase-orders', po);
    expect((await get(admin, '/purchase-needs')).body.some((l: { id: number }) => l.id === prLine)).toBe(false);

    const poLine = (await get(admin, `/purchase-orders/${po}/lines-available-for-grr`).expect(200)).body.lines[0];
    expect(Number(poLine.remaining)).toBe(5);
    const grr = (await post(admin, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [{ sourceLineId: poLine.id, quantity: 5 }] }).expect(201)).body.id;
    await approved('goods-receipt-requests', grr);
    expect((await post(admin, `/purchase-orders/${po}/cancel`, { ...await poContext(ds, po), reason: 'x' }).expect(409)).body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');

    const gr = (await post(admin, '/goods-receipts', { goodsReceiptRequestId: grr }).expect(201)).body.id;
    expect((await post(admin, `/goods-receipt-requests/${grr}/recall`, { ...await grrContext(ds, grr), reason: 'x' }).expect(409)).body.code).toBe('HAS_ACTIVE_CHILD_DOCUMENTS');
    expect((await get(admin, `/goods-receipt-requests/${grr}`).expect(200)).body.receipt).toMatchObject({ id: gr, approvalStatus: 'DRAFT' });

    // Unwind bottom-up: GR → GRR → PO → PR, each allowed once its children are canceled.
    await post(admin, `/goods-receipts/${gr}/cancel`, { ...await grContext(ds, gr), reason: 'test' }).expect(204);
    await post(admin, `/goods-receipt-requests/${grr}/cancel`, { ...await grrContext(ds, grr) }).expect(400); // cancel needs a reason (Common Workflow, INV2.6c)
    await post(admin, `/goods-receipt-requests/${grr}/cancel`, { ...await grrContext(ds, grr), reason: 'Nhầm kho' }).expect(204);
    // A DONE PO is not recalled (spec §8); it is canceled with a reason once no GRR is active.
    expect((await post(admin, `/purchase-orders/${po}/recall`, { ...await poContext(ds, po), reason: 'Sửa giá' }).expect(409)).body.code).toBe('INVALID_STATUS');
    await post(admin, `/purchase-orders/${po}/cancel`, { ...await poContext(ds, po), reason: 'Đổi NCC' }).expect(204);
    expect((await get(admin, `/purchase-requisitions/${pr}`)).body.canCancel).toBe(true);
    await post(admin, `/purchase-requisitions/${pr}/cancel`, { ...await prContext(ds, pr), reason: 'Đổi nhà cung cấp' }).expect(204);
    expect((await get(admin, `/purchase-requisitions/${pr}`)).body.history.map((h: { action: string }) => h.action)).toEqual(['CANCEL', 'RECEIVE', 'APPROVE', 'SUBMIT']);
  });

  it('GRR list follows GRR.VIEW W scope; GRR approve/reject only by the assigned approver (INV2.5: APPROVE scope G)', async () => {
    const { sc, lineId } = await activeContract();
    const pr = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body.id;
    await approved('purchase-requisitions', pr);
    const prLine = (await get(admin, `/purchase-requisitions/${pr}`)).body.lines[0].id;
    const po = (await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: prLine, quantity: 1 }] }).expect(201)).body.id;
    await approved('purchase-orders', po);
    const poLine = (await get(admin, `/purchase-orders/${po}/lines-available-for-grr`)).body.lines[0].id;
    const grr = (await post(admin, '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcmId, lines: [{ sourceLineId: poLine, quantity: 1 }] }).expect(201)).body.id;
    await post(admin, `/goods-receipt-requests/${grr}/submit`, { ...await grrContext(ds, grr), approverId }).expect(204);
    const warehouse = await login(app, 'warehouse', 'role-users-test');
    await post(warehouse, `/goods-receipt-requests/${grr}/approve`, { ...await grrContext(ds, grr) }).expect(403);
    expect((await get(warehouse, '/goods-receipt-requests?size=100').expect(200)).body.items.some((r: { id: number }) => r.id === grr)).toBe(true);
    await post(approver, `/goods-receipt-requests/${grr}/reject`, { ...await grrContext(ds, grr), reason: 'Thiếu chứng từ' }).expect(204);
    expect((await get(admin, `/goods-receipt-requests/${grr}`)).body.approvalStatus).toBe('REJECTED');
  });
  it('OA1.1: an HTTP PR approval racing a role deactivation or grant revoke follows the committed grant', async () => {
    const head = await login(app, 'sales-head', 'role-users-test');
    const submitted = async () => {
      const { sc, lineId } = await activeContract();
      const { id } = (await post(admin, '/purchase-requisitions', {
        salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }],
      }).expect(201)).body;
      await post(admin, `/purchase-requisitions/${id}/submit`, await prSubmission(ds, id)).expect(204);
      return id as number;
    };
    const state = async (id: number) => (await ds.query(`SELECT p.approval_status AS status, p.version,
        (SELECT count(*)::int FROM approval_histories h WHERE h.document_type = 'PR' AND h.document_id = p.id AND h.action = 'APPROVE') AS approvals,
        (SELECT count(*)::int FROM pr_notifications n WHERE n.pr_id = p.id AND n.action = 'REQUEST_RECEIPT') AS "receiptTasks"
      FROM purchase_requisitions p WHERE p.id = $1`, [id]))[0];
    const cases: [string, string, boolean][] = [
      [`UPDATE roles SET is_active = false WHERE code = 'SALES_HEAD'`, `UPDATE roles SET is_active = true WHERE code = 'SALES_HEAD'`, true],
      [`DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE code = 'SALES_HEAD')
          AND permission_id = (SELECT id FROM permissions WHERE code = 'PR.APPROVE')`,
       `INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p
          WHERE r.code = 'SALES_HEAD' AND p.code = 'PR.APPROVE' ON CONFLICT DO NOTHING;
        INSERT INTO role_permission_scopes (role_id, permission_id, scope_type) SELECT r.id, p.id, 'ASSIGNED' FROM roles r, permissions p
          WHERE r.code = 'SALES_HEAD' AND p.code = 'PR.APPROVE' ON CONFLICT DO NOTHING`, true],
      [`UPDATE roles SET is_active = false WHERE code = 'SALES_HEAD'`, `UPDATE roles SET is_active = true WHERE code = 'SALES_HEAD'`, false],
    ];
    for (const [revoke, restore, commit] of cases) {
      const id = await submitted();
      const before = await state(id);
      const revoker = ds.createQueryRunner();
      await revoker.connect();
      await revoker.startTransaction();
      try {
        const [{ pid }] = await revoker.query('SELECT pg_backend_pid() AS pid');
        await lockGrantsExclusive(revoker.manager);
        await revoker.query(revoke);
        // The guard still sees the committed grant; the live check inside the action transaction must wait on the lock.
        const approve = post(head, `/purchase-requisitions/${id}/approve`, await prContext(ds, id)).then(res => res.status);
        expect(await waitForBlockedBackend(ds, pid, 'grant-read')).not.toBe(pid);
        await (commit ? revoker.commitTransaction() : revoker.rollbackTransaction());
        if (commit) {
          expect(await approve).toBe(403);
          expect(await state(id)).toEqual(before);
        } else {
          expect(await approve).toBe(204);
          expect(await state(id)).toMatchObject({ status: 'WAITING_FOR_RECEIPT', approvals: before.approvals + 1, receiptTasks: before.receiptTasks + 1 });
        }
      } finally {
        if (revoker.isTransactionActive) await revoker.rollbackTransaction();
        await revoker.release();
        await ds.query(restore);
      }
    }
  });
  it('OA1.3: role administration racing PR approval and account security never deadlocks or commits a revoked action', async () => {
    const head = await login(app, 'sales-head', 'role-users-test');
    const roleOf = async (code: string) => {
      const [{ id }] = await ds.query('SELECT id FROM roles WHERE code = $1', [code]);
      return (await get(admin, `/admin/roles/${id}`).expect(200)).body;
    };
    const editable = (r: { name: string; description: string | null; permissions: string[]; scopes: Record<string, string[]>; users: { id: number }[]; version: number }) =>
      ({ name: r.name, description: r.description, permissions: r.permissions, scopes: r.scopes, userIds: r.users.map(u => u.id), version: r.version });
    const submitted = async () => {
      const { sc, lineId } = await activeContract();
      const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] }).expect(201)).body;
      await post(admin, `/purchase-requisitions/${id}/submit`, await prSubmission(ds, id)).expect(204);
      return id as number;
    };
    const state = async (id: number) => (await ds.query(`SELECT p.approval_status AS status,
        (SELECT count(*)::int FROM approval_histories h WHERE h.document_type = 'PR' AND h.document_id = p.id AND h.action = 'APPROVE') AS approvals
      FROM purchase_requisitions p WHERE p.id = $1`, [id]))[0];
    const restore = async () => {
      const role = await roleOf('SALES_HEAD');
      if (!role.isActive) await http().patch(`/admin/roles/${role.id}/status`).set(as(admin)).send({ isActive: true, version: role.version }).expect(204);
      const fresh = await roleOf('SALES_HEAD');
      if (!fresh.permissions.includes('PR.APPROVE')) await http().put(`/admin/roles/${fresh.id}`).set(as(admin)).send({ ...editable(fresh), permissions: [...fresh.permissions, 'PR.APPROVE'], scopes: { ...fresh.scopes, 'PR.APPROVE': ['ASSIGNED'] } }).expect(204);
    };
    try {
      for (const revoke of ['status', 'permission'] as const) for (let round = 0; round < 3; round++) {
        const id = await submitted();
        const role = await roleOf('SALES_HEAD');
        const change = revoke === 'status'
          ? http().patch(`/admin/roles/${role.id}/status`).set(as(admin)).send({ isActive: false, version: role.version })
          : http().put(`/admin/roles/${role.id}`).set(as(admin)).send({ ...editable(role), permissions: role.permissions.filter((p: string) => p !== 'PR.APPROVE'), scopes: { ...role.scopes, 'PR.APPROVE': undefined } });
        const [approve, admin_] = await Promise.all([post(head, `/purchase-requisitions/${id}/approve`, await prContext(ds, id)), change]);
        expect(admin_.status).toBe(204);
        const after = await state(id);
        // Either the approval committed before the revoke, or it was refused after it; never a 500 (deadlock) or a half state.
        if (approve.status === 204) expect(after).toMatchObject({ status: 'WAITING_FOR_RECEIPT', approvals: 1 });
        else expect([approve.status, after]).toEqual([403, { status: 'WAITING_FOR_APPROVE', approvals: 0 }]);
        await restore();
      }

      // Membership change racing disable and reset of the same account.
      const managedRole = await roleOf('PM_HEAD');
      const [{ id: target }] = await ds.query(`SELECT id FROM users WHERE username = 'pm-head'`);
      for (const op of ['disable', 'reset'] as const) {
        const role = await roleOf('PM_HEAD');
        const [{ version }] = await ds.query('SELECT version FROM users WHERE id = $1', [target]);
        const [membership, account] = await Promise.all([
          http().put(`/admin/roles/${role.id}`).set(as(admin)).send({ ...editable(role), userIds: role.users.map((u: { id: number }) => u.id).filter((u: number) => u !== target) }),
          op === 'disable'
            ? http().patch(`/admin/users/${target}/account-status`).set(as(admin)).send({ isActive: false, version })
            : http().post(`/admin/users/${target}/reset-password`).set(as(admin)).send({ temporaryPassword: 'role-users-test', version }),
        ]);
        // Both serialize without deadlock; the role save moves the user version (OA2.3b), so the account call may lose with 409.
        expect(membership.status).toBe(204);
        expect([204, 409]).toContain(account.status);
        const back = await roleOf('PM_HEAD');
        await http().put(`/admin/roles/${back.id}`).set(as(admin)).send({ ...editable(back), userIds: [...back.users.map((u: { id: number }) => u.id), target] }).expect(204);
        if (op === 'disable') {
          const [{ version: now }] = await ds.query('SELECT version FROM users WHERE id = $1', [target]);
          await http().patch(`/admin/users/${target}/account-status`).set(as(admin)).send({ isActive: true, version: now }).expect(204);
        }
      }
      await ds.query(`UPDATE users SET must_change_password = false WHERE username = 'pm-head'`);
      expect((await roleOf('PM_HEAD')).users.map((u: { id: number }) => u.id)).toContain(target);
      expect(managedRole.code).toBe('PM_HEAD');
    } finally {
      await restore();
    }
  });

  describe('PO2 allocation, price and commercial header (spec §3, §4, §6)', () => {
    const patch = (t: string, url: string, body: object) => http().patch(url).set(as(t)).send(body);
    /** DONE PR (VND unless `currencyId`), one line of `qty` at the fixture price 100 and tax 900001. */
    async function donePrLine(qty = 10, extra: object = {}) {
      const { sc, lineId } = await activeContract(qty);
      const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc, ...extra,
        lines: [{ salesContractLineId: lineId, productId, quantity: qty, requirementDescription: 'Need 24 ports' }] }).expect(201)).body;
      await approved('purchase-requisitions', id);
      return { pr: id as number, line: (await get(admin, `/purchase-requisitions/${id}`).expect(200)).body.lines[0].id as number };
    }
    const remaining = async (line: number) => ((await get(admin, '/purchase-needs').expect(200)).body
      .find((row: { id: number }) => row.id === line)?.remaining ?? '0') as string;
    const createPo = (lines: object[], header: object = {}) => post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines, ...header });
    const detail = async (id: number) => (await get(admin, `/purchase-orders/${id}`).expect(200)).body;

    it('allocates on save, counts drafts once, refunds on reduce/delete/cancel and never exceeds the PR line', async () => {
      const { pr, line } = await donePrLine(10);
      const first = (await createPo([{ sourceLineId: line, quantity: 6 }]).expect(201)).body.id;
      expect(Number(await remaining(line))).toBe(4);
      expect((await createPo([{ sourceLineId: line, quantity: 5 }]).expect(422)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
      expect((await createPo([{ sourceLineId: line, quantity: 1 }, { sourceLineId: line, quantity: 1 }]).expect(422)).body.code).toBe('DUPLICATE_SOURCE_LINE');
      const second = (await createPo([{ sourceLineId: line, quantity: 4 }]).expect(201)).body.id;
      expect(await remaining(line)).toBe('0');
      let po = await detail(first);
      // Editing re-counts this PO's own allocation once: 6 → 6 is fine, 6 → 7 is not.
      await patch(admin, `/purchase-orders/${first}`, { version: po.version, lines: [{ id: po.lines[0].id, quantity: 6 }] }).expect(204);
      po = await detail(first);
      expect(po.lines[0]).toMatchObject({ availableQuantity: '6', remainingToOrder: '0' });
      expect((await patch(admin, `/purchase-orders/${first}`, { version: po.version, lines: [{ id: po.lines[0].id, quantity: 7 }] })
        .expect(422)).body.code).toBe('QUANTITY_LIMIT_EXCEEDED');
      await patch(admin, `/purchase-orders/${first}`, { version: po.version, lines: [{ id: po.lines[0].id, quantity: 2 }] }).expect(204);
      expect(Number(await remaining(line))).toBe(4);
      expect((await get(admin, `/purchase-requisitions/${pr}`).expect(200)).body.lines[0].usedQuantity).toBe('6');
      await post(admin, `/purchase-orders/${second}/cancel`, { ...await poContext(ds, second), reason: 'x' }).expect(204);
      expect(Number(await remaining(line))).toBe(8);
      // A rejected PO keeps its allocation.
      await readyPo(ds, first);
      await post(admin, `/purchase-orders/${first}/submit`, { ...await poContext(ds, first), approverId }).expect(204);
      await post(approver, `/purchase-orders/${first}/reject`, { ...await poContext(ds, first), reason: 'price' }).expect(204);
      expect(Number(await remaining(line))).toBe(8);
    });

    it('defaults price, tax and order description from the PR, caps the price, snapshots tax and is atomic', async () => {
      const { line } = await donePrLine(5);
      const other = await donePrLine(5);
      const before = (await ds.query('SELECT count(*)::int AS n FROM purchase_orders'))[0].n;
      expect((await createPo([{ sourceLineId: line, quantity: 1 }, { sourceLineId: other.line, quantity: 1, unitPrice: '100.0001' }])
        .expect(422)).body.code).toBe('PO_UNIT_PRICE_EXCEEDS_PR');
      expect((await ds.query('SELECT count(*)::int AS n FROM purchase_orders'))[0].n).toBe(before);
      expect(Number(await remaining(line))).toBe(5);
      expect((await createPo([{ sourceLineId: line, quantity: 1, unitPrice: '1.23456' }]).expect(422)).body.code).toBe('PO_INVALID_UNIT_PRICE');
      const id = (await createPo([{ sourceLineId: line, quantity: 2 }]).expect(201)).body.id;
      let po = await detail(id);
      expect(po).toMatchObject({ currencyCode: 'VND', exchangeRate: '1', exchangeRateSource: 'CATALOG', supplierName: 'PR fixture supplier', subtotal: '200' });
      expect(po.lines[0]).toMatchObject({ unitPrice: '100', approvedUnitPrice: '100', taxRateId: 900001, orderDescription: 'Need 24 ports' });
      const [{ id: tax }] = await ds.query("INSERT INTO tax_rates (code, name, rate) VALUES ('PO2-T', 'PO2 tax', 8) RETURNING id");
      await patch(admin, `/purchase-orders/${id}`, { version: po.version, lines: [{ id: po.lines[0].id, quantity: 2, unitPrice: '90', taxRateId: tax, orderDescription: ' Own text ' }] }).expect(204);
      await ds.query('UPDATE tax_rates SET rate = 20 WHERE id = $1', [tax]);
      po = await detail(id);
      expect(po.lines[0]).toMatchObject({ unitPrice: '90', taxRateId: tax, taxRate: '8.0000', orderDescription: 'Own text', subtotal: '180', taxAmount: '14' });
    });

    it('keeps one currency per PO, a PO-own exchange rate, fixed supplier and snapshot header catalogs', async () => {
      const [{ id: usd }] = await ds.query("INSERT INTO currencies (code, name, exchange_rate, decimal_places) VALUES ('EUR', 'Euro', 25000, 2) RETURNING id");
      const vndLine = (await donePrLine(3)).line;
      const usdLine = (await donePrLine(3, { currencyId: usd })).line;
      const usdLine2 = (await donePrLine(3, { currencyId: usd, exchangeRateSource: 'MANUAL', exchangeRate: '26000' })).line;
      expect((await createPo([{ sourceLineId: vndLine, quantity: 1 }, { sourceLineId: usdLine, quantity: 1 }]).expect(422)).body.code).toBe('PO_CURRENCY_MISMATCH');
      expect((await createPo([{ sourceLineId: vndLine, quantity: 1 }], { exchangeRateSource: 'MANUAL', exchangeRate: '2' }).expect(422)).body.code)
        .toBe('PO_INVALID_EXCHANGE_RATE');
      const [{ id: term }] = await ds.query("INSERT INTO payment_terms (code, name) VALUES ('NET30', 'Net 30') RETURNING id");
      const [{ id: place }] = await ds.query("INSERT INTO delivery_locations (code, name) VALUES ('SITE', 'Site A') RETURNING id");
      // Different PR rates, same currency: allowed; the PO takes its own rate.
      const id = (await createPo([{ sourceLineId: usdLine, quantity: 1 }, { sourceLineId: usdLine2, quantity: 1 }], {
        exchangeRateSource: 'MANUAL', exchangeRate: '25500.5', paymentTermId: term, deliveryLocationId: place, orderDate: '2026-12-01',
        expectedDeliveryDate: '2026-12-20', supplierContractNumber: ' HD-01 ', description: 'Urgent',
      }).expect(201)).body.id;
      await ds.query("UPDATE payment_terms SET name = 'Renamed' WHERE id = $1", [term]);
      let po = await detail(id);
      expect(po).toMatchObject({ currencyCode: 'EUR', exchangeRate: '25500.5', exchangeRateSource: 'MANUAL', paymentTermName: 'Net 30',
        deliveryLocationName: 'Site A', orderDate: '2026-12-01', expectedDeliveryDate: '2026-12-20', supplierContractNumber: 'HD-01', description: 'Urgent' });
      const lines = po.lines.map((l: { id: number }) => ({ id: l.id, quantity: 1 }));
      const other = (await post(admin, '/suppliers', { code: 'S-PO2', name: 'Other' }).expect(201)).body.id;
      expect((await patch(admin, `/purchase-orders/${id}`, { version: po.version, supplierId: other, lines }).expect(409)).body.code).toBe('PO_SUPPLIER_READONLY');
      expect((await patch(admin, `/purchase-orders/${id}`, { version: po.version, lines: [...lines, { sourceLineId: vndLine, quantity: 1 }] })
        .expect(422)).body.code).toBe('PO_CURRENCY_MISMATCH');
      await ds.query('UPDATE payment_terms SET is_active = false WHERE id = $1', [term]);
      await patch(admin, `/purchase-orders/${id}`, { version: po.version, lines, paymentTermId: term, exchangeRateSource: 'CATALOG', deliveryLocationId: null }).expect(204);
      po = await detail(id);
      expect(po).toMatchObject({ paymentTermName: 'Net 30', exchangeRateSource: 'CATALOG', exchangeRate: '25000', deliveryLocationId: null, deliveryLocationName: null });
      await post(admin, '/purchase-orders', { supplierId: prFixturePrice.supplierId, lines: [{ sourceLineId: vndLine, quantity: 1 }], ownerOrgUnitId: 999999 }).expect(422);
      await patch(admin, `/purchase-orders/${id}`, { version: po.version, lines: [] }).expect(400);
    });

    it('serializes concurrent allocation of the same PR line', async () => {
      const { line } = await donePrLine(10);
      const results = await Promise.all([1, 2, 3].map(() => createPo([{ sourceLineId: line, quantity: 4 }])));
      expect(results.map(r => r.status).sort()).toEqual([201, 201, 422]);
      expect(Number(await remaining(line))).toBe(2);
    });

    it('PO3: a PR without supplier is submitted and lands in the no-supplier needs group', async () => {
      const { sc, lineId } = await activeContract(4);
      const { id } = (await post(admin, '/purchase-requisitions', { salesContractId: sc,
        lines: [{ salesContractLineId: lineId, productId, quantity: 4, supplierId: null }] }).expect(201)).body;
      await approved('purchase-requisitions', id);
      const line = (await get(admin, `/purchase-requisitions/${id}`).expect(200)).body.lines[0].id;
      expect((await get(admin, '/purchase-needs').expect(200)).body.find((row: { id: number }) => row.id === line))
        .toMatchObject({ prId: id, supplierId: null, itemType: 'MAIN', partNumber: 'PN-P1', remaining: '4', currencyCode: 'VND' });
      expect((await createPo([{ sourceLineId: line, quantity: 1 }]).expect(422)).body.code).toBe('PO_SUPPLIER_MISMATCH');
    });

    it('PO3: assigns any active supplier to needs across groups, shared and without touching the PR or saved POs', async () => {
      const a = await donePrLine(5);
      const b = await donePrLine(5);
      const saved = (await createPo([{ sourceLineId: a.line, quantity: 1 }]).expect(201)).body.id;
      const assign = (lineIds: number[], supplierId: number) => post(admin, '/purchase-needs/supplier', { lineIds, supplierId });
      const unlinked = (await post(admin, '/suppliers', { code: 'S-PO3', name: 'Unlinked' }).expect(201)).body.id;
      await ds.query('UPDATE suppliers SET is_active = false WHERE id = $1', [unlinked]);
      expect((await assign([a.line], unlinked).expect(422)).body.code).toBe('SUPPLIER_NOT_FOUND');
      await ds.query('UPDATE suppliers SET is_active = true WHERE id = $1', [unlinked]);
      await assign([a.line, b.line], unlinked).expect(204);
      const purchaser = await login(app, 'purchaser', 'role-users-test');
      const needs = (await get(purchaser, '/purchase-needs').expect(200)).body.filter((row: { id: number }) => [a.line, b.line].includes(row.id));
      expect(needs).toEqual([expect.objectContaining({ supplierId: unlinked, supplierName: 'Unlinked' }), expect.objectContaining({ supplierId: unlinked })]);
      expect((await get(admin, `/purchase-requisitions/${a.pr}`).expect(200)).body.lines[0]).toMatchObject({ supplierId: prFixturePrice.supplierId });
      expect(await detail(saved)).toMatchObject({ supplierId: prFixturePrice.supplierId });
      expect((await createPo([{ sourceLineId: b.line, quantity: 1 }]).expect(422)).body.code).toBe('PO_SUPPLIER_MISMATCH');
      await post(admin, '/purchase-orders', { supplierId: unlinked, lines: [{ sourceLineId: b.line, quantity: 5 }] }).expect(201);
      await assign([b.line], prFixturePrice.supplierId).expect(204); // reassignment allowed, even back to the PR supplier
    });

    it('PO3: a saved PO stays editable after its source line is reassigned; only added lines follow the current group', async () => {
      const a = await donePrLine(5);
      const id = (await createPo([{ sourceLineId: a.line, quantity: 2 }]).expect(201)).body.id;
      const other = (await post(admin, '/suppliers', { code: 'S-PO3-R', name: 'Reassigned' }).expect(201)).body.id;
      await post(admin, '/purchase-needs/supplier', { lineIds: [a.line], supplierId: other }).expect(204);
      let po = await detail(id);
      expect(po).toMatchObject({ supplierId: prFixturePrice.supplierId });
      await patch(admin, `/purchase-orders/${id}`, { version: po.version, lines: [{ id: po.lines[0].id, quantity: 3 }] }).expect(204);
      po = await detail(id);
      expect(po.lines[0]).toMatchObject({ quantity: '3' });
      const b = await donePrLine(5);
      await post(admin, '/purchase-needs/supplier', { lineIds: [b.line], supplierId: other }).expect(204);
      expect((await patch(admin, `/purchase-orders/${id}`, { version: po.version,
        lines: [{ id: po.lines[0].id, quantity: 3 }, { sourceLineId: b.line, quantity: 1 }] }).expect(422)).body.code).toBe('PO_SUPPLIER_MISMATCH');
    });

    it('PO3: purchase needs and supplier assignment require PO.CREATE', async () => {
      const sales = await login(app, 'sales', 'role-users-test');
      await get(sales, '/purchase-needs').expect(403);
      await post(sales, '/purchase-needs/supplier', { lineIds: [1], supplierId: 1 }).expect(403);
      await post(admin, '/purchase-needs/supplier', { lineIds: [], supplierId: 1 }).expect(400);
    });
  });
});
