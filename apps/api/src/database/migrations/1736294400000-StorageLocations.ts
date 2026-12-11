import { MigrationInterface, QueryRunner } from 'typeorm';

const TARGETS = "'PR', 'PO', 'GRR', 'GIR', 'GR', 'GI', 'SALES_CONTRACT', 'USER', 'ROLE', 'JOB_TITLE', 'ORG_UNIT', 'WORKFLOW_CANDIDATE_GROUP', 'BRANCH', 'WAREHOUSE'";

/**
 * INV2.7 BA07–BA10 (03 STORAGE-LOC-001, GR-DET-04/05): storage location catalog per warehouse; GR details reference a
 * location and carry warranty start/end dates instead of free text. No conversion of the free-text columns (no backfill):
 * a GR detail holding a text location or warranty stops the migration (Dev/Test are reset instead).
 */
export class StorageLocations1736294400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM goods_receipt_details WHERE location IS NOT NULL OR warranty_info IS NOT NULL) THEN
          RAISE EXCEPTION 'GR details hold free-text location/warranty: reset Dev/Test (no conversion, BA07–BA10)';
        END IF;
      END $$;
      CREATE TABLE storage_locations (
        id serial PRIMARY KEY,
        warehouse_id int NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
        code varchar(50) NOT NULL CHECK (code = btrim(code) AND code <> ''),
        name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
        description varchar(1000) NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by int NULL REFERENCES users(id),
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by int NULL REFERENCES users(id)
      );
      CREATE UNIQUE INDEX ux_storage_locations_code ON storage_locations (warehouse_id, lower(code));
      ALTER TABLE goods_receipt_details DROP COLUMN location, DROP COLUMN warranty_info,
        ADD COLUMN storage_location_id int NULL REFERENCES storage_locations(id) ON DELETE RESTRICT,
        ADD COLUMN warranty_start_date date NULL, ADD COLUMN warranty_end_date date NULL,
        ADD CONSTRAINT chk_gr_detail_warranty CHECK ((warranty_start_date IS NULL) = (warranty_end_date IS NULL)
          AND (warranty_end_date IS NULL OR warranty_end_date >= warranty_start_date));
      CREATE INDEX ix_gr_details_storage_location ON goods_receipt_details (storage_location_id);
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK
        (document_type IN (${TARGETS}, 'STORAGE_LOCATION') AND document_id > 0);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM storage_locations) OR EXISTS (SELECT 1 FROM goods_receipt_details WHERE warranty_start_date IS NOT NULL) THEN
          RAISE EXCEPTION 'Storage locations or warranty dates exist: restore the backup instead';
        END IF;
      END $$;
      ALTER TABLE approval_histories DROP CONSTRAINT chk_activity_target;
      ALTER TABLE approval_histories ADD CONSTRAINT chk_activity_target CHECK (document_type IN (${TARGETS}) AND document_id > 0);
      ALTER TABLE goods_receipt_details DROP CONSTRAINT chk_gr_detail_warranty, DROP COLUMN storage_location_id,
        DROP COLUMN warranty_start_date, DROP COLUMN warranty_end_date,
        ADD COLUMN location varchar(200), ADD COLUMN warranty_info varchar(200);
      DROP TABLE storage_locations;
    `);
  }
}
