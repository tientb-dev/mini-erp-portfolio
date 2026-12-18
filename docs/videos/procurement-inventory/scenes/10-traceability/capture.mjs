#!/usr/bin/env node
// Scene 10 evidence, read-only on Test: Serial lookup of R760-7XK2Q01 (issued on GI-2026-000001) as `pm`, who may read the sales contract
// (see test-dataset.run.md, permission masking). Only GET pages and UI clicks that open views; no document, status or setting changes.
// Usage: ROLE_USERS_PASSWORD=<Test fixture value> node capture.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '../../../tools/node_modules/playwright-core/index.mjs';
import { API, APP } from '../../../tools/lib/session.mjs';

const out = resolve(import.meta.dirname, '../../source/footage/10-traceability');
mkdirSync(out, { recursive: true });
const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'pm', password: process.env.ROLE_USERS_PASSWORD }) });
if (!res.ok) throw new Error(`login pm: ${res.status}`);
const { accessToken } = await res.json();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
await page.addInitScript((t) => { sessionStorage.setItem('mini-erp-token', t); localStorage.setItem('mini-erp.language', 'en'); localStorage.setItem('mini-erp.nav.mini', '0'); }, accessToken);
const shot = async (name, fullPage = false) => {
  await page.waitForLoadState('networkidle'); await page.mouse.move(1919, 1079); await page.waitForTimeout(700);
  await page.screenshot({ path: join(out, `${name}.png`), fullPage });
  writeFileSync(join(out, `${name}.aria.txt`), await page.locator('body').ariaSnapshot());
  console.log('still', name);
};
await page.goto(APP + '/serial-lookup'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800);
await page.getByRole('combobox', { name: /Serial number/ }).fill('R760-7XK2Q01');
await page.getByRole('option', { name: /R760-7XK2Q01/ }).first().click();
await shot('lookup');
await shot('lookup-full', true);
await page.getByRole('button', { name: /Trace PR line/ }).click(); await page.waitForTimeout(800);
await shot('trace-pr-line');
await browser.close();
