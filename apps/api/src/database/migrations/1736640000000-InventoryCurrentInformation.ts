import { MigrationInterface, QueryRunner } from 'typeorm';

const CODE = 'INVENTORY.UPDATE_INFO';
const ROLES = ['WAREHOUSE_MANAGER', 'WAREHOUSE_STAFF'];

export class InventoryCurrentInformation1736640000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('grants'))");
    await q.query(`
      CREATE TABLE storage_location_usage (
        location_id integer NOT NULL REFERENCES storage_locations(id)
      );
      CREATE INDEX storage_location_usage_lookup ON storage_location_usage(location_id);
      INSERT INTO storage_location_usage
        SELECT DISTINCT storage_location_id FROM goods_receipt_details WHERE storage_location_id IS NOT NULL;
      CREATE FUNCTION remember_storage_location() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.storage_location_id IS NOT NULL THEN
          -- Concurrent first uses can record the same fact without blocking each other on a unique key.
          INSERT INTO storage_location_usage
            SELECT NEW.storage_location_id
            WHERE NOT EXISTS (SELECT 1 FROM storage_location_usage WHERE location_id = NEW.storage_location_id);
        END IF;
        RETURN NULL;
      END $$;
      CREATE TRIGGER remember_receipt_location AFTER INSERT OR UPDATE OF storage_location_id
        ON goods_receipt_details FOR EACH ROW EXECUTE FUNCTION remember_storage_location();

      CREATE TABLE inventory_current_information (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        lot_id integer UNIQUE REFERENCES inventory_lots(id) ON DELETE CASCADE,
        serial_id integer UNIQUE REFERENCES inventory_serials(id) ON DELETE CASCADE,
        storage_location_id integer REFERENCES storage_locations(id),
        warranty_start_date date,
        warranty_end_date date,
        CHECK (num_nonnulls(lot_id, serial_id) = 1),
        CHECK ((warranty_start_date IS NULL AND warranty_end_date IS NULL) OR
          (warranty_start_date IS NOT NULL AND warranty_end_date IS NOT NULL AND warranty_end_date >= warranty_start_date))
      );
      CREATE TRIGGER remember_inventory_location AFTER INSERT OR UPDATE OF storage_location_id
        ON inventory_current_information FOR EACH ROW EXECUTE FUNCTION remember_storage_location();

      CREATE TABLE inventory_information_history (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        information_id integer NOT NULL REFERENCES inventory_current_information(id) ON DELETE CASCADE,
        actor_id integer NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        changes jsonb NOT NULL
      );
      CREATE INDEX inventory_information_history_newest ON inventory_information_history(information_id, id DESC);
    `);
    await q.query(`INSERT INTO permissions (code, module, name, admin_only, supported_scopes, sort_order)
      SELECT $1, module, 'Cập nhật thông tin hàng tồn', false, '{}', sort_order + 2
      FROM permissions WHERE code = 'INVENTORY.VIEW'`, [CODE]);
    await q.query(`WITH added AS (
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
      WHERE r.code = ANY($1) AND NOT r.is_system AND p.code = $2 RETURNING role_id
    ) UPDATE roles SET version = version + 1 WHERE id IN (SELECT role_id FROM added)`, [ROLES, CODE]);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('grants'))");
    await q.query('LOCK TABLE goods_receipt_details, inventory_current_information, storage_location_usage IN ACCESS EXCLUSIVE MODE');
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM inventory_current_information) OR EXISTS (
        SELECT 1 FROM storage_location_usage u WHERE NOT EXISTS (
          SELECT 1 FROM goods_receipt_details d WHERE d.storage_location_id = u.location_id
        )
      ) THEN RAISE EXCEPTION 'Inventory information or durable location usage exists: restore a backup instead'; END IF;
    END $$`);
    const roles: { id: number; code: string }[] = await q.query(`SELECT r.id, r.code
      FROM roles r JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
      WHERE p.code = $1 AND NOT r.is_system`, [CODE]);
    const custom = roles.find(role => !ROLES.includes(role.code));
    if (custom) throw new Error(`Inventory information rollback would remove an administered grant for ${custom.code}`);
    await q.query(`
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
    `);
    await q.query('DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = $1)', [CODE]);
    await q.query('DELETE FROM permissions WHERE code = $1', [CODE]);
    await q.query('UPDATE roles SET version = version + 1 WHERE id = ANY($1)', [roles.map(role => role.id)]);
    await q.query(`
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
      DROP TABLE inventory_information_history, inventory_current_information;
      DROP TRIGGER remember_receipt_location ON goods_receipt_details;
      DROP FUNCTION remember_storage_location();
      DROP TABLE storage_location_usage;
    `);
  }
}
