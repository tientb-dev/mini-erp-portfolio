#!/usr/bin/env node
// Video 02 (BA 18/12/2026): English display names on Test for the fixture employees and the PCS unit, through the admin APIs.
// Only profile.fullName, the UoM name and the HCM warehouse name change: usernames, employee codes, roles, warehouses, memberships and documents stay as they are.
import { API, login } from './lib/session.mjs';

const headers = { authorization: `Bearer ${await login()}`, 'content-type': 'application/json' };
const call = async (method, path, body) => {
  const r = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const NAMES = { approver: 'Purchase Approver', 'chief-accountant': 'Chief Accountant', coo: 'Chief Operating Officer', pm: 'Project Manager',
  'pm-head': 'Head of Project Management', purchaser: 'Purchasing Officer', sales: 'Sales Executive', 'sales-head': 'Head of Sales',
  warehouse: 'HCM Warehouse Manager', 'warehouse-staff': 'HCM Warehouse Staff' };
for (const [username, fullName] of Object.entries(NAMES)) {
  const { id } = (await call('GET', `/admin/users?q=${username}`)).items.find((u) => u.username === username);
  const u = await call('GET', `/admin/users/${id}`);
  const p = u.profile ?? u;
  if (p.fullName === fullName) continue;
  await call('PUT', `/admin/users/${id}`, { version: u.version, profile: { fullName, email: p.email ?? null, phone: p.phone ?? null } });
  console.log(`${username}: ${p.fullName} → ${fullName}`);
}
const pcs = (await call('GET', '/units-of-measure')).find((x) => x.code === 'PCS');
if (pcs.name !== 'Pcs') { await call('PATCH', `/units-of-measure/${pcs.id}`, { code: pcs.code, name: 'Pcs', description: pcs.description ?? undefined }); console.log(`UoM PCS: ${pcs.name} → Pcs`); }
// BA 18/12/2026: warehouse HCM display name only (code, branch, group, assignments and documents unchanged).
const hcm = (await call('GET', '/warehouses')).find((w) => w.code === 'HCM');
if (hcm.name !== 'HCM Warehouse') { await call('PATCH', `/warehouses/${hcm.id}`, { name: 'HCM Warehouse' }); console.log(`Warehouse HCM: ${hcm.name} → HCM Warehouse`); }
