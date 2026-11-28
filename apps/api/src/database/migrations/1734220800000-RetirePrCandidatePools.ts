import { MigrationInterface, QueryRunner } from 'typeorm';

export class RetirePrCandidatePools1734220800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE pr_candidate_pool_members');
  }

  async down(q: QueryRunner): Promise<void> {
    // Restore the old schema for rollback rehearsal. D05 discards legacy memberships.
    await q.query(`
      CREATE TABLE pr_candidate_pool_members (
        pool text NOT NULL CHECK (pool IN ('SALES', 'PM', 'RECEIPT')),
        user_id int NOT NULL REFERENCES users(id),
        PRIMARY KEY (pool, user_id)
      )
    `);
  }
}
