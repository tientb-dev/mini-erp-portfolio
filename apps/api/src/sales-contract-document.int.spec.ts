import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SalesContractDocument1734739200000 } from './database/migrations/1734739200000-SalesContractDocument';
import { holdLock, waitForBlockedBackend } from './oa3-test-locks';
import { attachContractFile, bootTestApp, includeAssignmentCandidate, login, PCS_UOM_ID as pcs, pricedPr, scBody, scSaveBody } from './test-utils';

const PW = 'oa65a-password';
const VIEW = 'SALES_CONTRACT.VIEW';
const CREATE = 'SALES_CONTRACT.CREATE';
const ASSIGN = 'SALES_CONTRACT.ASSIGN_PM';

/** OA6.5a (Phase 5.2.3): whole-document Create/Edit with intent, new header fields, PM on the form, P3/P6 detail flags. */
describe('Sales contract document OA6.5a (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: string;
  let sales: string;
  let salesId: number;
  let pmId: number;
  let customerId: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, body: object = {}) => http().post(url).set(as(t)).send(body);
  const put = (t: string, id: number, body: object) => http().put(`/sales-contracts/${id}`).set(as(t)).send(body);
  const line = (itemCode: string, quantity = 1) => ({ itemCode, itemName: `Item ${itemCode}`, unitOfMeasureId: pcs, quantity });
  const body = (changes: Record<string, unknown> = {}) => scBody({ customerId, responsibleSalesUserId: salesId, lines: [line('A')], ...changes });
  const create = (changes: Record<string, unknown> = {}, token = sales) => post(token, '/sales-contracts', body(changes));
  const detail = async (id: number) => (await get(admin, `/sales-contracts/${id}`).expect(200)).body;
  const history = async (id: number) => (await ds.query(`SELECT action, reason, metadata FROM approval_histories
    WHERE document_type = 'SALES_CONTRACT' AND document_id = $1 ORDER BY id`, [id])) as { action: string; reason: string | null; metadata: Record<string, unknown> }[];
  const count = async () => Number((await ds.query('SELECT count(*) FROM sales_contracts'))[0].count);
  /** Stages a PDF as `token` (Common staging) and returns the file intent for a save body. */
  const stagedFile = async (token = sales) => {
    const fileSession = randomUUID();
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
    const { body: f } = await http().post(`/sales-contracts/file-staging/${fileSession}`).set(as(token)).attach('file', pdf, 'contract.pdf').expect(201);
    return { fileId: f.id as number, fileSession };
  };

  beforeAll(async () => {
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    sales = await login(app, 'sales', 'role-users-test');
    salesId = (await get(sales, '/auth/me')).body.id;
    [{ id: pmId }] = await ds.query("SELECT id FROM users WHERE username = 'pm'");
    customerId = (await post(admin, '/customers', { code: 'C65', name: 'Document customer' }).expect(201)).body.id;
  }, 120_000);
  afterAll(async () => app?.close());

  it('migration: up refuses existing contracts, down/up round-trips on an empty table', async () => {
    const migration = new SalesContractDocument1734739200000();
    const q = ds.createQueryRunner();
    try {
      await q.startTransaction();
      await migration.down(q);
      await migration.up(q);
      const columns = (await q.query(`SELECT column_name FROM information_schema.columns WHERE table_name IN ('sales_contracts', 'sales_contract_lines')
        AND column_name IN ('name', 'contract_date', 'external_number', 'expected_delivery_date', 'description', 'note', 'product_id', 'temporary_product_id')
        ORDER BY column_name`)).map((c: { column_name: string }) => c.column_name);
      expect(columns).toEqual(['contract_date', 'description', 'expected_delivery_date', 'external_number', 'name', 'note']);
    } finally {
      await q.rollbackTransaction();
      await q.release();
    }
    const id = (await create().expect(201)).body.id;
    for (const step of ['up', 'down'] as const) {
      const runner = ds.createQueryRunner();
      try {
        await runner.startTransaction();
        await expect(migration[step](runner)).rejects.toThrow(/Clean Reset/);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    }
    expect((await detail(id)).name).toBe('HĐ fixture');
  });

  it('validates the header on draft and Chốt: name, customer, Sales and contract date required; optional fields trimmed', async () => {
    for (const missing of ['name', 'customerId', 'responsibleSalesUserId', 'contractDate', 'intent', 'lines', 'requestKey']) {
      await create({ [missing]: undefined }).expect(400);
    }
    for (const contractDate of ['30/11/2026', '2026-02-30', '2026-11-30T00:00:00Z']) await create({ contractDate }).expect(400);
    await create({ externalNumber: 'x'.repeat(101) }).expect(400);
    expect((await create({ name: '   ' }).expect(422)).body).toMatchObject({ code: 'SC_NAME_REQUIRED', fieldIssue: { field: 'name' } });
    const id = (await create({ name: '  Supply  ', externalNumber: '  ', description: '  Scope  ', expectedDeliveryDate: '2027-01-15' }).expect(201)).body.id;
    expect(await detail(id)).toMatchObject({ name: 'Supply', externalNumber: null, description: 'Scope', contractDate: '2026-11-30',
      expectedDeliveryDate: '2027-01-15', status: 'DRAFT', responsiblePmUserId: null, contractFile: null });
    expect((await put(sales, id, await scSaveBody(app, sales, id, { name: '' })).expect(422)).body.code).toBe('SC_NAME_REQUIRED');
  });

  it('contract number: optional, trimmed, unique case-insensitively across all statuses, never reused after cancel', async () => {
    const a = (await create({ externalNumber: '  HD-001/2026 ' }).expect(201)).body.id;
    expect((await detail(a)).externalNumber).toBe('HD-001/2026');
    for (const externalNumber of ['hd-001/2026', 'HD-001/2026  ']) {
      expect((await create({ externalNumber }).expect(409)).body).toMatchObject({ code: 'SC_EXTERNAL_NUMBER_DUPLICATE', fieldIssue: { field: 'externalNumber' } });
    }
    const b = (await create({ externalNumber: null }).expect(201)).body.id;
    await create({ externalNumber: '' }).expect(201); // blank = none: many contracts may have no number
    expect((await put(sales, b, await scSaveBody(app, sales, b, { externalNumber: 'Hd-001/2026' })).expect(409)).body.code).toBe('SC_EXTERNAL_NUMBER_DUPLICATE');
    expect((await detail(b)).externalNumber).toBeNull();
    await post(sales, `/sales-contracts/${a}/cancel`, { version: (await detail(a)).version, reason: 'Withdrawn' }).expect(204);
    await create({ externalNumber: 'HD-001/2026' }).expect(409);
    // The database enforces it too (racing writers): the unique index rejects a second case variant.
    await expect(ds.query("UPDATE sales_contracts SET external_number = 'hd-001/2026' WHERE id = $1", [b])).rejects.toMatchObject({ code: '23505' });
  });

  it('Create is idempotent per user and request key: same payload → same contract, other payload → 409, concurrent → one row', async () => {
    const requestKey = randomUUID();
    const first = (await create({ requestKey }).expect(201)).body;
    const before = await count();
    expect((await create({ requestKey: requestKey.toUpperCase() }).expect(201)).body).toEqual(first);
    expect((await create({ requestKey, name: 'Other' }).expect(409)).body.code).toBe('SC_REQUEST_REUSED');
    expect(await count()).toBe(before);
    // Another user may use the same key for its own contract.
    expect((await create({ requestKey }, admin).expect(201)).body.id).not.toBe(first.id);

    const key = randomUUID();
    const results = await Promise.all([create({ requestKey: key }), create({ requestKey: key }), create({ requestKey: key })]);
    expect(results.map(r => r.status)).toEqual([201, 201, 201]);
    expect(new Set(results.map(r => r.body.id)).size).toBe(1);
    expect(await count()).toBe(before + 2);
  });

  it('Chốt directly from Create: header, lines, PM and file in one transaction; any missing requirement saves nothing', async () => {
    await includeAssignmentCandidate(ds, 'PM', pmId);
    const before = await count();
    const ready = async () => ({ intent: 'ACTIVATE', responsiblePmUserId: pmId, ...await stagedFile() });
    expect((await create({ ...await ready(), lines: [] }).expect(422)).body.code).toBe('SALES_CONTRACT_NO_LINES');
    expect((await create({ ...await ready(), responsiblePmUserId: undefined }).expect(422)).body).toMatchObject({ code: 'RESPONSIBLE_PM_REQUIRED', fieldIssue: { field: 'responsiblePmUserId' } });
    expect((await create({ ...await ready(), fileId: undefined, fileSession: undefined }).expect(422)).body).toMatchObject({ code: 'CONTRACT_FILE_REQUIRED', fieldIssue: { field: 'file' } });
    expect(await count()).toBe(before);

    const id = (await create({ ...await ready(), lines: [line('A', 2), line('B')] }).expect(201)).body.id;
    expect(await detail(id)).toMatchObject({ status: 'ACTIVE', version: 1, responsiblePmUserId: pmId, responsiblePmName: 'Quản lý dự án (PM)',
      contractFile: { name: 'contract.pdf' }, lines: [{ itemCode: 'A', quantity: '2.000' }, { itemCode: 'B' }] });
    expect((await history(id)).map(h => h.action)).toEqual(['CREATE', 'ACTIVATE']);
    expect((await history(id))[0].metadata).toMatchObject({ after: { header: { name: 'HĐ fixture', contractDate: '2026-11-30', responsiblePmUserId: pmId } } });

    // Edit + Chốt in one save: one version step, header changes and ACTIVATE recorded together.
    const draft = (await create().expect(201)).body.id;
    await attachContractFile(ds, draft);
    const saved = await scSaveBody(app, sales, draft, { intent: 'ACTIVATE', name: 'Final name', responsiblePmUserId: pmId });
    await put(sales, draft, saved).expect(204);
    expect(await detail(draft)).toMatchObject({ status: 'ACTIVE', version: 2, name: 'Final name' });
    expect((await history(draft)).map(h => h.action)).toEqual(['CREATE', 'UPDATE_HEADER', 'ASSIGN_PM', 'ACTIVATE']);
    expect((await put(sales, draft, { ...saved, version: 2 }).expect(409)).body.code).toBe('INVALID_STATUS');
  });

  it('Edit save is atomic: a failing History insert rolls back header, lines, PM and file; no History for an unchanged save', async () => {
    const id = (await create({ lines: [line('A'), line('B')] }).expect(201)).body.id;
    const before = await detail(id);
    const changed = await scSaveBody(app, sales, id, { name: 'Changed', externalNumber: 'HD-ROLLBACK', responsiblePmUserId: pmId,
      lines: [{ ...(await scSaveBody(app, sales, id)).lines[0], quantity: 9 }, line('C')], ...await stagedFile() });
    await ds.query(`CREATE FUNCTION oa65a_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.document_type = 'SALES_CONTRACT' AND NEW.action = 'ADD_LINE' THEN RAISE EXCEPTION 'oa65a forced failure'; END IF; RETURN NEW; END $$`);
    await ds.query('CREATE TRIGGER oa65a_fail BEFORE INSERT ON approval_histories FOR EACH ROW EXECUTE FUNCTION oa65a_fail()');
    try {
      await put(sales, id, changed).expect(500);
    } finally {
      await ds.query('DROP TRIGGER oa65a_fail ON approval_histories; DROP FUNCTION oa65a_fail()');
    }
    expect(await detail(id)).toEqual(before);
    expect((await history(id)).map(h => h.action)).toEqual(['CREATE']);
    // The staged file was not consumed by the rolled-back save: the retry claims it.
    await put(sales, id, changed).expect(204);
    expect(await detail(id)).toMatchObject({ name: 'Changed', externalNumber: 'HD-ROLLBACK', version: before.version + 1, contractFile: { name: 'contract.pdf' } });
    const actions = (await history(id)).map(h => h.action);
    expect(actions).toEqual(['CREATE', 'UPDATE_HEADER', 'ASSIGN_PM', 'CONTRACT_FILE', 'DELETE_LINE', 'UPDATE_LINE', 'ADD_LINE']);
    await put(sales, id, await scSaveBody(app, sales, id)).expect(204);
    expect(await history(id)).toHaveLength(actions.length);
    const header = (await history(id))[1].metadata;
    expect(header).toEqual({ before: { name: 'HĐ fixture', externalNumber: null }, after: { name: 'Changed', externalNumber: 'HD-ROLLBACK' } });
  });

  it('concurrent saves with one version: one 204, one STALE_VERSION', async () => {
    const id = (await create().expect(201)).body.id;
    const saved = await scSaveBody(app, sales, id);
    const held = await holdLock(ds, 'SELECT 1 FROM sales_contracts WHERE id = $1 FOR UPDATE', [id]);
    let results: request.Response[];
    try {
      const both = [put(sales, id, { ...saved, name: 'One' }).then(r => r), put(sales, id, { ...saved, name: 'Two' }).then(r => r)];
      await waitForBlockedBackend(ds, held.pid, 'sales_contracts');
      await held.release();
      results = await Promise.all(both);
    } catch (error) { await held.release().catch(() => undefined); throw error; }
    expect(results.map(r => r.status).sort()).toEqual([204, 409]);
    expect((await detail(id)).version).toBe(saved.version + 1);
  });

  it('PM on the form: needs ASSIGN_PM and an eligible candidate; omitted keeps it; replacing needs a reason; no bypass', async () => {
    await includeAssignmentCandidate(ds, 'PM', pmId);
    const [{ id: otherPm }] = await ds.query("SELECT id FROM users WHERE username = 'pm-head'");
    const role = (await post(admin, '/admin/roles', { code: `R65_${++seq}`, name: `No assign ${seq}`, permissions: [VIEW, CREATE],
      scopes: { [VIEW]: ['CREATOR', 'RESPONSIBLE'], [CREATE]: ['CREATOR', 'RESPONSIBLE'] }, userIds: [] }).expect(201)).body.id;
    const { body: u } = await post(admin, '/admin/users', { profile: { employeeCode: `E65-${seq}`, fullName: `No assign ${seq}` },
      account: { username: `u65-${seq}`, initialPassword: PW }, roleIds: [role], memberships: [] }).expect(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [u.id]);
    await includeAssignmentCandidate(ds, 'SALES', u.id);
    const noAssign = await login(app, `u65-${seq}`, PW);

    // Create: PM needs ASSIGN_PM on the projected contract and an eligible candidate.
    expect((await create({ responsibleSalesUserId: u.id, responsiblePmUserId: pmId }, noAssign).expect(403)).body.detail).toBe(`Missing permission: ${ASSIGN}`);
    expect((await create({ responsiblePmUserId: otherPm }).expect(422)).body.code).toBe('PR_PM_NOT_ELIGIBLE');
    const id = (await create({ responsibleSalesUserId: u.id }, noAssign).expect(201)).body.id;

    // Edit without ASSIGN_PM: other fields save, the PM stays; changing it is refused (no bypass through the save).
    await ds.query('UPDATE sales_contracts SET responsible_pm_user_id = $2 WHERE id = $1', [id, pmId]); // fixture: PM set by someone allowed
    const read = (changes: Record<string, unknown> = {}) => scSaveBody(app, admin, id, changes);
    await put(noAssign, id, await read({ name: 'Renamed' })).expect(204);
    expect(await detail(id)).toMatchObject({ name: 'Renamed', responsiblePmUserId: pmId });
    await put(noAssign, id, await read({ name: 'Same PM', responsiblePmUserId: pmId })).expect(204);
    await put(noAssign, id, await read({ responsiblePmUserId: null })).expect(403);
    expect((await detail(id)).responsiblePmUserId).toBe(pmId);

    // With ASSIGN_PM (Sales: CREATOR/RESPONSIBLE): replacing a saved PM needs a reason, recorded on ASSIGN_PM.
    const own = (await create().expect(201)).body.id;
    await put(sales, own, await scSaveBody(app, sales, own, { responsiblePmUserId: pmId })).expect(204);
    await includeAssignmentCandidate(ds, 'PM', otherPm);
    await ds.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'PM' ON CONFLICT DO NOTHING`, [otherPm]);
    expect((await put(sales, own, await scSaveBody(app, sales, own, { responsiblePmUserId: otherPm })).expect(422)).body).toMatchObject({ code: 'REASON_REQUIRED', fieldIssue: { field: 'pmReason' } });
    await put(sales, own, await scSaveBody(app, sales, own, { responsiblePmUserId: otherPm, pmReason: ' Workload ' })).expect(204);
    const assignments = (await history(own)).filter(h => h.action === 'ASSIGN_PM');
    expect(assignments.map(h => [h.reason, h.metadata])).toEqual([
      [null, { before: { responsiblePmUserId: null, responsiblePmName: null }, after: { responsiblePmUserId: pmId, responsiblePmName: 'Quản lý dự án (PM)' } }],
      ['Workload', { before: { responsiblePmUserId: pmId, responsiblePmName: 'Quản lý dự án (PM)' }, after: { responsiblePmUserId: otherPm, responsiblePmName: 'Trưởng bộ phận PM' } }],
    ]);
    // ACTIVE keeps its own reassignment (PUT responsible-pm with reason/version); removing the PM is refused.
    await attachContractFile(ds, own);
    await put(sales, own, await scSaveBody(app, sales, own, { intent: 'ACTIVATE' })).expect(204);
    const { version } = await detail(own);
    expect((await http().put(`/sales-contracts/${own}/responsible-pm`).set(as(sales)).send({ version, userId: null, reason: 'x' }).expect(422)).body.code)
      .toBe('RESPONSIBLE_PM_REQUIRED');
    await http().put(`/sales-contracts/${own}/responsible-pm`).set(as(sales)).send({ version, userId: pmId, reason: 'Back' }).expect(204);
  });

  it('draft PM candidates: the Create form lists PM candidates projected with the chosen Sales', async () => {
    await includeAssignmentCandidate(ds, 'PM', pmId);
    const items = (await get(sales, `/sales-contracts/assignment-candidates?slot=PM&responsibleSalesUserId=${salesId}`).expect(200)).body.items;
    expect(items.map((x: { id: number }) => x.id)).toContain(pmId);
    expect((await get(sales, '/sales-contracts/assignment-candidates').expect(200)).body.items.map((x: { id: number }) => x.id)).toContain(salesId);
  });

  it('P3/P6: detail tells whether the viewer can cancel (and why not) and can create a PR, without revealing the PR', async () => {
    await includeAssignmentCandidate(ds, 'PM', pmId);
    const pm = await login(app, 'pm', 'role-users-test');
    const id = (await create({ intent: 'ACTIVATE', responsiblePmUserId: pmId, ...await stagedFile() }).expect(201)).body.id;
    const flags = async (t: string) => {
      const d = (await get(t, `/sales-contracts/${id}`).expect(200)).body;
      return { canCancel: d.canCancel, cancelBlockedReason: d.cancelBlockedReason, canCreatePr: d.canCreatePr };
    };
    expect(await flags(sales)).toEqual({ canCancel: true, cancelBlockedReason: null, canCreatePr: true });
    expect(await flags(pm)).toEqual({ canCancel: false, cancelBlockedReason: 'NOT_ALLOWED', canCreatePr: true });
    expect(await flags(admin)).toEqual({ canCancel: true, cancelBlockedReason: null, canCreatePr: false }); // not its Sales/PM

    const [{ id: productId }] = await ds.query("INSERT INTO products (part_number, name, unit_of_measure_id, brand_id) VALUES ('P65', 'P65', $1, 1) RETURNING id", [pcs]);
    const lineId = (await detail(id)).lines[0].id;
    await post(sales, '/purchase-requisitions', pricedPr({ salesContractId: id, lines: [{ salesContractLineId: lineId, productId, quantity: 1 }] })).expect(201);
    expect(await flags(sales)).toMatchObject({ canCancel: false, cancelBlockedReason: 'SALES_CONTRACT_IN_USE' });
    expect((await get(sales, `/sales-contracts/${id}`)).body).not.toHaveProperty('purchaseRequisitions');
    // The flag is advisory: the cancel endpoint re-checks.
    expect((await post(sales, `/sales-contracts/${id}/cancel`, { version: (await detail(id)).version, reason: 'x' }).expect(409)).body.code).toBe('SALES_CONTRACT_IN_USE');

    // P6: the PR tab pages on the server with the columns of the PR list.
    const page = (await get(sales, `/purchase-requisitions?salesContractId=${id}&page=1&size=25`).expect(200)).body;
    expect(page.total).toBe(1);
    expect(Object.keys(page.items[0])).toEqual(expect.arrayContaining(['documentNumber', 'name', 'category', 'requesterName', 'requisitionDate',
      'requiredDate', 'total', 'currencyCode', 'approvalStatus', 'assignedApproverName']));

    const draft = (await create().expect(201)).body.id;
    const d = (await get(admin, `/sales-contracts/${draft}`).expect(200)).body;
    expect([d.canCancel, d.cancelBlockedReason]).toEqual([false, 'NOT_ALLOWED']); // H-01: admin is not the draft's creator/Sales
  });

  it('list: projects the new fields, searches code/number/name/customer, filters the contract date range and sorts by it', async () => {
    const tag = `L65-${++seq}`;
    const ids = [
      (await create({ name: `${tag} alpha`, externalNumber: `${tag}-X1`, contractDate: '2026-01-10', expectedDeliveryDate: '2026-03-01' }).expect(201)).body.id,
      (await create({ name: `${tag} beta`, contractDate: '2026-02-20' }).expect(201)).body.id,
      (await create({ name: `${tag} gamma`, contractDate: '2026-03-30' }).expect(201)).body.id,
    ];
    const list = async (query: string) => (await get(sales, `/sales-contracts?page=1&pageSize=100&${query}`).expect(200)).body;
    const found = (r: { items: { id: number }[] }) => r.items.map(x => x.id).filter(x => ids.includes(x));
    expect((await list(`q=${tag}`)).items.find((x: { id: number }) => x.id === ids[0])).toMatchObject({
      name: `${tag} alpha`, externalNumber: `${tag}-X1`, contractDate: '2026-01-10', expectedDeliveryDate: '2026-03-01', customerName: 'Document customer' });
    expect(found(await list(`q=${tag.toLowerCase()}-x1`))).toEqual([ids[0]]);
    expect(found(await list(`q=${encodeURIComponent(`${tag} BETA`)}`))).toEqual([ids[1]]);
    expect(found(await list(`q=${tag}&contractDateFrom=2026-02-01&contractDateTo=2026-03-30`)).sort()).toEqual([ids[1], ids[2]].sort());
    expect(found(await list(`q=${tag}&sort=contractDate&order=asc`))).toEqual(ids);
    expect(found(await list(`q=${tag}&sort=contractDate`))).toEqual([...ids].reverse());
    await get(sales, '/sales-contracts?contractDateFrom=2026-13-01').expect(400);
    expect((await list('q=Document%20customer')).total).toBeGreaterThanOrEqual(3);
  });
});
