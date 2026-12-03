#!/usr/bin/env node
// Scene 07 real business run on Test: each stage signs in as the real account (token from /auth/login, injected — no login
// screen or password on film) and performs its transactions through the UI, taking stills on the way.
// Usage: node capture-07.mjs <stage>   stages: contract (minh.anh) · pr (minh.anh) · approve (sales-head) · receive (purchaser) · compare (all)
// env: E1001_PASSWORD_FILE (minh.anh) and ROLE_USERS_PASSWORD_FILE (Test fixture role users: sales-head, purchaser) — files kept outside the repo.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { API, APP } from './lib/session.mjs';

const out = resolve(import.meta.dirname, '../authorization/source/footage/07-business-scenario');
const stateFile = join(out, 'run-state.json');
mkdirSync(out, { recursive: true });
const state = (() => { try { return JSON.parse(readFileSync(stateFile, 'utf8')); } catch { return {}; } })();
const save = () => writeFileSync(stateFile, JSON.stringify(state, null, 2));
const PDF = join(out, 'HD-ANP-2026-118-signed.pdf');
const LINES = [['DELL-R760', 'Dell PowerEdge R760 Server', '4'], ['DELL-ME5024', 'Dell PowerVault ME5024 Storage', '2'], ['DELL-S5248F', 'Dell PowerSwitch S5248F-ON', '2']];

const password = (u) => (u === 'minh.anh' ? readFileSync(process.env.E1001_PASSWORD_FILE, 'utf8').trim() : readFileSync(process.env.ROLE_USERS_PASSWORD_FILE, 'utf8').trim());
async function session(browser, username) {
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: password(username) }) });
  if (!res.ok) throw new Error(`login ${username}: ${res.status}`);
  const { accessToken } = await res.json();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await page.addInitScript((t) => { sessionStorage.setItem('mini-erp-token', t); localStorage.setItem('mini-erp.language', 'en'); localStorage.setItem('mini-erp.nav.mini', '0'); }, accessToken);
  page.go = async (path) => { await page.goto(APP + path); await page.waitForLoadState('networkidle'); };
  page.shot = async (name) => { await page.waitForLoadState('networkidle'); await page.mouse.move(1919, 1079); await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.png`) }); console.log('captured', name); };
  page.aria = async (name) => writeFileSync(join(out, '.aria', `${name}.txt`), await page.locator('body').ariaSnapshot());
  return page;
}
mkdirSync(join(out, '.aria'), { recursive: true });

const STAGES = {
  async contract(b) {
    const p = await session(b, 'minh.anh');
    await p.go('/sales-contracts/new');
    await p.getByLabel('Contract number').fill('HD-ANP-2026-118');
    await p.getByLabel('Contract name').fill('Data center expansion – An Phat');
    await p.getByRole('combobox', { name: 'Customer' }).click(); await p.getByRole('option', { name: /CUS-ANP/ }).click();
    await p.getByRole('combobox', { name: 'Responsible PM' }).click(); await p.getByRole('option', { name: /PM$/ }).click();
    const fc = p.waitForEvent('filechooser'); await p.getByRole('button', { name: 'Upload' }).click(); await (await fc).setFiles(PDF);
    await p.shot('b1-contract-general');
    await p.getByRole('tab', { name: /Items/ }).click();
    for (const [i, [c, n, q]] of LINES.entries()) {
      await p.getByRole('button', { name: 'Add line' }).click();
      await p.getByLabel(`Contract item code ${i + 1}`).fill(c);
      await p.getByLabel(`Contract item name ${i + 1}`).fill(n);
      await p.getByLabel(`Quantity ${i + 1}`).fill(q);
      await p.getByLabel(`UoM ${i + 1}`).click(); await p.getByRole('option').first().click();
    }
    await p.shot('b2-contract-items');
    await p.getByRole('region', { name: 'Decision' }).getByRole('button', { name: 'Activate contract' }).click();
    await p.waitForTimeout(500); await p.shot('b3-activate-confirm'); await p.aria('b3');
    await p.getByRole('dialog').getByRole('button').last().click();
    await p.waitForURL(/sales-contracts\/\d+/); state.contractUrl = new URL(p.url()).pathname; save();
    await p.shot('b4-contract-active'); await p.aria('b4');
  },
  async pr(b) {
    const p = await session(b, 'minh.anh');
    await p.go(state.contractUrl + '?tab=prs'); await p.shot('c0-contract-prs-tab');
    await p.getByRole('button', { name: 'New PR' }).click(); await p.waitForURL(/requisitions.new/); await p.waitForLoadState('networkidle'); await p.waitForTimeout(2000);
    await p.getByLabel('PR name').fill('Equipment for An Phat data center');
    await p.getByRole('combobox', { name: 'Kind' }).click(); await p.getByRole('option', { name: 'Sales goods' }).click();
    await p.getByRole('button', { name: 'Add item' }).click();
    await p.getByRole('checkbox', { name: 'Select all displayed rows' }).last().check();
    await p.getByRole('button', { name: /^Confirm/ }).click(); await p.waitForTimeout(500);
    const PRICE = { 'DELL-R760': '285000000', 'DELL-ME5024': '310000000', 'DELL-S5248F': '168000000' };
    const rows = p.getByRole('table', { name: 'Items' }).getByRole('row').filter({ has: p.getByRole('button', { name: /Delete row/ }) });
    for (let i = 0; i < 3; i++) {
      const r = rows.nth(i), code = (await r.getByRole('cell').nth(2).innerText()).trim(), [, , qty] = LINES.find(([c]) => c === code);
      const put = async (name, v) => { const t = r.getByRole('textbox', { name }); await t.click(); await t.press('Control+A'); await t.pressSequentially(v); };
      await put('Quantity', qty);
      await put('Unit price', PRICE[code]);
      await r.getByRole('combobox', { name: 'Supplier' }).click(); await p.getByRole('option', { name: /Viet Tech/ }).click();
      await r.getByRole('combobox', { name: 'Tax rate' }).click(); await p.getByRole('option', { name: /^0%/ }).click();
      await r.getByRole('combobox', { name: 'Sales contract line' }).click(); await p.getByRole('option', { name: new RegExp(`· ${code} ·`) }).click();
    }
    await p.shot('c2-pr-sc-line-link'); await p.aria('c2');
    await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click(); await p.waitForTimeout(500);
    if (await p.getByRole('table', { name: 'Items' }).getByRole('row').filter({ hasText: 'DELL-' }).count() !== 3) { await p.shot('debug'); throw new Error('PR lines were reset'); }
    await p.shot('c1-pr-general-items');
    await p.locator('[role=tab]', { hasText: 'Approvers' }).click();
    await p.getByRole('button', { name: 'Choose Approver' }).click(); await p.waitForTimeout(500);
    await p.shot('d1-approver-candidates'); await p.aria('d1');
    await p.getByRole('option').filter({ hasText: 'SALES_HEAD' }).first().click();
    await p.getByRole('button', { name: 'Choose Receiver' }).click(); await p.waitForTimeout(500);
    await p.shot('d2-receiver-candidates'); await p.aria('d2');
    await p.getByRole('option').filter({ hasText: 'PURCHASING' }).first().click();
    await p.shot('d3-approvers-selected');
    await p.getByRole('region', { name: 'Decision' }).getByRole('button', { name: 'Submit for approval' }).click();
    await p.waitForTimeout(600); await p.shot('d4-submit-confirm'); await p.aria('d4');
    await p.getByRole('dialog').getByRole('button').last().click();
    await p.waitForURL(/purchase-requisitions\/\d+/); state.prUrl = new URL(p.url()).pathname; save();
    await p.waitForTimeout(3500); await p.shot('d5-pr-pending'); await p.aria('d5');
  },
  // Read-only: the receiver before approval — PR visible (PR.VIEW/ALL), contract masked/denied (no SALES_CONTRACT.VIEW), no action yet (state).
  async pending(b) {
    const p = await session(b, 'purchaser');
    await p.go(state.prUrl); await p.shot('g1-purchaser-pending-no-action'); await p.aria('g1');
    await p.go(state.contractUrl); await p.shot('g2-purchaser-contract-denied');
    const m = await session(b, 'minh.anh');
    await m.go('/'); await m.shot('g0-sales-home');
  },
  async approve(b) {
    const p = await session(b, 'sales-head');
    await p.go('/purchase-requisitions'); await p.shot('e1-approver-pr-list'); await p.aria('e1');
    await p.go(state.prUrl); await p.shot('e2-approver-pr-general'); await p.aria('e2');
    await p.locator('[role=tab]', { hasText: 'Approvers' }).click(); await p.shot('e3-approver-pr-approvers');
    await p.go(state.contractUrl); await p.shot('e4-approver-contract-denied');
    await p.go(state.prUrl);
    await decide(p, 'Approve', 'e5-approve-confirm');
    await p.locator('[role=tab]', { hasText: 'Approvers' }).click(); await p.shot('e6-pr-pending-receipt'); await p.aria('e6');
  },
  async receive(b) {
    const p = await session(b, 'purchaser');
    await p.go('/purchase-requisitions'); await p.shot('f1-purchaser-pr-list');
    await p.go(state.prUrl); await p.shot('f2-purchaser-pr-general'); await p.aria('f2');
    const action = p.getByRole('region', { name: 'Decision' }).getByRole('button').last();
    await decide(p, (await action.innerText()).trim(), 'f3-receive-confirm');
    await p.shot('f4-pr-completed'); await p.aria('f4');
  },
  // After completion: same PR, three accounts; then the real History tab.
  async compare(b) {
    for (const [u, n] of [['minh.anh', 'g3-sales-pr-done'], ['sales-head', 'g4-approver-pr-done'], ['purchaser', 'g5-purchaser-pr-done']]) {
      const p = await session(b, u); await p.go(state.prUrl); await p.shot(n); await p.aria(n); await p.close();
    }
    const p = await session(b, 'minh.anh'); await p.go(state.prUrl);
    await p.locator('[role=tab]', { hasText: 'History' }).click(); await p.shot('h1-pr-history'); await p.aria('h1');
    await p.go(state.contractUrl); await p.shot('b5-contract-active-clean');
  },
};
// Workflow action: decision button → confirmation dialog (still) → confirm → result.
async function decide(p, name, still) {
  await p.getByRole('region', { name: 'Decision' }).getByRole('button', { name, exact: true }).click();
  await p.waitForTimeout(600); await p.shot(still); await p.aria(still);
  await p.getByRole('dialog').getByRole('button').last().click();
  await p.waitForTimeout(3500);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
try { await STAGES[process.argv[2]](browser); } finally { await browser.close(); }
