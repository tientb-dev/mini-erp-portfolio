import { MigrationInterface, QueryRunner } from 'typeorm';

export class DocumentDossierSupplement1735257600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      CREATE TABLE document_dossier_supplements (
        document_type text NOT NULL, document_id int NOT NULL,
        file_id int PRIMARY KEY REFERENCES document_dossier_files(id),
        attached_by int NOT NULL REFERENCES users(id), attached_at timestamptz NOT NULL DEFAULT now(),
        ended_by int REFERENCES users(id), ended_at timestamptz,
        FOREIGN KEY (document_type, document_id) REFERENCES document_dossier_snapshots(document_type, document_id),
        CHECK ((ended_at IS NULL) = (ended_by IS NULL))
      );
      CREATE INDEX document_dossier_supplements_document ON document_dossier_supplements (document_type, document_id);
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM document_dossier_supplements) THEN
          RAISE EXCEPTION 'Rollback would discard supplemental dossier history';
        END IF;
      END $$;
      DROP TABLE document_dossier_supplements;
    `);
  }
}
