import { createHash } from 'node:crypto';
import { BadRequestException, ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { DOCUMENT_MONEY_PRECISION, hidePrice } from '../../common/document-money';
import { assertSerialQuantities, isQuantity } from '../../common/quantity';
import type { CurrentUser } from '../identity/auth';
import { CatalogFacade } from '../master-data/catalog.facade';
import { ProductUsage } from '../master-data/product-usage';
import { SalesContractFacade, readSnapshot } from "../sales-contracts/sales-contracts.service";
import { assertDecimal, PR_AMOUNTS, PR_TOTALS, PrCommercialHeader, PrLineError, savePrCommercialHeader } from './pr-commercial';
import * as prWorkflow from './pr-workflow';
import * as poWorkflow from './po-workflow';
import { OPEN_PO } from './po-open';
import { lockProductSources, PO_LINE_PRODUCT_JOINS, PO_PRODUCT_BRAND, PO_PRODUCT_CODE, PO_PRODUCT_HISTORY_JOIN, PO_PRODUCT_ID,
  PO_PRODUCT_NAME, PO_PRODUCT_REASON, PO_PRODUCT_UOM, releaseUnusedMappings, saveProductChange } from './po-line-product';
import { allocatedQuantitySql, assertAllocation, assertPoPrices, assertPoSupplier, lockPoSources, PO_AMOUNTS, PoHeaderInput, PoLineInput, poCurrency, savePoHeader, writePoLine } from './po-commercial';
import { assignedUsers } from '../workflow/assigned-users';
import { CandidatePage, prCandidates, PrCandidateContext, savedCandidateContext } from './pr-candidates';
import { ActionContext, assertActionContext } from '../workflow/action-context';
import { documentPage, insertNote, latestRoundActivity } from '../document-records/document-records';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import { GIR_HOLDING, GIR_USED_EXPR } from '../outbound/gir-quota';
import { DossierDocuments } from '../document-dossier/dossier-documents';
import { dossierTemplate, hasDossierSnapshot, snapshotDocumentDossier } from '../document-dossier/dossier-snapshot';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';

const dossierChanged = (d?: DossierUpdate): d is DossierUpdate => Boolean(d && (d.rows.length || d.added?.length || d.removed?.length));
import { canViewPrice, grantRole } from '../identity/authorization';
import { DataScope, ScopeSource, assertCanAct, assertCanRead, canAccessDraft, hasPermission, inScope, loadDataScope, matchesDraft,
  ownerOrgUnit, scopeFilter } from '../identity/data-scope';

const PO_VIEW = 'PO.VIEW';
const PO_CREATE = 'PO.CREATE';
type PoListRow = { approvalStatus: string; creatorInScope: boolean; hasChildren: boolean } & Record<string, unknown>;
const PO_DOSSIER = 'PO.DOSSIER_MANAGE';
/** Scoped PO permissions a detail or a reassignment may use, checked against one PO (`poScopedOn`). */
const PO_ACTIONS = [PO_CREATE, 'PO.APPROVE', 'PO.REASSIGN'];
export const PO_SOURCE: ScopeSource = {
  from: 'purchase_orders d', id: 'd.id',
  cols: {
    creator: 'd.created_by', orgUnit: 'd.owner_org_unit_id',
    assigned: `:uid IN (${assignedUsers('PO', 'd')})`,
  },
};
/** PO ids among `ids` inside the user's PO.VIEW scope (nested PO references on other documents). */
async function readablePoIds(m: EntityManager, s: DataScope, ids: number[]): Promise<Set<number>> {
  const f = scopeFilter(s, PO_VIEW, PO_SOURCE.cols, 2);
  if (!ids.length || !f) return new Set();
  const rows: { id: number }[] = await m.query(`SELECT d.id FROM ${PO_SOURCE.from} WHERE d.id = ANY($1) AND ${f.sql}`, [ids, ...f.params]);
  return new Set(rows.map(row => row.id));
}
const VIEW = 'PR.VIEW';
const CREATE = 'PR.CREATE';
const DOSSIER = 'PR.DOSSIER_MANAGE';
export const PR_SOURCE: ScopeSource = {
  from: 'purchase_requisitions d JOIN sales_contracts s ON s.id = d.sales_contract_id', id: 'd.id',
  cols: {
    creator: 'd.created_by', responsible: ['s.responsible_sales_user_id', 's.responsible_pm_user_id'], orgUnit: 'd.owner_org_unit_id',
    assigned: `:uid IN (${assignedUsers('PR', 'd')})`,
  },
};
/** Scoped PR permissions that a detail or a reassignment may use, checked against one PR (`scopedOn`). */
const PR_ACTIONS = [CREATE, 'PR.APPROVE', 'PR.RECEIVE', 'PR.REASSIGN', DOSSIER];

export interface PrLineInput {
  id?: number;
  salesContractLineId?: number | null;
  productId?: number | null;
  temporaryProductId?: number | null;
  quantity: number | string;
  requirementDescription?: string | null;
  brandId?: number | null;
  supplierId?: number | null;
  unitOfMeasureId?: number | null;
  unitPrice?: string;
  taxRateId?: number | null;
}
export type LineCategory = 'SALES_GOODS' | 'MATERIAL';
/** Create-only header: `ownerOrgUnitId` is fixed at creation (BA-OA3-06), so edits never accept it. */
export type PrCreateSelection = prWorkflow.PrSelection & PrCommercialHeader & { ownerOrgUnitId?: number | null };

/** A PR line as seen by a GIR (A/C): its PR, HĐ, category and quota cap min(PR line, ordered on DONE POs) (CT1-03). */
export interface PrLineForIssue {
  id: number; category: LineCategory;
  salesContractLineId: number | null; originalProductId: number | null; quantity: number; orderedQuantity: number; quotaQuantity: number;
}

interface PoReceiptProduct {
  id: number; prLineId: number; prNumber: string; uomId: number; productId: number | null;
  partNumber: string; productName: string; productChangeReason: string | null; uom: string; quantity: string;
}

function assertPrLines(lines: PrLineInput[]) {
  if (!lines.length) throw new BusinessError('PR_LINES_REQUIRED', 'Add at least one valid line');
  wf.assertUniqueSourceLines(lines.flatMap(line => line.id == null ? [] : [line.id]));
  for (const line of lines) {
    const sources = [line.productId, line.temporaryProductId].filter(id => id != null);
    if (sources.length !== 1 || !Number.isInteger(sources[0]) || (sources[0] ?? 0) <= 0 || !isQuantity(line.quantity)) {
      throw new BusinessError('PR_INVALID_LINE', 'Choose exactly one catalog item and enter a quantity from 0.01 to 999999999.99 with up to two decimal places');
    }
    if (line.unitPrice !== undefined) assertDecimal(line.unitPrice, DOCUMENT_MONEY_PRECISION.unitPrice, 'PR_INVALID_UNIT_PRICE');
  }
}
/** QTY-001: lines with a serial-tracked main product take whole quantities. */
const assertPrSerialQuantities = (m: EntityManager, prId: number) => assertSerialQuantities(m,
  'FROM purchase_requisition_lines l JOIN products p ON p.id = l.product_id WHERE l.purchase_requisition_id = $1', [prId]);
/** QTY-001 on the effective product (PR product, temporary mapping or replacement), so mapping to an SN product is checked too. */
const assertPoSerialQuantities = (m: EntityManager, poId: number) => assertSerialQuantities(m,
  `FROM purchase_order_lines l JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id ${PO_LINE_PRODUCT_JOINS}
    WHERE l.purchase_order_id = $1`, [poId]);
const scLineIds = (lines: PrLineInput[]) => lines.flatMap((l) => (l.salesContractLineId ? [l.salesContractLineId] : []));

export const PR_SORT = {
  documentNumber: 'd.document_number', name: 'd.name', category: 'd.category',
  salesContractNumber: 's.document_number', customerName: 'c.name', requesterName: 'requester.full_name',
  requisitionDate: 'd.requisition_date', requiredDate: 'd.required_date', currencyCode: 'd.currency_code',
  approvalStatus: 'd.approval_status', assignedApproverName: '(SELECT full_name FROM users WHERE id = d.assigned_approver_id)',
  createdAt: 'd.created_at',
} as const;

const PR_DETAILS = `d.name, d.purpose, d.description, d.created_by AS "requesterId", requester.full_name AS "requesterName",
  d.requisition_date::text AS "requisitionDate", d.required_date::text AS "requiredDate",
  d.currency_id AS "currencyId", d.currency_code AS "currencyCode",
  d.currency_decimal_places AS "currencyDecimalPlaces", trim_scale(d.exchange_rate) AS "exchangeRate",
  d.exchange_rate_source AS "exchangeRateSource", totals.net AS "subtotal",
  totals.tax AS "taxTotal", totals.net + totals.tax AS "total"`;

/** PO receipt status from line aggregates (03 §1, CT12); a PO with nothing received (or no lines) is NOT_RECEIVED. */
const RECEIPT_STATUS_SQL = `CASE
    WHEN NOT EXISTS (SELECT 1 FROM purchase_order_lines x WHERE x.purchase_order_id = d.id AND x.received_quantity > 0) THEN 'NOT_RECEIVED'
    WHEN NOT EXISTS (SELECT 1 FROM purchase_order_lines x WHERE x.purchase_order_id = d.id AND x.received_quantity < x.quantity) THEN 'RECEIVED'
    ELSE 'PARTIALLY_RECEIVED' END`;

/** `PO done` (Q1, Q2): every PR line, temporary item included, fully ordered on DONE POs. */
/**
 * PO-CANCEL-GIR (03 §6, BA D1): canceling a DONE PO may not leave any of its PR lines ordered on DONE POs below the quantity
 * GIRs hold on it (CT1-03). Runs after the existing cancel guards, under the PR-line locks.
 * shortcut: reads Outbound's GIR tables directly (Outbound → Procurement already exists; a facade back would be a cycle), like
 * the GRR check of IM22; replace with a usage count kept by Outbound if this grows.
 */
async function assertDoneCancelKeepsGirQuota(m: EntityManager, poId: number, prLineIds: number[]) {
  const short: { id: number }[] = await m.query(`
    SELECT x.id FROM unnest($1::int[]) AS x(id)
     WHERE ${doneOrderedQuantity('x.id', '$2')} < COALESCE((
       SELECT SUM(${GIR_USED_EXPR}) FROM goods_issue_request_lines l JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id
        WHERE l.purchase_requisition_line_id = x.id AND g.approval_status IN (${GIR_HOLDING})), 0)
     ORDER BY x.id`, [[...new Set(prLineIds)], poId]);
  if (short.length) {
    throw new BusinessError('PO_IN_USE_BY_GIR',
      `Canceling would leave PR line(s) ${short.map(row => row.id).join(', ')} ordered below the quantity held by goods issue requests`);
  }
}

/** CT1 (PROD5.2a): quantity of a PR line ordered on DONE POs, optionally without one PO (PO-CANCEL-GIR). Not PR ordering progress. */
const doneOrderedQuantity = (prLineId: string, excludePoId = 'NULL') => `COALESCE((
  SELECT SUM(pol.quantity) FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.purchase_order_id
   WHERE pol.purchase_requisition_line_id = ${prLineId} AND po.approval_status = 'DONE' AND po.id IS DISTINCT FROM ${excludePoId}
), 0)`;

/**
 * Facade for Inbound (ADR-0003): Inbound calls Procurement, never the reverse. Runs inside the caller's transaction.
 */
export class ProcurementFacade {
  static lockProductSources = lockProductSources;
  static releaseUnusedMappings = releaseUnusedMappings;
  static saveProductChange = saveProductChange;
  /** PO ids readable in PO.VIEW scope (GRR source, 03 GRR-AUTH-01). */
  static readablePoIds = readablePoIds;

  static async poProductsForReceipt(m: EntityManager, poId: number, lock = false): Promise<PoReceiptProduct[]> {
    if (lock) {
      const sources: { id: number }[] = await m.query(
        'SELECT purchase_requisition_line_id AS id FROM purchase_order_lines WHERE purchase_order_id = $1', [poId]);
      await lockProductSources(m, sources.map(source => source.id));
    }
    return m.query(`SELECT l.id, prl.id AS "prLineId", pr.document_number AS "prNumber", pr.id AS "prId",
       l.unit_of_measure_id AS "uomId", ${PO_PRODUCT_ID} AS "productId", ${PO_PRODUCT_CODE} AS "partNumber",
       ${PO_PRODUCT_NAME} AS "productName", ${PO_PRODUCT_UOM} AS uom, ${PO_PRODUCT_REASON} AS "productChangeReason",
       l.quantity
      FROM purchase_order_lines l JOIN purchase_orders d ON d.id = l.purchase_order_id
      JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
      JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
      JOIN units_of_measure u ON u.id = l.unit_of_measure_id
      ${PO_LINE_PRODUCT_JOINS} ${PO_PRODUCT_HISTORY_JOIN}
      WHERE d.id = $1 AND d.approval_status = 'DONE' ORDER BY l.id`, [poId]);
  }
  static async readableLines(m: EntityManager, scope: DataScope, ids: number[]): Promise<Set<number>> {
    const filter = scopeFilter(scope, VIEW, PR_SOURCE.cols, 2);
    if (!ids.length || !filter) return new Set();
    const rows: { id: number }[] = await m.query(
      `SELECT l.id FROM ${PR_SOURCE.from} JOIN purchase_requisition_lines l ON l.purchase_requisition_id = d.id
        WHERE l.id = ANY($1) AND ${filter.sql}`, [ids, ...filter.params],
    );
    return new Set(rows.map(row => row.id));
  }

  /** Locks the HĐ and PR of the given lines FOR SHARE (one order for every source save); 404 if a line does not exist. */
  static async lockSourceLines(m: EntityManager, ids: number[]) {
    const distinct = [...new Set(ids)];
    await m.query(
      `SELECT s.id FROM sales_contracts s WHERE EXISTS (
         SELECT 1 FROM purchase_requisitions d JOIN purchase_requisition_lines l ON l.purchase_requisition_id = d.id
          WHERE d.sales_contract_id = s.id AND l.id = ANY($1)) ORDER BY s.id FOR SHARE`, [distinct],
    );
    await m.query(
      `SELECT d.id FROM purchase_requisitions d WHERE EXISTS (
         SELECT 1 FROM purchase_requisition_lines l WHERE l.purchase_requisition_id = d.id AND l.id = ANY($1))
        ORDER BY d.id FOR SHARE`, [distinct],
    );
    const [{ n }] = await m.query("SELECT count(*)::int AS n FROM purchase_requisition_lines WHERE id = ANY($1)", [distinct]);
    if (n !== distinct.length) throw new NotFoundException();
  }

  static async lockReadableLines(m: EntityManager, scope: DataScope, ids: number[]) {
    const distinct = [...new Set(ids)];
    if ((await this.readableLines(m, scope, distinct)).size !== distinct.length) throw new NotFoundException();
    await this.lockSourceLines(m, distinct);
    if ((await this.readableLines(m, scope, distinct)).size !== distinct.length) throw new NotFoundException();
  }

  /**
   * PR lines for a GIR (A/C), locked FOR UPDATE in id order (lock order HĐ lines → PR lines → GIR, CT8).
   * `quotaQuantity` (CT1-03): min(PR line, ordered on DONE POs); 0 unless the PR is DONE. Read under the PR-line lock, which a
   * DONE-PO cancel also takes (PO-CANCEL-GIR), so the cap cannot shrink before the caller commits.
   */
  static async lockLinesForIssue(m: EntityManager, ids: number[]): Promise<Map<number, PrLineForIssue>> {
    const sorted = [...new Set(ids)].sort((a, b) => a - b);
    await m.query(`SELECT id FROM purchase_requisition_lines WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [sorted]);
    const rows: PrLineForIssue[] = await m.query(
      `SELECT x.*, CASE WHEN x.pr_done THEN LEAST(x.quantity, x."orderedQuantity") ELSE 0 END AS "quotaQuantity" FROM (
         SELECT l.id, pr.category, l.sales_contract_line_id AS "salesContractLineId", l.product_id AS "originalProductId", l.quantity::float AS quantity,
                ${doneOrderedQuantity('l.id')}::float AS "orderedQuantity", pr.approval_status = 'DONE' AS pr_done
           FROM purchase_requisition_lines l JOIN purchase_requisitions pr ON pr.id = l.purchase_requisition_id WHERE l.id = ANY($1)) x`,
      [sorted],
    );
    return new Map(rows.map((r) => [r.id, r]));
  }

  static async doneProductsForIssue(m: EntityManager, ids: number[]) {
    const rows: { prLineId: number; productId: number }[] = await m.query(`
      SELECT DISTINCT prl.id AS "prLineId", p.id AS "productId"
        FROM purchase_order_lines l JOIN purchase_orders d ON d.id = l.purchase_order_id
        JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
        ${PO_LINE_PRODUCT_JOINS}
       WHERE prl.id = ANY($1) AND d.approval_status = 'DONE' AND p.id IS NOT NULL`, [ids]);
    const products = new Map<number, number[]>();
    for (const row of rows) {
      if (!products.has(row.prLineId)) products.set(row.prLineId, []);
      products.get(row.prLineId)!.push(row.productId);
    }
    return products;
  }

  /** Distinct purposes of the PRs of these PR lines (C inherits them as a reference, CT9). */
  static async purposesOf(m: EntityManager, prLineIds: number[]): Promise<string[]> {
    if (!prLineIds.length) return [];
    const rows: { purpose: string }[] = await m.query(
      `SELECT DISTINCT pr.purpose FROM purchase_requisition_lines l JOIN purchase_requisitions pr ON pr.id = l.purchase_requisition_id
        WHERE l.id = ANY($1) AND pr.purpose IS NOT NULL AND btrim(pr.purpose) <> '' ORDER BY pr.purpose`,
      [prLineIds],
    );
    return rows.map((r) => r.purpose);
  }

  /** Unlocked read of PR lines (HĐ and HĐ line), so a GIR can validate and lock HĐ lines before PR lines (CT8). */
  static peekLines(m: EntityManager, prLineIds: number[]): Promise<{ id: number; salesContractId: number; salesContractLineId: number | null }[]> {
    return m.query(
      `SELECT l.id, pr.sales_contract_id AS "salesContractId", l.sales_contract_line_id AS "salesContractLineId"
         FROM purchase_requisition_lines l JOIN purchase_requisitions pr ON pr.id = l.purchase_requisition_id WHERE l.id = ANY($1)`,
      [prLineIds],
    );
  }

  /**
   * GIR A/C sources (CT1-01): lines of the HĐ's DONE PRs with an actual product on a DONE PO, one row per (PR line, product),
   * with the quantity ordered on DONE POs (quota cap, CT1-03) and the received quantity for reference (not a limit, 03 §3).
   */
  static async doneOrderedLines(m: EntityManager, scope: DataScope, salesContractIds: number[]) {
    const filter = scopeFilter(scope, VIEW, PR_SOURCE.cols, 2);
    if (!filter) return [];
    return m.query(
      `SELECT prl.id, d.id AS "purchaseRequisitionId", d.sales_contract_id AS "salesContractId", d.document_number AS "prNumber", d.category, prl.sales_contract_line_id AS "salesContractLineId",
              actual.product_id AS "productId", p.part_number AS "partNumber", p.name AS "productName", p.is_serial_tracked AS "isSerialTracked", u.code AS uom, prl.quantity,
              ${doneOrderedQuantity('prl.id')} AS "orderedQuantity", actual.received AS "receivedQuantity"
         FROM ${PR_SOURCE.from}
         JOIN purchase_requisition_lines prl ON prl.purchase_requisition_id = d.id
         JOIN LATERAL (
           SELECT p.id AS product_id, SUM(l.received_quantity) AS received
             FROM purchase_order_lines l JOIN purchase_orders po ON po.id = l.purchase_order_id
             ${PO_LINE_PRODUCT_JOINS}
            WHERE l.purchase_requisition_line_id = prl.id AND po.approval_status = 'DONE' AND p.id IS NOT NULL
            GROUP BY p.id
         ) actual ON true
         JOIN products p ON p.id = actual.product_id
         JOIN units_of_measure u ON u.id = prl.unit_of_measure_id
        WHERE d.sales_contract_id = ANY($1::int[]) AND d.approval_status = 'DONE' AND ${filter.sql}
        ORDER BY d.id, prl.id, actual.product_id`,
      [salesContractIds, ...filter.params],
    ) as Promise<{ id: number; purchaseRequisitionId: number; salesContractId: number; prNumber: string; category: LineCategory; salesContractLineId: number | null;
      productId: number; partNumber: string; productName: string; uom: string; quantity: string; orderedQuantity: string; receivedQuantity: string }[]>;
  }

  /** Provenance of each PO line (PO line → PR line → PR): the PR line and its HĐ, for inventory lots (ADR-0013, OA6.3c). */
  static async sourceLines(m: EntityManager, purchaseOrderLineIds: number[]): Promise<Map<number, { purchaseRequisitionLineId: number; salesContractId: number }>> {
    const rows: { id: number; pr_line: number; sales_contract_id: number }[] = await m.query(
      `SELECT pol.id, prl.id AS pr_line, pr.sales_contract_id FROM purchase_order_lines pol
         JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
         JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id WHERE pol.id = ANY($1)`,
      [purchaseOrderLineIds],
    );
    return new Map(rows.map((r) => [r.id, { purchaseRequisitionLineId: r.pr_line, salesContractId: r.sales_contract_id }]));
  }

  /** Applies GR approval or recall to received quantities, locking the PO lines in ID order. */
  static async applyReceipt(m: EntityManager, lines: { purchaseOrderLineId: number; quantity: string }[], sign: 1 | -1) {
    const ids = [...new Set(lines.map((l) => l.purchaseOrderLineId))].sort((a, b) => a - b);
    await m.query(`SELECT id FROM purchase_order_lines WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [ids]);
    for (const l of lines) {
      await m.query(`UPDATE purchase_order_lines SET received_quantity = received_quantity + $2::numeric * $3 WHERE id = $1`, [
        l.purchaseOrderLineId, l.quantity, sign,
      ]);
    }
  }
}

/** Owns PR snapshots and validates PO source lines and quantity limits. */
@Injectable()
export class ProcurementService {
  constructor(private readonly ds: DataSource, private readonly dossiers: DossierDocuments) {}

  /** `category`: sales goods (from the HĐ screen, every line keeps its HĐ line) or material (HĐ line optional); never mixed (CM3). */
  createPurchaseRequisition(user: CurrentUser, salesContractId: number, lines: PrLineInput[], category: LineCategory = 'SALES_GOODS', purpose?: string, route?: prWorkflow.PrRoute, selection: PrCreateSelection = {}) {
    return this.ds.transaction(m => this.createPr(m, user, salesContractId, lines, category, purpose, route, selection));
  }

  private async createPr(m: EntityManager, user: CurrentUser, salesContractId: number, lines: PrLineInput[], category: LineCategory,
    purpose: string | undefined, route: prWorkflow.PrRoute | undefined, selection: PrCreateSelection,
    dossier?: NewDossierUpdate & { requestKey: string }) {
    if (!Number.isInteger(salesContractId) || salesContractId <= 0) {
      throw new BusinessError('PR_SALES_CONTRACT_REQUIRED', 'Select a sales contract before saving a purchase requisition');
    }
    // Gate shared before any row lock (OA3.2 boundary, step 4): scope and memberships are fixed until commit.
    const s = await loadDataScope(m, user.id, true);
    const owner = await ownerOrgUnit(m, user.id, selection.ownerOrgUnitId);
    await SalesContractFacade.lockReadable(m, s, [salesContractId]);
    const contract = await SalesContractFacade.sourceContract(m, salesContractId);
    // F-OA0-03: CREATE and VIEW scope on the projected PR (creator, responsible of the HĐ, owner; no assignee yet).
    const draft = { creatorId: user.id, responsibleIds: [contract?.responsibleSalesUserId ?? null, contract?.responsiblePmUserId ?? null], orgUnitId: owner };
    if (!canAccessDraft(s, VIEW, CREATE, draft)) throw new ForbiddenException(`Missing permission: ${CREATE}`);
    if (dossierChanged(dossier) && !matchesDraft(s, DOSSIER, draft)) throw new ForbiddenException(`Missing permission: ${DOSSIER}`);
    const creatorRoute = await prWorkflow.creatorRoute(m, user, salesContractId, route);
    assertPrLines(lines);
    await SalesContractFacade.lockActiveLines(m, salesContractId, scLineIds(lines));
    await prWorkflow.validateSelection(m, { ...draft, route: creatorRoute }, selection);
    const number = await wf.nextDocumentNumber(m, 'PR');
    const [pr] = await m.query(
      `INSERT INTO purchase_requisitions (document_number, sales_contract_id, category, purpose, created_by, creator_route, draft_approver_id, draft_receiver_id, owner_org_unit_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [number, salesContractId, category, purpose?.trim() || null, user.id, creatorRoute, selection.approverId ?? null, selection.receiverId ?? null, owner],
    );
    await savePrCommercialHeader(m, pr.id, selection);
    await this.writePrLines(m, pr.id, lines);
    await assertPrSerialQuantities(m, pr.id);
    const template = await dossierTemplate(m, 'PR');
    if (dossier && dossier.revision !== template.revision) {
      throw new BusinessError('PR_DOSSIER_TEMPLATE_CHANGED', 'Cấu hình hồ sơ đã thay đổi. Dữ liệu đang nhập được giữ lại.', HttpStatus.CONFLICT);
    }
    await snapshotDocumentDossier(m, 'PR', pr.id, user.id, template.rows);
    if (dossierChanged(dossier)) {
      await this.writeDossier(m, 'PR', pr.id, user.id, this.newDossierContext(dossier.sessionKey ?? dossier.requestKey), dossier, true);
    }
    return { id: pr.id as number, documentNumber: number };
  }

  /**
   * Inserts a PR line, or updates line `l.id` in place. Snapshot and UoM are captured when selecting a main product (03 §1a).
   * A line referenced by a (canceled) PO line keeps its product: that PO still shows it.
   */
  private async writePrLines(m: EntityManager, id: number, lines: PrLineInput[]) {
    const field: Record<string, string> = {
      SUPPLIER_NOT_FOUND: 'supplierId', BRAND_NOT_FOUND: 'brandId',
      UOM_NOT_FOUND: 'unitOfMeasureId', TAX_RATE_NOT_FOUND: 'taxRateId', PR_INVALID_TAX_RATE: 'taxRateId',
    };
    for (const [index, line] of lines.entries()) {
      try {
        await this.writePrLine(m, id, line);
      } catch (error) {
        if (error instanceof BusinessError && field[error.code]) throw new PrLineError(error, { index, field: field[error.code] });
        throw error;
      }
    }
  }

  private async writePrLine(m: EntityManager, prId: number, l: PrLineInput) {
    const [existing] = l.id ? await m.query(
      'SELECT * FROM purchase_requisition_lines WHERE id = $1 AND purchase_requisition_id = $2', [l.id, prId],
    ) : [];
    if (l.id && !existing) throw new BusinessError('PR_LINE_NOT_FOUND', 'The line does not belong to this PR');
    const productId = l.productId ?? null;
    const temporaryProductId = l.temporaryProductId ?? null;
    const sameSource = existing && existing.product_id === productId && existing.temporary_product_id === temporaryProductId;
    let item: { code: string; name: string; description: string | null; brand_id: number | null; unit_of_measure_id: number | null } | undefined = sameSource ? {
      code: existing.snapshot_code, name: existing.snapshot_name, description: existing.snapshot_description,
      brand_id: existing.brand_id, unit_of_measure_id: existing.unit_of_measure_id,
    } : undefined;
    if (productId !== null) {
      await ProductUsage.markUsed(m, productId, { stock: false, existingReference: !!sameSource });
      const [product]: NonNullable<typeof item>[] = await m.query(`SELECT part_number AS code, name, description, brand_id, unit_of_measure_id
        FROM products WHERE id = $1`, [productId]);
      item ??= product;
      item.brand_id ??= product.brand_id;
      if ((l.brandId != null && l.brandId !== item.brand_id)
        || (l.unitOfMeasureId != null && l.unitOfMeasureId !== item.unit_of_measure_id)) {
        throw new BusinessError('PR_PRODUCT_DETAILS_MISMATCH', 'Brand and unit must match the main product');
      }
    } else if (!sameSource) {
      const temporary = await CatalogFacade.contractItem(m, null, temporaryProductId);
      if (!temporary) throw new BusinessError('PR_TEMPORARY_PRODUCT_NOT_FOUND', 'Temporary product not found or inactive');
      item = { ...temporary, brand_id: null, unit_of_measure_id: null };
    }
    if (!item) throw new BusinessError('PR_INVALID_LINE', 'Catalog item not found');

    const brandId = productId !== null ? item.brand_id : l.brandId === undefined ? item.brand_id ?? null : l.brandId;
    const uomId = productId !== null ? item.unit_of_measure_id : l.unitOfMeasureId === undefined ? item.unit_of_measure_id ?? null : l.unitOfMeasureId;
    const supplierId = l.supplierId === undefined ? (sameSource ? existing.supplier_id : null) : l.supplierId;
    const taxId = l.taxRateId === undefined ? existing?.tax_rate_id ?? null : l.taxRateId;
    const sameBrand = sameSource && brandId === existing.brand_id;
    const sameSupplier = sameSource && supplierId === existing.supplier_id;

    if (productId === null && brandId !== null && !sameBrand) await CatalogFacade.assertActive(m, 'brand', brandId);
    if (supplierId !== null && !sameSupplier) await CatalogFacade.assertActive(m, 'supplier', supplierId);
    if (productId === null && uomId !== null && !(sameSource && uomId === existing.unit_of_measure_id)) {
      await CatalogFacade.assertActive(m, 'uom', uomId);
    }
    if (taxId !== null && taxId !== existing?.tax_rate_id) await CatalogFacade.assertDocumentTaxRate(m, taxId);

    const values = [prId, l.salesContractLineId ?? null, productId, temporaryProductId, item.code, item.name, item.description,
      l.requirementDescription === undefined ? (existing ? existing.requirement_description : item.description) : l.requirementDescription,
      brandId, supplierId, uomId, l.quantity, l.unitPrice ?? existing?.unit_price ?? '0', taxId,
      sameBrand ? existing.brand_name : null, sameSupplier ? existing.supplier_name : null,
      sameSource && uomId === existing.unit_of_measure_id ? existing.uom_code : null,
      taxId !== null && taxId === existing?.tax_rate_id ? existing.tax_rate : null];
    const snapshots = `COALESCE($15, (SELECT name FROM brands WHERE id = $9)),
      COALESCE($16, (SELECT name FROM suppliers WHERE id = $10)), COALESCE($17, (SELECT code FROM units_of_measure WHERE id = $11)),
      COALESCE($18, (SELECT rate FROM tax_rates WHERE id = $14))`;
    if (!l.id) {
      await m.query(`INSERT INTO purchase_requisition_lines (purchase_requisition_id, sales_contract_line_id, product_id,
        temporary_product_id, snapshot_code, snapshot_name, snapshot_description, requirement_description, brand_id,
        supplier_id, unit_of_measure_id, quantity, unit_price, tax_rate_id, brand_name, supplier_name, uom_code, tax_rate)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, ${snapshots})`, values);
      return;
    }
    wf.assertLineUpdated(await m.query(`
      UPDATE purchase_requisition_lines l SET (sales_contract_line_id, product_id, temporary_product_id, snapshot_code,
        snapshot_name, snapshot_description, requirement_description, brand_id, supplier_id, unit_of_measure_id, quantity,
        unit_price, tax_rate_id, brand_name, supplier_name, uom_code, tax_rate) =
        ($2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, ${snapshots})
      WHERE l.id = $19 AND l.purchase_requisition_id = $1 AND
        ((l.product_id IS NOT DISTINCT FROM $3 AND l.temporary_product_id IS NOT DISTINCT FROM $4
          AND l.sales_contract_line_id IS NOT DISTINCT FROM $2)
          OR NOT EXISTS (SELECT 1 FROM purchase_order_lines pol WHERE pol.purchase_requisition_line_id = l.id))`,
      [...values, l.id]), l.id);
  }

  /** Edit a DRAFT/REJECTED PR by its creator: lines (HĐ line, product → UoM, quantity); the HĐ stays the same. */
  updatePurchaseRequisition(user: CurrentUser, id: number, version: number, lines: PrLineInput[], selection: prWorkflow.PrSelection & PrCommercialHeader & { purpose?: string; dossier?: DossierUpdate } = {}) {
    return this.ds.transaction(m => this.updatePr(m, user, id, version, lines, selection));
  }

  private async updatePr(m: EntityManager, user: CurrentUser, id: number, version: number, lines: PrLineInput[], selection: prWorkflow.PrSelection & PrCommercialHeader & { purpose?: string; dossier?: DossierUpdate }, context?: ActionContext) {
    // Gate, then VIEW + CREATE scope (403/404) before any rule; re-checked on the locked row below (lock order HĐ lines → PR).
    const s = await loadDataScope(m, user.id, true);
    await assertCanAct(m, s, VIEW, CREATE, PR_SOURCE, id);
    const [head] = await m.query(`SELECT sales_contract_id, version FROM purchase_requisitions WHERE id = $1`, [id]);
    if (!head) throw new NotFoundException();
    wf.assertVersion(head, version);
    const saved: { id: number; source: number | null }[] = await m.query(
      'SELECT id, sales_contract_line_id AS source FROM purchase_requisition_lines WHERE purchase_requisition_id = $1', [id],
    );
    const sources = new Map(saved.map(line => [line.id, line.source]));
    lines = lines.map(line => ({
      ...line, salesContractLineId: line.salesContractLineId === undefined && line.id ? sources.get(line.id) : line.salesContractLineId,
    }));
    if (lines.some(line => line.salesContractLineId != null && sources.get(line.id ?? 0) !== line.salesContractLineId)) {
      await SalesContractFacade.lockReadable(m, s, [head.sales_contract_id]);
    }
    // Lock order: HĐ lines → document (ARCHITECTURE §2.1a); the HĐ must still be ACTIVE.
    await SalesContractFacade.lockActiveLines(m, head.sales_contract_id, scLineIds(lines));
    const doc = await prWorkflow.lock(m, id);
    await assertCanAct(m, s, VIEW, CREATE, PR_SOURCE, id);
    if (dossierChanged(selection.dossier)) {
      await this.assertScoped(m, s, DOSSIER, id);
      await this.assertPrDossierSnapshot(m, id);
    }
    if (context) assertActionContext(doc, doc.approval_round, prWorkflow.currentStep(doc.approval_status), context);
    wf.assertEditable(doc, user, version);
    await prWorkflow.creatorRoute(m, user, doc.sales_contract_id, doc.creator_route);
    assertPrLines(lines);
    const changedSelection = {
      approverId: selection.approverId === doc.draft_approver_id ? undefined : selection.approverId,
      receiverId: selection.receiverId === doc.draft_receiver_id ? undefined : selection.receiverId,
    };
    if (changedSelection.approverId != null || changedSelection.receiverId != null) {
      await prWorkflow.validateSelection(m, await savedCandidateContext(m, doc), changedSelection);
    }
    await wf.deleteOmittedLines(m, 'purchase_requisition_lines', 'purchase_requisition_id', id, lines.flatMap((l) => (l.id ? [l.id] : [])));
    await savePrCommercialHeader(m, id, selection);
    await this.writePrLines(m, id, lines);
    await assertPrSerialQuantities(m, id);
    if (dossierChanged(selection.dossier)) {
      await this.writeDossier(m, 'PR', id, user.id, this.existingDossierContext(id, selection.dossier.sessionKey), selection.dossier);
    }
    await wf.setStatus(m, 'PR', doc, doc.approval_status,
      ', draft_approver_id = CASE WHEN $3 THEN $4 ELSE draft_approver_id END, draft_receiver_id = CASE WHEN $5 THEN $6 ELSE draft_receiver_id END, purpose = CASE WHEN $7 THEN $8 ELSE purpose END',
      [selection.approverId !== undefined, selection.approverId ?? null, selection.receiverId !== undefined, selection.receiverId ?? null,
        selection.purpose !== undefined, selection.purpose?.trim() || null]);
    await wf.record(m, 'PR', id, 'EDIT', user.id, undefined, {
      previousStatus: doc.approval_status, nextStatus: doc.approval_status, round: doc.approval_round,
    });
  }

  saveNewPr(user: CurrentUser, dto: PrCreateSelection & { salesContractId: number; lines: PrLineInput[];
    category?: LineCategory; purpose?: string; route?: prWorkflow.PrRoute; requestKey: string; submit: boolean; dossier?: NewDossierUpdate }) {
    // PostgreSQL UUID equality ignores case. Use the same representation for the advisory lock and the row.
    const requestKey = dto.requestKey.toLowerCase();
    const commercialHeader = [dto.name, dto.description, dto.requisitionDate, dto.requiredDate, dto.currencyId, dto.exchangeRateSource, dto.exchangeRate];
    if (dto.refreshCatalogExchangeRate !== undefined) commercialHeader.push(String(dto.refreshCatalogExchangeRate));
    const commercialLines = dto.lines.map(line => [line.temporaryProductId, line.brandId, line.supplierId, line.unitOfMeasureId,
      line.requirementDescription, line.unitPrice, line.taxRateId]);
    const hasCommercialFields = [...commercialHeader, ...commercialLines.flat()].some(value => value !== undefined);
    const fingerprint = createHash('sha256').update(JSON.stringify([
      dto.salesContractId, dto.category, dto.purpose, dto.route, dto.approverId, dto.receiverId, dto.submit,
      dto.lines.map(line => [line.id, line.productId, line.salesContractLineId, line.quantity]),
      ...(hasCommercialFields ? [[commercialHeader, commercialLines]] : []),
      ...(dto.ownerOrgUnitId !== undefined ? [['owner', dto.ownerOrgUnitId]] : []),
      ...(dto.dossier ? [[dto.dossier.revision, dto.dossier.sessionKey, dto.dossier.rows.map(row => [row.dossierTypeId, row.version, row.hasPaper,
        row.issuedOn ?? null, row.issuer ?? null, row.note ?? null, row.fileId ?? null]),
        // F04: supplements only when sent, so a pre-R04 payload keeps its fingerprint across the deployment.
        ...(dto.dossier.added?.length ? [dto.dossier.added] : [])]] : []),
    ])).digest('hex');
    return this.ds.transaction(async m => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [user.id, 'PR:create:' + requestKey]);
      const [existing] = await m.query(`SELECT id, document_number AS "documentNumber", create_request_fingerprint AS fingerprint
        FROM purchase_requisitions WHERE created_by = $1 AND create_request_key = $2`, [user.id, requestKey]);
      if (existing) {
        await this.lockPr(m, user, existing.id, CREATE);
        if (existing.fingerprint !== fingerprint) throw new BusinessError('PR_REQUEST_REUSED', 'The request key was already used for different data', HttpStatus.CONFLICT);
        return { id: existing.id as number, documentNumber: existing.documentNumber as string };
      }
      const pr = await this.createPr(m, user, dto.salesContractId, dto.lines, dto.category ?? 'SALES_GOODS', dto.purpose, dto.route, dto,
        dto.dossier ? { ...dto.dossier, requestKey } : undefined);
      if (dto.submit) await this.submitSavedPr(m, user, pr.id);
      await m.query('UPDATE purchase_requisitions SET create_request_key = $2, create_request_fingerprint = $3 WHERE id = $1',
        [pr.id, requestKey, fingerprint]);
      return pr;
    });
  }

  submitEditedPr(user: CurrentUser, id: number, dto: ActionContext & prWorkflow.PrSelection & PrCommercialHeader & { lines: PrLineInput[]; purpose?: string; dossier?: DossierUpdate }) {
    return this.ds.transaction(async m => {
      await this.updatePr(m, user, id, dto.version, dto.lines, dto, dto);
      await this.submitSavedPr(m, user, id);
    });
  }

  private async submitSavedPr(m: EntityManager, user: CurrentUser, id: number) {
    const { doc } = await this.lockPr(m, user, id, CREATE);
    if (!doc.draft_approver_id || !doc.draft_receiver_id) throw new BusinessError('PR_CANDIDATE_NOT_ELIGIBLE', 'Select both workflow assignees');
    await assertPrSerialQuantities(m, id);
    await prWorkflow.submit(m, doc, user, { version: doc.version, round: doc.approval_round, step: 'CREATE',
      approverId: doc.draft_approver_id, receiverId: doc.draft_receiver_id });
  }

  /**
   * PO from lines of DONE PRs (spec §3–§6): one supplier and one currency, owner unit chosen among the creator's active
   * memberships (primary by default, fixed afterwards). Quantity is allocated only by this successful save.
   */
  createPurchaseOrder(user: CurrentUser, supplierId: number, lines: PoLineInput[],
    header: PoHeaderInput & { ownerOrgUnitId?: number | null; draftApproverId?: number | null; submitApproverId?: number; dossier?: NewDossierUpdate } = {}) {
    wf.assertUniqueSourceLines(lines.map((l) => l.sourceLineId));
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      // Owner unit never inherited from the PR (spec §9); CREATE and VIEW scope on the projected PO.
      const owner = await ownerOrgUnit(m, user.id, header.ownerOrgUnitId);
      if (!canAccessDraft(scope, PO_VIEW, PO_CREATE, { creatorId: user.id, orgUnitId: owner })) throw new ForbiddenException(`Missing permission: ${PO_CREATE}`);
      const ids = lines.map(line => line.sourceLineId);
      await ProcurementFacade.lockSourceLines(m, ids);
      await CatalogFacade.assertActive(m, 'supplier', supplierId);
      const sources = await lockPoSources(m, ids);
      const currency = poCurrency([...sources.values()]);
      assertPoSupplier([...sources.values()], supplierId);
      const number = await wf.nextDocumentNumber(m, 'PO');
      const [po] = await m.query(`INSERT INTO purchase_orders (document_number, supplier_id, supplier_name, owner_org_unit_id, created_by,
          currency_id, currency_code, currency_decimal_places, exchange_rate_source, exchange_rate)
        SELECT $1, s.id, s.name, $3, $4, c.id, $6, $7, 'CATALOG', c.exchange_rate FROM suppliers s, currencies c
         WHERE s.id = $2 AND c.id = $5 RETURNING id`,
      [number, supplierId, owner, user.id, currency.currencyId, currency.currencyCode, currency.decimalPlaces]);
      await savePoHeader(m, po.id, header);
      for (const l of lines) await writePoLine(m, po.id, l, sources.get(l.sourceLineId)!);
      await this.changePoProducts(m, po.id, user.id, lines);
      await assertPoSerialQuantities(m, po.id);
      await assertPoPrices(m, po.id);
      await assertAllocation(m, ids);
      const dossier = header.dossier;
      const template = await dossierTemplate(m, 'PO');
      const changes = dossierChanged(dossier);
      if (changes) {
        if (!matchesDraft(scope, PO_DOSSIER, { creatorId: user.id, orgUnitId: owner })) {
          throw new ForbiddenException(`Missing permission: ${PO_DOSSIER}`);
        }
        if (dossier.revision !== template.revision) throw new BusinessError('PR_DOSSIER_TEMPLATE_CHANGED',
          'Dossier configuration has changed', HttpStatus.CONFLICT);
      }
      await snapshotDocumentDossier(m, 'PO', po.id, user.id, template.rows);
      if (changes) await this.writeDossier(m, 'PO', po.id, user.id, this.poDossierContext('new', dossier.sessionKey), dossier, true);
      if (header.submitApproverId) await this.submitSavedPo(m, user, po.id, header.submitApproverId);
      else if (header.draftApproverId !== undefined) await poWorkflow.saveDraftApprover(m, await poWorkflow.lock(m, po.id), header.draftApproverId);
      return { id: po.id as number, documentNumber: number };
    });
  }

  /**
   * Edit a DRAFT/REJECTED PO by its creator: header, line quantity/price/tax/description, added and removed lines. The
   * supplier, currency and owner unit are fixed. The PO's own allocation is replaced, never counted twice (spec §3).
   */
  updatePurchaseOrder(user: CurrentUser, id: number, version: number, supplierId: number | undefined,
    lines: (Omit<PoLineInput, 'sourceLineId'> & { sourceLineId?: number })[],
    header: PoHeaderInput & { draftApproverId?: number | null; submitApproverId?: number; dossier?: DossierUpdate } = {}) {
    return this.ds.transaction(async (m) => {
      const scope = await loadDataScope(m, user.id, true);
      await assertCanAct(m, scope, PO_VIEW, PO_CREATE, PO_SOURCE, id);
      const doc = await poWorkflow.lock(m, id);
      wf.assertEditable(doc, user, version);
      const dossier = header.dossier;
      const changed = dossierChanged(dossier);
      if (changed && !await this.canManagePoDossier(m, scope, id)) {
        throw new ForbiddenException(`Missing permission: ${PO_DOSSIER}`);
      }
      const [current] = await m.query('SELECT supplier_id, currency_id FROM purchase_orders WHERE id = $1', [id]);
      if (supplierId !== undefined && supplierId !== current.supplier_id) {
        throw new BusinessError('PO_SUPPLIER_READONLY', 'The supplier of a purchase order cannot be changed', HttpStatus.CONFLICT);
      }
      const existing: { id: number; sourceLineId: number }[] = await m.query(
        'SELECT id, purchase_requisition_line_id AS "sourceLineId" FROM purchase_order_lines WHERE purchase_order_id = $1', [id],
      );
      const kept = new Map(existing.map(line => [line.id, line.sourceLineId]));
      const resolved = lines.map(line => {
        const sourceLineId = line.id ? kept.get(line.id) : line.sourceLineId;
        if (sourceLineId == null || (line.sourceLineId != null && sourceLineId !== line.sourceLineId)) {
          throw new BusinessError('LINE_NOT_EDITABLE', 'The source of an existing PO line cannot be changed', HttpStatus.CONFLICT);
        }
        return { ...line, sourceLineId };
      });
      const ids = resolved.map(line => line.sourceLineId);
      wf.assertUniqueSourceLines(ids);
      await ProcurementFacade.lockSourceLines(m, resolved.filter(line => !line.id).map(line => line.sourceLineId));
      const affectedIds = [...new Set([...ids, ...kept.values()])];
      const sources = await lockPoSources(m, affectedIds);
      const added = resolved.filter(line => !line.id).map(line => sources.get(line.sourceLineId)!);
      if (added.length) { poCurrency(added, current.currency_id); assertPoSupplier(added, current.supplier_id); }
      await wf.deleteOmittedLines(m, 'purchase_order_lines', 'purchase_order_id', id, resolved.flatMap((l) => (l.id ? [l.id] : [])));
      await savePoHeader(m, id, header);
      for (const l of resolved) await writePoLine(m, id, l, sources.get(l.sourceLineId)!);
      await this.changePoProducts(m, id, user.id, resolved);
      await assertPoSerialQuantities(m, id);
      await releaseUnusedMappings(m, affectedIds);
      await this.checkPoSources(m, id);
      await assertPoPrices(m, id);
      await assertAllocation(m, ids);
      if (changed) {
        await snapshotDocumentDossier(m, 'PO', id, user.id);
        await this.writeDossier(m, 'PO', id, user.id, this.poDossierContext(id, dossier.sessionKey), dossier);
      }
      await wf.markEdited(m, 'PO', id, user.id);
      if (header.submitApproverId) await this.submitSavedPo(m, user, id, header.submitApproverId);
      else if (header.draftApproverId !== undefined) await poWorkflow.saveDraftApprover(m, doc, header.draftApproverId);
    });
  }

  private async changePoProducts(m: EntityManager, id: number, userId: number, lines: PoLineInput[]) {
    for (const line of lines.filter(item => item.productChange).sort((a, b) => a.sourceLineId - b.sourceLineId)) {
      const [before] = await m.query(`SELECT l.id, l.unit_of_measure_id AS "uomId", p.id AS "productId",
          COALESCE(p.part_number, prl.snapshot_code) AS "partNumber"
        FROM purchase_order_lines l JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
        ${PO_LINE_PRODUCT_JOINS} WHERE l.purchase_order_id = $1 AND prl.id = $2`, [id, line.sourceLineId]);
      await saveProductChange(m, { type: 'PO', id, lineId: before.id, prLineId: line.sourceLineId,
        uomId: before.uomId, userId, before: { productId: before.productId, partNumber: before.partNumber } }, line.productChange!);
    }
  }

  /** Workflow recheck of Σ allocation ≤ PR line (spec §3), PR lines locked in id order like every PO save. */
  private async checkPoLimits(m: EntityManager, poId: number) {
    const ids: number[] = (await m.query('SELECT purchase_requisition_line_id AS id FROM purchase_order_lines WHERE purchase_order_id = $1', [poId]))
      .map((row: { id: number }) => row.id);
    await lockPoSources(m, ids);
    await assertAllocation(m, ids);
  }

  /** Approver candidates (spec §8): readable (404), PO.CREATE in scope (403), the creator only (403), DRAFT/REJECTED at `version`. */
  poCandidates(user: CurrentUser, id: number, version: number, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanAct(m, scope, PO_VIEW, PO_CREATE, PO_SOURCE, id);
      const [doc]: poWorkflow.PoHeader[] = await m.query('SELECT * FROM purchase_orders WHERE id = $1', [id]);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      const { items, total } = await poWorkflow.poCandidates(m, doc, page);
      return { approvers: items, approverTotal: total };
    });
  }

  newPoCandidates(user: CurrentUser, requestedOwner: number | undefined, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const draft = { creatorId: user.id, orgUnitId: await ownerOrgUnit(m, user.id, requestedOwner) };
      if (!canAccessDraft(scope, PO_VIEW, PO_CREATE, draft)) throw new ForbiddenException(`Missing permission: ${PO_CREATE}`);
      const { items, total } = await poWorkflow.projectedPoCandidates(m, draft, page);
      return { approvers: items, approverTotal: total };
    });
  }

  private async submitSavedPo(m: EntityManager, user: CurrentUser, id: number, approverId: number) {
    const doc = await poWorkflow.lock(m, id);
    await this.submitLockedPo(m, doc, user, { approverId, version: doc.version, round: doc.approval_round, step: 'CREATE' });
  }

  private submitLockedPo(m: EntityManager, doc: poWorkflow.PoHeader, user: CurrentUser, dto: ActionContext & { approverId: number }) {
    return poWorkflow.submit(m, doc, user, dto, async () => {
      await this.assertPoReady(m, doc.id);
      await this.checkPoSources(m, doc.id);
      await assertPoSerialQuantities(m, doc.id);
      await assertPoPrices(m, doc.id);
      await this.checkPoLimits(m, doc.id);
    });
  }

  /** Commercial data required to submit (spec §6, §8): delivery date, payment term, delivery location, currency, ≥ 1 priced line. */
  private async assertPoReady(m: EntityManager, poId: number) {
    const [po] = await m.query(`SELECT expected_delivery_date, payment_term_id, delivery_location_id, currency_id, exchange_rate,
        (SELECT count(*)::int FROM purchase_order_lines WHERE purchase_order_id = d.id) AS lines,
        (SELECT count(*)::int FROM purchase_order_lines WHERE purchase_order_id = d.id AND (unit_price IS NULL OR unit_price <= 0 OR tax_rate IS NULL)) AS unpriced
      FROM purchase_orders d WHERE id = $1`, [poId]);
    const missing = [
      ...(po.expected_delivery_date ? [] : ['expectedDeliveryDate']), ...(po.payment_term_id ? [] : ['paymentTermId']),
      ...(po.delivery_location_id ? [] : ['deliveryLocationId']), ...(po.currency_id && po.exchange_rate ? [] : ['currency']),
      ...(po.lines ? [] : ['lines']), ...(po.unpriced ? ['unitPrice'] : []),
    ];
    if (missing.length) throw new BusinessError('PO_NOT_READY', `Complete before submitting: ${missing.join(', ')}`);
  }

  /** PO source re-check (03 §7): every referenced PR must still be DONE (PR headers locked for share). */
  private async checkPoSources(m: EntityManager, poId: number) {
    const prs: { approval_status: string }[] = await m.query(
      `SELECT approval_status FROM purchase_requisitions
        WHERE id IN (SELECT prl.purchase_requisition_id FROM purchase_order_lines pol
                       JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id WHERE pol.purchase_order_id = $1)
        ORDER BY id FOR SHARE`,
      [poId],
    );
    const bad = prs.find((p) => p.approval_status !== 'DONE');
    if (bad) throw new BusinessError('PR_SOURCE_NOT_DONE', 'A source PR is no longer DONE');
  }

  submitPr(id: number, user: CurrentUser, dto: prWorkflow.PrSubmission) {
    return this.ds.transaction(async m => {
      const { doc } = await this.lockPr(m, user, id, CREATE);
      await assertPrSerialQuantities(m, id);
      await prWorkflow.submit(m, doc, user, dto);
    });
  }

  actOnPr(id: number, user: CurrentUser, action: prWorkflow.PrAction, context: ActionContext, reason?: string) {
    return this.ds.transaction(async m => {
      // Action permission by step: approval → PR.APPROVE, receipt → PR.RECEIVE, creator actions → PR.CREATE (§7).
      const { doc } = await this.lockPr(m, user, id, d => action === 'recall' || action === 'cancel' ? CREATE
        : action === 'receive' || (action === 'reject' && d.approval_status === 'WAITING_FOR_RECEIPT') ? 'PR.RECEIVE' : 'PR.APPROVE');
      const hasChildren = async () => (await m.query(
        `SELECT 1 FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.purchase_order_id
           JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
          WHERE prl.purchase_requisition_id = $1 AND po.approval_status <> 'CANCELED' LIMIT 1`, [id],
      )).length > 0;
      if (action === 'approve') await assertPrSerialQuantities(m, id);
      await prWorkflow.decide(m, doc, user, action, reason, hasChildren, context);
    });
  }

  reassignPr(id: number, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string }) {
    return this.ds.transaction(async m => {
      const { doc, scoped } = await this.lockPr(m, user, id);
      await prWorkflow.reassign(m, doc, user, dto, scoped);
    });
  }

  prReassignmentCandidates(id: number, user: CurrentUser, context: ActionContext, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      await assertCanRead(m, s, VIEW, PR_SOURCE, id);
      const [doc] = await m.query('SELECT * FROM purchase_requisitions WHERE id = $1', [id]);
      const scoped = await this.scopedOn(m, s, id);
      return prWorkflow.reassignmentCandidates(m, doc, user, scoped, context, page);
    });
  }

  /** PO action gate (BA-AUTH-02/06): readable in PO.VIEW scope (404), then `action` in its own scope (403); grants gate held. */
  private async assertCanActOnPo(m: EntityManager, user: CurrentUser, id: number, action: string) {
    await assertCanAct(m, await loadDataScope(m, user.id, true), PO_VIEW, action, PO_SOURCE, id);
  }

  /** Scoped PO permissions whose own scope matches PO `id` (detail flags, reassignment path). */
  private async poScopedOn(m: EntityManager, s: DataScope, id: number) {
    const hits: string[] = [];
    for (const p of PO_ACTIONS) if (hasPermission(s, p) && await inScope(m, s, p, PO_SOURCE, id)) hits.push(p);
    return hits;
  }

  private async poHasChildren(m: EntityManager, id: number) {
    return (await m.query(`SELECT 1 FROM goods_receipt_requests WHERE purchase_order_id = $1 AND approval_status <> 'CANCELED' LIMIT 1`, [id])).length > 0;
  }

  /** Spec §8 submit: commercial data, PR sources still DONE, prices and PR allocation re-checked in the same transaction. */
  submitPo(id: number, user: CurrentUser, dto: ActionContext & { approverId: number }) {
    return this.ds.transaction(async m => {
      await this.assertCanActOnPo(m, user, id, PO_CREATE);
      const doc = await poWorkflow.lock(m, id);
      await this.submitLockedPo(m, doc, user, dto);
    });
  }

  /** approve/reject: PO.APPROVE; confirm/recall/cancel: PO.CREATE (creator actions, spec §9). One transaction each. */
  actOnPo(id: number, user: CurrentUser, action: poWorkflow.PoAction, context: ActionContext, reason?: string) {
    return this.ds.transaction(async m => {
      await this.assertCanActOnPo(m, user, id, action === 'approve' || action === 'reject' ? 'PO.APPROVE' : PO_CREATE);
      const doc = await poWorkflow.lock(m, id);
      const cancelsDone = action === 'cancel' && doc.approval_status === 'DONE';
      if (action === 'approve' && doc.approval_status === 'WAITING_FOR_APPROVE') {
        await this.checkPoSources(m, id); await assertPoSerialQuantities(m, id); await this.checkPoLimits(m, id);
      }
      const sourceIds = action === 'cancel' || action === 'confirm'
        ? (await m.query('SELECT purchase_requisition_line_id AS id FROM purchase_order_lines WHERE purchase_order_id = $1', [id]))
          .map((line: { id: number }) => line.id) : [];
      // PO row → PR lines FOR UPDATE (id order): the same PR-line lock GIR submit/approve take after HĐ lines, so a cancel and a
      // GIR action on one PR line serialize; GIR never locks a PO row, so no cycle.
      if (sourceIds.length) await lockProductSources(m, sourceIds);
      await poWorkflow.decide(m, doc, user, action, reason, context, () => this.poHasChildren(m, id));
      if (cancelsDone) await assertDoneCancelKeepsGirQuota(m, id, sourceIds);
      if (action === 'cancel') await releaseUnusedMappings(m, sourceIds);
    });
  }

  reassignPo(id: number, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string }) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await poWorkflow.lock(m, id);
      await assertCanRead(m, s, PO_VIEW, PO_SOURCE, id);
      await poWorkflow.reassign(m, doc, user, dto, await this.poScopedOn(m, s, id));
    });
  }

  poReassignmentCandidates(id: number, user: CurrentUser, context: ActionContext, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      await assertCanRead(m, s, PO_VIEW, PO_SOURCE, id);
      const [doc] = await m.query('SELECT * FROM purchase_orders WHERE id = $1', [id]);
      return poWorkflow.reassignmentCandidates(m, doc, user, await this.poScopedOn(m, s, id), context, page);
    });
  }

  readPoHistory(user: CurrentUser, id: number, before?: number) {
    return readSnapshot(this.ds, async m => {
      await assertCanRead(m, await loadDataScope(m, user.id), PO_VIEW, PO_SOURCE, id);
      return documentPage(m, 'PO', id, 'history', before);
    });
  }

  /** The user's PO notifications, only for POs inside their PO.VIEW scope (as for PR). */
  listPoNotifications(recipientId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = scopeFilter(await loadDataScope(m, recipientId), PO_VIEW, PO_SOURCE.cols, 2);
      if (!scope) return [];
      return m.query(`SELECT n.id, n.po_id AS "poId", d.document_number AS "documentNumber",
        n.action, n.round, n.reason, n.created_at AS "createdAt", n.read_at AS "readAt",
        n.task_step AS "taskStep", n.resolved_at AS "resolvedAt"
        FROM po_notifications n JOIN purchase_orders d ON d.id = n.po_id
        WHERE n.recipient_id = $1 AND ${scope.sql} ORDER BY n.id DESC`, [recipientId, ...scope.params]);
    });
  }

  async readPoNotification(recipientId: number, id: number) {
    await this.ds.query('UPDATE po_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2', [id, recipientId]);
  }

  /**
   * `assignedToMe` = "Chờ tôi duyệt" (04 §4). PR.VIEW scope only (BA-SCP-17, ADR-0014 superseded): no implicit read via
   * creator, responsible or assignee; `salesContractId` (PR tab of a HĐ) only narrows the list. Items and total share one
   * scope load, one filter and one snapshot (OA3.2 F02).
   */
  listPrs(user: CurrentUser, assignedToMe: boolean, salesContractId?: number, filters: {
    q?: string; category?: string; status?: string; from?: string; to?: string; sort?: keyof typeof PR_SORT;
    direction?: 'asc' | 'desc'; page?: number; size?: number;
  } = {}) {
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new BusinessError('PR_INVALID_DATE_RANGE', 'The start date must not be later than the end date');
    }
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      if (!hasPermission(s, VIEW)) throw new ForbiddenException(`Missing permission: ${VIEW}`);
      if (salesContractId !== undefined && !(await SalesContractFacade.canRead(m, s, salesContractId))) {
        return filters.page === undefined ? [] : { items: [], total: 0 };
      }
      const values: unknown[] = [user.id, assignedToMe, salesContractId ?? null, filters.q?.trim() ?? '', filters.category ?? null,
        filters.status ?? null, filters.from ?? null, filters.to ?? null];
      const scope = scopeFilter(s, VIEW, PR_SOURCE.cols, values.length + 1);
      if (!scope) return filters.page === undefined ? [] : { items: [], total: 0 };
      values.push(...scope.params);
      // COMMON-DOC-REF-001: contract number/customer/link show to every PR reader; the HĐ page answers 403 when unreadable.
      const contractNumber = 's.document_number';
      const customerName = 'c.name';
      const source = `FROM purchase_requisitions d
        JOIN sales_contracts s ON s.id = d.sales_contract_id JOIN customers c ON c.id = s.customer_id
        JOIN users requester ON requester.id = d.created_by`;
      const where = `WHERE (NOT $2 OR (d.approval_status IN ('WAITING_FOR_APPROVE', 'WAITING_FOR_RECEIPT') AND d.assigned_approver_id = $1))
        AND ($3::int IS NULL OR d.sales_contract_id = $3) AND ${scope.sql}
        AND ($4 = '' OR strpos(lower(d.document_number), lower($4)) > 0 OR strpos(lower(d.name), lower($4)) > 0
          OR strpos(lower(${contractNumber}), lower($4)) > 0 OR strpos(lower(${customerName}), lower($4)) > 0)
        AND ($5::text IS NULL OR d.category = $5) AND ($6::text IS NULL OR d.approval_status = $6)
        AND ($7::date IS NULL OR d.requisition_date >= $7) AND ($8::date IS NULL OR d.requisition_date <= $8)`;
      // ADR-0020 §4: sorting by a price field without VIEW_PRICE is refused, not silently ignored.
      if (filters.sort === 'currencyCode' && !canViewPrice(user, 'PR')) throw new BadRequestException('Sort by currencyCode requires PR.VIEW_PRICE');
      const sort = filters.sort === 'salesContractNumber' ? contractNumber : filters.sort === 'customerName' ? customerName
        : filters.sort && Object.hasOwn(PR_SORT, filters.sort) ? PR_SORT[filters.sort] : PR_SORT.createdAt;
      const size = filters.size ?? 25;
      // COMMON-ROW-ACTION-001 flags in the same query (no N+1), with the detail's rule (prWorkflow.leaveFlags).
      const create = scopeFilter(s, CREATE, PR_SOURCE.cols, values.length + 1);
      const selectValues = [...values, ...(create?.params ?? [])];
      const sql = `SELECT ${wf.DOC_COLUMNS}, d.category, d.sales_contract_id AS "salesContractId", ${PR_DETAILS},
        d.approval_round AS "approvalRound", ${create ? `(d.created_by = $1 AND ${create.sql})` : 'FALSE'} AS "creatorInScope",
        EXISTS (SELECT 1 FROM purchase_order_lines pol JOIN purchase_orders po ON po.id = pol.purchase_order_id
          JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
          WHERE prl.purchase_requisition_id = d.id AND po.approval_status <> 'CANCELED') AS "hasLivePo",
        ${contractNumber} AS "salesContractNumber", ${customerName} AS "customerName"
        ${source} ${PR_TOTALS} ${where} ORDER BY ${sort} ${filters.direction === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, d.id DESC`;
      const price = canViewPrice(user, 'PR');
      const flags = (rows: { approvalStatus: string; creatorInScope: boolean; hasLivePo: boolean }[]) =>
        rows.map(({ creatorInScope, hasLivePo, ...row }) => ({ ...row, step: prWorkflow.currentStep(row.approvalStatus),
          ...prWorkflow.leaveFlags(row.approvalStatus, creatorInScope, hasLivePo) }));
      if (filters.page === undefined) return hidePrice(flags(await m.query(sql, selectValues)), price);
      const [{ total }] = await m.query(`SELECT count(*)::int AS total ${source} ${where}`, values);
      const n = selectValues.length;
      const items = flags(await m.query(`${sql} LIMIT $${n + 1} OFFSET $${n + 2}`, [...selectValues, size, (filters.page - 1) * size]));
      return { items: hidePrice(items, price), total };
    });
  }

  listPrContracts(user: CurrentUser, q: string, page: number) {
    return readSnapshot(this.ds, m => SalesContractFacade.prOptions(m, user.id, q, page));
  }

  productPicker(source: 'main' | 'temporary', query: Parameters<typeof CatalogFacade.productPicker>[2]) {
    return CatalogFacade.productPicker(this.ds, source, query);
  }

  /** Scoped PR permissions (`PR_ACTIONS`) whose own scope matches PR `id` (detail flags, reassignment paths). */
  private async scopedOn(m: EntityManager, s: DataScope, id: number) {
    // Sequential: `m` is one transaction client, which pg cannot run queries on concurrently (OA7.1 TD-A2).
    const hits: string[] = [];
    for (const p of PR_ACTIONS) if (hasPermission(s, p) && await inScope(m, s, p, PR_SOURCE, id)) hits.push(p);
    return hits;
  }

  /** Action permission + its scope on an already readable PR (403), e.g. dossier rows saved with an edit. */
  private async assertScoped(m: EntityManager, s: DataScope, permission: string, id: number) {
    if (!hasPermission(s, permission) || !(await inScope(m, s, permission, PR_SOURCE, id))) {
      throw new ForbiddenException(`Missing permission: ${permission}`);
    }
  }

  /**
   * Write boundary (OA3.2 step 3, like `SalesContractsService.lockForAction`): gate shared + scope → PR FOR UPDATE →
   * VIEW (403/404) and, with `action` (fixed or chosen from the locked row), its scope (403) → Business Rules in the caller.
   * Without `action` only VIEW is required (notes; reassignment checks its path's scope through `scoped`).
   */
  private async lockPr(m: EntityManager, user: CurrentUser, id: number, action?: string | ((doc: prWorkflow.PrHeader) => string)) {
    const s = await loadDataScope(m, user.id, true);
    if (!hasPermission(s, VIEW)) throw new ForbiddenException(`Missing permission: ${VIEW}`);
    const [source] = await m.query('SELECT sales_contract_id FROM purchase_requisitions WHERE id = $1', [id]);
    if (source) await SalesContractFacade.sourceContract(m, source.sales_contract_id);
    const doc = await prWorkflow.lock(m, id); // 404 when missing
    const permission = typeof action === 'function' ? action(doc) : action;
    if (permission) await assertCanAct(m, s, VIEW, permission, PR_SOURCE, id);
    else await assertCanRead(m, s, VIEW, PR_SOURCE, id);
    return { s, doc, scoped: await this.scopedOn(m, s, id) };
  }

  /** Readable PR header (VIEW + scope, 403/404) and the scoped permissions on it. Call inside `readSnapshot`. */
  private async readPr(m: EntityManager, user: CurrentUser, id: number) {
    const s = await loadDataScope(m, user.id);
    await assertCanRead(m, s, VIEW, PR_SOURCE, id);
    const [pr] = await m.query(
      `SELECT ${wf.DOC_COLUMNS}, d.approval_round AS "approvalRound", d.sales_contract_id AS "salesContractId", s.responsible_pm_user_id AS "responsiblePmUserId",
        d.creator_route AS "creatorRoute", d.draft_approver_id AS "draftApproverId", d.draft_receiver_id AS "draftReceiverId",
        (SELECT full_name FROM users WHERE id = d.draft_approver_id) AS "draftApproverName",
        (SELECT full_name FROM users WHERE id = d.draft_receiver_id) AS "draftReceiverName",
        s.responsible_sales_user_id AS "responsibleSalesUserId", s.status AS "contractStatus", d.category, ${PR_DETAILS},
        s.document_number AS "salesContractNumber", c.name AS "customerName", d.owner_org_unit_id AS "ownerOrgUnitId", (SELECT code || ' · ' || name FROM org_units WHERE id = d.owner_org_unit_id) AS "ownerOrgUnitName"
         FROM purchase_requisitions d JOIN sales_contracts s ON s.id = d.sales_contract_id JOIN customers c ON c.id = s.customer_id
         JOIN users requester ON requester.id = d.created_by
         ${PR_TOTALS}
        WHERE d.id = $1`,
      [id],
    );
    const scoped = await this.scopedOn(m, s, id);
    const { responsibleSalesUserId, contractStatus, ...header } = pr;
    const routeOwner = header.creatorRoute === 'SALES' ? responsibleSalesUserId : header.responsiblePmUserId;
    const canEdit = header.createdBy === user.id && scoped.includes(CREATE)
      && contractStatus === 'ACTIVE' && routeOwner === user.id && ['DRAFT', 'REJECTED'].includes(header.approvalStatus);
    const canViewContract = await SalesContractFacade.canRead(m, s, header.salesContractId);
    if (!canViewContract) {
      header.responsiblePmUserId = null;
    }
    return { header, scoped, canEdit, canViewContract, canViewPo: hasPermission(s, PO_VIEW), scope: s };
  }

  prDossierTemplate() { return dossierTemplate(this.ds.manager, 'PR'); }

  private newDossierContext(key: string) { return 'PR:new:' + key.toLowerCase(); }
  private existingDossierContext(id: number, session?: string) { return 'PR:' + id + ':' + (session?.toLowerCase() ?? ''); }

  private assertDossierManage(user: CurrentUser, status?: string) {
    if (!user.permissions.includes(DOSSIER)) throw new ForbiddenException(`Missing permission: ${DOSSIER}`);
    if (status === 'CANCELED') throw new BusinessError('PR_DOSSIER_CANCELED', 'Không thể cập nhật hồ sơ của PR đã hủy.', HttpStatus.CONFLICT);
  }

  /** DOSSIER-008 (F03): a PR without a dossier snapshot keeps an empty dossier, so nothing can be staged or saved for it. */
  private async assertPrDossierSnapshot(m: EntityManager, id: number) {
    if (!(await hasDossierSnapshot(m, 'PR', id))) {
      throw new BusinessError('PR_DOSSIER_LEGACY', 'PR tạo trước khi có hồ sơ chứng từ giữ hồ sơ trống.', HttpStatus.CONFLICT);
    }
  }

  prDossier(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const { header, scoped } = await this.readPr(m, user, id);
      return this.readDossier(m, 'PR', id, scoped.includes(DOSSIER) && header.approvalStatus !== 'CANCELED'
        && await hasDossierSnapshot(m, 'PR', id));
    });
  }

  savePrDossier(user: CurrentUser, id: number, body: DossierUpdate) {
    return this.ds.transaction(async m => {
      const { doc } = await this.lockPr(m, user, id, DOSSIER);
      this.assertDossierManage(user, doc.approval_status);
      await this.assertPrDossierSnapshot(m, id);
      await this.writeDossier(m, 'PR', id, user.id, this.existingDossierContext(id, body.sessionKey), body);
      return this.readDossier(m, 'PR', id, true);
    });
  }

  /** Staging writes a file outside any transaction: scope is checked here (snapshot) and again when rows are saved. */
  /** `typeId` null stages a supplemental file (UAT R04), outside the configured types. */
  async stagePrDossier(user: CurrentUser, key: string | number, typeId: number | null, file: IncomingDossierFile, session?: string) {
    this.assertDossierManage(user);
    if (typeof key === 'string') {
      const template = await this.prDossierTemplate();
      if (typeId !== null && !template.rows.some(row => row.dossierTypeId === typeId)) throw new NotFoundException('Dossier type not in current configuration');
      return this.dossiers.stage(user.id, this.newDossierContext(key), typeId, file);
    }
    const rows = await readSnapshot(this.ds, async m => {
      const { header, scoped } = await this.readPr(m, user, key);
      if (!scoped.includes(DOSSIER)) throw new ForbiddenException(`Missing permission: ${DOSSIER}`);
      this.assertDossierManage(user, header.approvalStatus);
      await this.assertPrDossierSnapshot(m, key);
      return this.dossiers.list(m, 'PR', key);
    });
    if (typeId !== null && !rows.some(row => row.dossierTypeId === typeId)) throw new NotFoundException('Dossier type not in snapshot');
    return this.dossiers.stage(user.id, this.existingDossierContext(key, session), typeId, file);
  }

  /**
   * Scope check and file lookup in one transaction (OA3.2 boundary, step 2: same `em`); not read-only because the
   * lookup locks the file row FOR SHARE. The stream is read after commit, without the gate.
   */
  downloadPrDossier(user: CurrentUser, key: string | number, fileId: number, session?: string) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      if (typeof key === 'string') {
        this.assertDossierManage(user);
        return this.dossiers.download(m, 'PR', null, fileId, { actor: user.id, context: this.newDossierContext(key) });
      }
      const { header, scoped } = await this.readPr(m, user, key);
      const temporary = session && scoped.includes(DOSSIER) && header.approvalStatus !== 'CANCELED'
        ? { actor: user.id, context: this.existingDossierContext(key, session) } : undefined;
      return this.dossiers.download(m, 'PR', key, fileId, temporary);
    });
  }

  /** Detail in one snapshot (OA3.2 F02). Action flags need the action's own scope on this PR, then the Business Rules. */
  getPr(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, m => this.readPrDetail(m, user, id));
  }

  private async readPrDetail(m: EntityManager, user: CurrentUser, id: number) {
    const { header, scoped, canEdit, canViewContract, canViewPo, scope } = await this.readPr(m, user, id);
    const lines = await m.query(
      `SELECT l.id, l.sales_contract_line_id AS "sourceLineId", l.product_id AS "productId", sl.item_name AS "ref", l.snapshot_code AS "partNumber", l.snapshot_name AS "productName",
              COALESCE(l.uom_code, u.code) AS uom, l.quantity,
              CASE WHEN l.product_id IS NULL THEN 'TEMPORARY' ELSE 'MAIN' END AS "sourceType",
              l.temporary_product_id AS "temporaryProductId", l.sales_contract_line_id AS "salesContractLineId",
              l.snapshot_description AS "itemDescription", l.requirement_description AS "requirementDescription",
              l.brand_id AS "brandId", l.brand_name AS "brandName", l.supplier_id AS "supplierId", l.supplier_name AS "supplierName",
              l.unit_of_measure_id AS "unitOfMeasureId", trim_scale(l.unit_price) AS "unitPrice", l.tax_rate_id AS "taxRateId", l.tax_rate AS "taxRate",
              money.net AS "subtotal", money.tax AS "taxAmount", money.net + money.tax AS "total",
              ${allocatedQuantitySql('l.id')} AS "usedQuantity"
         FROM purchase_requisition_lines l
         LEFT JOIN sales_contract_lines sl ON sl.id = l.sales_contract_line_id
         LEFT JOIN units_of_measure u ON u.id = l.unit_of_measure_id
         JOIN purchase_requisitions d ON d.id = l.purchase_requisition_id
         ${PR_AMOUNTS}
        WHERE l.purchase_requisition_id = $1 ORDER BY l.id`,
      [id],
    );
    if (!canViewContract) {
      for (const line of lines) {
        line.sourceLineId = null;
        line.salesContractLineId = null;
        line.ref = null;
      }
    }
    const children = await m.query(
      `SELECT DISTINCT po.id, po.document_number AS "documentNumber", po.approval_status AS "approvalStatus"
         FROM purchase_orders po JOIN purchase_order_lines pol ON pol.purchase_order_id = po.id
         JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
        WHERE prl.purchase_requisition_id = $1 ORDER BY po.id`,
      [id],
    );
    const [notes, history] = await Promise.all([
      documentPage(m, 'PR', id, 'notes'),
      documentPage(m, 'PR', id, 'history'),
    ]);
    const [workflowDoc]: prWorkflow.PrHeader[] = await m.query('SELECT * FROM purchase_requisitions WHERE id = $1', [id]);
    const canDecide = await prWorkflow.canDecideCurrent(m, workflowDoc, user, scoped);
    const canReassign = await prWorkflow.canReassign(m, workflowDoc, user, scoped, canDecide);
    const creatorRole = await grantRole(m, header.createdBy, 'PR.CREATE');
    const rejection = header.approvalStatus === 'REJECTED'
      ? await latestRoundActivity(m, 'PR', id, header.approvalRound, 'REJECT') : null;
    const leave = prWorkflow.leaveFlags(header.approvalStatus, header.createdBy === user.id && scoped.includes(CREATE),
      children.some((po: { approvalStatus: string }) => po.approvalStatus !== 'CANCELED'));
    // Child POs are listed only inside the reader's PO.VIEW scope; `leave` above still weighs every child.
    const readablePos = await readablePoIds(m, scope, children.map((po: { id: number }) => po.id));
    const price = canViewPrice(user, 'PR');
    hidePrice([header], price);
    hidePrice(lines, price);
    return { ...header, canViewPrice: price, ...await prWorkflow.pendingEligibility(m, workflowDoc), actionPermissions: scoped, ...leave, step: prWorkflow.currentStep(header.approvalStatus), canEdit, canDecide, creatorRole: creatorRole?.role ?? null, rejection: !canViewContract && rejection ? this.prHistoryEntry(rejection) : rejection, canReassign,
      lines: canViewPo ? lines : lines.map(({ usedQuantity, ...line }: { usedQuantity: string }) => line),
      children: children.filter((po: { id: number }) => readablePos.has(po.id)), history: canViewContract ? history.items : history.items.map(entry => this.prHistoryEntry(entry)), historyCursor: history.nextCursor,
      nodes: await m.query(`SELECT n.step, n.round, n.assignee_role_label AS "assigneeRoleLabel", n.result, n.assignee_id AS "assigneeId",
        a.full_name AS "assigneeName", u.full_name AS "actorName", n.acted_at AS "actedAt", n.invalidated_at AS "invalidatedAt"
        FROM pr_workflow_nodes n JOIN users a ON a.id = n.assignee_id LEFT JOIN users u ON u.id = n.actor_id
        WHERE n.pr_id = $1 ORDER BY n.round DESC, n.step`, [id]),
      notes: notes.items, notesCursor: notes.nextCursor };
  }

  async listPrCandidates(id: number, user: CurrentUser, version: number, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      await assertCanAct(m, await loadDataScope(m, user.id), VIEW, CREATE, PR_SOURCE, id);
      const [doc] = await m.query('SELECT * FROM purchase_requisitions WHERE id = $1', [id]);
      if (doc.created_by !== user.id) throw new ForbiddenException('The PR is outside your creation scope');
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      await prWorkflow.creatorRoute(m, user, doc.sales_contract_id, doc.creator_route, false);
      return this.creatorCandidatesIn(m, await savedCandidateContext(m, doc), page);
    });
  }

  listPrEditSuppliers(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      if (!(await this.readPr(m, user, id)).canEdit) throw new ForbiddenException();
      return CatalogFacade.activeSuppliers(m);
    });
  }

  async listPrSuppliers(user: CurrentUser, contractId: number, requestedRoute?: prWorkflow.PrRoute) {
    return readSnapshot(this.ds, async m => {
      await SalesContractFacade.assertReadable(m, await loadDataScope(m, user.id), contractId);
      await prWorkflow.creatorRoute(m, user, contractId, requestedRoute, false);
      return CatalogFacade.activeSuppliers(m);
    });
  }

  listCreatorCandidates(user: CurrentUser, contractId: number, requestedRoute: prWorkflow.PrRoute | undefined,
    requestedOwner: number | null | undefined, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const actor = await loadDataScope(m, user.id);
      await SalesContractFacade.assertReadable(m, actor, contractId);
      const route = await prWorkflow.creatorRoute(m, user, contractId, requestedRoute, false);
      const source = await SalesContractFacade.sourceContract(m, contractId, false);
      const draft = { route, creatorId: user.id, responsibleIds: [source?.responsibleSalesUserId ?? null, source?.responsiblePmUserId ?? null],
        orgUnitId: await ownerOrgUnit(m, user.id, requestedOwner) };
      if (!canAccessDraft(actor, VIEW, CREATE, draft)) throw new ForbiddenException(`Missing permission: ${CREATE}`);
      return this.creatorCandidatesIn(m, draft, page);
    });
  }

  private async creatorCandidatesIn(m: EntityManager, context: PrCandidateContext, page: CandidatePage) {
    const approvers = page.slot === 'RECEIPT' ? { items: [], total: 0 } : await prCandidates(m, context, 'APPROVAL', page);
    const receivers = page.slot === 'APPROVAL' ? { items: [], total: 0 } : await prCandidates(m, context, 'RECEIPT', page);
    return { approvers: approvers.items, receivers: receivers.items, approverTotal: approvers.total, receiverTotal: receivers.total };
  }

  async addPrNote(user: CurrentUser, id: number, body: string) {
    await this.ds.transaction(async m => {
      await this.lockPr(m, user, id);
      if (!body.trim()) throw new BusinessError('PR_NOTE_REQUIRED', 'Enter a note');
      await insertNote(m, 'PR', id, user.id, body.trim());
    });
  }

  private prHistoryEntry(entry: { id: number; action?: string; metadata?: Record<string, unknown> | null }) {
    const metadata = entry.metadata;
    if (!metadata || entry.action !== 'REASSIGN') return { ...entry, metadata: null };
    const assignee = (value: unknown) => {
      const person = value as { id?: unknown; fullName?: unknown } | null;
      return typeof person?.id === 'number' && typeof person.fullName === 'string' ? { id: person.id, fullName: person.fullName } : null;
    };
    const step = metadata.step === 'APPROVAL' || metadata.step === 'RECEIPT' ? metadata.step : null;
    return { ...entry, metadata: { step, from: assignee(metadata.from), to: assignee(metadata.to) } };
  }

  readPrRecords(user: CurrentUser, id: number, kind: 'notes' | 'history', before?: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, VIEW, PR_SOURCE, id);
      const page = await documentPage(m, 'PR', id, kind, before);
      if (kind === 'notes') return page;
      const [pr] = await m.query('SELECT sales_contract_id FROM purchase_requisitions WHERE id = $1', [id]);
      if (!(await SalesContractFacade.canRead(m, scope, pr.sales_contract_id))) {
        return { ...page, items: page.items.map(entry => this.prHistoryEntry(entry)) };
      }
      return page;
    });
  }

  /** Lines of one PR (PO form), same read check as the detail. */
  prLines(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      await assertCanRead(m, await loadDataScope(m, user.id), VIEW, PR_SOURCE, id);
      return m.query(`SELECT id, product_id AS "productId", temporary_product_id AS "temporaryProductId", quantity
        FROM purchase_requisition_lines WHERE purchase_requisition_id = $1 ORDER BY id`, [id]);
    });
  }

  /**
   * The user's PR notifications, only for PRs within their PR.VIEW scope: a notification carries PR data (number, reason),
   * so it is not an implicit read either. Delivery itself is unchanged.
   */
  listPrNotifications(recipientId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = scopeFilter(await loadDataScope(m, recipientId), VIEW, PR_SOURCE.cols, 2);
      if (!scope) return [];
      return m.query(`SELECT n.id, n.pr_id AS "prId", d.document_number AS "documentNumber",
        n.action, n.round, n.reason, n.created_at AS "createdAt", n.read_at AS "readAt",
        n.task_step AS "taskStep", n.resolved_at AS "resolvedAt"
        FROM pr_notifications n JOIN purchase_requisitions d ON d.id = n.pr_id JOIN sales_contracts s ON s.id = d.sales_contract_id
        WHERE n.recipient_id = $1 AND ${scope.sql} ORDER BY n.id DESC`, [recipientId, ...scope.params]);
    });
  }

  async readPrNotification(recipientId: number, id: number) {
    await this.ds.query('UPDATE pr_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2', [id, recipientId]);
  }

  /** Lines of DONE PRs (main or temporary item) with quantity not yet allocated to a non-canceled PO, for the PO form. */
  /**
   * Danh sách hàng cần mua (spec §2): every DONE PR line with quantity left to order, company-wide for PO.CREATE whatever
   * the PR Data Scope. Only purchasing data: `prId` (the link) is given only when the user can read that PR.
   * Item = determined main product (PR line or mapping) else the temporary item; supplier = assigned ?? PR line supplier.
   */
  purchaseNeeds(user: CurrentUser, excludePurchaseOrderId?: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      if (excludePurchaseOrderId !== undefined) {
        await assertCanAct(m, scope, PO_VIEW, PO_CREATE, PO_SOURCE, excludePurchaseOrderId);
        const [po] = await m.query('SELECT * FROM purchase_orders WHERE id = $1', [excludePurchaseOrderId]);
        wf.assertCreator(po, user);
        wf.assertStatus(po, ['DRAFT', 'REJECTED']);
      }
      const rows = await m.query(
        `SELECT * FROM (
           SELECT l.id, d.id AS "prId", d.document_number AS "prNumber",
                  p.id AS "productId", l.unit_of_measure_id AS "uomId",
                  CASE WHEN COALESCE(l.product_id, map.product_id) IS NULL THEN 'TEMPORARY' ELSE 'MAIN' END AS "itemType",
                  COALESCE(p.part_number, l.snapshot_code) AS "partNumber", COALESCE(p.name, l.snapshot_name) AS "productName",
                  l.requirement_description AS "requirementDescription", COALESCE(b.name, l.brand_name) AS "brandName",
                  l.tax_rate_id AS "taxRateId", l.tax_rate AS "taxRate",
                  l.brand_id AS "brandId", COALESCE(u.code, l.uom_code) AS uom, l.quantity::text AS quantity,
                  ${allocatedQuantitySql('l.id')}::text AS allocated, (l.quantity - ${allocatedQuantitySql('l.id')})::text AS remaining,
                  l.unit_price::text AS "unitPrice", d.currency_id AS "currencyId", d.currency_code AS "currencyCode",
                  d.currency_decimal_places AS "decimalPlaces", d.required_date::text AS "requiredDate",
                  COALESCE(pns.supplier_id, l.supplier_id) AS "supplierId",
                  CASE WHEN pns.supplier_id IS NULL THEN l.supplier_name ELSE sup.name END AS "supplierName",
                  (SELECT max(h.created_at) FROM approval_histories h
                    WHERE h.document_type = 'PR' AND h.document_id = d.id AND h.action = 'RECEIVE') AS "doneAt"
             FROM purchase_requisition_lines l
             JOIN purchase_requisitions d ON d.id = l.purchase_requisition_id
             LEFT JOIN purchase_requisition_line_products map ON map.purchase_requisition_line_id = l.id
             LEFT JOIN products p ON p.id = COALESCE(l.product_id, map.product_id)
             LEFT JOIN brands b ON b.id = p.brand_id
             LEFT JOIN units_of_measure u ON u.id = l.unit_of_measure_id
             LEFT JOIN purchase_need_suppliers pns ON pns.purchase_requisition_line_id = l.id
             LEFT JOIN suppliers sup ON sup.id = pns.supplier_id
            WHERE d.approval_status = 'DONE'
              AND NOT EXISTS (SELECT 1 FROM purchase_order_lines existing WHERE existing.purchase_order_id = $1
                AND existing.purchase_requisition_line_id = l.id)) x
          WHERE remaining::numeric > 0 ORDER BY "doneAt", "prId", id`, [excludePurchaseOrderId ?? null],
      );
      return rows; // COMMON-DOC-REF-001: the PR link stays; the PR page itself answers 403 when unreadable
    });
  }

  /**
   * Chỉ định NCC (spec §2, PO3 refinement): any active supplier, brand-independent, across supplier groups; shared by Purchasing, never
   * written to the PR or saved POs. Lines must still be open needs (DONE PR).
   */
  assignNeedSupplier(user: CurrentUser, lineIds: number[], supplierId: number) {
    const ids = [...new Set(lineIds)].sort((a, b) => a - b);
    return this.ds.transaction(async m => {
      const lines: { id: number; status: string }[] = await m.query(
        `SELECT l.id, d.approval_status AS status FROM purchase_requisition_lines l
           JOIN purchase_requisitions d ON d.id = l.purchase_requisition_id WHERE l.id = ANY($1) ORDER BY l.id FOR SHARE OF l`, [ids]);
      if (lines.length !== ids.length) throw new NotFoundException();
      if (lines.some(line => line.status !== 'DONE')) throw new BusinessError('PR_SOURCE_NOT_DONE', 'A selected line is not on a DONE PR');
      await CatalogFacade.assertActive(m, 'supplier', supplierId);
      await m.query(`INSERT INTO purchase_need_suppliers (purchase_requisition_line_id, supplier_id, assigned_by)
          SELECT unnest($1::int[]), $2, $3
          ON CONFLICT (purchase_requisition_line_id) DO UPDATE SET supplier_id = EXCLUDED.supplier_id,
            assigned_by = EXCLUDED.assigned_by, assigned_at = now()`, [ids, supplierId, user.id]);
    });
  }

  /** PO.VIEW scope only (spec §9); `assignedToMe` narrows to "Chờ tôi duyệt". */
  listPos(user: CurrentUser, assignedToMe: boolean) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const filter = scopeFilter(scope, PO_VIEW, PO_SOURCE.cols, 3);
      if (!filter) throw new ForbiddenException(`Missing permission: ${PO_VIEW}`);
      return m.query(
        `SELECT ${wf.DOC_COLUMNS}, d.supplier_name AS "supplierName", ${RECEIPT_STATUS_SQL} AS "receiptStatus"
           FROM purchase_orders d
          WHERE (NOT $2 OR (d.approval_status = 'WAITING_FOR_APPROVE' AND d.assigned_approver_id = $1)) AND ${filter.sql}
          ORDER BY d.id DESC`,
        [user.id, assignedToMe, ...filter.params],
      );
    });
  }

  poFilterOptions(user: CurrentUser) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const filter = scopeFilter(scope, PO_VIEW, PO_SOURCE.cols);
      if (!filter) throw new ForbiddenException(`Missing permission: ${PO_VIEW}`);
      const suppliers = await m.query(`SELECT DISTINCT s.id, s.name, s.code
        FROM purchase_orders d JOIN suppliers s ON s.id = d.supplier_id
        WHERE ${filter.sql} ORDER BY s.name, s.id`, filter.params);
      const buyers = await m.query(`SELECT DISTINCT u.id, u.full_name AS name, u.username AS code
        FROM purchase_orders d JOIN users u ON u.id = d.created_by
        WHERE ${filter.sql} ORDER BY name, u.id`, filter.params);
      return { suppliers, buyers };
    });
  }

  poPage(user: CurrentUser, query: {
    q?: string; supplierId?: number; buyerId?: number; status?: string; receipt?: string;
    from?: string; to?: string; eligibleFor?: string; page?: number; size?: number;
  }) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const filter = scopeFilter(scope, PO_VIEW, PO_SOURCE.cols, 9);
      if (!filter) throw new ForbiddenException(`Missing permission: ${PO_VIEW}`);
      const source = `FROM purchase_orders d
        LEFT JOIN suppliers s ON s.id = d.supplier_id
        WHERE ${filter.sql}
          AND ($1::text IS NULL OR strpos(lower(concat_ws(' ', d.document_number,
            d.supplier_contract_number, s.code, s.name, d.supplier_name)), lower($1)) > 0)
          AND ($2::int IS NULL OR d.supplier_id = $2)
          AND ($3::int IS NULL OR d.created_by = $3)
          AND ($4::text IS NULL OR d.approval_status::text = $4)
          AND ($5::text IS NULL OR (d.approval_status = 'DONE' AND ${RECEIPT_STATUS_SQL} = $5))
          AND ($6::date IS NULL OR d.order_date >= $6)
          AND ($7::date IS NULL OR d.order_date <= $7) AND (NOT $8 OR ${OPEN_PO})`;
      const params = [query.q?.trim() || null, query.supplierId, query.buyerId,
        query.status, query.receipt, query.from, query.to, query.eligibleFor === 'GRR', ...filter.params];
      const [{ total }] = await m.query(`SELECT count(*)::int AS total ${source}`, params);
      const size = query.size ?? 25;
      // COMMON-ROW-ACTION-001 flags in the page query (no N+1), with the detail's rules (DOC-LIST-ACT-01): PO.CREATE in its own
      // scope on the row, an active GRR child, and the GRR source condition only for GRR.CREATE holders.
      const create = scopeFilter(scope, PO_CREATE, PO_SOURCE.cols, params.length + 4);
      const grrSource = hasPermission(scope, 'GRR.CREATE');
      const rows: PoListRow[] = await m.query(`WITH page AS (
        SELECT d.id ${source} ORDER BY d.created_at DESC, d.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      )
      SELECT ${wf.DOC_COLUMNS}, d.approval_round AS "approvalRound", d.supplier_name AS "supplierName",
        ${create ? `(d.created_by = $${params.length + 3} AND ${create.sql})` : 'FALSE'} AS "creatorInScope",
        EXISTS (SELECT 1 FROM goods_receipt_requests g WHERE g.purchase_order_id = d.id AND g.approval_status <> 'CANCELED') AS "hasChildren",
        ${grrSource ? `(${OPEN_PO})` : 'FALSE'} AS "canCreateGrr",
        d.supplier_contract_number AS "supplierContractNumber", d.order_date::text AS "orderDate", d.purchase_type AS "purchaseType",
        d.expected_delivery_date::text AS "expectedDeliveryDate", d.currency_code AS "currencyCode",
        d.currency_decimal_places AS "currencyDecimalPlaces",
        CASE WHEN d.approval_status = 'DONE' THEN ${RECEIPT_STATUS_SQL} END AS "receiptStatus",
        CASE WHEN d.approval_status IN ('DRAFT','REJECTED','WAITING_FOR_CONFIRMATION') THEN
          (SELECT full_name FROM users WHERE id = d.created_by)
          WHEN d.approval_status = 'WAITING_FOR_APPROVE' THEN
          (SELECT full_name FROM users WHERE id = d.assigned_approver_id) END AS "handlerName",
        (SELECT sum(money.net + money.tax) FROM purchase_order_lines l ${PO_AMOUNTS}
          WHERE l.purchase_order_id = d.id) AS total
      FROM page JOIN purchase_orders d ON d.id = page.id ORDER BY d.created_at DESC, d.id DESC`,
      [...params, size, ((query.page ?? 1) - 1) * size, ...(create ? [user.id, ...create.params] : [])]);
      const items = rows.map(({ creatorInScope, hasChildren, ...row }) => ({
        ...row, step: poWorkflow.currentStep(row.approvalStatus), ...poWorkflow.leaveFlags(row.approvalStatus, creatorInScope, hasChildren),
      }));
      return { items: hidePrice(items, canViewPrice(user, 'PO')), total };
    });
  }

  poLines(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, PO_VIEW, PO_SOURCE, id);
      const rows: { id: number; purchaseRequisitionLineId: number; quantity: string }[] = await m.query(
        `SELECT id, purchase_requisition_line_id AS "purchaseRequisitionLineId", quantity
           FROM purchase_order_lines WHERE purchase_order_id = $1 ORDER BY id`, [id],
      );
      const readable = await ProcurementFacade.readableLines(m, scope, rows.map(row => row.purchaseRequisitionLineId));
      return rows.map(row => ({
        ...row, purchaseRequisitionLineId: readable.has(row.purchaseRequisitionLineId) ? row.purchaseRequisitionLineId : null,
      }));
    });
  }

  poNotes(user: CurrentUser, id: number, before?: number) {
    return readSnapshot(this.ds, async m => {
      await assertCanRead(m, await loadDataScope(m, user.id), PO_VIEW, PO_SOURCE, id);
      return documentPage(m, 'PO', id, 'notes', before);
    });
  }

  poDossierTemplate(user: CurrentUser, requestedOwner?: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const draft = { creatorId: user.id, orgUnitId: await ownerOrgUnit(m, user.id, requestedOwner) };
      if (!canAccessDraft(scope, PO_VIEW, PO_CREATE, draft)) throw new ForbiddenException(`Missing permission: ${PO_CREATE}`);
      return { ...await dossierTemplate(m, 'PO'), canManage: matchesDraft(scope, PO_DOSSIER, draft) };
    });
  }

  poDossier(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, PO_VIEW, PO_SOURCE, id);
      const [{ status }] = await m.query('SELECT approval_status AS status FROM purchase_orders WHERE id = $1', [id]);
      const canManage = status !== 'CANCELED' && await this.canManagePoDossier(m, scope, id);
      return this.readDossier(m, 'PO', id, canManage);
    });
  }

  savePoDossier(user: CurrentUser, id: number, body: DossierUpdate) {
    return this.ds.transaction(async m => {
      await this.assertCanActOnPo(m, user, id, PO_DOSSIER);
      const doc = await poWorkflow.lock(m, id);
      this.assertPoDossierStatus(doc.approval_status);
      await snapshotDocumentDossier(m, 'PO', id, user.id);
      await this.writeDossier(m, 'PO', id, user.id, this.poDossierContext(id, body.sessionKey), body);
      return this.readDossier(m, 'PO', id, true);
    });
  }

  async stagePoDossier(user: CurrentUser, id: number | null, typeId: number | null, session: string,
    file: IncomingDossierFile, owner?: number) {
    const dossier = id === null ? await this.poDossierTemplate(user, owner) : await this.poDossier(user, id);
    if (!dossier.canManage) throw new ForbiddenException(`Missing permission: ${PO_DOSSIER}`);
    if (typeId !== null && !dossier.rows.some(row => row.dossierTypeId === typeId)) {
      throw new NotFoundException('Dossier type is not configured for this purchase order');
    }
    return this.dossiers.stage(user.id, this.poDossierContext(id ?? 'new', session), typeId, file);
  }

  downloadPoDossier(user: CurrentUser, id: number | null, fileId: number, session?: string, owner?: number) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const scope = await loadDataScope(m, user.id);
      let canManage = false;
      if (id !== null) {
        await assertCanRead(m, scope, PO_VIEW, PO_SOURCE, id);
        const [{ status }] = await m.query('SELECT approval_status AS status FROM purchase_orders WHERE id = $1', [id]);
        canManage = status !== 'CANCELED' && await this.canManagePoDossier(m, scope, id);
      } else {
        const draft = { creatorId: user.id, orgUnitId: await ownerOrgUnit(m, user.id, owner) };
        canManage = canAccessDraft(scope, PO_VIEW, PO_CREATE, draft) && matchesDraft(scope, PO_DOSSIER, draft);
        if (!canManage) throw new ForbiddenException(`Missing permission: ${PO_DOSSIER}`);
      }
      return this.dossiers.download(m, 'PO', id, fileId, session && canManage
        ? { actor: user.id, context: this.poDossierContext(id ?? 'new', session) } : undefined);
    });
  }

  private canManagePoDossier(m: EntityManager, scope: DataScope, id: number) {
    return hasPermission(scope, PO_DOSSIER) && inScope(m, scope, PO_DOSSIER, PO_SOURCE, id);
  }

  private assertPoDossierStatus(status: string) {
    if (status === 'CANCELED') throw new BusinessError('PO_DOSSIER_CANCELED', 'Canceled purchase orders cannot be changed', HttpStatus.CONFLICT);
  }

  private poDossierContext(id: number | 'new', session?: string) { return `PO:${id}:${session?.toLowerCase() ?? ''}`; }

  /** Configured rows plus supplemental files: one dossier structure for PR and PO (UAT R04). */
  private async readDossier(m: EntityManager, type: 'PR' | 'PO', id: number, canManage: boolean) {
    return { rows: await this.dossiers.list(m, type, id), supplements: await this.dossiers.supplements(m, type, id), canManage };
  }

  private async writeDossier(m: EntityManager, type: 'PR' | 'PO', id: number, actor: number, context: string, body: DossierUpdate, creating = false) {
    await this.dossiers.save(m, type, id, actor, context, body.rows, creating);
    if (body.added?.length || body.removed?.length) {
      await this.dossiers.saveSupplements(m, type, id, actor, context, body.added ?? [], body.removed ?? []);
    }
  }

  addPoNote(user: CurrentUser, id: number, body: string) {
    return this.ds.transaction(async m => {
      await assertCanRead(m, await loadDataScope(m, user.id, true), PO_VIEW, PO_SOURCE, id);
      await poWorkflow.lock(m, id);
      if (!body.trim()) throw new BusinessError('PR_NOTE_REQUIRED', 'Enter a note');
      await insertNote(m, 'PO', id, user.id, body.trim());
    });
  }

  getPo(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, PO_VIEW, PO_SOURCE, id);
      const [po] = await m.query(
        `SELECT ${wf.DOC_COLUMNS}, d.supplier_id AS "supplierId", d.supplier_name AS "supplierName", ${RECEIPT_STATUS_SQL} AS "receiptStatus",
                d.draft_approver_id AS "draftApproverId",
                (SELECT full_name FROM users WHERE id = d.draft_approver_id) AS "draftApproverName", d.approval_round AS "approvalRound", d.owner_org_unit_id AS "ownerOrgUnitId",
                (SELECT name FROM org_units WHERE id = d.owner_org_unit_id) AS "ownerOrgUnitName",
                d.order_date::text AS "orderDate", d.expected_delivery_date::text AS "expectedDeliveryDate",
                d.currency_id AS "currencyId", d.currency_code AS "currencyCode", d.currency_decimal_places AS "currencyDecimalPlaces",
                trim_scale(d.exchange_rate) AS "exchangeRate", d.exchange_rate_source AS "exchangeRateSource",
                d.payment_term_id AS "paymentTermId", d.payment_term_name AS "paymentTermName",
                d.delivery_location_id AS "deliveryLocationId", d.delivery_location_name AS "deliveryLocationName",
                d.supplier_contract_number AS "supplierContractNumber", d.supplier_contact AS "supplierContact", d.description,
                d.purchase_type AS "purchaseType",
                totals.net AS "subtotal", totals.tax AS "taxAmount", totals.net + totals.tax AS "total"
           FROM purchase_orders d
           LEFT JOIN LATERAL (SELECT sum(money.net) AS net, sum(money.tax) AS tax
             FROM purchase_order_lines l ${PO_AMOUNTS} WHERE l.purchase_order_id = d.id) totals ON true
          WHERE d.id = $1`,
        [id],
      );
      const lines = await m.query(
        `SELECT l.id, l.purchase_requisition_line_id AS "sourceLineId", pr.document_number AS "ref", pr.id AS "prId",
                CASE WHEN ${PO_PRODUCT_ID} IS NULL THEN 'TEMPORARY' ELSE 'MAIN' END AS "sourceType",
                ${PO_PRODUCT_ID} AS "productId", ${PO_PRODUCT_REASON} AS "productChangeReason",
                ${PO_PRODUCT_CODE} AS "partNumber", ${PO_PRODUCT_NAME} AS "productName",
                ${PO_PRODUCT_BRAND} AS "brandName",
                ${PO_PRODUCT_UOM} AS uom, l.unit_of_measure_id AS "uomId", l.order_description AS "orderDescription", l.quantity,
                allocation.remaining AS "remainingToOrder",
                allocation.remaining + CASE WHEN d.approval_status <> 'CANCELED' THEN l.quantity ELSE 0 END AS "availableQuantity",
                trim_scale(prl.unit_price) AS "approvedUnitPrice", trim_scale(l.unit_price) AS "unitPrice",
                l.tax_rate_id AS "taxRateId", l.tax_rate AS "taxRate",
                money.net AS "subtotal", money.tax AS "taxAmount", money.net + money.tax AS "total",
                l.received_quantity AS "receivedQuantity", l.quantity - l.received_quantity AS "remainingReceipt",
                CASE WHEN l.received_quantity <= 0 THEN 'NOT_RECEIVED' WHEN l.received_quantity < l.quantity THEN 'PARTIALLY_RECEIVED'
                  ELSE 'RECEIVED' END AS "receiptStatus",
                -- 03 §2c (INV-Q12): Đặt mua = Đã nhập + Đang giữ chưa nhập + Còn được lập ĐNNK; computed on read, not stored.
                requested.quantity - l.received_quantity AS "holdingQuantity", l.quantity - requested.quantity AS "remainingToRequest"
           FROM purchase_order_lines l
           JOIN purchase_orders d ON d.id = l.purchase_order_id
           JOIN purchase_requisition_lines prl ON prl.id = l.purchase_requisition_line_id
           JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
           CROSS JOIN LATERAL (SELECT prl.quantity - ${allocatedQuantitySql('prl.id')} AS remaining) allocation
           CROSS JOIN LATERAL (SELECT COALESCE(SUM(gl.quantity), 0) AS quantity FROM goods_receipt_request_lines gl
             JOIN goods_receipt_requests g ON g.id = gl.goods_receipt_request_id
             WHERE gl.purchase_order_line_id = l.id AND g.approval_status <> 'CANCELED') requested
           ${PO_LINE_PRODUCT_JOINS} ${PO_PRODUCT_HISTORY_JOIN}
           LEFT JOIN brands brand ON brand.id = CASE WHEN p.id IS NULL THEN prl.brand_id ELSE p.brand_id END
           JOIN units_of_measure u ON u.id = l.unit_of_measure_id
           ${PO_AMOUNTS}
          WHERE l.purchase_order_id = $1 ORDER BY l.id`,
        [id],
      );
      const readable = await ProcurementFacade.readableLines(m, scope, lines.map((line: { sourceLineId: number }) => line.sourceLineId));
      for (const line of lines) {
        if (!readable.has(line.sourceLineId)) line.sourceLineId = null; // COMMON-DOC-REF-001: PR code + link stay, PR line detail does not
      }
      // PRICE-AUTH-03: the approved PR price on the PO follows PO.VIEW_PRICE; the PR itself stays unread.
      const price = canViewPrice(user, 'PO');
      hidePrice([po], price);
      hidePrice(lines, price);
      const [doc]: poWorkflow.PoHeader[] = await m.query('SELECT * FROM purchase_orders WHERE id = $1', [id]);
      const scoped = await this.poScopedOn(m, scope, id);
      const history = await documentPage(m, 'PO', id, 'history');
      const notes = await documentPage(m, 'PO', id, 'notes');
      const rejection = po.approvalStatus === 'REJECTED' ? await latestRoundActivity(m, 'PO', id, po.approvalRound, 'REJECT') : null;
      return { ...po, canViewPrice: price, lines, children: [], actionPermissions: scoped, rejection,
        ...await poWorkflow.detailFlags(m, doc, user, scoped, await this.poHasChildren(m, id)),
        creatorRole: (await grantRole(m, po.createdBy, PO_CREATE))?.role ?? null,
        history: history.items, historyCursor: history.nextCursor, notes: notes.items, notesCursor: notes.nextCursor,
        // F02: the confirmer's Role is the snapshot taken at submit (round's SUBMIT/RESUBMIT activity); none → null ("—").
        nodes: await m.query(`SELECT n.step, n.round, CASE WHEN n.step = 'CONFIRMATION' THEN (SELECT h.metadata->>'confirmerRole'
            FROM approval_histories h WHERE h.document_type = 'PO' AND h.document_id = n.po_id AND h.approval_round = n.round
              AND h.action IN ('SUBMIT', 'RESUBMIT') ORDER BY h.id DESC LIMIT 1) ELSE n.assignee_role_label END AS "assigneeRoleLabel",
          n.result, n.assignee_id AS "assigneeId",
          a.full_name AS "assigneeName", u.full_name AS "actorName", n.acted_at AS "actedAt", n.invalidated_at AS "invalidatedAt"
          FROM po_workflow_nodes n JOIN users a ON a.id = n.assignee_id LEFT JOIN users u ON u.id = n.actor_id
          WHERE n.po_id = $1 ORDER BY n.round DESC, n.step`, [id]) };
    });
  }
}
