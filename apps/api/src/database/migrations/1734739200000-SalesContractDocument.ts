import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OA6.5a (Phase 5.2.3, BA P1/S05): the HĐ header records the signed contract (name, date, optional external number unique
 * case-insensitively, expected delivery, description); a line keeps only what the contract states plus a note, without
 * catalog FKs. Create is idempotent per creator and request key. No data migration: Dev/Test with contracts need the
 * approved Clean Reset (OA6 D07).
 */
export class SalesContractDocument1734739200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM sales_contracts) THEN
          RAISE EXCEPTION 'Sales contracts exist; run the approved Clean Reset first (OA6 D07)';
        END IF;
      END $$;
      ALTER TABLE sales_contracts
        ADD COLUMN name varchar(300) NOT NULL CHECK (btrim(name) <> ''),
        ADD COLUMN contract_date date NOT NULL,
        ADD COLUMN external_number varchar(100) CHECK (external_number IS NULL OR btrim(external_number) <> ''),
        ADD COLUMN expected_delivery_date date,
        ADD COLUMN description text,
        ADD COLUMN create_request_key uuid,
        ADD COLUMN create_request_fingerprint text;
      CREATE UNIQUE INDEX uq_sales_contract_external_number ON sales_contracts (lower(external_number)) WHERE external_number IS NOT NULL;
      CREATE UNIQUE INDEX uq_sales_contract_create_request ON sales_contracts (created_by, create_request_key) WHERE create_request_key IS NOT NULL;
      ALTER TABLE sales_contract_lines
        DROP CONSTRAINT chk_sc_line_catalog_source, DROP COLUMN product_id, DROP COLUMN temporary_product_id,
        ADD COLUMN note text;
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM sales_contracts) THEN
          RAISE EXCEPTION 'Rollback would discard sales contract data; run the approved Clean Reset first';
        END IF;
      END $$;
      ALTER TABLE sales_contract_lines DROP COLUMN note,
        ADD COLUMN product_id int REFERENCES products(id),
        ADD COLUMN temporary_product_id int REFERENCES temporary_products(id),
        ADD CONSTRAINT chk_sc_line_catalog_source CHECK (num_nonnulls(product_id, temporary_product_id) <= 1);
      DROP INDEX uq_sales_contract_create_request;
      DROP INDEX uq_sales_contract_external_number;
      ALTER TABLE sales_contracts DROP COLUMN create_request_fingerprint, DROP COLUMN create_request_key, DROP COLUMN description,
        DROP COLUMN expected_delivery_date, DROP COLUMN external_number, DROP COLUMN contract_date, DROP COLUMN name;
    `);
  }
}
