import type { MigrationInterface, QueryRunner } from 'typeorm';

/** INB-DESC-01 (PROD5.3 IN-F01): optional Diễn giải on ĐNNK and PNK; existing rows stay NULL (no backfill). */
export class InboundDescription1737244800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE goods_receipt_requests ADD COLUMN description varchar(1000)');
    await queryRunner.query('ALTER TABLE goods_receipts ADD COLUMN description varchar(1000)');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE goods_receipts DROP COLUMN description');
    await queryRunner.query('ALTER TABLE goods_receipt_requests DROP COLUMN description');
  }
}
