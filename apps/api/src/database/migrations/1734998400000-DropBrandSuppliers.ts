import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * PO3 refinement (po0-ba-specification §2): Brand and Supplier are independent catalogs. Documents keep their own
 * brand/supplier ids and names, so dropping the link table loses nothing on PR/PO. Down recreates the table empty.
 */
export class DropBrandSuppliers1734998400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('DROP TABLE brand_suppliers');
  }

  async down(q: QueryRunner) {
    await q.query(`CREATE TABLE brand_suppliers (
      brand_id int NOT NULL REFERENCES brands(id),
      supplier_id int NOT NULL REFERENCES suppliers(id),
      PRIMARY KEY (brand_id, supplier_id))`);
  }
}
