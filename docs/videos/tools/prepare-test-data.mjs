#!/usr/bin/env node
// Prepares the Test environment for filming: creates the org units, job titles and employees of <dataset.json> through the real admin API
// (same validation, audit and history as the UI). Idempotent by code; never updates or deletes. Test API only.
// Usage: node prepare-test-data.mjs <dataset.json>
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { API, login } from './lib/session.mjs';

const data = JSON.parse(readFileSync(resolve(process.argv[2] ?? ''), 'utf8'));
const headers = { authorization: `Bearer ${await login()}`, 'content-type': 'application/json' };
const call = async (method, path, body) => {
  const res = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

const codes = new Map();
const walk = (nodes) => nodes?.forEach((n) => { codes.set(n.code, n.id); walk(n.children); });
walk([].concat(await call('GET', '/admin/org-units/tree')));
for (const u of data.orgUnits) {
  if (codes.has(u.code)) { console.log('exists', u.code); continue; }
  const parentId = u.parent ? codes.get(u.parent) : null;
  if (u.parent && !parentId) throw new Error(`parent ${u.parent} of ${u.code} not found`);
  const created = await call('POST', '/admin/org-units', { code: u.code, name: u.name, parentId });
  codes.set(u.code, created.id);
  console.log('created', u.code);
}

// Job titles and employees (scene 02): employees with an optional account; the account password is random and never
// printed (nobody signs in as them, filming uses the admin session).
const titles = new Map((await call('GET', '/admin/job-titles?size=100')).items.map((j) => [j.code, j.id]));
for (const j of data.jobTitles ?? []) {
  if (titles.has(j.code)) { console.log('exists', j.code); continue; }
  titles.set(j.code, (await call('POST', '/admin/job-titles', j)).id);
  console.log('created', j.code);
}
const existing = new Set((await call('GET', '/admin/users?size=100')).items.map((u) => u.employeeCode));
for (const e of data.employees ?? []) {
  if (existing.has(e.employeeCode)) { console.log('exists', e.employeeCode); continue; }
  const id = (code, map, kind) => { if (!map.has(code)) throw new Error(`${kind} ${code} of ${e.employeeCode} not found`); return map.get(code); };
  await call('POST', '/admin/users', {
    profile: { employeeCode: e.employeeCode, fullName: e.fullName },
    ...(e.account && { account: { username: e.account, initialPassword: randomBytes(18).toString('base64url') } }),
    memberships: e.memberships.map((m) => ({ orgUnitId: id(m.orgUnit, codes, 'org unit'), jobTitleId: id(m.jobTitle, titles, 'job title'), isPrimary: m.isPrimary })),
  });
  console.log('created', e.employeeCode);
}

// Sample roles (scene 03+): created with their per-permission data scopes, no members (assignments are scene 04).
const roleCodes = new Set((await call('GET', '/admin/roles?size=100')).items.map((r) => r.code));
for (const r of data.roles ?? []) {
  if (roleCodes.has(r.code)) { console.log('exists', r.code); continue; }
  await call('POST', '/admin/roles', { code: r.code, name: r.name, description: r.description ?? null, permissions: Object.keys(r.scopes), scopes: r.scopes, userIds: [] });
  console.log('created', r.code);
}
