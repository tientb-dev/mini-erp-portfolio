import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * INV2.6d (ADR-0020 §9, §10; runbook INV2.6a §7 P3, P4). P3: `purchase_orders.purchase_type`, every existing PO becomes
 * DOMESTIC (PURCHASE-TYPE-06); no financial column or `version` is touched. P4: nullable GRR finance and invoice/customs
 * columns; existing GRRs are not backfilled (PROD has none; Dev/Test are reset). No "finance complete" column (PQ10).
 */
export class PurchaseTypeGrrFinance1736121600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE purchase_orders ADD COLUMN purchase_type varchar(10) NOT NULL DEFAULT 'DOMESTIC'
        CONSTRAINT chk_purchase_orders_purchase_type CHECK (purchase_type IN ('DOMESTIC', 'IMPORT'));
      ALTER TABLE goods_receipt_requests
        ADD COLUMN exchange_rate numeric CONSTRAINT chk_grr_exchange_rate CHECK (exchange_rate > 0),
        ADD COLUMN import_vat_amount numeric CONSTRAINT chk_grr_import_vat CHECK (import_vat_amount >= 0),
        ADD COLUMN invoice_number varchar(50),
        ADD COLUMN invoice_series varchar(20),
        ADD COLUMN invoice_date date,
        ADD COLUMN has_customs_declaration boolean NOT NULL DEFAULT true,
        ADD COLUMN customs_declaration_number varchar(50),
        ADD COLUMN customs_declaration_date date,
        ADD COLUMN customs_type_code varchar(20),
        ADD COLUMN no_declaration_reason varchar(500);
      ALTER TABLE goods_receipt_request_lines
        ADD COLUMN import_duty_amount numeric CONSTRAINT chk_grr_line_import_duty CHECK (import_duty_amount >= 0),
        ADD COLUMN tax_rate numeric CONSTRAINT chk_grr_line_tax_rate CHECK (tax_rate >= 0 AND tax_rate <= 100);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM purchase_orders WHERE purchase_type = 'IMPORT') THEN
          RAISE EXCEPTION 'P3 down stops: IMPORT purchase orders exist (runbook INV2.6a §7)';
        END IF;
        -- Null or the PO defaults (rate, DOMESTIC line VAT) lose nothing on DROP; any other value entered on the GRR would be lost.
        IF EXISTS (SELECT 1 FROM goods_receipt_requests g JOIN purchase_orders po ON po.id = g.purchase_order_id
            WHERE g.exchange_rate <> po.exchange_rate OR g.import_vat_amount IS NOT NULL OR NOT g.has_customs_declaration
              OR num_nonnulls(g.invoice_number, g.invoice_series, g.invoice_date, g.customs_declaration_number, g.customs_declaration_date,
                g.customs_type_code, g.no_declaration_reason) > 0)
          OR EXISTS (SELECT 1 FROM goods_receipt_request_lines l JOIN purchase_order_lines pol ON pol.id = l.purchase_order_line_id
            JOIN purchase_orders po ON po.id = pol.purchase_order_id
            WHERE l.import_duty_amount IS NOT NULL OR (l.tax_rate IS NOT NULL AND l.tax_rate IS DISTINCT FROM CASE WHEN po.purchase_type = 'DOMESTIC' THEN pol.tax_rate END)) THEN
          RAISE EXCEPTION 'P4 down stops: GRRs hold finance or invoice data; restore instead (runbook INV2.6a §7)';
        END IF;
      END $$;
      ALTER TABLE goods_receipt_request_lines DROP COLUMN import_duty_amount, DROP COLUMN tax_rate;
      ALTER TABLE goods_receipt_requests DROP COLUMN exchange_rate, DROP COLUMN import_vat_amount, DROP COLUMN invoice_number,
        DROP COLUMN invoice_series, DROP COLUMN invoice_date, DROP COLUMN has_customs_declaration, DROP COLUMN customs_declaration_number,
        DROP COLUMN customs_declaration_date, DROP COLUMN customs_type_code, DROP COLUMN no_declaration_reason;
      ALTER TABLE purchase_orders DROP COLUMN purchase_type;
    `);
  }
}
