import { EntityManager } from 'typeorm';
import { DOCUMENT_MONEY_PRECISION, documentLineMoneySql } from '../../common/document-money';
import { CatalogFacade } from '../master-data/catalog.facade';
import { BusinessError } from '../workflow/workflow';
import { assertDecimal } from './pr-commercial';
import type { ProductChangeDto } from '../../common/dto';

/**
 * PO2 (po0-ba-specification §3, §4, §6): allocation of PR-line quantity, price/tax/currency rules and the commercial header.
 * Every PO save locks the PR lines it uses `FOR UPDATE` in id order, writes, then re-reads the allocation in a new
 * statement, so a concurrent save of the same PR line waits and sees the committed result (READ COMMITTED).
 */

/** SL đã phân bổ of a PR line: every non-canceled PO, Draft and Rejected included (spec §1). Not `PO done`. */
export const allocatedQuantitySql = (prLine: string) => `COALESCE((SELECT SUM(pol.quantity) FROM purchase_order_lines pol
  JOIN purchase_orders po ON po.id = pol.purchase_order_id
  WHERE pol.purchase_requisition_line_id = ${prLine} AND po.approval_status <> 'CANCELED'), 0)`;

export const PO_AMOUNTS = documentLineMoneySql({
  quantity: 'l.quantity', unitPrice: 'l.unit_price', taxRate: 'l.tax_rate', decimalPlaces: 'd.currency_decimal_places',
});

export interface PoHeaderInput {
  orderDate?: string;
  expectedDeliveryDate?: string | null;
  paymentTermId?: number | null;
  deliveryLocationId?: number | null;
  supplierContractNumber?: string | null;
  supplierContact?: string | null;
  description?: string | null;
  purchaseType?: 'DOMESTIC' | 'IMPORT';
  exchangeRateSource?: 'CATALOG' | 'MANUAL';
  exchangeRate?: string;
  refreshCatalogExchangeRate?: boolean;
}

export interface PoLineInput {
  id?: number;
  sourceLineId: number;
  quantity: number;
  unitPrice?: string;
  taxRateId?: number;
  orderDescription?: string | null;
  productChange?: ProductChangeDto;
}

export interface PoSource {
  id: number; status: string; currencyId: number | null; currencyCode: string; decimalPlaces: number;
  supplierId: number | null; uomId: number; unitPrice: string; taxRateId: number | null; taxRate: string | null; requirementDescription: string | null;
}

/** Locks the PR lines in id order (the single lock order of every PO save and recheck) and returns their PO defaults. */
export async function lockPoSources(m: EntityManager, ids: number[]): Promise<Map<number, PoSource>> {
  const rows: PoSource[] = await m.query(`SELECT prl.id, pr.approval_status AS status, pr.currency_id AS "currencyId",
      pr.currency_code AS "currencyCode", pr.currency_decimal_places AS "decimalPlaces", prl.unit_of_measure_id AS "uomId", COALESCE(pns.supplier_id, prl.supplier_id) AS "supplierId",
      prl.unit_price::text AS "unitPrice", prl.tax_rate_id AS "taxRateId", prl.tax_rate::text AS "taxRate",
      prl.requirement_description AS "requirementDescription"
    FROM purchase_requisition_lines prl JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
    LEFT JOIN purchase_need_suppliers pns ON pns.purchase_requisition_line_id = prl.id
    WHERE prl.id = ANY($1) ORDER BY prl.id FOR UPDATE OF prl`, [[...new Set(ids)]]);
  return new Map(rows.map(row => [row.id, row]));
}

/** One PO, one currency: every source PR must carry the PO's currency (or one common currency for a new PO). */
export function poCurrency(sources: PoSource[], current?: number | null): PoSource {
  const first = sources.find(source => source.currencyId !== null);
  const expected = current ?? first?.currencyId;
  if (!first || expected == null || sources.some(source => source.currencyId !== expected)) {
    throw new BusinessError('PO_CURRENCY_MISMATCH', 'All lines of a purchase order must come from PRs with the same currency');
  }
  return first;
}

/** PO3: a new PO line comes from the purchase needs group of the PO supplier (assigned supplier ?? PR line supplier). */
export function assertPoSupplier(sources: PoSource[], supplierId: number) {
  if (sources.some(source => source.supplierId !== supplierId)) {
    throw new BusinessError('PO_SUPPLIER_MISMATCH', 'Every line must belong to the supplier of the purchase order');
  }
}

/** Σ allocation ≤ PR line quantity, read after this save's writes (spec §3). */
export async function assertAllocation(m: EntityManager, prLineIds: number[]) {
  const [over] = await m.query(`SELECT prl.id FROM purchase_requisition_lines prl
    WHERE prl.id = ANY($1) AND ${allocatedQuantitySql('prl.id')} > prl.quantity LIMIT 1`, [prLineIds]);
  if (over) throw new BusinessError('QUANTITY_LIMIT_EXCEEDED', 'PO quantity exceeds the source PR line limit');
}

/** Order price ≤ approved pre-tax PR price, in the document currency (spec §4); stored prices are checked after the write. */
export async function assertPoPrices(m: EntityManager, poId: number) {
  const [over] = await m.query(`SELECT l.id FROM purchase_order_lines l
    JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
    WHERE l.purchase_order_id = $1 AND l.unit_price > prl.unit_price LIMIT 1`, [poId]);
  if (over) throw new BusinessError('PO_UNIT_PRICE_EXCEEDS_PR', `The order price of line ${over.id} exceeds the approved PR price`);
}

/** New line: PR defaults (price, tax, requirement description) unless given; retained line: only given fields change. */
export async function writePoLine(m: EntityManager, poId: number, line: PoLineInput, source: PoSource) {
  if (line.unitPrice !== undefined) assertDecimal(line.unitPrice, DOCUMENT_MONEY_PRECISION.unitPrice, 'PO_INVALID_UNIT_PRICE');
  const tax = line.taxRateId === undefined ? undefined : await taxSnapshot(m, line.taxRateId);
  const description = line.orderDescription === undefined ? undefined : line.orderDescription?.trim() || null;
  if (line.id) {
    const [, affected] = await m.query(`UPDATE purchase_order_lines SET quantity = $4,
        unit_price = COALESCE($5, unit_price),
        tax_rate_id = CASE WHEN $6 THEN $7 ELSE tax_rate_id END, tax_rate = CASE WHEN $6 THEN $8 ELSE tax_rate END,
        order_description = CASE WHEN $9 THEN $10 ELSE order_description END
      WHERE id = $1 AND purchase_order_id = $2 AND purchase_requisition_line_id = $3`,
    [line.id, poId, line.sourceLineId, line.quantity, line.unitPrice ?? null, tax !== undefined, tax?.id ?? null, tax?.rate ?? null,
      description !== undefined, description ?? null]);
    if (!affected) throw new BusinessError('LINE_NOT_EDITABLE', `Line ${line.id} is not on this purchase order`, 409);
    return;
  }
  if (source.status !== 'DONE') throw new BusinessError('PR_SOURCE_NOT_DONE', `PR line ${source.id} is not on a DONE PR`);
  await m.query(`INSERT INTO purchase_order_lines (purchase_order_id, purchase_requisition_line_id, unit_of_measure_id, quantity,
      unit_price, tax_rate_id, tax_rate, order_description) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
  [poId, source.id, source.uomId, line.quantity, line.unitPrice ?? source.unitPrice,
    tax ? tax.id : source.taxRateId, tax ? tax.rate : source.taxRate, description === undefined ? source.requirementDescription : description]);
}

async function taxSnapshot(m: EntityManager, id: number): Promise<{ id: number; rate: string }> {
  await CatalogFacade.assertDocumentTaxRate(m, id);
  const [row] = await m.query('SELECT id, rate::text AS rate FROM tax_rates WHERE id = $1', [id]);
  return row;
}

/**
 * Header fields (spec §6). Master Data picks must be active when (re)selected and keep a name snapshot; the exchange
 * rate follows the PR rules: CATALOG takes the currency's catalog rate (refreshable), MANUAL needs a positive foreign rate.
 */
export async function savePoHeader(m: EntityManager, poId: number, h: PoHeaderInput) {
  const [old] = await m.query(`SELECT currency_id, currency_code, exchange_rate_source, payment_term_id, delivery_location_id
    FROM purchase_orders WHERE id = $1`, [poId]);
  const catalogName = async (table: 'payment_terms' | 'delivery_locations', id: number | null | undefined, current: number | null) => {
    if (id == null || id === current) return;
    const [row] = await m.query(`SELECT name FROM ${table} WHERE id = $1 AND is_active FOR SHARE`, [id]);
    if (!row) throw new BusinessError(table === 'payment_terms' ? 'PAYMENT_TERM_NOT_FOUND' : 'DELIVERY_LOCATION_NOT_FOUND', 'Not found or inactive');
  };
  await catalogName('payment_terms', h.paymentTermId, old.payment_term_id);
  await catalogName('delivery_locations', h.deliveryLocationId, old.delivery_location_id);
  const text = (value: string | null | undefined) => value?.trim() || null;
  await m.query(`UPDATE purchase_orders d SET
      order_date = COALESCE($2, order_date),
      expected_delivery_date = CASE WHEN $3 THEN $4::date ELSE expected_delivery_date END,
      payment_term_id = CASE WHEN $5 THEN $6 ELSE payment_term_id END,
      payment_term_name = CASE WHEN NOT $5 THEN payment_term_name WHEN $6::int IS NULL THEN NULL
        WHEN $6 = payment_term_id THEN payment_term_name ELSE (SELECT name FROM payment_terms WHERE id = $6) END,
      delivery_location_id = CASE WHEN $7 THEN $8 ELSE delivery_location_id END,
      delivery_location_name = CASE WHEN NOT $7 THEN delivery_location_name WHEN $8::int IS NULL THEN NULL
        WHEN $8 = delivery_location_id THEN delivery_location_name ELSE (SELECT name FROM delivery_locations WHERE id = $8) END,
      supplier_contract_number = CASE WHEN $9 THEN $10 ELSE supplier_contract_number END,
      supplier_contact = CASE WHEN $11 THEN $12 ELSE supplier_contact END,
      description = CASE WHEN $13 THEN $14 ELSE description END,
      purchase_type = COALESCE($15, purchase_type)
    WHERE id = $1`,
  [poId, h.orderDate ?? null, h.expectedDeliveryDate !== undefined, h.expectedDeliveryDate ?? null,
    h.paymentTermId !== undefined, h.paymentTermId ?? null, h.deliveryLocationId !== undefined, h.deliveryLocationId ?? null,
    h.supplierContractNumber !== undefined, text(h.supplierContractNumber), h.supplierContact !== undefined, text(h.supplierContact),
    h.description !== undefined, text(h.description), h.purchaseType ?? null]);

  const source = h.exchangeRateSource ?? old.exchange_rate_source;
  if (h.exchangeRate != null) assertDecimal(h.exchangeRate, DOCUMENT_MONEY_PRECISION.exchangeRate, 'PO_INVALID_EXCHANGE_RATE');
  if (source === 'CATALOG' && h.exchangeRate != null) throw new BusinessError('PO_INVALID_EXCHANGE_RATE', 'Send an exchange rate only for manual entry');
  if (h.refreshCatalogExchangeRate && source !== 'CATALOG') {
    throw new BusinessError('PO_INVALID_EXCHANGE_RATE', 'Select the catalog exchange rate before refreshing it');
  }
  if (source === old.exchange_rate_source && h.exchangeRate == null && !h.refreshCatalogExchangeRate) return;
  if (source === 'MANUAL' && (old.currency_code === 'VND' || !h.exchangeRate || !/[1-9]/.test(h.exchangeRate))) {
    throw new BusinessError('PO_INVALID_EXCHANGE_RATE', 'Manual entry requires a positive foreign exchange rate');
  }
  // The PO keeps the PR's currency even if it was deactivated since; only its catalog rate is read.
  await m.query(`UPDATE purchase_orders SET exchange_rate_source = $2,
      exchange_rate = CASE WHEN $2 = 'MANUAL' THEN $3::numeric ELSE (SELECT exchange_rate FROM currencies WHERE id = currency_id) END
    WHERE id = $1`, [poId, source, h.exchangeRate ?? null]);
}
