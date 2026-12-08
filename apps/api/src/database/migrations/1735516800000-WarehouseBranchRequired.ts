import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * INV2.1 M2c + M2d (BRANCH-001), **next release** (BA R01): not registered in data-source until the Admin has mapped every
 * warehouse through the UI (M2b) on the target environment. Unmapped warehouses stop the migration,
 * listed by code, and nothing changes: no mapping is guessed from names or organization units (I-MG-01).
 */
export class WarehouseBranchRequired1735516800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      LOCK TABLE warehouses IN SHARE ROW EXCLUSIVE MODE;
      DO $$ DECLARE missing text; BEGIN
        SELECT string_agg(code, ', ' ORDER BY code) INTO missing FROM warehouses WHERE branch_id IS NULL;
        IF missing IS NOT NULL THEN
          RAISE EXCEPTION 'M2d stopped: warehouses without a branch: %. Map them (M2b) and run the migration again', missing;
        END IF;
      END $$;
      ALTER TABLE warehouses ALTER COLUMN branch_id SET NOT NULL;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE warehouses ALTER COLUMN branch_id DROP NOT NULL');
  }
}
