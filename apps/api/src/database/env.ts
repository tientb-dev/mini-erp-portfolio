import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { parseEnv } from 'node:util';

// Loads the repo-root .env once; real environment variables take precedence.
// Assigned manually (not process.loadEnvFile) so it also works inside Jest's sandboxed process.env.
try {
  const vars = parseEnv(readFileSync(resolve(__dirname, '../../../../.env'), 'utf8'));
  for (const [key, value] of Object.entries(vars)) process.env[key] ??= value;
} catch {
  // No .env file: rely on the process environment.
}

export const isProduction = (e: NodeJS.ProcessEnv = process.env) => e.NODE_ENV === 'production';

/** PROD2: production refuses Dev/Test defaults instead of silently falling back to them. Returns every problem found. */
export function productionConfigErrors(e: NodeJS.ProcessEnv = process.env): string[] {
  const errors: string[] = [];
  if (!e.DATABASE_URL) errors.push('DATABASE_URL is required');
  if ((e.JWT_ACCESS_SECRET ?? '').length < 32) errors.push('JWT_ACCESS_SECRET must have at least 32 characters');
  if (!e.DOSSIER_STORAGE_DIR || !isAbsolute(e.DOSSIER_STORAGE_DIR)) errors.push('DOSSIER_STORAGE_DIR must be an absolute path');
  if (e.TEST_DATABASE_URL) errors.push('TEST_DATABASE_URL must not be set in production');
  // `true` trusts any X-Forwarded-For sender, so clients could spoof their address past the login rate limits.
  if (!e.TRUST_PROXY || ['true', '*'].includes(e.TRUST_PROXY.trim())) errors.push('TRUST_PROXY must name the reverse proxy address or subnet');
  return errors;
}

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}
