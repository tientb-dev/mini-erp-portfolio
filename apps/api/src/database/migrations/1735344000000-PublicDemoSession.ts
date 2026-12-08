import { MigrationInterface, QueryRunner } from 'typeorm';

/** PROD4: sessions opened through Public Demo sign-in are re-validated against the demo policy on every request. */
export class PublicDemoSession1735344000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE user_sessions ADD COLUMN is_demo boolean NOT NULL DEFAULT false');
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE user_sessions DROP COLUMN is_demo');
  }
}
