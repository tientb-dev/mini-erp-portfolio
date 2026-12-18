#!/usr/bin/env node
// Video 02 business run on Test (procurement-inventory/scenes/test-dataset.md). Each step signs in as the account that owns
// it and calls the same API the UI calls (permissions, data scope and workflow candidates are enforced server-side); UI
// stills (EN, 3840×2160) of the document are taken before and after every status change, with that account's session.
// Passwords: admin from the repo .env; role users from ROLE_USERS_PASSWORD (Test fixture value, see apps/api/src/test-db.ts); never printed. State (document ids) is kept in footage/dataset/run-state.json.
// Usage: node run-v02.mjs <stage>   stages: sc · activate · pr · po · grr · gr · shots · gir · gi · after
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { API, APP, repoEnv } from './lib/session.mjs';

const out = resolve(import.meta.dirname, '../procurement-inventory/source/footage/dataset');
mkdirSync(out, { recursive: true });
const stateFile = join(out, 'run-state.json');
const S = (() => { try { return JSON.parse(readFileSync(stateFile, 'utf8')); } catch { return { log: [] }; } })();
const save = () => writeFileSync(stateFile, JSON.stringify(S, null, 2));
const note = (what) => { S.log.push({ at: new Date().toISOString(), what }); save(); console.log(what); };

const password = (u) => (u === 'admin' ? repoEnv.SEED_ADMIN_PASSWORD : u === 'approver' ? process.env.APPROVER_PASSWORD ?? repoEnv.SEED_APPROVER_PASSWORD : process.env.ROLE_USERS_PASSWORD);
const tokens = {};
async function token(u) {
  if (tokens[u]) return tokens[u];
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: password(u) }) });
  if (!r.ok) throw new Error(`login ${u}: ${r.status}`);
  return (tokens[u] = (await r.json()).accessToken);
}
const as = (u) => async (method, path, body) => {
  const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${await token(u)}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${u} ${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const items = (r) => (Array.isArray(r) ? r : r.items);
const userId = async (u) => (await as('admin')('GET', `/admin/users?q=${u}`)).items.find((x) => x.username === u).id;
const pick = async (list, key, v) => items(await as('admin')('GET', list)).find((x) => x[key] === v).id;
// Workflow context the UI sends with every action: version, round and the step of the current status.
const STEP = { WAITING_FOR_APPROVE: 'APPROVAL', WAITING_FOR_RECEIPT: 'RECEIPT', WAITING_FOR_CONFIRMATION: 'CONFIRMATION', WAITING_FOR_REVIEW: 'REVIEW' };
const ctx = async (u, path) => { const d = await as(u)('GET', path);
  return { version: d.version, round: d.approvalRound ?? d.round, step: STEP[d.approvalStatus ?? d.status] ?? 'CREATE' }; };

let browser;
async function shot(u, path, name, prepare) {
  browser ??= await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await page.addInitScript((t) => { sessionStorage.setItem('mini-erp-token', t); localStorage.setItem('mini-erp.language', 'en'); localStorage.setItem('mini-erp.nav.mini', '0'); }, await token(u));
  await page.goto(APP + path); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800);
  if (prepare) { await prepare(page); await page.waitForLoadState('networkidle'); await page.waitForTimeout(600); }
  await page.mouse.move(1919, 1079);
  await page.screenshot({ path: join(out, `${name}.png`) });
  writeFileSync(join(out, `${name}.aria.txt`), await page.locator('body').ariaSnapshot());
  await page.close(); console.log('  still', name, `(${u})`);
}
const tab = (name) => async (p) => p.getByRole('tab', { name }).first().click();

async function scDoc() {
  const customerId = await pick('/customers', 'code', 'CUS-MLC'), pcs = await pick('/units-of-measure', 'code', 'PCS'), box = await pick('/units-of-measure', 'code', 'BOX');
  return { name: 'Data center network – Minh Long', customerId, responsibleSalesUserId: (await as('sales')('GET', '/auth/me')).id,
    responsiblePmUserId: await userId('pm'), contractDate: '2026-12-15', externalNumber: 'HD-MLC-2026-042',
    lines: [['SRV-R760', 'Dell PowerEdge R760 Server', pcs, 4], ['SW-C9300', 'Cisco Catalyst 9300 48-port Switch', pcs, 6], ['CBL-CAT6A', 'Cat6A Network Cable, 305 m box', box, 20]]
      .map(([itemCode, itemName, unitOfMeasureId, quantity]) => ({ itemCode, itemName, unitOfMeasureId, quantity })) };
}

const STAGES = {
  async sc() {
    if (S.sc) throw new Error(`SC ${S.sc} already created`);
    const sc = await as('sales')('POST', '/sales-contracts', { ...await scDoc(), requestKey: randomUUID(), intent: 'DRAFT' });
    S.sc = sc.id; note(`SC ${sc.id} saved (draft) by sales`);
    await shot('sales', `/sales-contracts/${S.sc}`, '01-sc-draft');
    await shot('sales', `/sales-contracts/${S.sc}`, '01-sc-draft-items', tab(/Items/));
  },
  async activate() {
    const sales = as('sales');
    // Fictitious signed-contract PDF (sample document for the demo; no real party).
    browser ??= await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
    const pg = await browser.newPage();
    await pg.setContent(`<body style="font-family:Segoe UI;padding:60px"><h1>SALES CONTRACT No. HD-MLC-2026-042</h1><p>Sample document for the Mini ERP demo (fictitious).</p>
      <p>Buyer: Minh Long Construction JSC</p><ol><li>Dell PowerEdge R760 Server × 4</li><li>Cisco Catalyst 9300 48-port Switch × 6</li><li>Cat6A Network Cable, 305 m box × 20</li></ol><p>Signed: 15/12/2026</p></body>`);
    const pdf = await pg.pdf({ format: 'A4' }); await pg.close();
    const session = randomUUID(), form = new FormData();
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'HD-MLC-2026-042-signed.pdf');
    const up = await fetch(`${API}/sales-contracts/file-staging/${session}`, { method: 'POST', headers: { authorization: `Bearer ${await token('sales')}` }, body: form });
    if (!up.ok) throw new Error(`upload ${up.status} ${await up.text()}`);
    const file = await up.json();
    const doc = await scDoc(), { version, lines } = await sales('GET', `/sales-contracts/${S.sc}`);
    await sales('PUT', `/sales-contracts/${S.sc}`, { ...doc, version, intent: 'ACTIVATE', fileId: file.id, fileSession: session, lines: doc.lines.map((l, i) => ({ ...l, id: lines[i].id })) });
    note(`SC ${S.sc} activated by sales (file HD-MLC-2026-042-signed.pdf)`);
    await shot('sales', `/sales-contracts/${S.sc}`, '02-sc-active');
    await shot('sales', `/sales-contracts/${S.sc}`, '02-sc-active-items', tab(/Items/));
  },
  async pr() {
    const sales = as('sales'), path = () => `/purchase-requisitions/${S.pr}`;
    if (!S.pr) {
      const sc = await sales('GET', `/sales-contracts/${S.sc}`);
      const [supplierId, taxRateId] = [await pick('/suppliers', 'code', 'SUP-VTD'), await pick('/tax-rates', 'code', 'VAT10')];
      const PN = { 0: ['DELL-R760', '320000000'], 1: ['CISCO-C9300-48P', '150000000'], 2: ['AMP-CAT6A-305', '4500000'] };
      const lines = await Promise.all(sc.lines.map(async (l, i) => ({ salesContractLineId: l.id, productId: await pick('/products', 'partNumber', PN[i][0]),
        quantity: Number(l.quantity), supplierId, taxRateId, unitPrice: PN[i][1] })));
      const pr = await sales('POST', '/purchase-requisitions', { salesContractId: S.sc, category: 'SALES_GOODS', name: 'Data center network – Minh Long', lines });
      S.pr = pr.id; note(`PR ${pr.id} saved (draft) by sales`);
      await shot('sales', path(), '03-pr-draft');
    }
    const c = await ctx('sales', path());
    const pool = await sales('GET', `${path()}/candidates?version=${c.version}`);
    const [approverId, receiverId] = [await userId('sales-head'), await userId('purchaser')];
    if (!pool.approvers.some((x) => x.id === approverId) || !pool.receivers.some((x) => x.id === receiverId)) throw new Error('sales-head / purchaser not offered as PR candidates');
    await sales('POST', `${path()}/submit`, { ...c, approverId, receiverId }); note(`PR ${S.pr} submitted by sales → sales-head / purchaser`);
    await shot('sales', path(), '04-pr-submitted');
    await shot('sales-head', path(), '05-pr-to-approve');
    await as('sales-head')('POST', `${path()}/approve`, await ctx('sales-head', path())); note(`PR ${S.pr} approved by sales-head`);
    await shot('purchaser', path(), '06-pr-to-receive');
    await as('purchaser')('POST', `${path()}/receive`, await ctx('purchaser', path())); note(`PR ${S.pr} received by purchaser (Done)`);
    await shot('purchaser', path(), '07-pr-done');
    await shot('purchaser', path(), '07-pr-done-history', tab(/History/));
  },
  async po() {
    const buyer = as('purchaser');
    const pr = await buyer('GET', `/purchase-requisitions/${S.pr}`);
    const line = (pn) => pr.lines[{ 'DELL-R760': 0, 'CISCO-C9300-48P': 1, 'AMP-CAT6A-305': 2 }[pn]].id; // PR lines keep the contract order
    const header = { supplierId: await pick('/suppliers', 'code', 'SUP-VTD'), expectedDeliveryDate: '2026-12-28',
      paymentTermId: await pick('/payment-terms', 'code', 'NET30'), deliveryLocationId: await pick('/delivery-locations', 'code', 'HCM-WH') };
    const approverId = await userId('approver');
    S.po ??= {};
    if (!S.po.po01) await shot('purchaser', '/purchase-orders', '08-po-list-before');
    for (const [key, lines, i] of [['po01', [['DELL-R760', 2], ['CISCO-C9300-48P', 6]], 9], ['po02', [['DELL-R760', 2], ['AMP-CAT6A-305', 20]], 12]]) {
      if (S.po[key]) continue;
      const po = await buyer('POST', '/purchase-orders', { ...header, lines: lines.map(([pn, quantity]) => ({ sourceLineId: line(pn), quantity })) });
      S.po[key] = po.id; note(`${key}: PO ${po.id} saved (draft) by purchaser — ${lines.map(([p, q]) => `${p} ×${q}`).join(', ')}`);
      const path = `/purchase-orders/${po.id}`;
      await shot('purchaser', path, `${i}-${key}-draft`);
      const c = await ctx('purchaser', path);
      const pool = await buyer('GET', `${path}/candidates?version=${c.version}`);
      if (!pool.approvers.some((x) => x.id === approverId)) throw new Error('approver not offered as PO candidate');
      await buyer('POST', `${path}/submit`, { ...c, approverId }); note(`${key} submitted by purchaser → approver`);
      await shot('approver', path, `${i + 1}-${key}-to-approve`);
      await as('approver')('POST', `${path}/approve`, await ctx('approver', path)); note(`${key} approved by approver`);
      await shot('purchaser', path, `${i + 2}-${key}-to-confirm`);
      await buyer('POST', `${path}/confirm`, await ctx('purchaser', path)); note(`${key} confirmed by purchaser (Done)`);
      await shot('purchaser', path, `${i + 2}-${key}-done`);
      await shot('purchaser', '/purchase-orders', `${i + 2}-${key}-po-list-after`);
    }
    // Quantity control: one more R760 than the PR line holds must be refused (nothing is saved).
    const r = await fetch(`${API}/purchase-orders`, { method: 'POST', headers: { authorization: `Bearer ${await token('purchaser')}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...header, lines: [{ sourceLineId: line('DELL-R760'), quantity: 1 }] }) });
    note(`quantity control: extra R760 PO → ${r.status} ${(await r.text()).slice(0, 300)}`);
  },
  async grr() {
    const buyer = as('purchaser'), hcm = await pick('/warehouses', 'code', 'HCM'), approverId = await userId('warehouse');
    S.grr ??= {};
    // GRR 01: all of PO 01. GRR 02: PO 02 with only 1 of the 2 R760 (the second stays open → PO 02 "Partially received").
    for (const [key, po, qty, i] of [['grr01', S.po.po01, [2, 6], 15], ['grr02', S.po.po02, [1, 20], 18]]) {
      if (S.grr[key]) continue;
      const { lines } = await buyer('GET', `/purchase-orders/${po}/lines-available-for-grr`);
      const grr = await buyer('POST', '/goods-receipt-requests', { purchaseOrderId: po, warehouseId: hcm,
        invoiceNumber: key === 'grr01' ? '0001208' : '0001231', invoiceSeries: '1C26TVT', invoiceDate: '2026-12-18',
        lines: lines.map((l, k) => ({ sourceLineId: l.id, quantity: qty[k] })) });
      S.grr[key] = grr.id; note(`${key}: GRR ${grr.id} saved (draft) by purchaser from PO ${po} — quantities ${qty.join(' / ')}`);
      const path = `/goods-receipt-requests/${grr.id}`;
      await shot('purchaser', path, `${i}-${key}-draft`);
      const c = await ctx('purchaser', path);
      const pool = await buyer('GET', `${path}/candidates?version=${c.version}`);
      if (!pool.approvers.some((x) => x.id === approverId)) throw new Error('warehouse not offered as GRR candidate');
      await buyer('POST', `${path}/submit`, { ...c, approverId }); note(`${key} submitted by purchaser → warehouse`);
      await shot('warehouse', path, `${i + 1}-${key}-to-approve`);
      await as('warehouse')('POST', `${path}/approve`, await ctx('warehouse', path)); note(`${key} approved by warehouse`);
      await shot('purchaser', path, `${i + 2}-${key}-approved`);
    }
  },
  async gr() {
    const staff = as('warehouse-staff'), [reviewerId, approverId] = [await userId('warehouse'), await userId('chief-accountant')];
    const SN = { grr01: ['R760-7XK2Q01', 'R760-7XK2Q02', 'FOC2650X0A1', 'FOC2650X0A2', 'FOC2650X0A3', 'FOC2650X0A4', 'FOC2650X0A5', 'FOC2650X0A6'], grr02: ['R760-7XK2Q03'] };
    S.gr ??= {};
    for (const [key, i] of [['grr01', 21], ['grr02', 26]]) {
      const gk = key.replace('grr', 'gr');
      if (!S.gr[gk]) { S.gr[gk] = (await staff('POST', '/goods-receipts', { goodsReceiptRequestId: S.grr[key] })).id; note(`${gk}: GR ${S.gr[gk]} created by warehouse-staff from GRR ${S.grr[key]}`); }
      const path = `/goods-receipts/${S.gr[gk]}`;
      const d = await staff('GET', path);
      if ((d.approvalStatus ?? d.status) === 'APPROVED') continue;
      if (!d.details.some((x) => x.serialNumber)) {
      // Serials by product: each SN-tracked unit is one detail row of its line (R760-… for Dell, FOC… for Cisco).
      const pool = { 'DELL-R760': SN[key].filter((s) => s.startsWith('R760')), 'CISCO-C9300-48P': SN[key].filter((s) => s.startsWith('FOC')) };
      const pn = (lineId) => Object.keys(pool).find((p) => JSON.stringify(d.lines.find((l) => l.id === lineId)).includes(`"${p}"`));
      const declared = d.details.filter((x) => pn(x.lineId)).map((x) => ({ id: x.id, serialNumber: pool[pn(x.lineId)].shift() }));
      if (Object.values(pool).some((left) => left.length)) throw new Error(`unassigned serials: ${JSON.stringify(pool)}`);
      await staff('PATCH', `${path}/details`, { version: d.version, details: declared });
      note(`${gk}: serials declared ${declared.map((x) => x.serialNumber).join(', ')}`);
      }
      await shot('warehouse-staff', path, `${i}-${gk}-draft`);
      await shot('warehouse-staff', path, `${i}-${gk}-draft-details`, tab(/Received items/));
      await staff('POST', `${path}/submit`, { ...await ctx('warehouse-staff', path), reviewerId, approverId }); note(`${gk} submitted → review warehouse, approve chief-accountant`);
      await shot('warehouse', path, `${i + 1}-${gk}-to-review`);
      await as('warehouse')('POST', `${path}/review`, { ...await ctx('warehouse', path), details: [] }); note(`${gk} reviewed by warehouse`);
      await shot('chief-accountant', path, `${i + 2}-${gk}-to-approve`);
      await as('chief-accountant')('POST', `${path}/approve`, await ctx('chief-accountant', path)); note(`${gk} approved by chief-accountant (stock in)`);
      await shot('warehouse-staff', path, `${i + 3}-${gk}-approved`);
      await shot('purchaser', `/purchase-orders/${key === 'grr01' ? S.po.po01 : S.po.po02}`, `${i + 4}-${gk}-po-after`);
    }
  },
  async gir() {
    const pm = as('pm'), approverId = await userId('warehouse'), path = () => `/goods-issue-requests/${S.gir}`;
    if (!S.gir) {
      // PR lines of the contract that are eligible (PR Done, quantity on Done POs); request the whole contract need.
      const src = await pm('GET', `/sales-contracts/${S.sc}/gir-pr-lines`);
      const QTY = { 'DELL-R760': 4, 'CISCO-C9300-48P': 6, 'AMP-CAT6A-305': 20 };
      const lines = src.map((l) => { const pn = Object.keys(QTY).find((p) => JSON.stringify(l).includes(`"${p}"`));
        return { purchaseRequisitionLineId: l.id, ...(l.productId ? { productId: l.productId } : {}), quantity: QTY[pn] }; });
      if (lines.length !== 3) throw new Error(`expected 3 eligible PR lines, got ${JSON.stringify(src).slice(0, 300)}`);
      S.gir = (await pm('POST', '/goods-issue-requests', { salesContractId: S.sc, lines })).id;
      note(`GIR ${S.gir} saved (draft) by pm — R760 ×4, C9300 ×6, Cat6A ×20`);
      await shot('pm', path(), '37-gir-draft');
    }
    const c = await ctx('pm', path());
    if (c.step === 'CREATE') {
      if (!JSON.stringify(await pm('GET', `${path()}/approvers`)).includes(`"id":${approverId}`)) throw new Error('warehouse not offered as GIR approver');
      await pm('POST', `${path()}/submit`, { ...c, approverId }); note(`GIR ${S.gir} submitted by pm → warehouse`);
    }
    await shot('warehouse', path(), '38-gir-to-approve');
    await as('warehouse')('POST', `${path()}/approve`, await ctx('warehouse', path())); note(`GIR ${S.gir} approved by warehouse`);
    await shot('pm', path(), '39-gir-approved');
  },
  async gi() {
    const staff = as('warehouse-staff'), approverId = await userId('warehouse'), hcm = await pick('/warehouses', 'code', 'HCM');
    const sources = await staff('GET', `/goods-issues/sources?requestId=${S.gir}`);
    const src = (pn) => sources.find((s) => JSON.stringify(s).includes(`"${pn}"`) && s.warehouseId === hcm);
    const serials = async (pn, wanted) => { const s = src(pn);
      const offered = await staff('GET', `/goods-issue-request-lines/${s.lineId}/available-serials?warehouseId=${hcm}`);
      const ids = wanted.map((w) => offered.find((o) => o.serialNumber === w)?.goodsReceiptDetailId);
      if (ids.includes(undefined)) throw new Error(`serials not offered: ${wanted}`);
      return { goodsIssueRequestLineId: s.lineId, quantity: wanted.length, goodsReceiptDetailIds: ids }; };
    S.gi ??= {};
    const plan = [
      ['gi01', 40, async () => [await serials('DELL-R760', ['R760-7XK2Q01', 'R760-7XK2Q02']), await (async () => { const s = src('AMP-CAT6A-305');
        const [lot] = await staff('GET', `/goods-issue-request-lines/${s.lineId}/available-lots?warehouseId=${hcm}`);
        return { goodsIssueRequestLineId: s.lineId, quantity: 10, lots: [{ inventoryLotId: lot.inventoryLotId ?? lot.id, quantity: 10 }] }; })()], true],
      ['gi02', 44, async () => [await serials('CISCO-C9300-48P', ['FOC2650X0A1', 'FOC2650X0A2', 'FOC2650X0A3'])], false],
    ];
    for (const [key, i, lines, approve] of plan) {
      if (S.gi[key]) continue;
      const gi = await staff('POST', '/goods-issues', { goodsIssueRequestId: S.gir, warehouseId: hcm, lines: await lines() });
      S.gi[key] = gi.id; note(`${key}: GI ${gi.id} saved (draft) by warehouse-staff`);
      const path = `/goods-issues/${gi.id}`;
      await shot('warehouse-staff', path, `${i}-${key}-draft`);
      const c = await ctx('warehouse-staff', path);
      if (!JSON.stringify(await staff('GET', `${path}/candidates?version=${c.version}`)).includes(`"id":${approverId}`)) throw new Error('warehouse not offered as GI approver');
      await staff('POST', `${path}/submit`, { ...c, approverId }); note(`${key} submitted by warehouse-staff → warehouse (stock reserved)`);
      await shot('warehouse', path, `${i + 1}-${key}-to-approve`);
      if (!approve) continue; // GI 02 stays Waiting for approval: its 3 serials stay reserved
      await as('warehouse')('POST', `${path}/approve`, await ctx('warehouse', path)); note(`${key} approved by warehouse (stock out)`);
      await shot('warehouse-staff', path, `${i + 2}-${key}-approved`);
    }
  },
  async after() {
    // Milestone stills after the issues: stock (on hand / reserved / available), GIR progress, serial trace with source and destination.
    const lookup = (sn) => async (p) => { await p.getByRole('combobox', { name: /Serial number/ }).fill(sn); await p.getByRole('option', { name: new RegExp(sn) }).first().click(); };
    await shot('warehouse', '/inventory', '46-inventory-after-issue');
    await shot('pm', `/goods-issue-requests/${S.gir}`, '47-gir-progress');
    await shot('warehouse', '/inventory-transactions', '48-inventory-transactions-after-issue');
    await shot('pm', '/serial-lookup', '49-serial-lookup-issued-pm', lookup('R760-7XK2Q01'));
    await shot('warehouse', '/serial-lookup', '50-serial-lookup-issued-warehouse', lookup('R760-7XK2Q01'));
    await shot('pm', '/serial-lookup', '51-serial-lookup-reserved-pm', lookup('FOC2650X0A1'));
    await shot('pm', '/serial-lookup', '52-serial-lookup-in-stock-pm', lookup('R760-7XK2Q03'));
  },
  async scene02() {
    // Scene 02 footage (sales account, EN names): SC general + items, with the CSS-pixel boxes of the fields the voice names.
    const dir = '../02-sales-contract';
    mkdirSync(join(out, dir), { recursive: true });
    const boxes = {};
    const measure = (key, loc) => async (p) => { const b = await loc(p).boundingBox(); if (!b) throw new Error(`no box ${key}`); boxes[key] = b; };
    const field = (label) => (p) => p.locator('.MuiFormControl-root, [class*=MuiFormControl]').filter({ has: p.locator('label', { hasText: new RegExp(`^${label}\\s*\\*?$`) }) }).first().or(p.getByText(label, { exact: true }).first().locator('xpath=..')).first();
    await shot('sales', `/sales-contracts/${S.sc}`, `${dir}/a-sc-general`, async (p) => {
      for (const [k, l] of [['customer', 'Customer'], ['number', 'Contract number'], ['date', 'Contract date'], ['file', 'Contract file'], ['sales', 'Responsible sales']]) await measure(k, field(l))(p);
      await measure('header', (q) => q.getByRole('heading', { name: /Sales contract SC-/ }))(p);
    });
    await shot('sales', `/sales-contracts/${S.sc}`, `${dir}/b-sc-items`, async (p) => { await tab(/Items/)(p); await p.waitForTimeout(500); await measure('table', (q) => q.getByRole('table').first())(p); });
    writeFileSync(join(out, dir, 'boxes.json'), JSON.stringify(boxes, null, 2));
  },
  async scene03() {
    // Scene 03 footage (read only): PR-2026-000001 Done as the requester (sales), EN names. Only the requester reads the SC, so only this
    // view shows the Sales contract line mapping. Table scrolled to its end for the mapping column; boxes in CSS px of the 1920×1080 viewport.
    const dir = '../03-purchase-requisition';
    mkdirSync(join(out, dir), { recursive: true });
    const boxes = {};
    const measure = (key, loc) => async (p) => { const b = await loc(p).boundingBox(); if (!b) throw new Error(`no box ${key}`); boxes[key] = b; };
    const cells = (p, text) => p.getByRole('table').first().getByRole('columnheader', { name: text, exact: true });
    await shot('sales', `/purchase-requisitions/${S.pr}`, `${dir}/a-pr-general`, async (p) => {
      await measure('header', (q) => q.getByRole('heading', { name: /Purchase requisition PR-/ }))(p);
      await measure('stepper', (q) => q.getByRole('list').filter({ hasText: 'Approval' }).last())(p);
      await measure('contract', (q) => q.getByRole('link', { name: /SC-2026-000001/ }).locator('xpath=..'))(p);
      await measure('table', (q) => q.getByRole('table').first())(p);
      for (const [k, t] of [['colCode', 'Item code'], ['colQty', 'Quantity'], ['colUom', 'UoM']]) await measure(k, (q) => cells(q, t))(p);
    });
    await shot('sales', `/purchase-requisitions/${S.pr}`, `${dir}/b-pr-mapping`, async (p) => {
      await cells(p, 'Sales contract line').scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
      await measure('table2', (q) => q.getByRole('table').first().locator('xpath=..'))(p);
      for (const [k, t] of [['colMap', 'Sales contract line'], ['colQty2', 'Quantity'], ['colTotal', 'Total payable']]) await measure(k, (q) => cells(q, t))(p);
    });
    writeFileSync(join(out, dir, 'boxes.json'), JSON.stringify(boxes, null, 2));
  },
  async scene03b() {
    // Evidence First revision (read only, EN names): approval workflow of PR-2026-000001 at its final state — stepper, History (who did what),
    // Approvers, and the PR workflow configuration (admin). Earlier dataset stills carry pre-rename Vietnamese names, so they stay out of this scene.
    const dir = '../03-purchase-requisition';
    const boxes = JSON.parse(readFileSync(join(out, dir, 'boxes.json'), 'utf8'));
    const measure = (key, loc) => async (p) => { const b = await loc(p).boundingBox(); if (!b) throw new Error(`no box ${key}`); boxes[key] = b; };
    const path = `/purchase-requisitions/${S.pr}`;
    await shot('purchaser', path, `${dir}/c-pr-done`, async (p) => {
      await measure('doneHeader', (q) => q.getByRole('heading', { name: /Purchase requisition PR-/ }))(p);
      await measure('doneStatus', (q) => q.getByText('Done', { exact: true }).first())(p);
      await measure('doneStepper', (q) => q.getByRole('list').filter({ hasText: 'Approval' }).last())(p);
    });
    await shot('purchaser', path, `${dir}/d-pr-history`, async (p) => { await tab(/History/)(p); await p.waitForTimeout(500); await measure('history', (q) => q.getByRole('table', { name: 'History' }))(p); });
    await shot('purchaser', path, `${dir}/e-pr-approvers`, async (p) => { await tab(/Approvers/)(p); await p.waitForTimeout(500); await measure('approvers', (q) => q.getByRole('tabpanel'))(p); });
    await shot('admin', '/workflow-configuration?type=PR', `${dir}/f-wf-config`, async (p) => { await measure('wfMain', (q) => q.locator('main'))(p); });
    writeFileSync(join(out, dir, 'boxes.json'), JSON.stringify(boxes, null, 2));
  },
  async scene03m() {
    // Golden reference pass (read only, no stills): CSS boxes of the regions scene 03 frames, measured on the pages the stills show.
    const dir = '../03-purchase-requisition';
    const boxes = JSON.parse(readFileSync(join(out, dir, 'boxes.json'), 'utf8'));
    browser ??= await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
    const open = async (u, path, prepare) => {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      await page.addInitScript((t) => { sessionStorage.setItem('mini-erp-token', t); localStorage.setItem('mini-erp.language', 'en'); localStorage.setItem('mini-erp.nav.mini', '0'); }, await token(u));
      await page.goto(APP + path); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800);
      if (prepare) { await prepare(page); await page.waitForTimeout(600); }
      return page;
    };
    const put = async (key, loc) => { const b = await loc.boundingBox(); if (!b) throw new Error(`no box ${key}`); boxes[key] = b; };
    const path = `/purchase-requisitions/${S.pr}`;
    let p = await open('sales', path);
    const head = (q, t) => q.getByRole('table').first().getByRole('columnheader', { name: t, exact: true });
    for (const [k, t] of [['colName', 'Item name'], ['colReq', 'Requirement description'], ['colSupplier', 'Supplier']]) await put(k, head(p, t));
    for (const i of [1, 2, 3]) await put(`row${i}`, p.getByRole('table').first().getByRole('row').nth(i));
    await p.close();
    p = await open('purchaser', path, tab(/History/));
    await put('historyTab', p.getByRole('tab', { name: 'History' }));
    for (const [k, t] of [['hReceived', 'Received'], ['hApproved', 'Approved'], ['hSubmitted', 'Submitted']]) await put(k, p.getByRole('table', { name: 'History' }).getByRole('row').filter({ hasText: t }));
    await p.close();
    p = await open('purchaser', path);
    await put('poField', p.getByText('Purchase orders', { exact: true }).last().locator('xpath=..'));
    await p.close();
    p = await open('admin', '/workflow-configuration?type=PR');
    await put('wfTitle', p.getByRole('heading', { name: 'Workflow configuration' }));
    for (const [k, t] of [['wfCreate', 'Create'], ['wfSales', 'PR approval – Sales route'], ['wfPm', 'PR approval – PM route'], ['wfReceipt', 'PR receipt']]) await put(k, p.getByText(t, { exact: true }).first().locator('xpath=../..'));
    await put('wfDesc', p.getByText(/Fixed workflow with two requester routes/));
    await p.close();
    writeFileSync(join(out, dir, 'boxes.json'), JSON.stringify(boxes, null, 2));
  },
  async shots() {
    // Milestone stills after receipt (before any issue): PO receiving progress, PO list, current stock, serials, transactions.
    if (process.argv[3] !== 'inventory') {
    await shot('purchaser', '/purchase-orders', '31-po-list-receipt-status');
    for (const [k, i] of [['po01', 32], ['po02', 33]]) await shot('purchaser', `/purchase-orders/${S.po[k]}`, `${i}-${k}-receiving`, tab(/Receiving/)); }
    if (process.argv[4] !== 'sn') await shot('warehouse', '/inventory', '34-inventory-summary');
    await shot('warehouse', '/serial-lookup', '35-serial-lookup-before-issue', async (p) => { await p.getByRole('combobox', { name: /Serial number/ }).fill('R760-7XK2Q01'); await p.getByRole('option', { name: /R760-7XK2Q01/ }).first().click(); });
    if (process.argv[4] !== 'sn') await shot('warehouse', '/inventory-transactions', '36-inventory-transactions');
  },
};

const stage = process.argv[2];
if (!STAGES[stage]) throw new Error(`stage: ${Object.keys(STAGES).join(' | ')}`);
try { await STAGES[stage](); } finally { await browser?.close(); }
