import { resolve } from 'node:path';
import { DEV_DOSSIER_DIR, TEST_DOSSIER_DIR, dossierStorageRoot } from './dossier-storage-root';

describe('dossierStorageRoot (OA6.1 Dev/Test isolation)', () => {
  const dev = 'postgresql://x/mini_erp', test = 'postgresql://x/mini_erp_test';

  it('Dev DB uses DOSSIER_STORAGE_DIR or the Dev default', () => {
    expect(dossierStorageRoot({ DATABASE_URL: dev, TEST_DATABASE_URL: test })).toBe(DEV_DOSSIER_DIR);
    expect(dossierStorageRoot({ DATABASE_URL: dev, TEST_DATABASE_URL: test, DOSSIER_STORAGE_DIR: '/srv/d' })).toBe(resolve('/srv/d'));
  });

  it('Test DB never uses the Dev directory, even when DOSSIER_STORAGE_DIR points there', () => {
    expect(dossierStorageRoot({ DATABASE_URL: test, TEST_DATABASE_URL: test, DOSSIER_STORAGE_DIR: '/srv/d' })).toBe(TEST_DOSSIER_DIR);
    expect(dossierStorageRoot({ DATABASE_URL: test, TEST_DATABASE_URL: test, TEST_DOSSIER_STORAGE_DIR: '/tmp/t' })).toBe(resolve('/tmp/t'));
  });

  it('refuses a Test directory equal to the Dev one', () => {
    expect(() => dossierStorageRoot({ DATABASE_URL: test, TEST_DATABASE_URL: test, TEST_DOSSIER_STORAGE_DIR: DEV_DOSSIER_DIR })).toThrow();
    expect(() => dossierStorageRoot({ DATABASE_URL: test, TEST_DATABASE_URL: test, DOSSIER_STORAGE_DIR: '/srv/d', TEST_DOSSIER_STORAGE_DIR: '/srv/d' })).toThrow();
  });
});
