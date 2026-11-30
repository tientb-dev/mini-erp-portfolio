import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OA6.2 (D02): one current contract file per HĐ, stored as a Common dossier file (storage, staging, validation, cleanup)
 * without dossier configuration or snapshot. Staged files may have a context without a dossier type.
 */
export class SalesContractFile1734307200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      ALTER TABLE document_dossier_files DROP CONSTRAINT dossier_staging_pair,
        ADD CONSTRAINT dossier_staging_pair CHECK (staging_type_id IS NULL OR staging_context IS NOT NULL);
      ALTER TABLE sales_contracts ADD COLUMN contract_file_id int REFERENCES document_dossier_files(id);
      CREATE UNIQUE INDEX uq_sales_contract_file ON sales_contracts(contract_file_id) WHERE contract_file_id IS NOT NULL;
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM sales_contracts WHERE contract_file_id IS NOT NULL)
          OR EXISTS (SELECT 1 FROM document_dossier_files WHERE staging_context IS NOT NULL AND staging_type_id IS NULL) THEN
          RAISE EXCEPTION 'Rollback would discard sales contract files';
        END IF;
      END $$;
      DROP INDEX uq_sales_contract_file;
      ALTER TABLE sales_contracts DROP COLUMN contract_file_id;
      ALTER TABLE document_dossier_files DROP CONSTRAINT dossier_staging_pair,
        ADD CONSTRAINT dossier_staging_pair CHECK ((staging_context IS NULL) = (staging_type_id IS NULL));
    `);
  }
}
