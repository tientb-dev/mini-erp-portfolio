#!/usr/bin/env node
// Scene 07 catalog prep on Test, through the real admin API (create-only, idempotent by code): one customer, one brand,
// three products, the "Signed contract" dossier type and its SALES_CONTRACT dossier configuration. Contracts and PRs are
// NOT created here: they are made in the UI by the real accounts (capture-07.mjs).
// Optional: RESET_USER_ID + SECRETS_FILE re-issue minh.anh's credentials (admin reset → first-sign-in change); the new
// password is written only to SECRETS_FILE (outside the repo), never printed.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { API, login } from './lib/session.mjs';

const headers = { authorization: `Bearer ${await login()}`, 'content-type': 'application/json' };
const call = async (method, path, body, h = headers) => {
  const res = await fetch(API + path, { method, headers: h, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
};
const items = (r) => (Array.isArray(r) ? r : r.items);
const ensure = async (list, key, value, create) => items(await call('GET', list)).find((x) => x[key] === value)?.id ?? (console.log('create', value), (await create()).id);

await ensure('/customers', 'code', 'CUS-ANP', () => call('POST', '/customers', { code: 'CUS-ANP', name: 'An Phat Engineering JSC' }));
const brandId = await ensure('/brands', 'code', 'DELL', () => call('POST', '/brands', { code: 'DELL', name: 'Dell' }));
const supplierId = await ensure('/suppliers', 'code', 'SUP-VTD', () => call('POST', '/suppliers', { code: 'SUP-VTD', name: 'Viet Tech Distribution Co., Ltd' }));
if (!(await call('GET', `/brands/${brandId}/suppliers`)).some((s) => s.id === supplierId)) { await call('PUT', `/brands/${brandId}/suppliers`, { supplierIds: [supplierId] }); console.log('mapped DELL → SUP-VTD'); }
const uom =items(await call('GET', '/units-of-measure'))[0].id;
for (const [partNumber, name] of [['DELL-R760', 'Dell PowerEdge R760 Server'], ['DELL-ME5024', 'Dell PowerVault ME5024 Storage'], ['DELL-S5248F', 'Dell PowerSwitch S5248F-ON']])
  await ensure('/products', 'partNumber', partNumber, () => call('POST', '/products', { partNumber, name, brandId, unitOfMeasureId: uom, isSerialTracked: true }));
const typeId = await ensure('/dossier-types', 'code', 'SIGNED-CONTRACT', () => call('POST', '/dossier-types', { code: 'SIGNED-CONTRACT', name: 'Signed contract' }));
const cfg = await call('GET', '/dossier-configurations/SALES_CONTRACT');
if (!JSON.stringify(cfg).includes(`"id":${typeId}`)) { await call('PUT', '/dossier-configurations/SALES_CONTRACT', { version: cfg.version ?? 0, dossierTypeIds: [typeId] }); console.log('configured SALES_CONTRACT dossier'); }

if (process.env.RESET_USER_ID && process.env.SECRETS_FILE) {
  const id = Number(process.env.RESET_USER_ID), temp = randomBytes(12).toString('base64url') + 'a1A!', final = randomBytes(12).toString('base64url') + 'b2B!';
  const { version } = await call("GET", `/admin/users/${id}`);
  await call('POST', `/admin/users/${id}/reset-password`, { temporaryPassword: temp, version });
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: process.env.RESET_USERNAME, password: temp }) });
  const { accessToken } = await r.json();
  await call('POST', '/auth/change-password', { currentPassword: temp, newPassword: final }, { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' });
  writeFileSync(process.env.SECRETS_FILE, final);
  console.log('credentials re-issued for user', id);
}
