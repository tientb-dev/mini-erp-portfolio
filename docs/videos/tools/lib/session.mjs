// Shared login for the video tools. Only the Test API is allowed: the Dev API (API_PORT in the repo .env) is refused.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const repoEnv = Object.fromEntries(readFileSync(resolve(import.meta.dirname, '../../../../.env'), 'utf8').split(/\r?\n/)
  .filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
export const API = process.env.API_URL ?? 'http://localhost:3101';
export const APP = process.env.APP_URL ?? 'http://localhost:5191';
if (new URL(API).port === (repoEnv.API_PORT ?? '3100')) throw new Error(`${API} is the Dev API; video tools run against the Test API only`);

export async function login() {
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: process.env.VIDEO_USER ?? repoEnv.SEED_ADMIN_USERNAME, password: process.env.VIDEO_PASSWORD ?? repoEnv.SEED_ADMIN_PASSWORD }) });
  if (!res.ok) throw new Error(`login failed: ${res.status}`);
  return (await res.json()).accessToken;
}
