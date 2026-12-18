#!/usr/bin/env node
// Video 02 catalog prep on Test through the real admin API (create-only, idempotent by code): customer, supplier, three brands, the BOX unit, three products, payment term NET30, delivery location HCM-WH and tax rate VAT10. Documents are NOT created here (see procurement-inventory/scenes/test-dataset.md).
import { API, login } from './lib/session.mjs';

const headers = { authorization: `Bearer ${await login()}`, 'content-type': 'application/json' };
const call = async (method, path, body) => {
  const res = await fetch(API + path, { method, headers, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
};
const items = (r) => (Array.isArray(r) ? r : r.items);
const ensure = async (list, key, value, create) => items(await call('GET', list)).find((x) => x[key] === value)?.id ?? (console.log('create', value), (await create()).id);

await ensure('/customers', 'code', 'CUS-MLC', () => call('POST', '/customers', { code: 'CUS-MLC', name: 'Minh Long Construction JSC' }));
await ensure('/suppliers', 'code', 'SUP-VTD', () => call('POST', '/suppliers', { code: 'SUP-VTD', name: 'Viet Tin Distribution Co., Ltd' }));
const brand = {};
for (const [code, name] of [['DELL', 'Dell'], ['CISCO', 'Cisco'], ['AMP', 'AMP NetConnect']]) {
  brand[code] = await ensure('/brands', 'code', code, () => call('POST', '/brands', { code, name }));
}
const pcs = items(await call('GET', '/units-of-measure')).find((u) => u.code === 'PCS').id;
const box = await ensure('/units-of-measure', 'code', 'BOX', () => call('POST', '/units-of-measure', { code: 'BOX', name: 'Box' }));
for (const [partNumber, name, b, uom, isSerialTracked] of [
  ['DELL-R760', 'Dell PowerEdge R760 Server', 'DELL', pcs, true],
  ['CISCO-C9300-48P', 'Cisco Catalyst 9300 48-port Switch', 'CISCO', pcs, true],
  ['AMP-CAT6A-305', 'Cat6A Network Cable, 305 m box', 'AMP', box, false]])
  await ensure('/products', 'partNumber', partNumber, () => call('POST', '/products', { partNumber, name, brandId: brand[b], unitOfMeasureId: uom, isSerialTracked }));
await ensure('/payment-terms', 'code', 'NET30', () => call('POST', '/payment-terms', { code: 'NET30', name: 'Net 30 days' }));
await ensure('/delivery-locations', 'code', 'HCM-WH', () => call('POST', '/delivery-locations', { code: 'HCM-WH', name: 'HCM Warehouse' }));
await ensure('/tax-rates', 'code', 'VAT10', () => call('POST', '/tax-rates', { code: 'VAT10', name: 'VAT 10%', rate: '10' }));
console.log('catalog ready');
