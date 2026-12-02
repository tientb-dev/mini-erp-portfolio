import { EntityManager } from 'typeorm';
import dataSource from './data-source';

/**
 * UAT/demo catalog: brands, suppliers, products (SN and non-SN), temporary products, UoM, currencies and tax rates.
 * Insert-only (ON CONFLICT DO NOTHING): existing rows, users, documents and configuration are never touched, so it is safe to rerun.
 * Usage: pnpm seed:catalog -- --confirm-db <current database name>
 */
const UOMS = [['PCS', 'Cái'], ['SET', 'Bộ'], ['BOX', 'Hộp'], ['M', 'Mét'], ['ROLL', 'Cuộn'], ['LIC', 'License']];
const CURRENCIES: [string, string, string, number][] = [['VND', 'Việt Nam đồng', '1', 0], ['USD', 'Đô la Mỹ', '25400', 2]];
const TAX_RATES: [string, string, string][] = [['VAT10', 'Thuế GTGT 10%', '10'], ['VAT8', 'Thuế GTGT 8%', '8'], ['VAT0', 'Thuế GTGT 0%', '0']];
const BRANDS = [['INTEL', 'Intel'], ['KINGSTON', 'Kingston'], ['SAMSUNG', 'Samsung'], ['LG', 'LG Electronics'], ['DELL', 'Dell'], ['CISCO', 'Cisco'], ['APC', 'APC by Schneider'], ['AMP', 'CommScope AMP']];
const SUPPLIERS = [
  ['NCC-FPT', 'Công ty TNHH Phân phối FPT'], ['NCC-DGW', 'Công ty CP Thế Giới Số (Digiworld)'],
  ['NCC-PSD', 'Công ty CP Dịch vụ Phân phối Tổng hợp Dầu khí (PSD)'], ['NCC-SMC', 'Công ty TNHH Thiết bị mạng Sao Mai'],
];
const BRAND_SUPPLIERS = [['INTEL', 'NCC-FPT'], ['INTEL', 'NCC-DGW'], ['KINGSTON', 'NCC-DGW'], ['KINGSTON', 'NCC-PSD'], ['SAMSUNG', 'NCC-DGW'],
  ['LG', 'NCC-PSD'], ['LG', 'NCC-DGW'], ['DELL', 'NCC-FPT'], ['CISCO', 'NCC-SMC'], ['CISCO', 'NCC-FPT'], ['APC', 'NCC-SMC'], ['AMP', 'NCC-SMC']];
// [part number, name, description, UoM, brand, SN-tracked]
const PRODUCTS: [string, string, string, string, string, boolean][] = [
  ['KF560C36BBE-32', 'RAM Kingston Fury Beast DDR5 32GB 6000MHz', 'DDR5 6000 CL36, 1x32GB', 'PCS', 'KINGSTON', true],
  ['KF560C36BBEK2-32', 'RAM Kingston Fury Beast DDR5 32GB (2x16GB) 6000MHz', 'Kit 2x16GB', 'SET', 'KINGSTON', true],
  ['BX8071514600KF', 'CPU Intel Core i5-14600KF', '14 nhân 20 luồng, không iGPU, box', 'PCS', 'INTEL', true],
  ['BX8071514600K', 'CPU Intel Core i5-14600K', '14 nhân 20 luồng, có iGPU, box', 'PCS', 'INTEL', true],
  ['MZ-V9P2T0BW', 'SSD Samsung 990 PRO 2TB NVMe', 'PCIe 4.0 M.2 2280', 'PCS', 'SAMSUNG', true],
  ['27GR83Q-B', 'Màn hình LG UltraGear 27GR83Q-B 27" QHD 240Hz', 'IPS 2560x1440, 240Hz', 'PCS', 'LG', true],
  ['27GS75Q-B', 'Màn hình LG UltraGear 27GS75Q-B 27" QHD 200Hz', 'IPS 2560x1440, 200Hz', 'PCS', 'LG', true],
  ['DELL-P2425H', 'Màn hình Dell P2425H 24" FHD', 'IPS 1920x1080, 100Hz', 'PCS', 'DELL', true],
  ['C9200L-24T-4G-E', 'Switch Cisco Catalyst 9200L 24 port', '24x1G, 4x1G uplink', 'PCS', 'CISCO', true],
  ['SMT1500IC', 'UPS APC Smart-UPS 1500VA', 'Line-interactive, 230V', 'PCS', 'APC', true],
  ['AMP-CAT6-305', 'Cáp mạng CommScope AMP Cat6 UTP', 'Thùng 305m', 'ROLL', 'AMP', false],
  ['AMP-PC-CAT6-2M', 'Dây nhảy CommScope AMP Cat6 2m', 'Patch cord RJ45', 'PCS', 'AMP', false],
  ['AMP-RJ45-CAT6', 'Hạt mạng CommScope AMP RJ45 Cat6', 'Hộp 100 hạt', 'BOX', 'AMP', false],
  ['INTEL-TIM-KIT', 'Keo tản nhiệt CPU', 'Tuýp 4g', 'PCS', 'INTEL', false],
];
const TEMPORARY_PRODUCTS = [
  ['TMP-RAM-DDR5-32G', 'RAM DDR5 32GB (chưa chốt hãng)', 'Dùng khi HĐ chưa chốt part number RAM'],
  ['TMP-MON-27-2K', 'Màn hình 27" 2K (chưa chốt model)', 'Dùng khi HĐ chưa chốt model màn hình'],
  ['TMP-CASE-ATX', 'Vỏ case ATX (chưa chốt model)', 'Hàng tạm chờ khách chọn mẫu'],
];

async function seedCatalog(m: EntityManager) {
  const insert = async (table: string, cols: string[], rows: unknown[][]) => {
    let added = 0;
    for (const row of rows) {
      const ph = row.map((_, i) => `$${i + 1}`).join(', ');
      added += (await m.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${ph}) ON CONFLICT DO NOTHING RETURNING 1`, row)).length;
    }
    console.log(`${table}: +${added} / ${rows.length}`);
  };
  await insert('units_of_measure', ['code', 'name'], UOMS);
  await insert('currencies', ['code', 'name', 'exchange_rate', 'decimal_places'], CURRENCIES);
  await insert('tax_rates', ['code', 'name', 'rate'], TAX_RATES);
  await insert('brands', ['code', 'name'], BRANDS);
  await insert('suppliers', ['code', 'name'], SUPPLIERS);
  let links = 0;
  for (const [brand, supplier] of BRAND_SUPPLIERS) {
    links += (await m.query(`INSERT INTO brand_suppliers (brand_id, supplier_id)
      SELECT b.id, s.id FROM brands b, suppliers s WHERE b.code = $1 AND s.code = $2 ON CONFLICT DO NOTHING RETURNING 1`, [brand, supplier])).length;
  }
  console.log(`brand_suppliers: +${links} / ${BRAND_SUPPLIERS.length}`);
  let products = 0;
  for (const [part, name, description, uom, brand, serial] of PRODUCTS) {
    products += (await m.query(`INSERT INTO products (part_number, name, description, unit_of_measure_id, brand_id, is_serial_tracked)
      SELECT $1, $2, $3, u.id, b.id, $6 FROM units_of_measure u, brands b WHERE u.code = $4 AND b.code = $5
      ON CONFLICT DO NOTHING RETURNING 1`, [part, name, description, uom, brand, serial])).length;
  }
  console.log(`products: +${products} / ${PRODUCTS.length}`);
  await insert('temporary_products', ['code', 'name', 'description'], TEMPORARY_PRODUCTS);
}

if (require.main === module) {
  const args = process.argv.slice(2).filter(a => a !== '--');
  if (args.length !== 2 || args[0] !== '--confirm-db') throw new Error('Usage: seed-catalog.ts --confirm-db <database name>');
  dataSource.initialize()
    .then(() => dataSource.transaction(async m => {
      const [{ database }] = await m.query('SELECT current_database() AS database');
      if (database !== args[1]) throw new Error(`Connected to ${database}, not ${args[1]}: aborted`);
      console.log(`Seeding catalog into ${database}`);
      await seedCatalog(m);
    }))
    .then(() => console.log('Catalog seed completed'))
    .finally(() => dataSource.destroy());
}
