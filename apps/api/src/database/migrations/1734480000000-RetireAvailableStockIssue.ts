import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OA6.3b (D01, D09-N, D12-N): GIR is issued only from the PR that bought the goods (A/C). Issuing stock of another HĐ
 * (B/D, AVAILABLE_STOCK) is retired: its source, two-step Sales confirmation, warehouse flag and GIR.SALES_CONFIRM go.
 * `issue_type` is dropped: with one source it carries nothing, and sales goods/materials stay in `category` (from the PRs).
 * No data migration: Dev/Test with B/D requests need the approved Clean Reset (D07).
 */
export class RetireAvailableStockIssue1734480000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM goods_issue_requests WHERE issue_type <> 'PURCHASE_REQUISITION')
          OR EXISTS (SELECT 1 FROM goods_issue_request_lines WHERE purchase_requisition_line_id IS NULL) THEN
          RAISE EXCEPTION 'GIRs not issued from a PR exist; run the approved Clean Reset first (OA6 D07)';
        END IF;
      END $$;
      ALTER TABLE goods_issue_requests
        DROP CONSTRAINT chk_goods_issue_requests_source, DROP CONSTRAINT chk_goods_issue_requests_purpose,
        DROP CONSTRAINT chk_goods_issue_requests_issue_type,
        DROP COLUMN issue_type, DROP COLUMN source_sales_contract_id, DROP COLUMN source_owner_user_id,
        DROP COLUMN approval_step, DROP COLUMN warehouse_approver_id;
      ALTER TABLE goods_issue_request_lines ALTER COLUMN purchase_requisition_line_id SET NOT NULL;
      ALTER TABLE warehouses DROP COLUMN allow_available_stock_issue;
      ALTER TABLE role_permissions DISABLE TRIGGER guard_role_permission_rows;
      DELETE FROM role_permissions WHERE permission_id = (SELECT id FROM permissions WHERE code = 'GIR.SALES_CONFIRM');
      DELETE FROM permissions WHERE code = 'GIR.SALES_CONFIRM';
      ALTER TABLE role_permissions ENABLE TRIGGER guard_role_permission_rows;
    `);
  }

  /** Restores the columns, constraints and catalog key (ADMIN regains it through grant_new_permission); business grants are not restored. */
  async down(q: QueryRunner) {
    await q.query(`
      INSERT INTO permissions (code, module, name, admin_only, sort_order) VALUES ('GIR.SALES_CONFIRM', 'OUTBOUND', 'Đồng ý xuất hàng nguồn (Sales)', false, 410);
      ALTER TABLE warehouses ADD COLUMN allow_available_stock_issue boolean NOT NULL DEFAULT false;
      ALTER TABLE goods_issue_request_lines ALTER COLUMN purchase_requisition_line_id DROP NOT NULL;
      ALTER TABLE goods_issue_requests
        ADD COLUMN issue_type varchar(20) NOT NULL DEFAULT 'PURCHASE_REQUISITION',
        ADD COLUMN source_sales_contract_id int REFERENCES sales_contracts(id),
        ADD COLUMN source_owner_user_id int REFERENCES users(id),
        ADD COLUMN approval_step smallint CHECK (approval_step IN (1, 2)),
        ADD COLUMN warehouse_approver_id int REFERENCES users(id);
      ALTER TABLE goods_issue_requests ALTER COLUMN issue_type DROP DEFAULT,
        ADD CONSTRAINT chk_goods_issue_requests_issue_type
          CHECK (issue_type IN ('PURCHASE_REQUISITION', 'AVAILABLE_STOCK') OR (issue_type = 'SALES_CONTRACT' AND approval_status = 'CANCELED')),
        ADD CONSTRAINT chk_goods_issue_requests_source CHECK (
          issue_type <> 'AVAILABLE_STOCK' OR approval_status = 'CANCELED'
          OR (source_sales_contract_id IS NOT NULL AND source_owner_user_id IS NOT NULL AND source_sales_contract_id <> sales_contract_id)),
        ADD CONSTRAINT chk_goods_issue_requests_purpose CHECK (
          NOT (issue_type = 'AVAILABLE_STOCK' AND category = 'MATERIAL') OR approval_status = 'CANCELED' OR length(btrim(purpose)) > 0);
    `);
  }
}
