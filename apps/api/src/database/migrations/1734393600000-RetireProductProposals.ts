import { MigrationInterface, QueryRunner } from 'typeorm';

const KEYS = ['SALES_CONTRACT.PROPOSE_PRODUCT', 'SALES_CONTRACT.CONFIRM_PRODUCT'];

/**
 * OA6.3a (D01, D09): the HĐ product proposal/confirmation flow is retired; the internal product is mapped on the PR and
 * GIR inherits it. Drops the table and both permissions with every grant (system role included). No data is migrated.
 */
export class RetireProductProposals1734393600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      DROP TABLE sales_contract_line_products;
      ALTER TABLE role_permission_scopes DISABLE TRIGGER guard_role_permission_scope_rows;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = ANY($1));
      DELETE FROM permissions WHERE code = ANY($1);
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes ENABLE TRIGGER guard_role_permission_scope_rows;
    `.replaceAll('$1', `'{${KEYS.join(',')}}'::text[]`));
  }

  /** Restores the empty table and the catalog keys (ADMIN regains them through grant_new_permission); business grants are not restored. */
  async down(q: QueryRunner) {
    await q.query(`
      CREATE TABLE sales_contract_line_products (
        id serial PRIMARY KEY,
        sales_contract_line_id int NOT NULL REFERENCES sales_contract_lines(id),
        product_id int NOT NULL REFERENCES products(id),
        status varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        reason text NOT NULL,
        proposed_by int NOT NULL REFERENCES users(id),
        proposed_at timestamptz NOT NULL DEFAULT now(),
        decided_by int REFERENCES users(id),
        decided_at timestamptz,
        decision_note text);
      CREATE UNIQUE INDEX uq_sc_line_products_open ON sales_contract_line_products (sales_contract_line_id, product_id) WHERE status <> 'REJECTED';
      INSERT INTO permissions (code, module, name, admin_only, sort_order) VALUES
        ('SALES_CONTRACT.PROPOSE_PRODUCT', 'SALES_CONTRACT', 'Đề xuất mã giao (legacy)', false, 200),
        ('SALES_CONTRACT.CONFIRM_PRODUCT', 'SALES_CONTRACT', 'Xác nhận mã giao (legacy)', false, 210);
    `);
  }
}
