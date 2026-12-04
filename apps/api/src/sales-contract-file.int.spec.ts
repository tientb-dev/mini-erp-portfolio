import { scBody, activateContract } from './test-utils';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DossierStorage } from './modules/document-dossier/dossier-storage';
import { bootTestApp, includeAssignmentCandidate, login, PCS_UOM_ID as pcs } from './test-utils';

const PW = 'initial passphrase 1';
const VIEW = 'SALES_CONTRACT.VIEW';
const CREATE = 'SALES_CONTRACT.CREATE';
const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

/** OA6.2 (D02): one current contract file per HĐ on Common dossier storage; required at activation. */
describe('Sales contract file OA6.2 (PostgreSQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let storage: string;
  let admin: string;
  let titleId: number;
  let customerId: number;
  let seq = 0;
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(url).set(as(t));
  const post = (t: string, url: string, body: object = {}) => http().post(url).set(as(t)).send(body);
  /** OA6.5a Edit-page save: a draft without lines carrying `body` (version, file intent, ...). */
  const patch = (t: string, url: string, body: object) =>
    http().put(url).set(as(t)).send({ ...scBody({ customerId, responsibleSalesUserId: writer.id, ...body }), requestKey: undefined });
  const line = { itemCode: 'X', itemName: 'Item', unitOfMeasureId: pcs, quantity: 1 };

  const unit = async () => (await post(admin, '/admin/org-units', { code: `F62-${++seq}`, name: `Unit ${seq}` }).expect(201)).body.id as number;
  const role = async (permissions: string[], scopes: Record<string, string[]>) =>
    (await post(admin, '/admin/roles', { code: `R62_${++seq}`, name: `Role ${seq}`, permissions, scopes, userIds: [] }).expect(201)).body.id as number;
  const employee = async (roleIds: number[], units: number[] = []) => {
    const i = ++seq;
    const res = await post(admin, '/admin/users', {
      profile: { employeeCode: `E62-${i}`, fullName: `Employee ${i}` }, account: { username: `u62-${i}`, initialPassword: PW }, roleIds,
      memberships: units.map((orgUnitId, k) => ({ orgUnitId, jobTitleId: titleId, isPrimary: k === 0 })) });
    expect(res.status).toBe(201);
    await ds.query('UPDATE users SET must_change_password = false WHERE id = $1', [res.body.id]);
    await includeAssignmentCandidate(ds, 'SALES', res.body.id);
    return { id: res.body.id as number, token: await login(app, `u62-${i}`, PW) };
  };
  const stage = (t: string, session: string, bytes = pdf, filename = 'Hợp đồng.pdf', type = 'application/pdf') =>
    http().post(`/sales-contracts/file-staging/${session}`).set(as(t)).attach('file', bytes, { filename, contentType: type });
  const detail = async (id: number) => (await get(admin, `/sales-contracts/${id}`).expect(200)).body;
  const fileHistory = async (id: number) => (await ds.query(`SELECT metadata FROM approval_histories
    WHERE document_type = 'SALES_CONTRACT' AND document_id = $1 AND action = 'CONTRACT_FILE' ORDER BY id`, [id])).map((r: { metadata: unknown }) => r.metadata);
  const keyOf = async (fileId: number) => (await ds.query('SELECT storage_key FROM document_dossier_files WHERE id = $1', [fileId]))[0]?.storage_key as string | undefined;

  let unitId: number;
  let writer: { id: number; token: string };
  beforeAll(async () => {
    storage = await mkdtemp(join(tmpdir(), 'mini-erp-sc-file-test-'));
    process.env.TEST_DOSSIER_STORAGE_DIR = storage;
    ({ app, ds } = await bootTestApp());
    admin = await login(app, process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!);
    titleId = (await post(admin, '/admin/job-titles', { code: 'T62', name: 'Title 62' }).expect(201)).body.id;
    customerId = (await post(admin, '/customers', { code: 'C62', name: 'File customer' }).expect(201)).body.id;
    unitId = await unit();
    writer = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['CREATOR'] })], [unitId]);
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    delete process.env.TEST_DOSSIER_STORAGE_DIR;
    if (storage) await rm(storage, { recursive: true, force: true });
  });

  it('draft without file saves; activation needs the file (API too); a draft created with a staged file activates', async () => {
    const bare = (await post(writer.token, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: writer.id, lines: [line] })).expect(201)).body.id;
    expect((await detail(bare)).contractFile).toBeNull();
    expect((await activateContract(app, ds, writer.token, bare, { status: 422 })).body.code).toBe('CONTRACT_FILE_REQUIRED');
    expect(await detail(bare)).toMatchObject({ status: 'DRAFT', version: 1 });

    const session = randomUUID();
    const staged = (await stage(writer.token, session).expect(201)).body;
    expect(staged).toMatchObject({ name: 'Hợp đồng.pdf', mediaType: 'application/pdf', size: pdf.length });
    const sc = (await post(writer.token, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: writer.id, lines: [line],
      fileId: staged.id, fileSession: session })).expect(201)).body.id;
    expect((await detail(sc)).contractFile).toEqual({ id: staged.id, name: 'Hợp đồng.pdf', mediaType: 'application/pdf', size: pdf.length });
    const [created] = (await ds.query(`SELECT metadata FROM approval_histories WHERE document_type = 'SALES_CONTRACT' AND document_id = $1
      AND action = 'CREATE'`, [sc]));
    expect(created.metadata.after.header.contractFile).toMatchObject({ id: staged.id });
    await activateContract(app, ds, writer.token, sc);
    const res = await get(writer.token, `/sales-contracts/${sc}/files/${staged.id}`).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.from(res.body as Buffer).equals(pdf)).toBe(true);
  });

  it('DRAFT: add, replace, remove with version and History; failures keep the current file; old files stay downloadable', async () => {
    const sc = (await post(writer.token, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: writer.id, lines: [line] })).expect(201)).body.id;
    const v = async () => (await detail(sc)).version as number;
    const save = (body: object, token = writer.token) => patch(token, `/sales-contracts/${sc}`, { customerId, ...body });
    const s1 = randomUUID();
    const a = (await stage(writer.token, s1).expect(201)).body;
    const b = (await stage(writer.token, s1, pdf, 'v2.pdf').expect(201)).body;

    // Claim rules (Common staging): wrong session or another uploader → 404, rolled back, version unchanged.
    expect((await save({ version: await v(), fileId: a.id }).expect(400)).body.code).toBe('CONTRACT_FILE_SESSION_REQUIRED');
    await save({ version: await v(), fileId: a.id, fileSession: randomUUID() }).expect(404);
    const other = await employee([await role([VIEW, CREATE], { [VIEW]: ['ORG_UNIT'], [CREATE]: ['ORG_UNIT'] })], [unitId]);
    const foreign = (await stage(other.token, s1).expect(201)).body;
    await save({ version: await v(), fileId: foreign.id, fileSession: s1 }).expect(404);
    expect(await detail(sc)).toMatchObject({ version: 1, contractFile: null });

    await save({ version: 1, fileId: a.id, fileSession: s1 }).expect(204);
    await save({ version: 1, fileId: b.id, fileSession: s1 }).expect(409); // stale version
    expect((await detail(sc)).contractFile.id).toBe(a.id);
    await save({ version: await v(), fileId: a.id }).expect(204); // same file: no change, no History
    await save({ version: await v(), fileId: b.id, fileSession: s1 }).expect(204);
    await save({ version: await v(), customerId }).expect(204); // fileId omitted: file kept
    expect((await detail(sc)).contractFile.id).toBe(b.id);
    await save({ version: await v(), fileId: a.id, fileSession: s1 }).expect(404); // a staged file is claimed once
    await save({ version: await v(), fileId: null }).expect(204);
    expect((await detail(sc)).contractFile).toBeNull();

    const fileA = { id: a.id, name: a.name, mediaType: 'application/pdf', size: pdf.length };
    const fileB = { id: b.id, name: 'v2.pdf', mediaType: 'application/pdf', size: pdf.length };
    expect(await fileHistory(sc)).toEqual([
      { fileAction: 'UPLOAD', before: { contractFile: null }, after: { contractFile: fileA } },
      { fileAction: 'REPLACE', before: { contractFile: fileA }, after: { contractFile: fileB } },
      { fileAction: 'REMOVE', before: { contractFile: fileB }, after: { contractFile: null } },
    ]);
    for (const f of [a, b]) await get(writer.token, `/sales-contracts/${sc}/files/${f.id}`).expect(200); // referenced by History
    await get(writer.token, `/sales-contracts/${sc}/files/${foreign.id}`).expect(404); // staged, never attached

    // H-01: a colleague with scope but not owner cannot change the file.
    const s2 = randomUUID();
    const c = (await stage(other.token, s2).expect(201)).body;
    expect((await save({ version: await v(), fileId: c.id, fileSession: s2 }, other.token).expect(403)).body.code).toBe('SALES_CONTRACT_NOT_OWNER');
  });

  it('ACTIVE/CANCELED keep the file read-only; download follows VIEW + scope (404 outside, 403 without VIEW); staging needs CREATE and validates', async () => {
    const session = randomUUID();
    const f = (await stage(writer.token, session).expect(201)).body;
    const sc = (await post(writer.token, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: writer.id, lines: [line], fileId: f.id, fileSession: session })).expect(201)).body.id;
    await activateContract(app, ds, writer.token, sc);
    const g = (await stage(writer.token, session).expect(201)).body;
    for (const fileId of [g.id, null]) {
      expect((await patch(writer.token, `/sales-contracts/${sc}`, { customerId, version: (await detail(sc)).version, fileId, fileSession: session })
        .expect(409)).body.code).toBe('INVALID_STATUS');
    }
    const reader = await employee([await role([VIEW], { [VIEW]: ['ORG_UNIT'] })], [unitId]);
    const outsider = await employee([await role([VIEW], { [VIEW]: ['ORG_UNIT'] })], [await unit()]);
    const noView = await employee([await role(['PO.VIEW'], { 'PO.VIEW': ['ALL'] })], [unitId]);
    const url = `/sales-contracts/${sc}/files/${f.id}`;
    await get(reader.token, url).expect(200);
    await get(outsider.token, url).expect(404);
    await get(noView.token, url).expect(403);
    await get(reader.token, `/sales-contracts/${sc}/files/999999`).expect(404);
    const otherSc = (await post(writer.token, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: writer.id, lines: [line] })).expect(201)).body.id;
    await get(writer.token, `/sales-contracts/${otherSc}/files/${f.id}`).expect(404); // file of another contract

    await post(writer.token, `/sales-contracts/${sc}/cancel`, { version: (await detail(sc)).version, reason: 'Withdrawn' }).expect(204);
    await get(reader.token, url).expect(200);
    expect((await detail(sc)).contractFile.id).toBe(f.id);

    await stage(reader.token, randomUUID()).expect(403); // VIEW without CREATE
    await stage(writer.token, randomUUID(), Buffer.from('plain text'), 'note.pdf').expect(400);
    await stage(writer.token, randomUUID(), Buffer.alloc(20 * 1024 * 1024 + 1)).expect(413);
    await http().post('/sales-contracts/file-staging/not-a-uuid').set(as(writer.token)).attach('file', pdf, 'a.pdf').expect(400);
  });

  it('cleanup removes expired unclaimed uploads only; current and replaced contract files survive (row and storage)', async () => {
    const session = randomUUID();
    const current = (await stage(writer.token, session).expect(201)).body;
    const replaced = (await stage(writer.token, session).expect(201)).body;
    const abandoned = (await stage(writer.token, session).expect(201)).body;
    const sc = (await post(writer.token, '/sales-contracts', scBody({ customerId, responsibleSalesUserId: writer.id, lines: [line],
      fileId: replaced.id, fileSession: session })).expect(201)).body.id;
    await patch(writer.token, `/sales-contracts/${sc}`, { customerId, version: 1, fileId: current.id, fileSession: session }).expect(204);
    const keys = { current: await keyOf(current.id), replaced: await keyOf(replaced.id), abandoned: await keyOf(abandoned.id) };
    await ds.query("UPDATE document_dossier_files SET expires_at = now() - interval '1 hour' WHERE id = $1", [abandoned.id]);
    await app.get(DossierStorage).cleanup();
    expect(await keyOf(abandoned.id)).toBeUndefined();
    await expect(access(join(storage, keys.abandoned!))).rejects.toThrow();
    for (const key of [keys.current, keys.replaced]) await access(join(storage, key!));
    expect(await keyOf(current.id)).toBe(keys.current);
    expect(await keyOf(replaced.id)).toBe(keys.replaced);
    await get(writer.token, `/sales-contracts/${sc}/files/${replaced.id}`).expect(200);
  });
});
