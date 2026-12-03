#!/usr/bin/env node
// Captures real Mini ERP UI stills (EN, 1920×1080 at 2× density) for one video scene: the session token is obtained once
// from /auth/login and injected, so no login or loading screen is filmed. Steps navigate and click tabs; a shot may also film a
// real admin action (button / checkRow, saved by the app with its own audit) and take intermediate stills (shot).
// Usage: node capture.mjs <scene.json>   ·   env: APP_URL / API_URL (Test web/API: 5191/3101; the Dev API is refused), CHROME_PATH,
// VIDEO_USER / VIDEO_PASSWORD (default: SEED_ADMIN_* from the repo .env).
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { APP, login } from './lib/session.mjs';

const sceneFile = resolve(process.argv[2] ?? '');
const scene = JSON.parse(readFileSync(sceneFile, 'utf8'));
const out = resolve(dirname(sceneFile), '..', 'source', 'footage', scene.id);
mkdirSync(out, { recursive: true });

const accessToken = await login();

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
await page.addInitScript((t) => { sessionStorage.setItem('mini-erp-token', t); localStorage.setItem('mini-erp.language', 'en'); localStorage.setItem('mini-erp.nav.mini', '0'); }, accessToken);
try {
  for (const shot of scene.shots) {
    await page.goto(APP + shot.path);
    await page.waitForLoadState('networkidle');
    for (const step of shot.steps ?? []) {
      if (step.clickRow) await page.locator('.MuiDataGrid-row').nth(step.clickRow - 1).click();
      if (step.clickText) await page.getByText(step.clickText, { exact: true }).first().click();
      if (step.clickContains) await page.locator('main').getByText(step.clickContains).first().click();
      if (step.clickLabel) await page.getByLabel(step.clickLabel).first().click();
      if (step.tab) await page.getByRole('tab', { name: step.tab }).click();
      if (step.rowButton) await page.locator('.MuiDataGrid-row:visible').filter({ hasText: step.rowButton[0] }).getByRole('button', { name: step.rowButton[1] }).click();
      if (step.button) await page.getByRole('button', { name: step.button, exact: true }).last().click();
      if (step.checkRow) await page.locator('[role=dialog] .MuiDataGrid-row').filter({ has: page.getByText(step.checkRow, { exact: true }) }).locator('input[type=checkbox]').click();
      await page.waitForLoadState('networkidle');
      if (step.shot) { await page.mouse.move(1919, 1079); await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${step.shot}.png`) }); console.log('captured', step.shot); }
    }
    await page.mouse.move(1919, 1079); // no hover highlight in the frame
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, `${shot.name}.png`) });
    console.log('captured', shot.name);
  }
} finally { await browser.close(); }
