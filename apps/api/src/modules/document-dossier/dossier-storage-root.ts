import { resolve } from 'node:path';

const repoRoot = resolve(__dirname, '../../../../..');
export const DEV_DOSSIER_DIR = resolve(repoRoot, '.local/dossiers');
export const TEST_DOSSIER_DIR = resolve(repoRoot, '.local/dossiers-test');

/**
 * Dossier storage follows the database: the Test DB (DATABASE_URL = TEST_DATABASE_URL, as in integration tests and Test UAT)
 * uses TEST_DOSSIER_STORAGE_DIR, never the Dev one, because cleanup() deletes files its own DB does not know.
 */
export function dossierStorageRoot(e: NodeJS.ProcessEnv = process.env): string {
  const dev = resolve(e.DOSSIER_STORAGE_DIR ?? DEV_DOSSIER_DIR);
  if (!e.TEST_DATABASE_URL || e.DATABASE_URL !== e.TEST_DATABASE_URL) return dev;
  const test = resolve(e.TEST_DOSSIER_STORAGE_DIR ?? TEST_DOSSIER_DIR);
  if (test === dev || test === DEV_DOSSIER_DIR) throw new Error('Test dossier storage must differ from Dev storage');
  return test;
}
