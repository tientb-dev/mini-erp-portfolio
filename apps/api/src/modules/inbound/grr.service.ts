import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { assertSerialQuantities } from '../../common/quantity';
import type { ProductChangeDto } from '../../common/dto';
import type { CurrentUser } from '../identity/auth';
import { DataScope, ScopeSource, assertCanAct, assertCanRead, canAccessDraft, hasPermission, inScope, loadDataScope, matchesDraft,
  scopeFilter } from '../identity/data-scope';
import { canViewPrice, grantRole } from '../identity/authorization';
import { CatalogFacade } from '../master-data/catalog.facade';
import { ProductUsage } from '../master-data/product-usage';
import { ProcurementFacade } from '../procurement/procurement.service';
import { heldSql } from '../procurement/po-open';
import type { CandidatePage } from '../procurement/pr-candidates';
import { readSnapshot } from '../sales-contracts/sales-contracts.service';
import { ActionContext } from '../workflow/action-context';
import { assignedUsers } from '../workflow/assigned-users';
import { documentPage, insertNote, latestRoundActivity } from '../document-records/document-records';
import { DossierDocuments } from '../document-dossier/dossier-documents';
import { dossierTemplate, snapshotDocumentDossier } from '../document-dossier/dossier-snapshot';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import * as flow from './grr-workflow';
import * as fin from './grr-finance';

export const GRR_VIEW = 'GRR.VIEW';
const GRR_CREATE = 'GRR.CREATE';
const GR_VIEW = 'GR.VIEW';
const GR_CREATE = 'GR.CREATE';
const GRR_DOSSIER = 'GRR.DOSSIER_MANAGE';
const GRR_ACTIONS = [GRR_CREATE, 'GRR.APPROVE', 'GRR.REASSIGN'];
/** QTY-001 on the GRR line's main product (set from the PO or by the mapping on this GRR). */
const GRR_SERIAL_LINES = 'FROM goods_receipt_request_lines l JOIN products p ON p.id = l.product_id WHERE l.goods_receipt_request_id = $1';

/** Data Scope of GR (04 §Quyền ĐNNK và PNK): A/C/W columns and ASSIGNED on the round nodes (INV2.7, as GRR). */
export const grSource = (alias = 'd'): ScopeSource => ({
  from: `goods_receipts ${alias}`, id: `${alias}.id`,
  cols: {
    creator: `${alias}.created_by`, warehouse: `${alias}.warehouse_id`,
    assigned: `:uid IN (${assignedUsers('GR', alias)})`,
  },
});

/** Data Scope of GRR (04 §Quyền ĐNNK và PNK): A/C/W columns and ASSIGNED as PO4 Refinement on the round nodes. */
export const GRR_SOURCE: ScopeSource = {
  from: 'goods_receipt_requests d', id: 'd.id',
  cols: { creator: 'd.created_by', warehouse: 'd.warehouse_id', assigned: `:uid IN (${assignedUsers('GRR', 'd')})` },
};

/** ĐNNK `d` is a PNK source (GR-AUTH-01, GR-01): APPROVED, no GR that is not canceled. List filter `eligibleFor=GR`. */
export const GR_SOURCE_OPEN = `d.approval_status = 'APPROVED'
  AND NOT EXISTS (SELECT 1 FROM goods_receipts r WHERE r.goods_receipt_request_id = d.id AND r.approval_status <> 'CANCELED')`;
type GrrListRow = { approvalStatus: string; warehouseId: number; creatorInScope: boolean; hasChildren: boolean } & Record<string, unknown>;

const dossierChanged = (d?: DossierUpdate): d is DossierUpdate => Boolean(d && (d.rows.length || d.added?.length || d.removed?.length));

export interface SourceLineInput extends fin.GrrLineFinance { id?: number; sourceLineId: number; quantity: number; productChange?: ProductChangeDto }
export interface GrrSave extends fin.GrrDocInfo, fin.GrrHeaderFinance {
  warehouseId?: number; lines: SourceLineInput[]; draftApproverId?: number | null; submitApproverId?: number; dossier?: DossierUpdate | NewDossierUpdate;
  /** INB-DESC-01: omitted = unchanged, blank or null = cleared. */ description?: string | null;
}
/** Approve payload (GRR-FIN-07, ADR-0020 §11): only the finance fields allowed for the purchase type, by GRR line id. */
export interface GrrApproveFinance extends fin.GrrHeaderFinance { lines?: (fin.GrrLineFinance & { id: number })[] }

/** INB-DESC-01: the ĐNNK's own Diễn giải (never copied from the PO). */
const writeDescription = (m: EntityManager, id: number, description?: string | null) => description === undefined ? undefined
  : m.query('UPDATE goods_receipt_requests SET description = $2 WHERE id = $1', [id, description?.trim() || null]);

async function assertReadablePo(m: EntityManager, s: DataScope, poId: number) {
  if (!(await ProcurementFacade.readablePoIds(m, s, [poId])).has(poId)) throw new NotFoundException('PO not found');
}

/** ĐNNK (03 §1, §2a, §2c): Common Document and Workflow, PO quantity reservation from Draft (INV-Q12). */
@Injectable()
export class GrrService {
  constructor(private readonly ds: DataSource, private readonly dossiers: DossierDocuments) {}

  /** Create screen source: the PO header and its lines with Còn được lập > 0 (I-GRR-16, I-GRR-19). Unreadable PO → 404. */
  poLinesAvailable(user: CurrentUser, purchaseOrderId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertReadablePo(m, scope, purchaseOrderId);
      const [po] = await m.query(`SELECT d.id, d.document_number AS "documentNumber", d.supplier_name AS "supplierName",
        d.approval_status AS "approvalStatus", d.supplier_contract_number AS "supplierContractNumber", d.order_date::text AS "orderDate",
        d.purchase_type AS "purchaseType"
        FROM purchase_orders d WHERE d.id = $1`, [purchaseOrderId]);
      const lines = (await this.withAvailability(m, purchaseOrderId, null)).filter(line => Number(line.remaining) > 0);
      // PRICE-AUTH-03: the PO price defaults of the new GRR follow GRR.VIEW_PRICE (the target document), not PO.VIEW_PRICE.
      const price = canViewPrice(user, 'GRR');
      const finance = price ? (await m.query(`SELECT currency_code AS "currencyCode", currency_decimal_places AS "currencyDecimalPlaces",
          trim_scale(exchange_rate) AS "exchangeRate" FROM purchase_orders WHERE id = $1`, [purchaseOrderId]))[0] : null;
      const linePrices = price ? new Map((await m.query(`SELECT id, trim_scale(unit_price) AS "unitPrice", trim_scale(tax_rate) AS "taxRate"
          FROM purchase_order_lines WHERE purchase_order_id = $1`, [purchaseOrderId])).map(({ id, ...row }: { id: number }) => [id, row])) : null;
      const priced = lines.map(line => (linePrices ? { ...line, finance: linePrices.get(line.id) ?? null } : line));
      return { purchaseOrder: { ...po, finance }, lines: this.withVisiblePrReferences(priced), canViewPrice: price, canEditFinance: price,
        creatorRole: (await grantRole(m, user.id, GRR_CREATE))?.role ?? null };
    });
  }

  /** PO lines with Đặt mua / Còn được lập, plus what GRR `grrId` holds itself (03 §2c). Only DONE POs return lines. */
  private async withAvailability(m: EntityManager, poId: number, grrId: number | null) {
    const source = await ProcurementFacade.poProductsForReceipt(m, poId);
    const rows: { id: number; remaining: string; own: string; ordered: string }[] = await m.query(`SELECT l.id, l.quantity AS ordered, l.quantity - ${heldSql('l.id')} AS remaining,
        COALESCE((SELECT SUM(gl.quantity) FROM goods_receipt_request_lines gl WHERE gl.purchase_order_line_id = l.id
          AND gl.goods_receipt_request_id = $2), 0) AS own
      FROM purchase_order_lines l WHERE l.purchase_order_id = $1`, [poId, grrId]);
    const byId = new Map(rows.map(row => [row.id, row]));
    return source.map(line => ({ ...line, remaining: byId.get(line.id)!.remaining, own: byId.get(line.id)!.own, ordered: byId.get(line.id)!.ordered }));
  }

  // ---------- Save ----------

  /** GRR from one DONE PO and one active warehouse (GRR-01); lines inherit the PO line UoM; the reservation starts here. */
  create(user: CurrentUser, purchaseOrderId: number, dto: GrrSave & { warehouseId: number }) {
    wf.assertUniqueSourceLines(dto.lines.map(line => line.sourceLineId));
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      await assertReadablePo(m, s, purchaseOrderId);
      const draft = { creatorId: user.id, warehouseId: dto.warehouseId };
      // Creator need not belong to the warehouse (BA-01); the new GRR must be in their CREATE and VIEW scope.
      if (!canAccessDraft(s, GRR_VIEW, GRR_CREATE, draft)) throw new ForbiddenException(`Missing permission: ${GRR_CREATE}`);
      await CatalogFacade.assertInboundWarehouse(m, dto.warehouseId);
      const [po] = await m.query('SELECT approval_status, purchase_type, currency_code FROM purchase_orders WHERE id = $1 FOR SHARE', [purchaseOrderId]);
      if (po.approval_status !== 'DONE') throw new BusinessError('PO_SOURCE_NOT_DONE', 'GRR requires a DONE PO');
      fin.assertFinanceRequest(user, po.purchase_type, po.currency_code, dto, dto.lines);
      const changes = dossierChanged(dto.dossier);
      const template = await dossierTemplate(m, 'GRR');
      if (changes) {
        if (!matchesDraft(s, GRR_DOSSIER, draft)) throw new ForbiddenException(`Missing permission: ${GRR_DOSSIER}`);
        if ((dto.dossier as NewDossierUpdate).revision !== template.revision) {
          throw new BusinessError('PR_DOSSIER_TEMPLATE_CHANGED', 'Dossier configuration has changed', HttpStatus.CONFLICT);
        }
      }
      const number = await wf.nextDocumentNumber(m, 'GRR');
      // GRR-FIN-02/04: the exchange rate starts as the PO rate and is not refreshed from the currency catalog.
      const [grr] = await m.query(`INSERT INTO goods_receipt_requests (document_number, purchase_order_id, warehouse_id, created_by, exchange_rate)
        SELECT $1, $2, $3, $4, exchange_rate FROM purchase_orders WHERE id = $2 RETURNING id`, [number, purchaseOrderId, dto.warehouseId, user.id]);
      await fin.writeDocInfo(m, grr.id, dto);
      await writeDescription(m, grr.id, dto.description);
      await fin.writeExchangeRate(m, grr.id, dto.exchangeRate);
      await this.writeLines(m, grr.id, purchaseOrderId, dto.lines, user.id);
      await fin.writeImportVat(m, grr.id, dto.importVatAmount);
      await snapshotDocumentDossier(m, 'GRR', grr.id, user.id, template.rows);
      if (changes) await this.writeDossier(m, grr.id, user.id, this.dossierContext('new', dto.dossier!.sessionKey), dto.dossier!, true);
      if (dto.submitApproverId) await this.submitLocked(m, user, await flow.lock(m, grr.id), dto.submitApproverId);
      else if (dto.draftApproverId !== undefined) await flow.saveDraftApprover(m, await flow.lock(m, grr.id), dto.draftApproverId);
      return { id: grr.id as number, documentNumber: number };
    });
  }

  /**
   * Creator edits a DRAFT/REJECTED GRR: warehouse (GRR-WF-03), line quantities, removed or re-added PO lines; the PO stays.
   * Σ GRR ≤ PO is re-checked under the PO line locks; reducing or removing a line releases the difference on commit.
   */
  update(user: CurrentUser, id: number, version: number, dto: GrrSave) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      await assertCanAct(m, s, GRR_VIEW, GRR_CREATE, GRR_SOURCE, id);
      const doc = await flow.lock(m, id);
      wf.assertEditable(doc, user, version);
      wf.assertUniqueSourceLines(dto.lines.map(line => line.sourceLineId));
      const { type, currencyCode } = await fin.purchaseTypeOf(m, id);
      fin.assertFinanceRequest(user, type, currencyCode, dto, dto.lines);
      if (dossierChanged(dto.dossier) && !await this.canManageDossier(m, s, id)) throw new ForbiddenException(`Missing permission: ${GRR_DOSSIER}`);
      const warehouseId = dto.warehouseId ?? doc.warehouse_id;
      const warehouseChanged = warehouseId !== doc.warehouse_id;
      if (warehouseChanged) {
        if (!canAccessDraft(s, GRR_VIEW, GRR_CREATE, { creatorId: doc.created_by, warehouseId })) {
          throw new ForbiddenException(`Missing permission: ${GRR_CREATE}`);
        }
        await m.query('UPDATE goods_receipt_requests SET warehouse_id = $2 WHERE id = $1', [id, warehouseId]);
        doc.warehouse_id = warehouseId;
      }
      await CatalogFacade.assertInboundWarehouse(m, warehouseId); // GRR-01 on every edit, changed warehouse or not
      const [{ purchase_order_id: poId }] = await m.query('SELECT purchase_order_id FROM goods_receipt_requests WHERE id = $1', [id]);
      await assertReadablePo(m, s, poId);
      await this.checkSource(m, id);
      await fin.writeDocInfo(m, id, dto);
      await writeDescription(m, id, dto.description);
      // GRR-FIN-08 runs for every writer, with or without GRR.VIEW_PRICE: rate first, then lines, then the header VAT.
      await fin.writeExchangeRate(m, id, dto.exchangeRate);
      const kept = dto.lines.flatMap(l => (l.id ? [l.id] : []));
      const [{ removed }] = await m.query(`SELECT count(*)::int AS removed FROM goods_receipt_request_lines
        WHERE goods_receipt_request_id = $1 AND id <> ALL($2::int[])`, [id, kept]);
      await wf.deleteOmittedLines(m, 'goods_receipt_request_lines', 'goods_receipt_request_id', id, kept);
      if (await this.writeLines(m, id, poId, dto.lines, user.id) || removed) await fin.resetImportVat(m, id);
      await fin.writeImportVat(m, id, dto.importVatAmount);
      if (dossierChanged(dto.dossier)) {
        await snapshotDocumentDossier(m, 'GRR', id, user.id);
        await this.writeDossier(m, id, user.id, this.dossierContext(id, dto.dossier.sessionKey), dto.dossier);
      }
      await wf.markEdited(m, 'GRR', id, user.id);
      if (dto.submitApproverId) await this.submitLocked(m, user, await flow.lock(m, id), dto.submitApproverId);
      else if (dto.draftApproverId !== undefined || warehouseChanged) {
        await flow.saveDraftApprover(m, doc, dto.draftApproverId === undefined ? doc.draft_approver_id : dto.draftApproverId, warehouseChanged);
      }
    });
  }

  /** Returns true when a line was added or a quantity changed (GRR-FIN-08: the caller resets the header import VAT). */
  private async writeLines(m: EntityManager, grrId: number, poId: number, lines: SourceLineInput[], userId: number) {
    const sources = new Map((await ProcurementFacade.poProductsForReceipt(m, poId, true)).map(line => [line.id, line]));
    let structural = false;
    for (const l of lines) {
      const source = sources.get(l.sourceLineId);
      if (!source) throw new BusinessError('SOURCE_LINE_MISMATCH', `PO line ${l.sourceLineId} does not belong to the PO`);
      let lineId: number;
      let before: { productId: number | null; partNumber: string };
      if (l.id) {
        const [old] = await m.query('SELECT quantity FROM goods_receipt_request_lines WHERE id = $1 AND goods_receipt_request_id = $2', [l.id, grrId]);
        const changed = old !== undefined && Number(old.quantity) !== l.quantity;
        structural ||= changed;
        // GRR-FIN-08: a quantity change clears that line's import duty; the domestic VAT rate stays.
        wf.assertLineUpdated(await m.query(`UPDATE goods_receipt_request_lines SET quantity = $4,
            import_duty_amount = CASE WHEN $5 THEN NULL ELSE import_duty_amount END
          WHERE id = $1 AND goods_receipt_request_id = $2 AND purchase_order_line_id = $3`, [l.id, grrId, l.sourceLineId, l.quantity, changed]), l.id);
        [before] = await m.query(`SELECT product_id AS "productId", product_snapshot->>'partNumber' AS "partNumber"
          FROM goods_receipt_request_lines WHERE id = $1`, [l.id]);
        lineId = l.id;
      } else {
        if (source.productId !== null) await ProductUsage.markUsed(m, source.productId, { stock: true, existingReference: true });
        // GRR-FIN-03: a DOMESTIC line starts with the PO line VAT rate (PQ09); IMPORT lines start undeclared (null ≠ 0).
        [{ id: lineId }] = await m.query(`INSERT INTO goods_receipt_request_lines (goods_receipt_request_id, purchase_order_line_id,
            unit_of_measure_id, quantity, product_id, product_snapshot, product_change_reason, tax_rate)
          SELECT $1,$2,$3,$4,$5,$6,$7, CASE WHEN po.purchase_type = 'DOMESTIC' THEN pol.tax_rate END
          FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.purchase_order_id WHERE pol.id = $2 RETURNING id`,
        [grrId, l.sourceLineId, source.uomId, l.quantity, source.productId,
          { partNumber: source.partNumber, productName: source.productName }, source.productChangeReason]);
        before = { productId: source.productId, partNumber: source.partNumber };
        structural = true;
      }
      await fin.writeLineFinance(m, grrId, lineId, l);
      if (l.productChange) {
        const snapshot = await ProcurementFacade.saveProductChange(m, { type: 'GRR', id: grrId, lineId,
          prLineId: source.prLineId, uomId: source.uomId, before, userId }, l.productChange);
        await m.query(`UPDATE goods_receipt_request_lines SET product_id = $2, product_snapshot = $3, product_change_reason = $4
          WHERE id = $1`, [lineId, snapshot.productId, snapshot, snapshot.productChangeReason]);
      }
    }
    await ProcurementFacade.releaseUnusedMappings(m, [...sources.values()].map(source => source.prLineId));
    await this.checkLimits(m, grrId);
    await assertSerialQuantities(m, GRR_SERIAL_LINES, [grrId]);
    return structural;
  }

  /**
   * GRR-LIMIT-01 (INV-Q12): Σ GRR lines not CANCELED per PO line ≤ PO line quantity, under FOR UPDATE on the PO lines (id
   * order) in the caller's transaction. This GRR counts with what it holds now, never twice.
   */
  private async checkLimits(m: EntityManager, grrId: number) {
    const rows: { id: number; quantity: string; held: string }[] = await m.query(`WITH locked AS (
        SELECT pol.id, pol.quantity FROM purchase_order_lines pol
         WHERE pol.id IN (SELECT purchase_order_line_id FROM goods_receipt_request_lines WHERE goods_receipt_request_id = $1)
         ORDER BY pol.id FOR UPDATE)
      SELECT l.id, l.quantity, ${heldSql('l.id')} AS held FROM locked l`, [grrId]);
    const over = rows.find(r => Number(r.held) > Number(r.quantity));
    if (over) {
      throw new BusinessError('QUANTITY_LIMIT_EXCEEDED',
        `GRR quantity exceeds what PO line ${over.id} still offers (${over.held} > ${over.quantity})`);
    }
  }

  /** Every line needs a main product whose UoM equals the line UoM (03 §1a). */
  private async checkProducts(m: EntityManager, grrId: number) {
    const [bad] = await m.query(`SELECT gl.id, gl.product_id FROM goods_receipt_request_lines gl LEFT JOIN products p ON p.id = gl.product_id
      WHERE gl.goods_receipt_request_id = $1 AND (p.id IS NULL OR p.unit_of_measure_id <> gl.unit_of_measure_id) ORDER BY gl.id LIMIT 1`, [grrId]);
    if (bad?.product_id === null) throw new BusinessError('GRR_LINE_NOT_MAPPED', `GRR line ${bad.id} requires a main product`);
    if (bad) throw new BusinessError('GRR_LINE_UOM_MISMATCH', `GRR line ${bad.id}: UoM differs from the product UoM`);
  }

  /** Source re-check (03 §7): the PO must still be DONE; shared lock against a concurrent PO recall/cancel. */
  private async checkSource(m: EntityManager, grrId: number) {
    const [po] = await m.query(`SELECT document_number, approval_status FROM purchase_orders
      WHERE id = (SELECT purchase_order_id FROM goods_receipt_requests WHERE id = $1) FOR SHARE`, [grrId]);
    if (po.approval_status !== 'DONE') throw new BusinessError('PO_SOURCE_NOT_DONE', `PO ${po.document_number} is no longer DONE`);
  }

  private async checkReady(m: EntityManager, id: number) {
    await this.checkSource(m, id);
    const [{ count }] = await m.query('SELECT count(*)::int AS count FROM goods_receipt_request_lines WHERE goods_receipt_request_id = $1', [id]);
    if (!count) throw new BusinessError('GRR_LINES_REQUIRED', 'Add at least one PO line');
    await this.checkLimits(m, id);
    await assertSerialQuantities(m, GRR_SERIAL_LINES, [id]);
    await this.checkProducts(m, id);
    await fin.assertDocInfo(m, id); // GRR-DOCINFO-01: required on submit, re-checked on approve
  }

  // ---------- Workflow ----------

  private async submitLocked(m: EntityManager, user: CurrentUser, doc: flow.GrrHeader, approverId: number,
    ctx: ActionContext = { version: doc.version, round: doc.approval_round, step: 'CREATE' }) {
    // GRR-01 re-checked on submit only: approving a GRR already submitted keeps working (existing documents, INV5.1a).
    await CatalogFacade.assertInboundWarehouse(m, doc.warehouse_id);
    await this.checkReady(m, doc.id);
    await flow.submit(m, doc, user, { ...ctx, approverId });
  }

  submit(id: number, user: CurrentUser, dto: ActionContext & { approverId: number }) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GRR_VIEW, GRR_CREATE, GRR_SOURCE, id);
      await this.submitLocked(m, user, await flow.lock(m, id), dto.approverId, dto);
    });
  }

  /** approve/reject: GRR.APPROVE; recall/cancel: GRR.CREATE (creator). Approve re-checks the reservation and the source. */
  act(id: number, user: CurrentUser, action: flow.GrrAction, ctx: ActionContext, reason?: string, finance?: GrrApproveFinance) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GRR_VIEW,
        action === 'approve' || action === 'reject' ? 'GRR.APPROVE' : GRR_CREATE, GRR_SOURCE, id);
      const doc = await flow.lock(m, id);
      if (action === 'approve' && doc.approval_status === 'WAITING_FOR_APPROVE') {
        // GRR-FIN-07 (ADR-0020 §11): finance written in the approval transaction; any later failure (assignment, version,
        // completeness) rolls it back with the status.
        if (finance) {
          const { type, currencyCode } = await fin.purchaseTypeOf(m, id);
          fin.assertFinanceRequest(user, type, currencyCode, finance, finance.lines ?? []);
          await fin.writeExchangeRate(m, id, finance.exchangeRate);
          for (const line of finance.lines ?? []) await fin.writeLineFinance(m, id, line.id, line);
          await fin.writeImportVat(m, id, finance.importVatAmount);
        }
        await this.checkReady(m, id);
        await fin.assertFinanceComplete(m, id);
      }
      const sourceIds: number[] = action === 'cancel' ? (await m.query(`SELECT pol.purchase_requisition_line_id AS id
        FROM goods_receipt_request_lines l JOIN purchase_order_lines pol ON pol.id = l.purchase_order_line_id
        WHERE l.goods_receipt_request_id = $1`, [id])).map((line: { id: number }) => line.id) : [];
      if (sourceIds.length) await ProcurementFacade.lockProductSources(m, sourceIds);
      await flow.decide(m, doc, user, action, reason, ctx, () => this.hasChildren(m, id));
      if (action === 'cancel') await ProcurementFacade.releaseUnusedMappings(m, sourceIds);
    });
  }

  reassign(id: number, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string }) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await flow.lock(m, id);
      await assertCanRead(m, s, GRR_VIEW, GRR_SOURCE, id);
      await flow.reassign(m, doc, user, dto, await this.scopedOn(m, s, id));
    });
  }

  reassignmentCandidates(id: number, user: CurrentUser, ctx: ActionContext, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      await assertCanRead(m, s, GRR_VIEW, GRR_SOURCE, id);
      const [doc] = await m.query('SELECT * FROM goods_receipt_requests WHERE id = $1', [id]);
      return flow.reassignmentCandidates(m, doc, user, await this.scopedOn(m, s, id), ctx, page);
    });
  }

  /** Approver picker of a saved GRR, for the warehouse it will have (`warehouseId`, GRR-WF-03); creator, DRAFT/REJECTED, `version`. */
  candidates(user: CurrentUser, id: number, version: number, warehouseId: number | undefined, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      await assertCanAct(m, await loadDataScope(m, user.id), GRR_VIEW, GRR_CREATE, GRR_SOURCE, id);
      const [doc]: flow.GrrHeader[] = await m.query('SELECT * FROM goods_receipt_requests WHERE id = $1', [id]);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      const [{ assignees }] = await m.query(`SELECT ARRAY(${assignedUsers('GRR', 'd')}) AS assignees FROM goods_receipt_requests d WHERE d.id = $1`, [id]);
      const { items, total } = await flow.grrCandidates(m, { creatorId: doc.created_by, warehouseId: warehouseId ?? doc.warehouse_id, assigneeIds: assignees }, page);
      return { approvers: items, approverTotal: total };
    });
  }

  /** Approver picker before the first save: the projected GRR of this creator and warehouse. */
  newCandidates(user: CurrentUser, warehouseId: number, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const draft = { creatorId: user.id, warehouseId };
      if (!canAccessDraft(await loadDataScope(m, user.id), GRR_VIEW, GRR_CREATE, draft)) throw new ForbiddenException(`Missing permission: ${GRR_CREATE}`);
      const { items, total } = await flow.grrCandidates(m, draft, page);
      return { approvers: items, approverTotal: total };
    });
  }

  private async scopedOn(m: EntityManager, s: DataScope, id: number) {
    const hits: string[] = [];
    for (const p of GRR_ACTIONS) if (hasPermission(s, p) && await inScope(m, s, p, GRR_SOURCE, id)) hits.push(p);
    return hits;
  }

  private async hasChildren(m: EntityManager, id: number) {
    return (await m.query(`SELECT 1 FROM goods_receipts WHERE goods_receipt_request_id = $1 AND approval_status <> 'CANCELED' LIMIT 1`, [id])).length > 0;
  }

  // ---------- Read ----------

  /**
   * List (FRONTEND: ListPageLayout + FilterToolbar, server paging as PO): only GRRs in the user's GRR.VIEW scope (GRR-AUTH-02).
   * `assignedToMe` = "Chờ tôi xử lý"; `eligibleFor=GR` = GR_SOURCE_OPEN (COMMON-LIST-SOURCE-001). Each row carries the
   * COMMON-ROW-ACTION-001 flags, computed in the page query (no N+1) with the detail's rules (DOC-LIST-ACT-01).
   */
  list(user: CurrentUser, query: { q?: string; status?: string; warehouseId?: number; purchaseType?: string; eligibleFor?: string;
    assignedToMe?: boolean; page?: number; size?: number }) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const f = scopeFilter(scope, GRR_VIEW, GRR_SOURCE.cols, 8);
      const own = scopeFilter(scope, GRR_VIEW, GRR_SOURCE.cols, 1);
      if (!f) return { items: [], total: 0, warehouses: [] };
      const source = `FROM goods_receipt_requests d JOIN purchase_orders po ON po.id = d.purchase_order_id
          JOIN warehouses w ON w.id = d.warehouse_id LEFT JOIN branches b ON b.id = w.branch_id
        WHERE ${f.sql} AND (NOT $2 OR (d.approval_status = 'WAITING_FOR_APPROVE' AND d.assigned_approver_id = $1))
          AND ($3::text IS NULL OR strpos(lower(concat_ws(' ', d.document_number, po.document_number, po.supplier_name)), lower($3)) > 0)
          AND ($4::text IS NULL OR d.approval_status = $4) AND ($5::int IS NULL OR d.warehouse_id = $5)
          AND ($6::text IS NULL OR po.purchase_type = $6) AND (NOT $7 OR ${GR_SOURCE_OPEN})`;
      const params = [user.id, query.assignedToMe ?? false, query.q?.trim() || null, query.status ?? null, query.warehouseId ?? null,
        query.purchaseType ?? null, query.eligibleFor === 'GR', ...f.params];
      const [{ total }] = await m.query(`SELECT count(*)::int AS total ${source}`, params);
      const size = query.size ?? 25;
      // GRR.CREATE in its own scope on the row (detail: scopedOn); FALSE without the permission.
      const create = scopeFilter(scope, GRR_CREATE, GRR_SOURCE.cols, params.length + 3);
      const rows: GrrListRow[] = await m.query(`SELECT ${wf.DOC_COLUMNS}, d.approval_round AS "approvalRound", d.warehouse_id AS "warehouseId",
          d.purchase_order_id AS "purchaseOrderId", po.document_number AS "poNumber", po.supplier_name AS "supplierName",
          po.purchase_type AS "purchaseType", w.code AS "warehouseCode", w.name AS "warehouseName", b.name AS "branchName",
          ${create ? `(d.created_by = $1 AND ${create.sql})` : 'FALSE'} AS "creatorInScope",
          EXISTS (SELECT 1 FROM goods_receipts r WHERE r.goods_receipt_request_id = d.id AND r.approval_status <> 'CANCELED') AS "hasChildren"
        ${source} ORDER BY d.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, size, ((query.page ?? 1) - 1) * size, ...(create?.params ?? [])]);
      const items = rows.map(({ creatorInScope, hasChildren, ...row }) => ({
        ...row, step: flow.currentStep(row.approvalStatus), ...flow.leaveFlags(row.approvalStatus, creatorInScope, hasChildren),
        // Same checks as GrService.create: source open (GR_SOURCE_OPEN), GR.CREATE + GR.VIEW on the projected GR.
        canCreateGr: row.approvalStatus === 'APPROVED' && !hasChildren
          && canAccessDraft(scope, GR_VIEW, GR_CREATE, { creatorId: user.id, warehouseId: row.warehouseId }),
      }));
      const warehouses = await m.query(`SELECT DISTINCT w.id, w.code, w.name FROM goods_receipt_requests d JOIN warehouses w ON w.id = d.warehouse_id
        WHERE ${own!.sql} ORDER BY w.code`, own!.params);
      return { items, total, warehouses };
    });
  }

  get(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, GRR_VIEW, GRR_SOURCE, id);
      const [grr] = await m.query(`SELECT ${wf.DOC_COLUMNS}, d.draft_approver_id AS "draftApproverId",
                (SELECT full_name FROM users WHERE id = d.draft_approver_id) AS "draftApproverName", d.approval_round AS "approvalRound", d.warehouse_id AS "warehouseId",
          d.purchase_order_id AS "purchaseOrderId", po.document_number AS "poNumber", po.supplier_name AS "supplierName", po.supplier_contract_number AS "supplierContractNumber",
          w.code AS "warehouseCode", w.name AS "warehouseName", b.name AS "branchName",
          po.purchase_type AS "purchaseType", d.description, ${fin.DOC_INFO_SELECT}
        FROM goods_receipt_requests d JOIN purchase_orders po ON po.id = d.purchase_order_id
        JOIN warehouses w ON w.id = d.warehouse_id LEFT JOIN branches b ON b.id = w.branch_id WHERE d.id = $1`, [id]);
      const [doc]: flow.GrrHeader[] = await m.query('SELECT * FROM goods_receipt_requests WHERE id = $1', [id]);
      const available = new Map((await this.withAvailability(m, grr.purchaseOrderId, id)).map(line => [line.id, line]));
      const saved = await m.query(`SELECT l.id, l.purchase_order_line_id AS "sourceLineId", pr.document_number AS "ref", pr.id AS "prId", prl.id AS "prLineId",
          l.product_id AS "productId", l.unit_of_measure_id AS "uomId", l.product_change_reason AS "productChangeReason",
          l.product_snapshot->>'partNumber' AS "partNumber", l.product_snapshot->>'productName' AS "productName", u.code AS uom,
          l.quantity, pol.quantity AS "orderedQuantity"
        FROM goods_receipt_request_lines l JOIN purchase_order_lines pol ON pol.id = l.purchase_order_line_id
        JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
        JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
        JOIN units_of_measure u ON u.id = l.unit_of_measure_id
        WHERE l.goods_receipt_request_id = $1 ORDER BY l.id`, [id]);
      // Limit while editing = Còn được lập + what this GRR holds on the line (GRR-LIMIT-01); a CANCELED GRR holds nothing.
      const lines = saved.map((line: { sourceLineId: number; quantity: string }) => {
        const a = available.get(line.sourceLineId);
        return { ...line, availableQuantity: a ? String(Number(a.remaining) + (doc.approval_status === 'CANCELED' ? 0 : Number(line.quantity))) : null };
      });
      const scoped = await this.scopedOn(m, scope, id);
      const hasChildren = await this.hasChildren(m, id);
      const history = await documentPage(m, 'GRR', id, 'history');
      const notes = await documentPage(m, 'GRR', id, 'notes');
      // INV2.6c: the current (non-canceled) PNK is a reference in Thông tin chung (COMMON-DOC-REF-001); the PNK page checks GR.VIEW.
      const [receipt] = await m.query(`SELECT d.id, d.document_number AS "documentNumber", d.approval_status AS "approvalStatus"
        FROM goods_receipts d WHERE d.goods_receipt_request_id = $1 AND d.approval_status <> 'CANCELED' ORDER BY d.id DESC LIMIT 1`, [id]);
      // PRICE-AUTH-03/11 (ADR-0020 §3, §8): finance only for GRR.VIEW_PRICE, built server-side; the completeness flag for every reader.
      const flags = await flow.detailFlags(m, doc, user, scoped, hasChildren);
      const price = canViewPrice(user, 'GRR');
      const lineFinance = price ? await fin.lineFinance(m, id) : null;
      const priced = lines.map((line: { id: number }) => (lineFinance ? { ...line, finance: lineFinance.get(line.id) ?? null } : line));
      return { ...grr, lines: this.withVisiblePrReferences(priced), children: [], receipt: receipt ?? null, actionPermissions: scoped,
        creatorRole: (await grantRole(m, doc.created_by, GRR_CREATE))?.role ?? null,
        rejection: grr.approvalStatus === 'REJECTED' ? await latestRoundActivity(m, 'GRR', id, grr.approvalRound, 'REJECT') : null,
        ...flags,
        canViewPrice: price, canEditFinance: price && (flags.canEdit || flags.canDecide),
        financeComplete: await fin.financeComplete(m, id), finance: price ? await fin.headerFinance(m, id) : null,
        history: history.items, historyCursor: history.nextCursor, notes: notes.items, notesCursor: notes.nextCursor,
        nodes: await m.query(`SELECT n.step, n.round, n.assignee_role_label AS "assigneeRoleLabel", n.result, n.assignee_id AS "assigneeId",
            a.full_name AS "assigneeName", u.full_name AS "actorName", n.acted_at AS "actedAt", n.invalidated_at AS "invalidatedAt"
          FROM grr_workflow_nodes n JOIN users a ON a.id = n.assignee_id LEFT JOIN users u ON u.id = n.actor_id
          WHERE n.grr_id = $1 ORDER BY n.round DESC`, [id]) };
    });
  }

  /** COMMON-DOC-REF-001: the PR code and link always show; the PR page answers 403 when unreadable. */
  private withVisiblePrReferences<T extends { prLineId: number }>(lines: T[]) {
    return lines.map(({ prLineId: _, ...line }) => line);
  }

  /** I-PG-03: GRRs of a readable PO the viewer may read (others left out), each with its current PNK as a reference (COMMON-DOC-REF-001). */
  poReceipts(user: CurrentUser, poId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertReadablePo(m, scope, poId);
      const grr = scopeFilter(scope, GRR_VIEW, GRR_SOURCE.cols, 2);
      if (!grr) return { items: null };
      return { items: await m.query(`SELECT d.id, d.document_number AS "documentNumber", d.approval_status AS "approvalStatus",
          w.code AS "warehouseCode", w.name AS "warehouseName", u.full_name AS "createdByName", d.created_at AS "createdAt",
          gr.id AS "receiptId", gr.document_number AS "receiptNumber", gr.approval_status AS "receiptStatus"
        FROM goods_receipt_requests d JOIN warehouses w ON w.id = d.warehouse_id JOIN users u ON u.id = d.created_by
        LEFT JOIN LATERAL (SELECT r.id, r.document_number, r.approval_status FROM goods_receipts r WHERE r.goods_receipt_request_id = d.id
          AND r.approval_status <> 'CANCELED' ORDER BY r.id DESC LIMIT 1) gr ON true
        WHERE d.purchase_order_id = $1 AND ${grr.sql} ORDER BY d.id DESC`, [poId, ...grr.params]) };
    });
  }

  // ---------- Notes, history, notifications ----------

  records(user: CurrentUser, id: number, kind: 'notes' | 'history', before?: number) {
    return readSnapshot(this.ds, async m => {
      await assertCanRead(m, await loadDataScope(m, user.id), GRR_VIEW, GRR_SOURCE, id);
      return documentPage(m, 'GRR', id, kind, before);
    });
  }

  addNote(user: CurrentUser, id: number, body: string) {
    return this.ds.transaction(async m => {
      await assertCanRead(m, await loadDataScope(m, user.id, true), GRR_VIEW, GRR_SOURCE, id);
      await flow.lock(m, id);
      if (!body.trim()) throw new BusinessError('PR_NOTE_REQUIRED', 'Enter a note');
      await insertNote(m, 'GRR', id, user.id, body.trim());
    });
  }

  /** The user's GRR notifications, only for GRRs inside their GRR.VIEW scope (as PR/PO). */
  notifications(recipientId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = scopeFilter(await loadDataScope(m, recipientId), GRR_VIEW, GRR_SOURCE.cols, 2);
      if (!scope) return [];
      return m.query(`SELECT n.id, n.grr_id AS "grrId", d.document_number AS "documentNumber", n.action, n.round, n.reason,
          n.created_at AS "createdAt", n.read_at AS "readAt", n.task_step AS "taskStep", n.resolved_at AS "resolvedAt"
        FROM grr_notifications n JOIN goods_receipt_requests d ON d.id = n.grr_id
        WHERE n.recipient_id = $1 AND ${scope.sql} ORDER BY n.id DESC`, [recipientId, ...scope.params]);
    });
  }

  async readNotification(recipientId: number, id: number) {
    await this.ds.query('UPDATE grr_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2', [id, recipientId]);
  }

  // ---------- Dossier (GRR-DOC-01: configured rows + supplements, GRR.DOSSIER_MANAGE + scope, every status but CANCELED) ----------

  dossierTemplate(user: CurrentUser, warehouseId?: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const draft = { creatorId: user.id, warehouseId };
      if (!canAccessDraft(scope, GRR_VIEW, GRR_CREATE, draft)) throw new ForbiddenException(`Missing permission: ${GRR_CREATE}`);
      return { ...await dossierTemplate(m, 'GRR'), canManage: matchesDraft(scope, GRR_DOSSIER, draft) };
    });
  }

  dossier(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, GRR_VIEW, GRR_SOURCE, id);
      return this.readDossier(m, id, await this.dossierManageable(m, scope, id));
    });
  }

  saveDossier(user: CurrentUser, id: number, body: DossierUpdate) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GRR_VIEW, GRR_DOSSIER, GRR_SOURCE, id);
      const doc = await flow.lock(m, id);
      if (doc.approval_status === 'CANCELED') throw new BusinessError('PO_DOSSIER_CANCELED', 'Canceled documents cannot be changed', HttpStatus.CONFLICT);
      await snapshotDocumentDossier(m, 'GRR', id, user.id);
      await this.writeDossier(m, id, user.id, this.dossierContext(id, body.sessionKey), body);
      return this.readDossier(m, id, true);
    });
  }

  async stageDossier(user: CurrentUser, id: number | null, typeId: number | null, session: string, file: IncomingDossierFile, warehouseId?: number) {
    const dossier = id === null ? await this.dossierTemplate(user, warehouseId) : await this.dossier(user, id);
    if (!dossier.canManage) throw new ForbiddenException(`Missing permission: ${GRR_DOSSIER}`);
    if (typeId !== null && !dossier.rows.some(row => row.dossierTypeId === typeId)) {
      throw new NotFoundException('Dossier type is not configured for this goods receipt request');
    }
    return this.dossiers.stage(user.id, this.dossierContext(id ?? 'new', session), typeId, file);
  }

  downloadDossier(user: CurrentUser, id: number | null, fileId: number, session?: string, warehouseId?: number) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const scope = await loadDataScope(m, user.id);
      let canManage: boolean;
      if (id !== null) {
        await assertCanRead(m, scope, GRR_VIEW, GRR_SOURCE, id);
        canManage = await this.dossierManageable(m, scope, id);
      } else {
        const draft = { creatorId: user.id, warehouseId };
        canManage = canAccessDraft(scope, GRR_VIEW, GRR_CREATE, draft) && matchesDraft(scope, GRR_DOSSIER, draft);
        if (!canManage) throw new ForbiddenException(`Missing permission: ${GRR_DOSSIER}`);
      }
      return this.dossiers.download(m, 'GRR', id, fileId, session && canManage
        ? { actor: user.id, context: this.dossierContext(id ?? 'new', session) } : undefined);
    });
  }

  private async dossierManageable(m: EntityManager, scope: DataScope, id: number) {
    const [{ status }] = await m.query('SELECT approval_status AS status FROM goods_receipt_requests WHERE id = $1', [id]);
    return status !== 'CANCELED' && await this.canManageDossier(m, scope, id);
  }

  private canManageDossier(m: EntityManager, scope: DataScope, id: number) {
    return hasPermission(scope, GRR_DOSSIER) && inScope(m, scope, GRR_DOSSIER, GRR_SOURCE, id);
  }

  private dossierContext(id: number | 'new', session?: string) { return `GRR:${id}:${session?.toLowerCase() ?? ''}`; }

  private async readDossier(m: EntityManager, id: number, canManage: boolean) {
    return { rows: await this.dossiers.list(m, 'GRR', id), supplements: await this.dossiers.supplements(m, 'GRR', id), canManage };
  }

  private async writeDossier(m: EntityManager, id: number, actor: number, context: string, body: DossierUpdate, creating = false) {
    await this.dossiers.save(m, 'GRR', id, actor, context, body.rows, creating);
    if (body.added?.length || body.removed?.length) await this.dossiers.saveSupplements(m, 'GRR', id, actor, context, body.added ?? [], body.removed ?? []);
  }
}
