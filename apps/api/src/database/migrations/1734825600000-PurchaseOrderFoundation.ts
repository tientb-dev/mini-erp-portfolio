import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * PO1 (po0-ba-specification §4–§6, §9): PO commercial header and line fields, Master Data payment terms and delivery
 * locations, PR-line main-product mapping, per-PO-line replacement, owner unit and PO Data Scope.
 * - Commercial fields stay nullable here: drafts may omit them; PO2 sets them on save and enforces them on submit.
 * - Item identity is derived, never snapshotted on the PO line (spec §5): replacement ?? PR line main product ?? mapping
 *   of the PR line's temporary product ?? that temporary product.
 * - PO permissions become scoped. Existing seed business roles get the approved defaults; any other role keeps the grant
 *   without scope rows (fail-closed) until an administrator configures it.
 * No data migration: refuses to run over PO data (BA Q7 Clean Reset).
 */
const ALL = ['ALL', 'CREATOR', 'ASSIGNED', 'ORG_UNIT', 'ORG_UNIT_TREE'];
export const PO_SCOPES: Record<string, string[]> = {
  'PO.VIEW': ALL,
  'PO.CREATE': ['CREATOR', 'ORG_UNIT', 'ORG_UNIT_TREE'],
  'PO.APPROVE': ['ALL', 'ASSIGNED', 'ORG_UNIT', 'ORG_UNIT_TREE'],
};
export const NEW_PERMISSIONS: [string, string, boolean, string[], number][] = [
  ['PO.REASSIGN', 'Phân công lại đơn mua hàng', false, ALL, 312],
  ['PO.DOSSIER_MANAGE', 'Quản lý hồ sơ đơn mua hàng', false, ALL, 314],
  ['PO.CONFIGURE', 'Cấu hình quy trình đơn mua hàng', true, [], 316],
];
/** Approved defaults for seed roles (BA §9): Purchasing sees its unit and its own POs; Warehouse keeps reading POs for GRR. */
export const PO_DEFAULT_SCOPES: [string, string, string[]][] = [
  ['PURCHASING', 'PO.VIEW', ['CREATOR', 'ORG_UNIT']],
  ['PURCHASING', 'PO.CREATE', ['CREATOR']],
  ['WAREHOUSE_MANAGER', 'PO.VIEW', ['ALL']],
];
const CATALOG = `id serial PRIMARY KEY, code varchar(50) NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  name varchar(300) NOT NULL CHECK (btrim(name) <> ''), description text, is_active boolean NOT NULL DEFAULT true`;

export class PurchaseOrderFoundation1734825600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM purchase_orders) THEN
          RAISE EXCEPTION 'Purchase orders exist; run the approved Clean Reset first (PO0 Q7)';
        END IF;
      END $$;
      CREATE TABLE payment_terms (${CATALOG});
      CREATE TABLE delivery_locations (${CATALOG});

      ALTER TABLE purchase_orders
        ADD COLUMN supplier_name varchar(300) NOT NULL,
        ADD COLUMN owner_org_unit_id int REFERENCES org_units(id),
        ADD COLUMN order_date date NOT NULL DEFAULT current_date,
        ADD COLUMN expected_delivery_date date,
        ADD COLUMN currency_id int REFERENCES currencies(id),
        ADD COLUMN currency_code varchar(3),
        ADD COLUMN currency_decimal_places smallint CHECK (currency_decimal_places BETWEEN 0 AND 8),
        ADD COLUMN exchange_rate numeric CHECK (exchange_rate > 0 AND exchange_rate < 'Infinity' AND exchange_rate = trunc(exchange_rate, 8)),
        ADD COLUMN exchange_rate_source text CHECK (exchange_rate_source IN ('CATALOG', 'MANUAL')),
        ADD COLUMN payment_term_id int REFERENCES payment_terms(id),
        ADD COLUMN payment_term_name varchar(300),
        ADD COLUMN delivery_location_id int REFERENCES delivery_locations(id),
        ADD COLUMN delivery_location_name varchar(300),
        ADD COLUMN supplier_contract_number varchar(100) CHECK (supplier_contract_number IS NULL OR btrim(supplier_contract_number) <> ''),
        ADD COLUMN supplier_contact text,
        ADD COLUMN description text,
        ADD CONSTRAINT chk_purchase_orders_currency CHECK (num_nonnulls(currency_id, currency_code, currency_decimal_places, exchange_rate, exchange_rate_source) IN (0, 5)),
        ADD CONSTRAINT chk_purchase_orders_vnd CHECK (currency_code IS DISTINCT FROM 'VND' OR (exchange_rate = 1 AND exchange_rate_source = 'CATALOG')),
        ADD CONSTRAINT chk_purchase_orders_payment_term CHECK ((payment_term_id IS NULL) = (payment_term_name IS NULL)),
        ADD CONSTRAINT chk_purchase_orders_delivery_location CHECK ((delivery_location_id IS NULL) = (delivery_location_name IS NULL));
      CREATE INDEX ix_purchase_orders_owner_unit ON purchase_orders (owner_org_unit_id);

      ALTER TABLE purchase_order_lines
        ADD COLUMN order_description text,
        ADD COLUMN unit_price numeric CHECK (unit_price >= 0 AND unit_price < 'Infinity' AND unit_price = trunc(unit_price, 4)),
        ADD COLUMN tax_rate_id int REFERENCES tax_rates(id),
        ADD COLUMN tax_rate numeric CHECK (tax_rate BETWEEN 0 AND 100 AND tax_rate = trunc(tax_rate, 2)),
        ADD COLUMN replacement_product_id int REFERENCES products(id),
        ADD COLUMN replacement_reason text,
        ADD CONSTRAINT chk_purchase_order_lines_replacement
          CHECK ((replacement_product_id IS NULL) = (replacement_reason IS NULL) AND btrim(coalesce(replacement_reason, 'x')) <> ''),
        ADD CONSTRAINT uq_purchase_order_lines_source UNIQUE (purchase_order_id, purchase_requisition_line_id);

      -- Main product determined for a temporary-product PR line, shared by every PO/GRR of that line (spec §5 A).
      CREATE TABLE purchase_requisition_line_products (
        purchase_requisition_line_id int PRIMARY KEY REFERENCES purchase_requisition_lines(id),
        product_id int NOT NULL REFERENCES products(id),
        reason text NOT NULL CHECK (btrim(reason) <> ''),
        source_type varchar(10) NOT NULL CHECK (source_type IN ('PO', 'GRR')),
        source_id int NOT NULL CHECK (source_id > 0),
        determined_by int NOT NULL REFERENCES users(id),
        determined_at timestamptz NOT NULL DEFAULT now());
    `);
    await this.scopes(q);
  }

  private async scopes(q: QueryRunner) {
    await q.query(`SELECT pg_advisory_xact_lock(hashtext('grants'))`);
    for (const [code, name, adminOnly, scopes, order] of NEW_PERMISSIONS) {
      await q.query(`INSERT INTO permissions (code, module, name, admin_only, supported_scopes, sort_order) VALUES ($1, 'PO', $2, $3, $4, $5)`,
        [code, name, adminOnly, scopes, order]);
    }
    for (const [code, scopes] of Object.entries(PO_SCOPES)) {
      await q.query('UPDATE permissions SET supported_scopes = $2 WHERE code = $1', [code, scopes]);
    }
    for (const [role, permission, scopes] of PO_DEFAULT_SCOPES) {
      await q.query(`INSERT INTO role_permission_scopes (role_id, permission_id, scope_type)
        SELECT r.id, p.id, s FROM roles r JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
          CROSS JOIN unnest($3::text[]) s WHERE r.code = $1 AND p.code = $2`, [role, permission, scopes]);
    }
  }

  async down(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM purchase_orders) THEN
          RAISE EXCEPTION 'Rollback would discard purchase order data; run the approved Clean Reset first';
        END IF;
      END $$;
      SELECT pg_advisory_xact_lock(hashtext('grants'));
      DELETE FROM role_permission_scopes s USING roles r, permissions p
        WHERE r.id = s.role_id AND NOT r.is_system AND p.id = s.permission_id AND p.code IN ('PO.VIEW', 'PO.CREATE', 'PO.APPROVE');
      UPDATE permissions SET supported_scopes = '{}' WHERE code IN ('PO.VIEW', 'PO.CREATE', 'PO.APPROVE');
      ALTER TABLE role_permission_scopes DISABLE TRIGGER guard_role_permission_scope_rows;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('PO.REASSIGN', 'PO.DOSSIER_MANAGE', 'PO.CONFIGURE'));
      DELETE FROM permissions WHERE code IN ('PO.REASSIGN', 'PO.DOSSIER_MANAGE', 'PO.CONFIGURE');
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      ALTER TABLE role_permission_scopes ENABLE TRIGGER guard_role_permission_scope_rows;
      DROP TABLE purchase_requisition_line_products;
      ALTER TABLE purchase_order_lines DROP CONSTRAINT uq_purchase_order_lines_source, DROP CONSTRAINT chk_purchase_order_lines_replacement,
        DROP COLUMN replacement_reason, DROP COLUMN replacement_product_id, DROP COLUMN tax_rate, DROP COLUMN tax_rate_id,
        DROP COLUMN unit_price, DROP COLUMN order_description;
      DROP INDEX ix_purchase_orders_owner_unit;
      ALTER TABLE purchase_orders DROP CONSTRAINT chk_purchase_orders_delivery_location, DROP CONSTRAINT chk_purchase_orders_payment_term,
        DROP CONSTRAINT chk_purchase_orders_vnd, DROP CONSTRAINT chk_purchase_orders_currency,
        DROP COLUMN description, DROP COLUMN supplier_contact, DROP COLUMN supplier_contract_number, DROP COLUMN delivery_location_name,
        DROP COLUMN delivery_location_id, DROP COLUMN payment_term_name, DROP COLUMN payment_term_id, DROP COLUMN exchange_rate_source,
        DROP COLUMN exchange_rate, DROP COLUMN currency_decimal_places, DROP COLUMN currency_code, DROP COLUMN currency_id,
        DROP COLUMN expected_delivery_date, DROP COLUMN order_date, DROP COLUMN owner_org_unit_id, DROP COLUMN supplier_name;
      DROP TABLE delivery_locations;
      DROP TABLE payment_terms;
    `);
  }
}
