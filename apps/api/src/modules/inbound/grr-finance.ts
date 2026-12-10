import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { DOCUMENT_MONEY_PRECISION, documentLineMoneySql, nonNegativeDecimal } from '../../common/document-money';
import type { CurrentUser } from '../identity/auth';
import { canViewPrice } from '../identity/authorization';
import { assertLineUpdated, BusinessError } from '../workflow/workflow';

/**
 * INV2.6d — ĐNNK finance and invoice/customs data (03 §2d GRR-FIN-01…09, GRR-DOCINFO-01; ADR-0020 §9–§11).
 * Purchase type, currency and foreign unit price are read from the PO (never copied); the GRR owns its exchange rate,
 * import VAT (header), import duty and domestic VAT rate (lines). Derived values are computed on read.
 */
export type PurchaseType = 'DOMESTIC' | 'IMPORT';
const VND_DECIMALS = 0; // currencies seed: VND has 0 decimal places (§1d)

export interface GrrDocInfo {
  invoiceNumber?: string | null; invoiceSeries?: string | null; invoiceDate?: string | null; hasCustomsDeclaration?: boolean;
  customsDeclarationNumber?: string | null; customsDeclarationDate?: string | null; customsTypeCode?: string | null; noDeclarationReason?: string | null;
}
export interface GrrHeaderFinance { exchangeRate?: string; importVatAmount?: string | null }
export interface GrrLineFinance { taxRate?: string | null; importDutyAmount?: string | null }

const DOC_COLUMNS: [keyof GrrDocInfo, string][] = [
  ['invoiceNumber', 'invoice_number'], ['invoiceSeries', 'invoice_series'], ['invoiceDate', 'invoice_date'],
  ['hasCustomsDeclaration', 'has_customs_declaration'], ['customsDeclarationNumber', 'customs_declaration_number'],
  ['customsDeclarationDate', 'customs_declaration_date'], ['customsTypeCode', 'customs_type_code'], ['noDeclarationReason', 'no_declaration_reason'],
];

export const hasFinance = (header: GrrHeaderFinance, lines: GrrLineFinance[]) =>
  header.exchangeRate !== undefined || header.importVatAmount !== undefined
  || lines.some(l => l.taxRate !== undefined || l.importDutyAmount !== undefined);

/**
 * PRICE-AUTH-08 / ADR-0020 §5, before anything is written: no GRR.VIEW_PRICE → 403; a field not editable for the purchase
 * type → 400 FINANCE_FIELD_NOT_EDITABLE; malformed value → 400. Messages never echo a value (PRICE-AUTH-05).
 */
export function assertFinanceRequest(user: CurrentUser, type: PurchaseType, currencyCode: string, header: GrrHeaderFinance, lines: GrrLineFinance[]) {
  if (!hasFinance(header, lines)) return;
  if (!canViewPrice(user, 'GRR')) throw new ForbiddenException('Missing permission: GRR.VIEW_PRICE');
  const notEditable = (field: string) => new BusinessError('FINANCE_FIELD_NOT_EDITABLE', `${field} cannot be edited on a ${type} GRR`, HttpStatus.BAD_REQUEST);
  const invalid = (field: string) => new BusinessError('GRR_INVALID_FINANCE', `${field} is not a valid value`, HttpStatus.BAD_REQUEST);
  if (type === 'DOMESTIC') {
    if (header.exchangeRate !== undefined) throw notEditable('exchangeRate');
    if (header.importVatAmount !== undefined) throw notEditable('importVatAmount');
    if (lines.some(l => l.importDutyAmount !== undefined)) throw notEditable('importDutyAmount');
  } else {
    if (lines.some(l => l.taxRate !== undefined)) throw notEditable('taxRate');
    if (header.exchangeRate !== undefined) {
      if (!nonNegativeDecimal(header.exchangeRate, DOCUMENT_MONEY_PRECISION.exchangeRate) || !/[1-9]/.test(header.exchangeRate)) throw invalid('exchangeRate');
      if (currencyCode === 'VND' && Number(header.exchangeRate) !== 1) throw notEditable('exchangeRate'); // GRR-FIN-04: VND is always 1
    }
  }
  const amount = (value: string | null | undefined) => value == null || nonNegativeDecimal(value, VND_DECIMALS);
  if (!amount(header.importVatAmount)) throw invalid('importVatAmount');
  for (const l of lines) {
    if (!amount(l.importDutyAmount)) throw invalid('importDutyAmount');
    if (l.taxRate != null && (!nonNegativeDecimal(l.taxRate, DOCUMENT_MONEY_PRECISION.taxRate) || Number(l.taxRate) > 100)) throw invalid('taxRate');
  }
}

export async function purchaseTypeOf(m: EntityManager, grrId: number): Promise<{ type: PurchaseType; currencyCode: string }> {
  const [row] = await m.query(`SELECT po.purchase_type AS type, po.currency_code AS "currencyCode" FROM goods_receipt_requests g
    JOIN purchase_orders po ON po.id = g.purchase_order_id WHERE g.id = $1`, [grrId]);
  return row;
}

/** Header exchange rate: a change resets every import duty and the import VAT (GRR-FIN-08) before the request's own values apply. */
export async function writeExchangeRate(m: EntityManager, grrId: number, rate: string | undefined) {
  if (rate === undefined) return;
  // Lines first: both statements compare with the rate stored before this write.
  await m.query(`UPDATE goods_receipt_request_lines SET import_duty_amount = NULL WHERE goods_receipt_request_id = $1
    AND (SELECT exchange_rate FROM goods_receipt_requests WHERE id = $1) IS DISTINCT FROM $2::numeric`, [grrId, rate]);
  await m.query(`UPDATE goods_receipt_requests SET exchange_rate = $2::numeric,
      import_vat_amount = CASE WHEN exchange_rate IS DISTINCT FROM $2::numeric THEN NULL ELSE import_vat_amount END WHERE id = $1`, [grrId, rate]);
}

/** A line's own finance fields after its quantity reset; `undefined` keeps, `null` = chưa khai báo. */
export async function writeLineFinance(m: EntityManager, grrId: number, lineId: number, f: GrrLineFinance) {
  if (f.taxRate === undefined && f.importDutyAmount === undefined) return;
  assertLineUpdated(await m.query(`UPDATE goods_receipt_request_lines SET
      tax_rate = CASE WHEN $3 THEN $4::numeric ELSE tax_rate END,
      import_duty_amount = CASE WHEN $5 THEN $6::numeric ELSE import_duty_amount END WHERE id = $1 AND goods_receipt_request_id = $2`,
  [lineId, grrId, f.taxRate !== undefined, f.taxRate ?? null, f.importDutyAmount !== undefined, f.importDutyAmount ?? null]), lineId);
}

export async function writeImportVat(m: EntityManager, grrId: number, amount: string | null | undefined) {
  if (amount !== undefined) await m.query('UPDATE goods_receipt_requests SET import_vat_amount = $2 WHERE id = $1', [grrId, amount]);
}

export async function resetImportVat(m: EntityManager, grrId: number) {
  await m.query('UPDATE goods_receipt_requests SET import_vat_amount = NULL WHERE id = $1', [grrId]);
}

/** Business data (PQ05): blanks become null; `undefined` keeps the stored value. */
export async function writeDocInfo(m: EntityManager, grrId: number, info: GrrDocInfo) {
  const sets: string[] = [];
  const params: unknown[] = [grrId];
  for (const [key, column] of DOC_COLUMNS) {
    const value = info[key];
    if (value === undefined) continue;
    params.push(typeof value === 'string' ? value.trim() || null : value);
    sets.push(`${column} = $${params.length}`);
  }
  if (sets.length) await m.query(`UPDATE goods_receipt_requests SET ${sets.join(', ')} WHERE id = $1`, params);
}

/** GRR-DOCINFO-01: required on submit, re-checked on approve; the error names the missing fields (no price data). */
export async function assertDocInfo(m: EntityManager, grrId: number) {
  const [d] = await m.query(`SELECT po.purchase_type AS type, g.* FROM goods_receipt_requests g
    JOIN purchase_orders po ON po.id = g.purchase_order_id WHERE g.id = $1`, [grrId]);
  const required = d.type === 'DOMESTIC' ? ['invoice_number', 'invoice_series', 'invoice_date']
    : ['invoice_number', 'invoice_date', ...(d.has_customs_declaration
      ? ['customs_declaration_number', 'customs_declaration_date', 'customs_type_code'] : ['no_declaration_reason'])];
  const missing = required.filter(column => d[column] == null);
  if (missing.length) {
    const names = missing.map(column => DOC_COLUMNS.find(([, c]) => c === column)![0]);
    throw new BusinessError('GRR_DOCINFO_REQUIRED', `Invoice/customs information required: ${names.join(', ')}`);
  }
}

/** GRR-FIN-06 / PRICE-AUTH-11: computed on read, never stored. */
const COMPLETE_SQL = `SELECT count(l.id) > 0 AND CASE WHEN po.purchase_type = 'IMPORT'
    THEN COALESCE(g.exchange_rate > 0, false) AND g.import_vat_amount IS NOT NULL AND bool_and(l.import_duty_amount IS NOT NULL)
    ELSE g.exchange_rate IS NOT NULL AND bool_and(l.tax_rate IS NOT NULL) END AS complete
  FROM goods_receipt_requests g JOIN purchase_orders po ON po.id = g.purchase_order_id
  LEFT JOIN goods_receipt_request_lines l ON l.goods_receipt_request_id = g.id
  WHERE g.id = $1 GROUP BY g.id, po.purchase_type`;

export async function financeComplete(m: EntityManager, grrId: number): Promise<boolean> {
  const [{ complete }] = await m.query(COMPLETE_SQL, [grrId]);
  return Boolean(complete);
}

/** GRR-FIN-06 at approval: the error never names a field or a value (I-GRF-08). */
export async function assertFinanceComplete(m: EntityManager, grrId: number) {
  if (!(await financeComplete(m, grrId))) throw new BusinessError('GRR_FINANCE_INCOMPLETE', 'Financial information is incomplete');
}

/**
 * GRR-FIN-05 per line. Amount and DOMESTIC VAT follow §1d in the PO currency (Common Document Money, as on the PO, GRR-FIN-03);
 * converted VND = ROUND(qty × unit price × rate, VND), no early rounding. VND VAT = ROUND(§1d VAT × rate, VND) per line —
 * shortcut: the spec does not say how a foreign-currency DOMESTIC VAT enters the VND total (BA open, runbook INV2.6d G1); exact §1d for a VND PO.
 */
const LINE_MONEY = documentLineMoneySql({ quantity: 'l.quantity', unitPrice: 'pol.unit_price', taxRate: 'l.tax_rate', decimalPlaces: 'po.currency_decimal_places' });
const LINES_FROM = `FROM goods_receipt_request_lines l JOIN goods_receipt_requests g ON g.id = l.goods_receipt_request_id
  JOIN purchase_orders po ON po.id = g.purchase_order_id JOIN purchase_order_lines pol ON pol.id = l.purchase_order_line_id
  ${LINE_MONEY}
  CROSS JOIN LATERAL (SELECT round(l.quantity * pol.unit_price * g.exchange_rate, ${VND_DECIMALS}) AS converted) conv
  CROSS JOIN LATERAL (SELECT money.net AS amount,
    conv.converted + CASE WHEN po.purchase_type = 'IMPORT' THEN l.import_duty_amount ELSE 0 END AS import_value,
    CASE WHEN po.purchase_type = 'DOMESTIC' THEN round(money.tax * g.exchange_rate, ${VND_DECIMALS}) END AS vat) f
  WHERE l.goods_receipt_request_id = $1`;

/** Line finance by GRR line id; call only for a reader holding GRR.VIEW_PRICE (ADR-0020 §3). */
export async function lineFinance(m: EntityManager, grrId: number): Promise<Map<number, Record<string, unknown>>> {
  const rows = await m.query(`SELECT l.id, trim_scale(pol.unit_price) AS "unitPrice", trim_scale(l.tax_rate) AS "taxRate",
      trim_scale(pol.tax_rate) AS "poTaxRate", l.import_duty_amount AS "importDutyAmount", f.amount, conv.converted AS "convertedAmount",
      f.import_value AS "importValue", f.vat AS "vatAmount", f.import_value + f.vat AS total ${LINES_FROM}`, [grrId]);
  return new Map(rows.map(({ id, ...row }: { id: number }) => [id, row]));
}

/** Header finance and totals (Σ of rounded lines); a total is null while any of its inputs is undeclared (null ≠ 0). */
export async function headerFinance(m: EntityManager, grrId: number) {
  const all = (expr: string) => `CASE WHEN count(*) = count(${expr}) THEN sum(${expr}) END`;
  const [row] = await m.query(`SELECT x.*, x."importValue" + x."vatTotal" AS "totalWithTax" FROM (SELECT po.currency_code AS "currencyCode", po.currency_decimal_places AS "currencyDecimalPlaces",
      trim_scale(g.exchange_rate) AS "exchangeRate", trim_scale(po.exchange_rate) AS "poExchangeRate", g.import_vat_amount AS "importVatAmount",
      t.amount, t.converted AS "convertedAmount", t.duty AS "importDutyTotal", t.import_value AS "importValue",
      CASE WHEN po.purchase_type = 'IMPORT' THEN g.import_vat_amount ELSE t.vat END AS "vatTotal"
    FROM goods_receipt_requests g JOIN purchase_orders po ON po.id = g.purchase_order_id
    LEFT JOIN LATERAL (SELECT sum(f.amount) AS amount, ${all('conv.converted')} AS converted,
        ${all("CASE WHEN po.purchase_type = 'IMPORT' THEN l.import_duty_amount ELSE 0 END")} AS duty,
        ${all('f.import_value')} AS import_value, ${all('f.vat')} AS vat ${LINES_FROM}) t ON true
    WHERE g.id = $1) x`, [grrId]);
  return row;
}

/** Docinfo read model (business data: every GRR reader, PQ05). */
export const DOC_INFO_SELECT = DOC_COLUMNS.map(([key, column]) =>
  (column.endsWith('_date') ? `d.${column}::text` : `d.${column}`) + ` AS "${key}"`).join(', ');
