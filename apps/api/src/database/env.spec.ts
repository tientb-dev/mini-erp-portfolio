import { productionConfigErrors } from './env';

describe('productionConfigErrors (PROD2)', () => {
  const valid = {
    NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@db:5432/mini_erp', JWT_ACCESS_SECRET: 'x'.repeat(32),
    DOSSIER_STORAGE_DIR: '/data/dossiers', TRUST_PROXY: '172.30.0.0/24',
  };

  it('accepts a complete production configuration', () => {
    expect(productionConfigErrors(valid)).toEqual([]);
  });

  it('reports every Dev/Test default or unsafe value', () => {
    expect(productionConfigErrors({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'short', DOSSIER_STORAGE_DIR: 'relative/dir',
      TEST_DATABASE_URL: 'postgresql://x', TRUST_PROXY: 'true' })).toEqual([
      'DATABASE_URL is required',
      'JWT_ACCESS_SECRET must have at least 32 characters',
      'DOSSIER_STORAGE_DIR must be an absolute path',
      'TEST_DATABASE_URL must not be set in production',
      'TRUST_PROXY must name the reverse proxy address or subnet',
    ]);
    expect(productionConfigErrors({ ...valid, TRUST_PROXY: undefined })).toEqual(['TRUST_PROXY must name the reverse proxy address or subnet']);
  });
});
