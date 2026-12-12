import 'reflect-metadata';
import './env';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { IdentityService } from '../modules/identity/auth';
import { GrService } from '../modules/inbound/gr.service';
import { currentStep as grStep } from '../modules/inbound/gr-workflow';
import { ProcurementService } from '../modules/procurement/procurement.service';
import { currentStep } from '../modules/procurement/po-workflow';
import { currentStep as grrStep } from '../modules/inbound/grr-workflow';
import { GrrService } from '../modules/inbound/grr.service';
import { SalesContractsService } from "../modules/sales-contracts/sales-contracts.service";
import { env } from './env';

/**
 * Demo data via the real services (same rules as the API). Requires `pnpm seed`, the demo Sales user in
 * SC_RESPONSIBLE_SALES, eligible users in PR_APPROVE_SALES and PR_RECEIVE, and the approver in PO_APPROVE and in GRR_APPROVE at the HCM branch. Each run creates:
 *  - HĐ (ACTIVE) with a contract file and two lines (products are mapped on the PR),
 *  - PR → PO (DONE: approved, then confirmed by its creator) → GRR (APPROVED) ready for a GR in the UI,
 *  - plus a second GRR received by an APPROVED GR (stock + SNs in HCM), ready for GIR → GI in the UI.
 * --inventory-uat seeds a distinct PN and two priced import lots for INV3.1 on the Test database.
 * --inventory-recall-uat seeds one independent bulk receipt for INV3.2 on the Test database.
 */
async function main() {
  const recallUat = process.argv.includes('--inventory-recall-uat');
  if (recallUat) {
    const databaseUrl = env('DATABASE_URL');
    const target = new URL(databaseUrl);
    if (databaseUrl !== env('TEST_DATABASE_URL') || target.pathname !== '/mini_erp_test'
      || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
      throw new Error('Inventory recall fixtures require the local PostgreSQL Test database');
    }
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const ds = app.get(DataSource);
    const [{ database }] = await ds.query('SELECT current_database() AS database');
    if (database !== 'mini_erp_test') throw new Error('Demo fixtures require mini_erp_test');
    const inventoryUat = process.argv.includes('--inventory-uat');
    const cablePn = recallUat ? 'CB-INV32-RECALL' : inventoryUat ? 'CB-INV31-CAT6' : 'CB-CAT6-305';
    const cableName = recallUat ? 'Cáp mạng Cat6 kiểm thu hồi PNK' : inventoryUat
      ? 'Cáp mạng Cat6 lõi đồng dùng cho hệ thống mạng văn phòng (thùng 305m)' : 'Cáp mạng Cat6 (thùng 305m)';
    if ((inventoryUat || recallUat) && (await ds.query('SELECT 1 FROM products WHERE part_number = $1', [cablePn])).length) {
      throw new Error(`Fixture ${cablePn} already exists. Use the existing UAT data.`);
    }
    const identity = app.get(IdentityService);
    const proc = app.get(ProcurementService);
    const inbound = app.get(GrService);
    const sales = app.get(SalesContractsService);
    const grrs = app.get(GrrService);
    const approvedGrr = async (poId: number, lines: { id: number; quantity: string }[], exchangeRate?: string) => {
      const grr = await grrs.create(creator, poId, { warehouseId: hcm, // GRR-DOCINFO-01: invoice required to submit (INV2.6d)
        invoiceNumber: '0000123', invoiceDate: '2026-12-01',
        ...(exchangeRate ? { exchangeRate, importVatAmount: '80000', customsDeclarationNumber: '106000123450',
          customsDeclarationDate: '2026-12-01', customsTypeCode: 'A11' } : { invoiceSeries: '1C26TAA' }),
        lines: lines.map(l => ({ sourceLineId: l.id, quantity: Number(l.quantity), ...(exchangeRate && { importDutyAmount: '1' }) })) });
      const context = async () => {
        const doc = await grrs.get(creator, grr.id);
        return { version: doc.version, round: doc.approvalRound, step: grrStep(doc.approvalStatus) };
      };
      const { approvers } = await grrs.candidates(creator, grr.id, (await context()).version, undefined, { candidateId: approver.id });
      if (!approvers.length) throw new Error('Configure GRR_APPROVE at the HCM branch with the approver before running demo seed');
      await grrs.submit(grr.id, creator, { ...await context(), approverId: approver.id });
      await grrs.act(grr.id, approver, 'approve', await context());
      return grr;
    };

    const userId = async (username: string) => (await ds.query(`SELECT id FROM users WHERE username = $1`, [username]))[0].id as number;
    const creator = (await identity.loadCurrentUser(await userId(env('SEED_ADMIN_USERNAME'))))!;
    const approver = (await identity.loadCurrentUser(await userId(env('SEED_APPROVER_USERNAME'))))!;
    const one = async (sql: string, params: unknown[]) => (await ds.query(sql, params))[0];

    const [{ id: pcs }] = await ds.query(`SELECT id FROM units_of_measure WHERE code = 'PCS'`);
    const [{ id: hcm }] = await ds.query(`SELECT id FROM warehouses WHERE code = 'HCM'`);
    const usd = inventoryUat ? await one(`INSERT INTO currencies (code, name, exchange_rate, decimal_places)
      VALUES ('USD', 'Đô la Mỹ', 25400, 2) ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code RETURNING id`, []) : undefined;
    await ds.query(`INSERT INTO brands (code, name) VALUES ('DEMO', 'Demo brand') ON CONFLICT (code) DO NOTHING`);
    const brand = (await one(`SELECT id FROM brands WHERE code = 'DEMO'`, [])).id;
    await ds.query(`INSERT INTO products (part_number, name, unit_of_measure_id, is_serial_tracked, brand_id) VALUES
      ('RT-AX3000', 'Router Wi-Fi AX3000', $1, true, $2), ($3, $4, $1, false, $2)
      ON CONFLICT (part_number) DO NOTHING`, [pcs, brand, cablePn, cableName]);
    const router = (await one(`SELECT id FROM products WHERE part_number = 'RT-AX3000'`, [])).id;
    const cable = (await one(`SELECT id FROM products WHERE part_number = $1`, [cablePn])).id;
    await ds.query(`INSERT INTO customers (code, name) VALUES ('KH-DEMO', 'Công ty Demo') ON CONFLICT (code) DO NOTHING`);
    await ds.query(`INSERT INTO suppliers (code, name) VALUES ('NCC-DEMO', 'Nhà cung cấp Demo') ON CONFLICT (code) DO NOTHING`);
    const customer = (await one(`SELECT id FROM customers WHERE code = 'KH-DEMO'`, [])).id;
    const supplier = (await one(`SELECT id FROM suppliers WHERE code = 'NCC-DEMO'`, [])).id;

    await ds.query(`INSERT INTO tax_rates (code, name, rate) VALUES ('DEMO-ZERO', 'Demo zero tax', 0) ON CONFLICT (code) DO NOTHING`);
    const taxRateId = (await one("SELECT id FROM tax_rates WHERE code = 'DEMO-ZERO'", [])).id;
    const prPricing = { supplierId: supplier, taxRateId, unitPrice: '100000' };
    // OA6.5b F05: demo PRs carry their business dates (requisition today, goods needed in 30 days).
    const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const prDates = { requisitionDate: iso(0), requiredDate: iso(30) };
    // PO4: a PO is submitted only with delivery date, payment term and delivery location (spec §6).
    await ds.query(`INSERT INTO payment_terms (code, name) VALUES ('DEMO-30', 'Thanh toán 30 ngày') ON CONFLICT (code) DO NOTHING`);
    await ds.query(`INSERT INTO delivery_locations (code, name) VALUES ('DEMO-HCM', 'Kho HCM') ON CONFLICT (code) DO NOTHING`);
    const poHeader = { expectedDeliveryDate: iso(14), paymentTermId: (await one("SELECT id FROM payment_terms WHERE code = 'DEMO-30'", [])).id,
      deliveryLocationId: (await one("SELECT id FROM delivery_locations WHERE code = 'DEMO-HCM'", [])).id };
    const completePo = async (id: number) => {
      const context = async () => {
        const po = await proc.getPo(creator, id);
        return { version: po.version, round: po.approvalRound, step: currentStep(po.approvalStatus) };
      };
      const { approvers } = await proc.poCandidates(creator, id, (await context()).version, { candidateId: approver.id });
      if (!approvers.length) throw new Error('Configure PO_APPROVE with the approver before running demo seed');
      await proc.submitPo(id, creator, { ...await context(), approverId: approver.id });
      await proc.actOnPo(id, approver, 'approve', await context());
      await proc.actOnPo(id, creator, 'confirm', await context());
    };

    const salesUser = await identity.loadCurrentUser(await userId('sales'));
    if (!salesUser) throw new Error('Seed the active demo Sales user first');
    async function processPr(id: number) {
      const draft = await proc.getPr(salesUser!, id);
      const { approvers, receivers } = await proc.listPrCandidates(id, salesUser!, draft.version, {});
      if (!approvers.length || !receivers.length) throw new Error('Configure PR_APPROVE_SALES and PR_RECEIVE before running demo seed');
      const getContext = async (step: 'CREATE' | 'APPROVAL' | 'RECEIPT') => {
        const pr = await proc.getPr(salesUser!, id);
        return { version: pr.version, round: pr.approvalRound, step };
      };
      const approverId = approvers[0].id;
      const receiverId = receivers[0].id;
      await proc.submitPr(id, salesUser!, { ...await getContext('CREATE'), approverId, receiverId });
      await proc.actOnPr(id, (await identity.loadCurrentUser(approverId))!, 'approve', await getContext('APPROVAL'));
      await proc.actOnPr(id, (await identity.loadCurrentUser(receiverId))!, 'receive', await getContext('RECEIPT'));
    }
    // OA6.2: activation needs the contract file, staged and claimed like any upload.
    const session = randomUUID();
    const contractFile = await sales.stageFile(creator, session, { originalname: 'hop-dong-demo.pdf', mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n') });
    // OA6.5a: created and activated in one save (Chốt from the Create page); the PM must be in SC_RESPONSIBLE_PM.
    const sc = await sales.create(creator, { requestKey: randomUUID(), intent: 'ACTIVATE', name: 'Cung cấp thiết bị mạng văn phòng (demo)',
      customerId: customer, responsibleSalesUserId: salesUser.id, responsiblePmUserId: await userId('pm'),
      contractDate: new Date().toISOString().slice(0, 10), externalNumber: 'HD-DEMO-' + randomUUID().slice(0, 8).toUpperCase(), file: { fileId: contractFile.id, session }, lines: [
        { itemCode: 'RT-AX3000', itemName: 'Router Wi-Fi AX3000', unitOfMeasureId: pcs, quantity: 3 },
        { itemCode: 'CB-CAT6', itemName: 'Cáp mạng Cat6', unitOfMeasureId: pcs, quantity: inventoryUat ? 6 : 2 },
      ] });
    const scLines = await ds.query(`SELECT id FROM sales_contract_lines WHERE sales_contract_id = $1 ORDER BY id`, [sc.id]);
    const pr = await proc.createPurchaseRequisition(salesUser, sc.id, [
      ...(recallUat ? [] : [{ ...prPricing, salesContractLineId: scLines[0].id, productId: router, quantity: 3 }]),
      { ...prPricing, salesContractLineId: scLines[1].id, productId: cable, quantity: 2 },
    ], undefined, undefined, undefined, { name: 'Demo purchase requisition', ...prDates });
    await processPr(pr.id);
    const prLines = await ds.query(`SELECT id, quantity FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [pr.id]);
    const po = await proc.createPurchaseOrder(creator, supplier, prLines.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })), poHeader);
    await completePo(po.id);
    const poLines = await ds.query(`SELECT id, quantity FROM purchase_order_lines WHERE purchase_order_id = $1 ORDER BY id`, [po.id]);
    const receive = async (grrId: number) => {
      const gr = await inbound.create(creator, grrId);
      const details: { id: number }[] = await ds.query(
        `SELECT d.id FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id
           WHERE l.goods_receipt_id = $1 AND l.product_id = $2 ORDER BY d.id`,
        [gr.id, router],
      );
      const tag = gr.documentNumber.slice(-6);
      if (details.length) await inbound.declareDetails(gr.id, creator, 1, details.map((d, i) => ({ id: d.id, serialNumber: `AX-${tag}-${i + 1}` })));
      // INV2.7: the approver (GR_REVIEW and GR_APPROVE at HCM by the Test fixture) reviews and approves (INV-Q04).
      const context = async (user: typeof creator) => {
        const doc = await inbound.get(user, gr.id);
        return { version: doc.version, round: doc.approvalRound, step: grStep(doc.approvalStatus) };
      };
      await inbound.submit(gr.id, creator, { ...await context(creator), reviewerId: approver.id, approverId: approver.id });
      await inbound.review(gr.id, approver, await context(approver), []);
      await inbound.approve(gr.id, approver, await context(approver));
      return gr;
    };

    const grr = await approvedGrr(po.id, poLines);
    if (recallUat) {
      const receipt = await receive(grr.id);
      console.log('INV3.2 recall fixture:', cablePn, receipt.documentNumber, receipt.id);
      return;
    }

    // A second chain (PR → PO → GRR → GR APPROVED) puts stock + SNs in HCM for GIR → GI; the first GRR stays open for the GR UI.
    const stockPr = await proc.createPurchaseRequisition(salesUser, sc.id, [
      { ...prPricing, salesContractLineId: scLines[0].id, productId: router, quantity: 3 },
      { ...prPricing, salesContractLineId: scLines[1].id, productId: cable, quantity: inventoryUat ? 6 : 2,
        ...(inventoryUat && { unitPrice: '10.0049' }) },
    ], undefined, undefined, undefined, { name: 'Demo purchase requisition', ...prDates, ...(usd && { currencyId: usd.id }) });
    await processPr(stockPr.id);
    const spl = await ds.query(`SELECT id, quantity FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [stockPr.id]);
    const stockPo = await proc.createPurchaseOrder(creator, supplier, spl.map((l: { id: number; quantity: string }) => ({ sourceLineId: l.id, quantity: Number(l.quantity) })),
      { ...poHeader, ...(inventoryUat && { purchaseType: 'IMPORT' as const }) });
    await completePo(stockPo.id);
    const sol: { id: number; quantity: string; product_id: number }[] = await ds.query(`SELECT pol.id, pol.quantity, prl.product_id
      FROM purchase_order_lines pol JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
      WHERE pol.purchase_order_id = $1 ORDER BY pol.id`, [stockPo.id]);
    const stockGrr = await approvedGrr(stockPo.id, inventoryUat
      ? sol.map(line => line.product_id === cable ? { ...line, quantity: '3' } : line) : sol, inventoryUat ? '25000.54' : undefined);
    const gr = await receive(stockGrr.id);
    console.log(`Demo ready: ${sc.documentNumber} (ACTIVE, PM + file); ${grr.documentNumber} APPROVED for a GR; ${gr.documentNumber} APPROVED (stock in HCM)`);
    if (inventoryUat) {
      const bulk = sol.find(line => line.product_id === cable)!;
      const next = await approvedGrr(stockPo.id, [{ id: bulk.id, quantity: '3' }], '25001.54');
      const second = await receive(next.id);
      console.log(`INV3.1: HCM · ${cablePn} · ${gr.documentNumber} (${gr.id}) · ${second.documentNumber} (${second.id})`);
    }
  } finally {
    await app.close();
  }
}

void main();
