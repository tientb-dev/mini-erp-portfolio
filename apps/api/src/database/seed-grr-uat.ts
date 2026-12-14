import 'reflect-metadata';
import './env';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { IdentityService, type CurrentUser } from '../modules/identity/auth';
import { ProcurementService } from '../modules/procurement/procurement.service';
import { currentStep } from '../modules/procurement/po-workflow';
import { currentStep as grrStep } from '../modules/inbound/grr-workflow';
import { GrrService } from '../modules/inbound/grr.service';
import { SalesContractsService } from '../modules/sales-contracts/sales-contracts.service';
import { assertTestDatabase } from './test-fixture';

/**
 * B11 (INV2.6c): Vietnamese UAT fixture for GRR on the Test DB only, through the real services. Run after `seed:test-fixture`
 * (role users with SEED_ROLE_USERS_PASSWORD; `warehouse` in GRR_APPROVE at HCM). Accounts:
 *  - `purchaser`: PO buyer and GRR creator; `warehouse`: GRR approver at the HCM branch; `approver`: PO approver.
 * Data: two DONE POs with accented names; GRRs Nháp / Chờ duyệt / Bị từ chối / Đã duyệt on the first PO, the second PO untouched;
 * a Hà Nội branch warehouse without GRR_APPROVE candidates (I-GRR-03).
 */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const ds = app.get(DataSource);
    await assertTestDatabase(ds);
    const identity = app.get(IdentityService);
    const proc = app.get(ProcurementService);
    const sales = app.get(SalesContractsService);
    const grrs = app.get(GrrService);
    const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];
    const user = async (username: string) => {
      const row = await one('SELECT id FROM users WHERE username = $1', [username]);
      if (!row) throw new Error(`Missing fixture user ${username}: run seed:test-fixture first`);
      return (await identity.loadCurrentUser(row.id))!;
    };
    const [buyer, grrApprover, poApprover, salesUser, pm, admin] = await Promise.all(
      ['purchaser', 'warehouse', process.env.SEED_APPROVER_USERNAME ?? 'approver', 'sales', 'pm', process.env.SEED_ADMIN_USERNAME ?? 'admin'].map(user));

    const pcs = (await one(`SELECT id FROM units_of_measure WHERE code = 'PCS'`)).id;
    const hcm = (await one(`SELECT id FROM warehouses WHERE code = 'HCM'`)).id;
    await ds.query(`INSERT INTO branches (code, name) VALUES ('HN', 'Chi nhánh Hà Nội') ON CONFLICT DO NOTHING`);
    await ds.query(`INSERT INTO warehouses (code, name, branch_id, warehouse_group_id) SELECT 'HN-UAT', 'Kho Hà Nội (chưa cấu hình người duyệt)', id,
      (SELECT id FROM warehouse_groups WHERE is_project) FROM branches WHERE code = 'HN' ON CONFLICT DO NOTHING`);
    await ds.query(`INSERT INTO brands (code, name) VALUES ('UAT-VN', 'Thương hiệu Việt Tiến') ON CONFLICT (code) DO NOTHING`);
    const brand = (await one(`SELECT id FROM brands WHERE code = 'UAT-VN'`)).id;
    await ds.query(`INSERT INTO products (part_number, name, unit_of_measure_id, is_serial_tracked, brand_id) VALUES
      ('VT-AX5400', 'Bộ định tuyến Wi‑Fi 6 AX5400 băng tần kép', $1, true, $2),
      ('VT-SW24P', 'Thiết bị chuyển mạch 24 cổng PoE+ quản lý được', $1, true, $2),
      ('VT-CAT6-305', 'Cáp mạng Cat6 UTP lõi đồng (thùng 305 m)', $1, false, $2)
      ON CONFLICT (part_number) DO NOTHING`, [pcs, brand]);
    const product = async (pn: string) => (await one(`SELECT id FROM products WHERE part_number = $1`, [pn])).id as number;
    const products = [await product('VT-AX5400'), await product('VT-SW24P'), await product('VT-CAT6-305')];
    await ds.query(`INSERT INTO customers (code, name) VALUES ('KH-ANHDUONG', 'Công ty TNHH Thương mại Ánh Dương') ON CONFLICT (code) DO NOTHING`);
    await ds.query(`INSERT INTO suppliers (code, name) VALUES ('NCC-VIETTIEN', 'Công ty Cổ phần Phân phối Thiết bị Việt Tiến') ON CONFLICT (code) DO NOTHING`);
    const customer = (await one(`SELECT id FROM customers WHERE code = 'KH-ANHDUONG'`)).id;
    const supplier = (await one(`SELECT id FROM suppliers WHERE code = 'NCC-VIETTIEN'`)).id;
    await ds.query(`INSERT INTO tax_rates (code, name, rate) VALUES ('UAT-VAT10', 'Thuế GTGT 10%', 10) ON CONFLICT (code) DO NOTHING`);
    const taxRateId = (await one(`SELECT id FROM tax_rates WHERE code = 'UAT-VAT10'`)).id;
    await ds.query(`INSERT INTO payment_terms (code, name) VALUES ('UAT-30', 'Thanh toán 30 ngày sau khi nhận hàng') ON CONFLICT (code) DO NOTHING`);
    await ds.query(`INSERT INTO delivery_locations (code, name) VALUES ('UAT-HCM', 'Kho Quận 7, TP. Hồ Chí Minh') ON CONFLICT (code) DO NOTHING`);
    const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const poHeader = { expectedDeliveryDate: iso(14), supplierContractNumber: 'HĐNT-VT-2026/12',
      paymentTermId: (await one(`SELECT id FROM payment_terms WHERE code = 'UAT-30'`)).id,
      deliveryLocationId: (await one(`SELECT id FROM delivery_locations WHERE code = 'UAT-HCM'`)).id,
      description: 'Đơn đặt hàng thiết bị mạng cho dự án văn phòng Ánh Dương' };

    const session = randomUUID();
    const file = await sales.stageFile(admin, session, { originalname: 'hop-dong-anh-duong.pdf', mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n') });
    const quantities = [10, 6, 40];
    const names = ['Bộ định tuyến Wi‑Fi 6', 'Thiết bị chuyển mạch PoE', 'Cáp mạng Cat6'];
    const sc = await sales.create(admin, { requestKey: randomUUID(), intent: 'ACTIVATE', name: 'Trang bị hạ tầng mạng văn phòng Ánh Dương',
      customerId: customer, responsibleSalesUserId: salesUser.id, responsiblePmUserId: pm.id, contractDate: iso(0),
      externalNumber: 'HĐ-AD-' + randomUUID().slice(0, 6).toUpperCase(), file: { fileId: file.id, session },
      lines: names.map((itemName, i) => ({ itemCode: `AD-${i + 1}`, itemName, unitOfMeasureId: pcs, quantity: quantities[i] * 2 })) });
    const scLines: { id: number }[] = await ds.query(`SELECT id FROM sales_contract_lines WHERE sales_contract_id = $1 ORDER BY id`, [sc.id]);

    // INV2.6d: an IMPORT PO in USD (Test catalog gets USD if missing); prices per currency.
    await ds.query(`INSERT INTO currencies (code, name, exchange_rate, decimal_places) VALUES ('USD', 'Đô la Mỹ', 25400, 2) ON CONFLICT (code) DO NOTHING`);
    const usd = (await one(`SELECT id FROM currencies WHERE code = 'USD'`)).id;
    async function donePo(name: string, purchaseType: 'DOMESTIC' | 'IMPORT' = 'DOMESTIC', count = 3): Promise<{ id: number; documentNumber: string; lines: { id: number }[] }> {
      const prices = purchaseType === 'IMPORT' ? [180.5, 512.25, 126] : [4_500_000, 12_800_000, 3_200_000];
      const pr = await proc.createPurchaseRequisition(salesUser, sc.id, scLines.slice(0, count).map((l, i) => ({
        supplierId: supplier, taxRateId, unitPrice: String(prices[i]),
        salesContractLineId: l.id, productId: products[i], quantity: quantities[i] / (purchaseType === 'IMPORT' ? 2 : 1) })),
      undefined, undefined, undefined, { name, requisitionDate: iso(0), requiredDate: iso(30), ...(purchaseType === 'IMPORT' && { currencyId: usd }) });
      const prCtx = async (step: 'CREATE' | 'APPROVAL' | 'RECEIPT') => ({ version: (await proc.getPr(salesUser, pr.id)).version,
        round: (await proc.getPr(salesUser, pr.id)).approvalRound, step });
      const { approvers, receivers } = await proc.listPrCandidates(pr.id, salesUser, (await prCtx('CREATE')).version, {});
      const receiver = receivers.find(r => r.id === buyer.id) ?? receivers[0];
      if (!approvers.length || !receiver) throw new Error('Configure PR_APPROVE_SALES and PR_RECEIVE (seed:test-fixture)');
      await proc.submitPr(pr.id, salesUser, { ...await prCtx('CREATE'), approverId: approvers[0].id, receiverId: receiver.id });
      await proc.actOnPr(pr.id, (await identity.loadCurrentUser(approvers[0].id))!, 'approve', await prCtx('APPROVAL'));
      await proc.actOnPr(pr.id, (await identity.loadCurrentUser(receiver.id))!, 'receive', await prCtx('RECEIPT'));
      const prLines: { id: number; quantity: string }[] = await ds.query(
        `SELECT id, quantity FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [pr.id]);
      const po = await proc.createPurchaseOrder(buyer, supplier, prLines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity) })), { ...poHeader, purchaseType });
      const ctx = async () => { const d = await proc.getPo(buyer, po.id); return { version: d.version, round: d.approvalRound, step: currentStep(d.approvalStatus) }; };
      await proc.submitPo(po.id, buyer, { ...await ctx(), approverId: poApprover.id });
      await proc.actOnPo(po.id, poApprover, 'approve', await ctx());
      await proc.actOnPo(po.id, buyer, 'confirm', await ctx());
      const detail = await proc.getPo(buyer, po.id);
      return { id: po.id, documentNumber: detail.documentNumber, lines: detail.lines };
    }

    const grrCtx = async (id: number) => { const d = await grrs.get(buyer, id); return { version: d.version, round: d.approvalRound, step: grrStep(d.approvalStatus) }; };
    // GRR-DOCINFO-01: VAT invoice (DOMESTIC) or commercial invoice + customs declaration (IMPORT).
    const vatInvoice = (n: number) => ({ invoiceNumber: `000${1230 + n}`, invoiceSeries: '1C26TVT', invoiceDate: iso(-1) });
    const importDocs = { invoiceNumber: 'CI-VT-2026-118', invoiceDate: iso(-5), hasCustomsDeclaration: true,
      customsDeclarationNumber: '106912345670', customsDeclarationDate: iso(-2), customsTypeCode: 'A11' };
    let invoices = 0;
    async function grr(po: { id: number; lines: { id: number }[] }, picks: [number, number][], state: 'DRAFT' | 'WAITING' | 'REJECTED' | 'APPROVED', docs: object = vatInvoice(invoices++)) {
      const doc = await grrs.create(buyer, po.id, { ...docs, warehouseId: hcm, lines: picks.map(([i, quantity]) => ({ sourceLineId: po.lines[i].id, quantity })) });
      if (state === 'DRAFT') return doc;
      await grrs.submit(doc.id, buyer, { ...await grrCtx(doc.id), approverId: grrApprover.id });
      if (state === 'REJECTED') await grrs.act(doc.id, grrApprover, 'reject', await grrCtx(doc.id), 'Thiếu biên bản giao hàng có chữ ký của nhà cung cấp');
      if (state === 'APPROVED') await grrs.act(doc.id, grrApprover, 'approve', await grrCtx(doc.id));
      return doc;
    }

    const first = await donePo('Mua thiết bị mạng đợt 1 – văn phòng Ánh Dương');
    const second = await donePo('Mua thiết bị mạng đợt 2 – văn phòng Ánh Dương');
    const candidates = await grrs.newCandidates(buyer, hcm, { candidateId: grrApprover.id });
    if (!candidates.approvers?.length) throw new Error('Configure GRR_APPROVE at HCM with the warehouse user (seed:test-fixture)');
    const created = [
      await grr(first, [[0, 3]], 'DRAFT'),
      await grr(first, [[2, 15]], 'WAITING'),
      await grr(first, [[1, 2], [2, 5]], 'REJECTED'),
      await grr(first, [[0, 4], [2, 10]], 'APPROVED'),
    ];
    // INV2.6d: IMPORT PO in USD; the waiting GRR has documents but no duty/VAT yet (the approver completes them on Duyệt).
    const imported = await donePo('Nhập khẩu thiết bị mạng – văn phòng Ánh Dương', 'IMPORT', 2);
    created.push(await grr(imported, [[0, 3]], 'WAITING', importDocs), await grr(imported, [[1, 1]], 'DRAFT', { invoiceNumber: 'CI-VT-2026-119' }));
    console.log(`GRR UAT ready (${(buyer as CurrentUser).username} / ${grrApprover.username}): ${first.documentNumber} (held), `
      + `${second.documentNumber} (open); ${created.map(d => d.documentNumber).join(', ')}`);
  } finally {
    await app.close();
  }
}

void main();
