import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GoodsIssueDescription1737072000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE goods_issues ADD COLUMN description text');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE goods_issues DROP COLUMN description');
  }
}
