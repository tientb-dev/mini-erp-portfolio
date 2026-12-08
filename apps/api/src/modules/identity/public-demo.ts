import { HttpStatus } from '@nestjs/common';
import { BusinessError } from '../workflow/workflow';

/**
 * PROD4 Public Demo: one-click sign-in as a configured demo account. Everything is read from the environment on every
 * call, so turning the feature off (or removing an account) takes effect for open sessions on their next request.
 */
export interface DemoAccount { username: string; label: string; description: string }

/**
 * Grants a public visitor must never hold, as a rule rather than a list so a permission added later is denied by default:
 * identity and organization administration (every USER.*, ROLE.* and ORGANIZATION.* grant, viewing included; this
 * covers every admin_only permission) and every *.MANAGE / *.CONFIGURE grant (dossier and workflow configuration, shared
 * catalogs). Business actions (VIEW, CREATE, APPROVE, REASSIGN, *_DOSSIER_MANAGE on documents) stay with the role.
 */
export const isDemoDeniedPermission = (code: string) => /^(USER|ROLE|ORGANIZATION)\./.test(code) || /\.(MANAGE|CONFIGURE)$/.test(code);
const DENIED_ROLES = ['ADMIN'];

const positive = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
};
const MB = 1024 * 1024;
export const DEMO_LIMITS = {
  /** Demo sign-ins from one client address per minute. */
  loginPerIp: () => ({ max: positive('PUBLIC_DEMO_LOGIN_LIMIT_PER_IP', 20), windowMs: 60_000 }),
  /** Write requests (non-GET) from one client address per minute, across every demo session. */
  writesPerIp: () => ({ max: positive('PUBLIC_DEMO_WRITE_LIMIT_PER_IP', 60), windowMs: 60_000 }),
  /** Largest single upload from a demo session. */
  maxFileBytes: () => positive('PUBLIC_DEMO_MAX_FILE_BYTES', 2 * MB),
  /** Total dossier storage one demo account may hold (all its uploads, attached or staged). */
  storageBytes: () => positive('PUBLIC_DEMO_STORAGE_BYTES', 100 * MB),
};

/** Configured demo accounts, or [] when the feature is off or the configuration is invalid (fail closed). */
export function demoAccounts(e: NodeJS.ProcessEnv = process.env): DemoAccount[] {
  if (e.PUBLIC_DEMO_ENABLED !== 'true') return [];
  try {
    const list: unknown = JSON.parse(e.PUBLIC_DEMO_ACCOUNTS ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((a): a is DemoAccount => typeof a?.username === 'string' && a.username.trim() !== ''
      && typeof a.label === 'string' && typeof a.description === 'string')
      .map(a => ({ username: a.username.trim().toLowerCase(), label: a.label, description: a.description }));
  } catch {
    return [];
  }
}

export const isDemoUsername = (username: string) => demoAccounts().some(a => a.username === username.trim().toLowerCase());

/** True when the account may act through a demo session right now: still configured and holding no admin grant. */
export function demoAllowed(user: { username: string; permissions: string[]; roleCodes?: string[]; mustChangePassword?: boolean }) {
  return isDemoUsername(user.username) && !user.mustChangePassword
    && !user.permissions.some(isDemoDeniedPermission)
    && !(user.roleCodes ?? []).some(r => DENIED_ROLES.includes(r));
}

export const demoUnavailable = () => new BusinessError('DEMO_UNAVAILABLE', 'This demo role is not available', HttpStatus.FORBIDDEN);
