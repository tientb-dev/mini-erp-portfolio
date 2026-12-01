import { cloneTestDatabase } from './test-db';

// Leaves mini_erp_test clean (migrated, seeded, Test fixture) instead of holding the last suite's data.
export default cloneTestDatabase;
