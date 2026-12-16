import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { assertUsableLocation } from '../master-data/storage-locations';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { DataScope, assertCanAct, assertCanRead, canAccessDraft, hasPermission, inScope, loadDataScope, matchesDraft, scopeFilter } from '../identity/data-scope';
import { canViewPrice, grantRole } from '../identity/authorization';
import { InventoryFacade, normalizeSerial } from '../inventory/inventory.service';
import { ProcurementFacade } from '../procurement/procurement.service';
import type { CandidatePage } from '../procurement/pr-candidates';
import { SalesContractFacade, readSnapshot } from '../sales-contracts/sales-contracts.service';
import { ProductUsage } from '../master-data/product-usage';
import { ActionContext } from '../workflow/action-context';
import { documentPage, insertNote, latestRoundActivity } from '../document-records/document-records';
import { DossierDocuments } from '../document-dossier/dossier-documents';
import { dossierTemplate, snapshotDocumentDossier } from '../document-dossier/dossier-snapshot';
import type { IncomingDossierFile } from '../document-dossier/dossier-storage';
import { DossierUpdate, NewDossierUpdate } from '../document-dossier/dossier-update.dto';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';
import * as flow from './gr-workflow';
import * as fin from './grr-finance';
import { GRR_SOURCE, GRR_VIEW, grSource } from './grr.service';
import { InboundFacade } from './inbound.service';

const GR_VIEW = 'GR.VIEW';
const GR_CREATE = 'GR.CREATE';
const GR_DOSSIER = 'GR.DOSSIER_MANAGE';
const GR_ACTIONS = [GR_CREATE, 'GR.REVIEW', 'GR.APPROVE', 'GR.REASSIGN'];
const GR_SOURCE = grSource();

/** GR-DET-03: the only fields a declarer or the reviewer may write (SN, storage location, warranty dates). */
export interface DetailInput { id: number; serialNumber?: string | null; storageLocationId?: number | null; warrantyStartDate?: string | null; warrantyEndDate?: string | null }
type DetailRow = { id: number; line_id: number; part_number: string; is_serial_tracked: boolean; unit: number; serial_number: string | null;
  storage_location_id: number | null; warranty_start_date: string | null; warranty_end_date: string | null };
const DETAIL_FIELDS = [['serialNumber', 'serial_number'], ['storageLocationId', 'storage_location_id'],
  ['warrantyStartDate', 'warranty_start_date'], ['warrantyEndDate', 'warranty_end_date']] as const;

/** GR-CREATE-01: a detail of the PNK being created, addressed by its ĐNNK line and unit (1-based, serial-tracked lines have one per unit). */
export type NewDetailInput = Omit<DetailInput, 'id'> & { sourceLineId: number; unit: number };
export interface GrCreateInput extends flow.DraftAssignees { details?: NewDetailInput[]; submitReviewerId?: number; submitApproverId?: number; dossier?: NewDossierUpdate; description?: string | null }
const dossierChanged = (d?: DossierUpdate) => Boolean(d && (d.rows.length || d.added?.length || d.removed?.length));

/** A detail-level error the UI can mark and focus (BA05): `fieldIssue.index` is the detail id. */
function detailError(code: string, detail: string, detailId: number, field: string, status = HttpStatus.UNPROCESSABLE_ENTITY) {
  return Object.assign(new BusinessError(code, detail, status), { fieldIssue: { index: detailId, field } });
}

/** PNK (03 §2, §2b): Common Document and the two-step Workflow; inherits lines and finance from the APPROVED ĐNNK. */
@Injectable()
export class GrService {
  constructor(private readonly ds: DataSource, private readonly dossiers: DossierDocuments) {}

  // ---------- Source (GR-AUTH-01, FRONTEND Picker nguồn PNK) ----------

  /** APPROVED GRRs readable in GRR.VIEW scope without a non-canceled GR; server search and paging. */
  /**
   * GR inherits lines, product, quantity and warehouse from an APPROVED GRR; details are split per 03 §2. The GRR row is
   * locked FOR UPDATE so two concurrent creates queue and the second sees the first (I-GR-02).
   */
  create(user: CurrentUser, grrId: number, input: GrCreateInput = {}) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      const created = await this.insert(m, s, user, grrId, input.dossier, input.description);
      if (input.details?.length) {
        const ids = new Map<string, number>((await m.query(`SELECT d.id, l.goods_receipt_request_line_id AS "lineId",
            row_number() OVER (PARTITION BY l.id ORDER BY d.id)::int AS unit
          FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1`, [created.id]))
          .map((row: { id: number; lineId: number; unit: number }) => [`${row.lineId}:${row.unit}`, row.id]));
        const details = input.details.map(({ sourceLineId, unit, ...fields }) => {
          const id = ids.get(`${sourceLineId}:${unit}`);
          if (!id) throw new BusinessError('GR_DETAIL_NOT_FOUND', `No detail for GRR line ${sourceLineId} unit ${unit}`);
          return { id, ...fields };
        });
        try {
          await this.writeDetails(m, created.id, details, user.id);
          await this.checkSerials(m, created.id, 'declared');
        } catch (error) {
          // The form has no detail ids yet: point the issue at the position of the detail in the request (BA05).
          const issue = (error as { fieldIssue?: { index: number } }).fieldIssue;
          if (issue) issue.index = details.findIndex(detail => detail.id === issue.index);
          throw error;
        }
      }
      // GR-WF-02a: Lưu keeps the planned assignees (none, one or both); Gửi xem xét below sets them from the submit.
      if (input.reviewerId !== undefined || input.approverId !== undefined) await flow.saveDraftAssignees(m, await flow.lock(m, created.id), user, input);
      if (input.submitReviewerId && input.submitApproverId) {
        const doc = await flow.lock(m, created.id);
        await flow.submit(m, doc, user, { version: doc.version, round: doc.approval_round, step: 'CREATE',
          reviewerId: input.submitReviewerId, approverId: input.submitApproverId });
      }
      return created;
    });
  }

  /**
   * GR-CREATE-01 (BA02): who may create a PNK from `grrId` and whether the GRR is still a valid source. Read-only; `lock`
   * (on save) takes the GRR row FOR UPDATE so two concurrent creates queue and the second sees the first (I-GR-02).
   */
  private async checkCreate(m: EntityManager, s: DataScope, user: CurrentUser, grrId: number, lock: boolean) {
    const [grr] = await m.query(`SELECT approval_status, warehouse_id FROM goods_receipt_requests WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [grrId]);
    if (!grr || !(await inScope(m, s, GRR_VIEW, GRR_SOURCE, grrId))) throw new NotFoundException('GRR not found');
    if (!canAccessDraft(s, GR_VIEW, GR_CREATE, { creatorId: user.id, warehouseId: grr.warehouse_id })) throw new ForbiddenException(`Missing permission: ${GR_CREATE}`);
    if (grr.approval_status !== 'APPROVED') throw new BusinessError('SOURCE_NOT_APPROVED', 'GR requires an APPROVED GRR');
    const [active] = await m.query(`SELECT 1 FROM goods_receipts WHERE goods_receipt_request_id = $1 AND approval_status <> 'CANCELED'`, [grrId]);
    if (active) throw new BusinessError('GR_ALREADY_EXISTS', 'This GRR already has a non-canceled GR', HttpStatus.CONFLICT);
    await this.checkGrrProducts(m, grrId);
    const [fraction] = await m.query(`SELECT 1 FROM goods_receipt_request_lines gl JOIN products p ON p.id = gl.product_id
      WHERE gl.goods_receipt_request_id = $1 AND p.is_serial_tracked AND gl.quantity <> trunc(gl.quantity)`, [grrId]);
    if (fraction) throw new BusinessError('SERIAL_QUANTITY_NOT_INTEGER', 'Serial-tracked quantity must be a whole number');
    return { warehouseId: grr.warehouse_id as number };
  }

  /**
   * GR-CREATE-01 (BA02), as the ĐNNK Create screen reads its PO: the Create form is mapped from the APPROVED GRR in a read-only
   * snapshot (no insert, no ID or document number). Lines are the GRR lines (`id` = `grrLineId`); details follow 03 §2 split.
   */
  preview(user: CurrentUser, grrId: number) {
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      await this.checkCreate(m, s, user, grrId, false);
      const [gr] = await m.query(`SELECT 0 AS id, '' AS "documentNumber", 'DRAFT' AS "approvalStatus", 0 AS version, $2::int AS "createdBy",
          NULL AS "assignedApproverId", now() AS "createdAt", (SELECT full_name FROM users WHERE id = $2) AS "createdByName",
          NULL AS "assignedApproverName", NULL AS "draftReviewerId", NULL AS "draftReviewerName", NULL AS "draftApproverId", NULL AS "draftApproverName", 0 AS "approvalRound", g.warehouse_id AS "warehouseId", NULL AS "approvedAt",
          g.id AS "grrId", g.document_number AS "grrNumber", g.approval_status AS "grrStatus",
          po.id AS "purchaseOrderId", po.document_number AS "poNumber", po.supplier_name AS "supplierName", po.supplier_contract_number AS "supplierContractNumber",
          po.purchase_type AS "purchaseType", w.code AS "warehouseCode", w.name AS "warehouseName", b.name AS "branchName",
          ${fin.DOC_INFO_SELECT.replace(/d\./g, 'g.')}
        FROM goods_receipt_requests g JOIN purchase_orders po ON po.id = g.purchase_order_id JOIN warehouses w ON w.id = g.warehouse_id
        LEFT JOIN branches b ON b.id = w.branch_id WHERE g.id = $1`, [grrId, user.id]);
      const price = canViewPrice(user, 'GR');
      const lineFinance = price ? await fin.lineFinance(m, grrId) : null;
      const lines = await m.query(`SELECT rl.id, rl.id AS "grrLineId", p.part_number AS "partNumber", p.name AS "productName",
          p.is_serial_tracked AS "isSerialTracked", u.code AS uom, rl.quantity, pr.document_number AS ref, pr.id AS "prId"
        FROM goods_receipt_request_lines rl JOIN products p ON p.id = rl.product_id JOIN units_of_measure u ON u.id = rl.unit_of_measure_id
        JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
        JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
        JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
        WHERE rl.goods_receipt_request_id = $1 ORDER BY rl.id`, [grrId]);
      // 03 §2: a serial-tracked line has one detail of quantity 1 per unit, any other line one detail of the whole quantity.
      const details = await m.query(`SELECT (row_number() OVER (ORDER BY rl.id, u.unit))::int AS id, rl.id AS "lineId", u.unit::int AS unit,
          CASE WHEN p.is_serial_tracked THEN 1 ELSE rl.quantity END AS quantity, NULL AS "serialNumber", NULL AS "storageLocationId",
          NULL AS "storageLocationCode", NULL AS "storageLocationName", NULL AS "storageLocationActive", NULL AS "warrantyStartDate", NULL AS "warrantyEndDate"
        FROM goods_receipt_request_lines rl JOIN products p ON p.id = rl.product_id
        CROSS JOIN LATERAL generate_series(1, CASE WHEN p.is_serial_tracked THEN rl.quantity::int ELSE 1 END) AS u(unit)
        WHERE rl.goods_receipt_request_id = $1 ORDER BY rl.id, u.unit`, [grrId]);
      const { grrNumber, grrStatus, ...header } = gr;
      return { ...header, source: { id: grrId, documentNumber: grrNumber, approvalStatus: grrStatus },
        lines: lines.map((line: { grrLineId: number }) => lineFinance ? { ...line, finance: lineFinance.get(line.grrLineId) ?? null } : line),
        details, children: [], actionPermissions: [GR_CREATE], canDeclareDetails: false, canReview: false, canSubmit: false, canRecall: false,
        canCancel: false, canDecide: false, canReject: false, canReassign: false, pendingAssigneeEligible: null,
        creatorRole: (await grantRole(m, user.id, GR_CREATE))?.role ?? null, rejection: null,
        canViewPrice: price, financeComplete: await fin.financeComplete(m, grrId), finance: price ? await fin.headerFinance(m, grrId) : null,
        history: [], historyCursor: null, notes: [], notesCursor: null, nodes: [] };
    });
  }

  newCandidates(user: CurrentUser, grrId: number, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      const { warehouseId } = await this.checkCreate(m, s, user, grrId, false);
      return flow.draftCandidates(m, { creatorId: user.id, warehouseId, assigneeIds: [] }, page);
    });
  }

  private async insert(m: EntityManager, s: DataScope, user: CurrentUser, grrId: number, dossier?: NewDossierUpdate, description?: string | null) {
      const grr = { warehouse_id: (await this.checkCreate(m, s, user, grrId, true)).warehouseId };
      const number = await wf.nextDocumentNumber(m, 'GR');
      // INB-DESC-01: the PNK's own Diễn giải, never copied from the ĐNNK.
      const [gr] = await m.query(`INSERT INTO goods_receipts (document_number, goods_receipt_request_id, warehouse_id, created_by, description)
        VALUES ($1, $2, $3, $4, $5) RETURNING id`, [number, grrId, grr.warehouse_id, user.id, description?.trim() || null]);
      const lines: { id: number; product_id: number; unit_of_measure_id: number; quantity: string; is_serial_tracked: boolean }[] = await m.query(
        `SELECT gl.id, gl.product_id, gl.unit_of_measure_id, gl.quantity, p.is_serial_tracked FROM goods_receipt_request_lines gl
          JOIN products p ON p.id = gl.product_id WHERE gl.goods_receipt_request_id = $1 ORDER BY gl.id`, [grrId]);
      for (const l of lines) {
        await ProductUsage.markUsed(m, l.product_id, { stock: true, existingReference: true });
        const [grl] = await m.query(`INSERT INTO goods_receipt_lines (goods_receipt_id, goods_receipt_request_line_id, product_id, unit_of_measure_id, quantity)
          VALUES ($1, $2, $3, $4, $5) RETURNING id`, [gr.id, l.id, l.product_id, l.unit_of_measure_id, l.quantity]);
        if (l.is_serial_tracked) {
          const units = Number(l.quantity);
          // N units = N detail rows with quantity 1; SNs are declared later.
          await m.query(`INSERT INTO goods_receipt_details (goods_receipt_line_id, quantity) SELECT $1, 1 FROM generate_series(1, $2)`, [grl.id, units]);
        } else {
          await m.query(`INSERT INTO goods_receipt_details (goods_receipt_line_id, quantity) VALUES ($1, $2)`, [grl.id, l.quantity]);
        }
      }
      const template = await dossierTemplate(m, 'GR');
      await snapshotDocumentDossier(m, 'GR', gr.id, user.id, template.rows);
      if (dossier && dossierChanged(dossier)) {
        if (!matchesDraft(s, GR_DOSSIER, { creatorId: user.id, warehouseId: grr.warehouse_id })) throw new ForbiddenException(`Missing permission: ${GR_DOSSIER}`);
        if (dossier.revision !== template.revision) throw new BusinessError('PR_DOSSIER_TEMPLATE_CHANGED', 'Dossier configuration has changed', HttpStatus.CONFLICT);
        const context = this.dossierContext('new', dossier.sessionKey);
        await this.dossiers.save(m, 'GR', gr.id, user.id, context, dossier.rows, true);
        if (dossier.added?.length || dossier.removed?.length) await this.dossiers.saveSupplements(m, 'GR', gr.id, user.id, context, dossier.added ?? [], dossier.removed ?? []);
      }
      await wf.record(m, 'GR', gr.id, 'CREATE', user.id, undefined, { nextStatus: 'DRAFT', round: 0 });
      return { id: gr.id as number, documentNumber: number };
  }

  /** Every GRR line needs a main product whose UoM equals the line UoM (T1, T8). */
  private async checkGrrProducts(m: EntityManager, grrId: number) {
    const [bad] = await m.query(`SELECT gl.id, gl.product_id FROM goods_receipt_request_lines gl LEFT JOIN products p ON p.id = gl.product_id
      WHERE gl.goods_receipt_request_id = $1 AND (p.id IS NULL OR p.unit_of_measure_id <> gl.unit_of_measure_id) ORDER BY gl.id LIMIT 1`, [grrId]);
    if (bad?.product_id === null) throw new BusinessError('GRR_LINE_NOT_MAPPED', `GRR line ${bad.id} requires a main product`);
    if (bad) throw new BusinessError('GRR_LINE_UOM_MISMATCH', `GRR line ${bad.id}: UoM differs from the product UoM`);
  }

  // ---------- Details (GR-DET-01…03) ----------

  /** Declarer: GR.DECLARE_DETAILS + the GR warehouse in user_warehouses (GR.VIEW scope is checked by the caller). */
  private declarer(s: DataScope, warehouseId: number) {
    return 'GR.DECLARE_DETAILS' in s.grants && s.warehouseIds.includes(warehouseId);
  }

  /**
   * GR10 (COMMON-DOC-FOOTER-001, as ĐNNK Edit): Lưu of a DRAFT/REJECTED PNK writes every allowed change in one transaction:
   * the details (GR-DET-03) and, with GR.DOSSIER_MANAGE in scope, the dossier. Also run by Gửi xem xét before the submit.
   */
  private async saveDraft(m: EntityManager, s: DataScope, doc: flow.GrHeader, user: CurrentUser, details: DetailInput[], dossier?: DossierUpdate, description?: string | null) {
    // INB-DESC-01: omitted = unchanged, blank or null = cleared.
    if (description !== undefined) await m.query('UPDATE goods_receipts SET description = $2 WHERE id = $1', [doc.id, description?.trim() || null]);
    const changes = details.length ? await this.writeDetails(m, doc.id, details, user.id) : [];
    // GR-DET-06 (BA02): missing SNs may wait; a declared SN must be unique and never received, checked on save.
    await this.checkSerials(m, doc.id, 'declared');
    if (dossier && dossierChanged(dossier)) {
      if (!(hasPermission(s, GR_DOSSIER) && await inScope(m, s, GR_DOSSIER, GR_SOURCE, doc.id))) throw new ForbiddenException(`Missing permission: ${GR_DOSSIER}`);
      const context = this.dossierContext(doc.id, dossier.sessionKey);
      await snapshotDocumentDossier(m, 'GR', doc.id, user.id);
      await this.dossiers.save(m, 'GR', doc.id, user.id, context, dossier.rows, false);
      if (dossier.added?.length || dossier.removed?.length) await this.dossiers.saveSupplements(m, 'GR', doc.id, user.id, context, dossier.added ?? [], dossier.removed ?? []);
    }
    if (changes.length) await wf.record(m, 'GR', doc.id, 'DECLARE_DETAILS', user.id, undefined,
      { previousStatus: doc.approval_status, nextStatus: doc.approval_status, round: doc.approval_round, metadata: { details: changes } });
  }

  /** DRAFT/REJECTED: the creator (GR.CREATE in scope) or a declarer; only detail fields (+ dossier, GR10); never submit for the creator. */
  declareDetails(id: number, user: CurrentUser, version: number, details: DetailInput[], dossier?: DossierUpdate, assignees: flow.DraftAssignees = {}, description?: string | null) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await flow.lock(m, id);
      await assertCanRead(m, s, GR_VIEW, GR_SOURCE, id);
      const creator = doc.created_by === user.id && await inScope(m, s, GR_CREATE, GR_SOURCE, id);
      if (!creator && !this.declarer(s, doc.warehouse_id)) throw new ForbiddenException('Only the creator or a GR detail declarer may edit details');
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      await this.saveDraft(m, s, doc, user, details, dossier, description);
      await flow.saveDraftAssignees(m, doc, user, assignees);
      await m.query('UPDATE goods_receipts SET version = version + 1, updated_at = now() WHERE id = $1', [id]);
    });
  }

  /**
   * Writes the detail fields; returns the before/after of what changed (history, GR-REVIEW-01). Storage location: Active and of
   * the GR's warehouse (GR-DET-04); warranty: both dates or none, end not before start (GR-DET-05).
   */
  private async writeDetails(m: EntityManager, id: number, details: DetailInput[], userId: number) {
    const rows: DetailRow[] = await m.query(`SELECT d.id, l.id AS line_id, p.part_number, p.is_serial_tracked,
        row_number() OVER (PARTITION BY l.id ORDER BY d.id)::int AS unit, d.serial_number, d.storage_location_id,
        to_char(d.warranty_start_date, 'YYYY-MM-DD') AS warranty_start_date, to_char(d.warranty_end_date, 'YYYY-MM-DD') AS warranty_end_date
      FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id JOIN products p ON p.id = l.product_id
      WHERE l.goods_receipt_id = $1 ORDER BY l.id, d.id`, [id]);
    await m.query(`SELECT 1 FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id
      WHERE l.goods_receipt_id = $1 FOR UPDATE OF d`, [id]);
    const [{ warehouse_id: warehouseId }] = await m.query('SELECT warehouse_id FROM goods_receipts WHERE id = $1', [id]);
    const byId = new Map(rows.map(row => [row.id, row]));
    const changes: { detailId: number; partNumber: string; field: string; before: string | null; after: string | null }[] = [];
    const locationLabel = async (value: number | null) => value === null ? null
      : (await m.query('SELECT code, name FROM storage_locations WHERE id = $1', [value]))[0]?.code ?? String(value);
    for (const input of details) {
      const row = byId.get(input.id);
      if (!row) throw new BusinessError('DETAIL_NOT_FOUND', `Detail ${input.id} does not belong to this GR`);
      const unit = `${row.part_number} #${row.unit}`;
      const next: DetailRow = { ...row };
      for (const [key, column] of DETAIL_FIELDS) {
        if (input[key] === undefined) continue;
        const raw = input[key];
        const value = typeof raw === 'string' ? raw.trim() || null : raw ?? null;
        if (key === 'serialNumber' && value && !row.is_serial_tracked) throw new BusinessError('GR_SERIAL_NOT_TRACKED', `${row.part_number} is not serial-tracked`);
        (next as Record<string, unknown>)[column] = value;
      }
      if (next.storage_location_id !== null && next.storage_location_id !== row.storage_location_id) {
        await assertUsableLocation(m, next.storage_location_id, warehouseId).catch(error => {
          throw Object.assign(error, { fieldIssue: { index: row.id, field: 'storageLocationId' } });
        });
      }
      if ((next.warranty_start_date === null) !== (next.warranty_end_date === null)) {
        throw detailError('GR_WARRANTY_INCOMPLETE', `Warranty needs both start and end dates: ${unit}`, row.id,
          next.warranty_start_date ? 'warrantyEndDate' : 'warrantyStartDate');
      }
      if (next.warranty_start_date && next.warranty_end_date && next.warranty_end_date < next.warranty_start_date) {
        throw detailError('GR_WARRANTY_RANGE', `Warranty end is before its start: ${unit}`, row.id, 'warrantyEndDate');
      }
      for (const [key, column] of DETAIL_FIELDS) {
        if (next[column] === row[column]) continue;
        const show = (value: unknown) => key === 'storageLocationId' ? locationLabel(value as number | null) : value as string | null;
        changes.push({ detailId: row.id, partNumber: row.part_number, field: key, before: await show(row[column]), after: await show(next[column]) });
      }
      await m.query(`UPDATE goods_receipt_details SET serial_number = $2, normalized_serial_number = $3, storage_location_id = $4,
          warranty_start_date = $5, warranty_end_date = $6, updated_by = $7, updated_at = now() WHERE id = $1`,
      [row.id, next.serial_number, next.serial_number && normalizeSerial(next.serial_number), next.storage_location_id,
        next.warranty_start_date, next.warranty_end_date, userId]);
    }
    return changes;
  }

  /**
   * SN check of the whole document (03 §2, GR-REVIEW-01): `unique` within the GR (draft save); `declared` also never received
   * (submit); `complete` also requires every serial-tracked unit to have one (review, approve). Errors name the line (part number and unit index), never another document.
   */
  private async checkSerials(m: EntityManager, id: number, level: 'declared' | 'complete') {
    const rows: { id: number; product_id: number; part_number: string; unit: number; normalized: string | null }[] = await m.query(
      `SELECT d.id, l.product_id, p.part_number, row_number() OVER (PARTITION BY l.id ORDER BY d.id)::int AS unit,
              d.normalized_serial_number AS normalized
         FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id JOIN products p ON p.id = l.product_id
        WHERE l.goods_receipt_id = $1 AND p.is_serial_tracked ORDER BY l.id, d.id`, [id]);
    const names = (list: typeof rows) => list.map(r => `${r.part_number} #${r.unit}`).join(', ');
    const missing = rows.filter(r => !r.normalized);
    if (level === 'complete' && missing.length) {
      throw detailError('GR_SERIAL_MISSING', `Serial number missing: ${names(missing)}`, missing[0].id, 'serialNumber');
    }
    const declared = rows.filter(r => r.normalized);
    const keys = declared.map(r => `${r.product_id}|${r.normalized}`);
    const dups = declared.filter((_, i) => keys.indexOf(keys[i]) !== i);
    if (dups.length) throw detailError('GR_SERIAL_DUPLICATE', `Serial number repeated in this GR: ${names(dups)}`, dups[0].id, 'serialNumber');
    const existing = await InventoryFacade.existingSerials(m, declared.map(r => ({ productId: r.product_id, normalized: r.normalized! })));
    if (existing.length) {
      const first = declared.find(r => existing.some(sn => sn.toLowerCase() === r.normalized!.toLowerCase())) ?? declared[0];
      throw detailError('SN_ALREADY_RECEIVED', `Serial(s) already received: ${existing.join(', ')}`, first.id, 'serialNumber', HttpStatus.CONFLICT);
    }
  }


  // ---------- Workflow ----------

  /**
   * GR-WF-02: both assignees chosen; incomplete details allowed (GR-DET-01), declared SNs still checked. GR10: unsaved details
   * and dossier of the form are saved first in the same transaction (as ĐNNK Gửi duyệt); any failure leaves nothing.
   */
  submit(id: number, user: CurrentUser, dto: ActionContext & { reviewerId: number; approverId: number; details?: DetailInput[]; dossier?: DossierUpdate; description?: string | null }) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      await assertCanAct(m, s, GR_VIEW, GR_CREATE, GR_SOURCE, id);
      const doc = await flow.lock(m, id);
      await this.checkSource(m, id);
      const { details = [], dossier, description, ...context } = dto;
      if (details.length || dossierChanged(dossier) || description !== undefined) {
        wf.assertCreator(doc, user);
        wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
        wf.assertVersion(doc, context.version);
        await this.saveDraft(m, s, doc, user, details, dossier, description);
      } else await this.checkSerials(m, id, 'declared');
      await flow.submit(m, doc, user, context);
    });
  }

  /**
   * GR-DET-02 / GR-REVIEW-01: the assigned reviewer saves the details and moves the GR to WAITING_FOR_APPROVE in one
   * transaction; any failure (assignment, context, incomplete or duplicate SN) rolls everything back.
   */
  review(id: number, user: CurrentUser, ctx: ActionContext, details: DetailInput[]) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GR_VIEW, 'GR.REVIEW', GR_SOURCE, id);
      const doc = await flow.lock(m, id);
      wf.assertStatus(doc, ['WAITING_FOR_REVIEW']);
      if (!(await flow.isCurrentAssignee(m, doc, user))) throw new ForbiddenException('You do not have active eligibility and assignment for this GR step');
      const changes = await this.writeDetails(m, id, details, user.id);
      await this.checkSerials(m, id, 'complete');
      // History reads in order: the reviewer's detail changes, then Xem xét (same transaction).
      if (changes.length) await wf.record(m, 'GR', id, 'DECLARE_DETAILS', user.id, undefined,
        { previousStatus: 'WAITING_FOR_REVIEW', nextStatus: 'WAITING_FOR_REVIEW', round: doc.approval_round, metadata: { details: changes } });
      await flow.decide(m, doc, user, 'complete', ctx);
    });
  }

  /**
   * GR-APPROVE-01: status, inventory balances, lots, serials and PO progress in ONE transaction. A duplicate SN (another GR
   * approved first) throws and rolls everything back; the GR stays WAITING_FOR_APPROVE.
   */
  approve(id: number, user: CurrentUser, ctx: ActionContext) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GR_VIEW, 'GR.APPROVE', GR_SOURCE, id);
      const doc = await flow.lock(m, id);
      wf.assertStatus(doc, ['WAITING_FOR_APPROVE']);
      await flow.decide(m, doc, user, 'complete', ctx);
      await this.checkSource(m, id);
      await this.checkSerials(m, id, 'complete');
      const lines: { id: number; product_id: number; quantity: string; purchase_order_line_id: number }[] = await m.query(
        `SELECT l.id, l.product_id, l.quantity, rl.purchase_order_line_id FROM goods_receipt_lines l
           JOIN goods_receipt_request_lines rl ON rl.id = l.goods_receipt_request_line_id WHERE l.goods_receipt_id = $1 ORDER BY l.id`, [id]);
      await ProcurementFacade.applyReceipt(m, lines.map(l => ({ purchaseOrderLineId: l.purchase_order_line_id, quantity: l.quantity })), 1);
      // Lot provenance (ADR-0013, OA6.3c): the PR line and its HĐ via the PO line, responsible sales captured now; all immutable.
      const source = await ProcurementFacade.sourceLines(m, lines.map(l => l.purchase_order_line_id));
      const owner = await SalesContractFacade.responsibleSales(m, [...source.values()].map(x => x.salesContractId));
      const details: { id: number; goods_receipt_line_id: number; serial_number: string | null; normalized_serial_number: string | null }[] =
        await m.query(`SELECT d.id, d.goods_receipt_line_id, d.serial_number, d.normalized_serial_number FROM goods_receipt_details d
          JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id WHERE l.goods_receipt_id = $1`, [id]);
      await InventoryFacade.receive(m, lines.map(l => ({
        warehouseId: doc.warehouse_id, productId: l.product_id, quantity: l.quantity, sourceDocumentType: 'GR', sourceLineId: l.id,
        purchaseRequisitionLineId: source.get(l.purchase_order_line_id)!.purchaseRequisitionLineId,
        sourceSalesContractId: source.get(l.purchase_order_line_id)!.salesContractId,
        ownerUserId: owner.get(source.get(l.purchase_order_line_id)!.salesContractId)!,
        serials: details.filter(d => d.goods_receipt_line_id === l.id && d.serial_number)
          .map(d => ({ goodsReceiptDetailId: d.id, serialNumber: d.serial_number!, normalizedSerialNumber: d.normalized_serial_number! })),
      })));
    });
  }

  /** Reject at either step by its assignee (GR.REVIEW or GR.APPROVE in scope, by the step). */
  reject(id: number, user: CurrentUser, ctx: ActionContext, reason: string) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await flow.lock(m, id);
      const step = flow.pendingStep(doc.approval_status);
      await assertCanAct(m, s, GR_VIEW, step === 'REVIEW' ? 'GR.REVIEW' : 'GR.APPROVE', GR_SOURCE, id);
      await flow.decide(m, doc, user, 'reject', ctx, reason);
    });
  }

  /** Recall (pending → DRAFT; APPROVED → DRAFT under 03 §2.2) and cancel (DRAFT/REJECTED) by the creator. */
  leave(id: number, user: CurrentUser, action: 'recall' | 'cancel', ctx: ActionContext, reason: string) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GR_VIEW, GR_CREATE, GR_SOURCE, id);
      const doc = await flow.lock(m, id);
      if (action === 'recall' && doc.approval_status === 'APPROVED') {
        wf.assertCreator(doc, user);
        await this.reverseApproval(m, doc);
        await flow.leave(m, doc, user, action, reason, ctx, ', approved_at = NULL');
        return;
      }
      await flow.leave(m, doc, user, action, reason, ctx);
    });
  }

  /**
   * APPROVED → DRAFT stock reversal (03 §2.2), inside the caller's transaction that already holds the GR row.
   * Order: PR lines (FOR UPDATE, serializes with GIR create/submit on them) → GIR reference check (CT11) → PO lines
   * (receipt progress) → inventory (lots/serials, CT14). GIR lines are never changed: their references are computed on read.
   */
  private async reverseApproval(m: EntityManager, doc: flow.GrHeader) {
    const lines: { id: number; quantity: string; purchase_order_line_id: number; purchase_requisition_line_id: number }[] = await m.query(
      `SELECT l.id, l.quantity, rl.purchase_order_line_id, pol.purchase_requisition_line_id FROM goods_receipt_lines l
         JOIN goods_receipt_request_lines rl ON rl.id = l.goods_receipt_request_line_id
         JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
        WHERE l.goods_receipt_id = $1 ORDER BY l.id`, [doc.id]);
    const prLines = [...new Set(lines.map(l => l.purchase_requisition_line_id))];
    await ProcurementFacade.lockLinesForIssue(m, prLines);
    // GIR rules (CT11, final rule 2026-11-14), on live GIRs (not CANCELED) with a line on one of this GR's PR lines —
    //  - a live GI blocks every GR of its PR lines (GR_LINKED_TO_GOODS_ISSUE);
    //  - otherwise the first GR shown on the actual PR line/product is blocked (GR_REFERENCED_BY_GIR).
    // shortcut: reads Outbound's GIR/GI tables directly (Outbound → Inbound already exists, so a facade call back would
    // create a cycle); replace with a usage count kept by Outbound if this check grows.
    const girs: { id: number; document_number: string; source_products: string[] }[] = await m.query(
      `SELECT g.id, g.document_number, array_agg(l.purchase_requisition_line_id || ':' || l.product_id) AS source_products
         FROM goods_issue_request_lines l JOIN goods_issue_requests g ON g.id = l.goods_issue_request_id
        WHERE l.purchase_requisition_line_id = ANY($1) AND g.approval_status <> 'CANCELED'
        GROUP BY g.id, g.document_number ORDER BY g.id`, [prLines]);
    if (girs.length) {
      await m.query(`SELECT id FROM goods_issue_requests WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [girs.map(g => g.id)]);
      const [withGi] = await m.query(`SELECT g.document_number AS gir, gi.document_number AS gi FROM goods_issue_requests g
          JOIN goods_issues gi ON gi.goods_issue_request_id = g.id AND gi.approval_status <> 'CANCELED'
         WHERE g.id = ANY($1) AND g.approval_status <> 'CANCELED' ORDER BY g.id, gi.id LIMIT 1`, [girs.map(g => g.id)]);
      if (withGi) {
        throw new BusinessError('GR_LINKED_TO_GOODS_ISSUE',
          `${withGi.gir} already has goods issue ${withGi.gi} on this receipt's PR line; cancel the goods issues first`, HttpStatus.CONFLICT);
      }
      const first = await InboundFacade.receiptsByActualProduct(m, prLines);
      const shownOn = girs.find(g => g.source_products.some(key => first.get(key)?.first.goodsReceiptId === doc.id));
      if (shownOn) {
        throw new BusinessError('GR_REFERENCED_BY_GIR', `This receipt is the first receipt shown on ${shownOn.document_number}; cancel that request first`, HttpStatus.CONFLICT);
      }
    }
    await ProcurementFacade.applyReceipt(m, lines.map(l => ({ purchaseOrderLineId: l.purchase_order_line_id, quantity: l.quantity })), -1);
    await InventoryFacade.reverseReceipt(m, doc.warehouse_id, lines.map(l => l.id));
  }

  /** The source GRR is still APPROVED (03 §7); shared lock against a concurrent GRR recall/cancel. */
  private async checkSource(m: EntityManager, id: number) {
    const [grr] = await m.query(`SELECT document_number, approval_status FROM goods_receipt_requests
      WHERE id = (SELECT goods_receipt_request_id FROM goods_receipts WHERE id = $1) FOR SHARE`, [id]);
    if (grr.approval_status !== 'APPROVED') throw new BusinessError('SOURCE_NOT_APPROVED', `GRR ${grr.document_number} is no longer APPROVED`);
  }

  reassign(id: number, user: CurrentUser, dto: ActionContext & { assigneeId: number; reason: string }) {
    return this.ds.transaction(async m => {
      const s = await loadDataScope(m, user.id, true);
      const doc = await flow.lock(m, id);
      await assertCanRead(m, s, GR_VIEW, GR_SOURCE, id);
      await flow.reassign(m, doc, user, dto, await this.scopedOn(m, s, id));
    });
  }

  reassignmentCandidates(id: number, user: CurrentUser, ctx: ActionContext, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      const s = await loadDataScope(m, user.id);
      await assertCanRead(m, s, GR_VIEW, GR_SOURCE, id);
      const [doc] = await m.query('SELECT * FROM goods_receipts WHERE id = $1', [id]);
      return flow.reassignmentCandidates(m, doc, user, await this.scopedOn(m, s, id), ctx, page);
    });
  }

  /** Reviewer/approver pickers of the creator's DRAFT/REJECTED GR at `version` (GR-WF-02). */
  candidates(user: CurrentUser, id: number, version: number, page: CandidatePage) {
    return readSnapshot(this.ds, async m => {
      await assertCanAct(m, await loadDataScope(m, user.id), GR_VIEW, GR_CREATE, GR_SOURCE, id);
      const [doc]: flow.GrHeader[] = await m.query('SELECT * FROM goods_receipts WHERE id = $1', [id]);
      wf.assertCreator(doc, user);
      wf.assertStatus(doc, ['DRAFT', 'REJECTED']);
      wf.assertVersion(doc, version);
      return flow.submitCandidates(m, doc, page);
    });
  }

  private async scopedOn(m: EntityManager, s: DataScope, id: number) {
    const hits: string[] = [];
    for (const p of GR_ACTIONS) if (hasPermission(s, p) && await inScope(m, s, p, GR_SOURCE, id)) hits.push(p);
    return hits;
  }

  // ---------- Read ----------

  /** GR.VIEW scope only (GR-AUTH-02); `assignedToMe` = "Chờ tôi xử lý" (review or approval). */
  list(user: CurrentUser, query: { q?: string; status?: string; warehouseId?: number; assignedToMe?: boolean; page?: number; size?: number }) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const f = scopeFilter(scope, GR_VIEW, GR_SOURCE.cols, 6);
      const own = scopeFilter(scope, GR_VIEW, GR_SOURCE.cols, 1);
      if (!f) return { items: [], total: 0, warehouses: [] };
      const source = `FROM goods_receipts d JOIN goods_receipt_requests g ON g.id = d.goods_receipt_request_id
          JOIN purchase_orders po ON po.id = g.purchase_order_id JOIN warehouses w ON w.id = d.warehouse_id
        WHERE ${f.sql} AND (NOT $2 OR (d.approval_status IN ('WAITING_FOR_REVIEW', 'WAITING_FOR_APPROVE') AND d.assigned_approver_id = $1))
          AND ($3::text IS NULL OR strpos(lower(concat_ws(' ', d.document_number, g.document_number, po.document_number, po.supplier_name)), lower($3)) > 0)
          AND ($4::text IS NULL OR d.approval_status = $4) AND ($5::int IS NULL OR d.warehouse_id = $5)`;
      const params = [user.id, query.assignedToMe ?? false, query.q?.trim() || null, query.status ?? null, query.warehouseId ?? null, ...f.params];
      const [{ total }] = await m.query(`SELECT count(*)::int AS total ${source}`, params);
      const size = query.size ?? 25;
      // GR.CREATE in its own scope on the row (detail: scopedOn); FALSE without the permission.
      const create = scopeFilter(scope, GR_CREATE, GR_SOURCE.cols, params.length + 3);
      const rows: { approvalStatus: string; creatorInScope: boolean }[] = await m.query(`SELECT ${wf.DOC_COLUMNS}, d.approval_round AS "approvalRound",
          d.goods_receipt_request_id AS "grrId", g.document_number AS "grrNumber",
          po.document_number AS "poNumber", po.supplier_name AS "supplierName", w.code AS "warehouseCode", w.name AS "warehouseName",
          ${create ? `(d.created_by = $1 AND ${create.sql})` : 'FALSE'} AS "creatorInScope"
        ${source} ORDER BY d.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, size, ((query.page ?? 1) - 1) * size, ...(create?.params ?? [])]);
      const items = rows.map(({ creatorInScope, ...row }) => ({ ...row, step: flow.currentStep(row.approvalStatus), ...flow.leaveFlags(row.approvalStatus, creatorInScope) }));
      const warehouses = await m.query(`SELECT DISTINCT w.id, w.code, w.name FROM goods_receipts d JOIN warehouses w ON w.id = d.warehouse_id
        WHERE ${own!.sql} ORDER BY w.code`, own!.params);
      return { items, total, warehouses };
    });
  }

  /**
   * View: GR.VIEW + scope. The source GRR shows its code and status to every reader; the link and its content follow
   * GRR.VIEW (I-AU-14, SG-09). Inherited finance (GR-FIN-01) is read from the GRR, only for GR.VIEW_PRICE.
   */
  get(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, GR_VIEW, GR_SOURCE, id);
      return this.read(m, user, scope, id);
    });
  }

  private async read(m: EntityManager, user: CurrentUser, scope: DataScope, id: number) {
      const [gr] = await m.query(`SELECT ${wf.DOC_COLUMNS}, d.approval_round AS "approvalRound", d.warehouse_id AS "warehouseId",
          d.approved_at AS "approvedAt", d.description, g.id AS "grrId", g.document_number AS "grrNumber", g.approval_status AS "grrStatus",
          po.id AS "purchaseOrderId", po.document_number AS "poNumber", po.supplier_name AS "supplierName", po.supplier_contract_number AS "supplierContractNumber",
          po.purchase_type AS "purchaseType", w.code AS "warehouseCode", w.name AS "warehouseName", b.name AS "branchName",
          d.draft_reviewer_id AS "draftReviewerId", (SELECT full_name FROM users WHERE id = d.draft_reviewer_id) AS "draftReviewerName",
          d.draft_approver_id AS "draftApproverId", (SELECT full_name FROM users WHERE id = d.draft_approver_id) AS "draftApproverName",
          ${fin.DOC_INFO_SELECT.replace(/d\./g, 'g.')}
        FROM goods_receipts d JOIN goods_receipt_requests g ON g.id = d.goods_receipt_request_id
        JOIN purchase_orders po ON po.id = g.purchase_order_id JOIN warehouses w ON w.id = d.warehouse_id
        LEFT JOIN branches b ON b.id = w.branch_id WHERE d.id = $1`, [id]);
      const [doc]: flow.GrHeader[] = await m.query('SELECT * FROM goods_receipts WHERE id = $1', [id]);
      const grrReadable = hasPermission(scope, GRR_VIEW) && await inScope(m, scope, GRR_VIEW, GRR_SOURCE, gr.grrId);
      const price = canViewPrice(user, 'GR');
      const lineFinance = price ? await fin.lineFinance(m, gr.grrId) : null;
      const lines = await m.query(`SELECT l.id, l.goods_receipt_request_line_id AS "grrLineId", p.part_number AS "partNumber", p.name AS "productName",
          p.is_serial_tracked AS "isSerialTracked", u.code AS uom, l.quantity, pr.document_number AS ref, pr.id AS "prId"
        FROM goods_receipt_lines l JOIN products p ON p.id = l.product_id JOIN units_of_measure u ON u.id = l.unit_of_measure_id
        JOIN goods_receipt_request_lines rl ON rl.id = l.goods_receipt_request_line_id
        JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
        JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
        JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id
        WHERE l.goods_receipt_id = $1 ORDER BY l.id`, [id]);
      const details = await m.query(`SELECT d.id, d.goods_receipt_line_id AS "lineId", row_number() OVER (PARTITION BY l.id ORDER BY d.id)::int AS unit, d.quantity, d.serial_number AS "serialNumber",
          d.storage_location_id AS "storageLocationId", sl.code AS "storageLocationCode", sl.name AS "storageLocationName",
          sl.is_active AS "storageLocationActive", to_char(d.warranty_start_date, 'YYYY-MM-DD') AS "warrantyStartDate",
          to_char(d.warranty_end_date, 'YYYY-MM-DD') AS "warrantyEndDate"
        FROM goods_receipt_details d JOIN goods_receipt_lines l ON l.id = d.goods_receipt_line_id
        LEFT JOIN storage_locations sl ON sl.id = d.storage_location_id WHERE l.goods_receipt_id = $1 ORDER BY l.id, d.id`, [id]);
      const scoped = await this.scopedOn(m, scope, id);
      const flags = await flow.detailFlags(m, doc, user, scoped, this.declarer(scope, doc.warehouse_id));
      const history = await documentPage(m, 'GR', id, 'history');
      const notes = await documentPage(m, 'GR', id, 'notes');
      const { grrId, grrNumber, grrStatus, ...header } = gr;
      return { ...header,
        // COMMON-DOC-REF-001 / INV-Q07: code and status always; the id (link) only when the GRR is readable.
        source: { id: grrReadable ? grrId : null, documentNumber: grrNumber, approvalStatus: grrStatus },
        lines: lines.map((line: { grrLineId: number }) => lineFinance ? { ...line, finance: lineFinance.get(line.grrLineId) ?? null } : line),
        details, children: [], actionPermissions: scoped, ...flags,
        creatorRole: (await grantRole(m, doc.created_by, GR_CREATE))?.role ?? null,
        rejection: gr.approvalStatus === 'REJECTED' ? await latestRoundActivity(m, 'GR', id, gr.approvalRound, 'REJECT') : null,
        canViewPrice: price, financeComplete: await fin.financeComplete(m, grrId), finance: price ? await fin.headerFinance(m, grrId) : null,
        history: history.items, historyCursor: history.nextCursor, notes: notes.items, notesCursor: notes.nextCursor,
        nodes: await m.query(`SELECT n.step, n.round, n.assignee_role_label AS "assigneeRoleLabel", n.result, n.assignee_id AS "assigneeId",
            a.full_name AS "assigneeName", u.full_name AS "actorName", n.acted_at AS "actedAt", n.invalidated_at AS "invalidatedAt"
          FROM gr_workflow_nodes n JOIN users a ON a.id = n.assignee_id LEFT JOIN users u ON u.id = n.actor_id
          WHERE n.gr_id = $1 ORDER BY n.round DESC, n.step DESC`, [id]) };
  }

  // ---------- Notes, history, notifications ----------

  records(user: CurrentUser, id: number, kind: 'notes' | 'history', before?: number) {
    return readSnapshot(this.ds, async m => {
      await assertCanRead(m, await loadDataScope(m, user.id), GR_VIEW, GR_SOURCE, id);
      return documentPage(m, 'GR', id, kind, before);
    });
  }

  addNote(user: CurrentUser, id: number, body: string) {
    return this.ds.transaction(async m => {
      await assertCanRead(m, await loadDataScope(m, user.id, true), GR_VIEW, GR_SOURCE, id);
      await flow.lock(m, id);
      if (!body.trim()) throw new BusinessError('PR_NOTE_REQUIRED', 'Enter a note');
      await insertNote(m, 'GR', id, user.id, body.trim());
    });
  }

  /** The user's GR notifications, only for GRs inside their GR.VIEW scope (as GRR). */
  notifications(recipientId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = scopeFilter(await loadDataScope(m, recipientId), GR_VIEW, GR_SOURCE.cols, 2);
      if (!scope) return [];
      return m.query(`SELECT n.id, n.gr_id AS "grId", d.document_number AS "documentNumber", n.action, n.round, n.reason,
          n.created_at AS "createdAt", n.read_at AS "readAt", n.task_step AS "taskStep", n.resolved_at AS "resolvedAt"
        FROM gr_notifications n JOIN goods_receipts d ON d.id = n.gr_id
        WHERE n.recipient_id = $1 AND ${scope.sql} ORDER BY n.id DESC`, [recipientId, ...scope.params]);
    });
  }

  async readNotification(recipientId: number, id: number) {
    await this.ds.query('UPDATE gr_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2', [id, recipientId]);
  }

  // ---------- Dossier (GR-DOC-01: configured rows + supplements, GR.DOSSIER_MANAGE + scope, every status but CANCELED) ----------

  dossier(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, GR_VIEW, GR_SOURCE, id);
      return this.readDossier(m, id, await this.dossierManageable(m, scope, id));
    });
  }

  saveDossier(user: CurrentUser, id: number, body: DossierUpdate) {
    return this.ds.transaction(async m => {
      await assertCanAct(m, await loadDataScope(m, user.id, true), GR_VIEW, GR_DOSSIER, GR_SOURCE, id);
      const doc = await flow.lock(m, id);
      if (doc.approval_status === 'CANCELED') throw new BusinessError('PO_DOSSIER_CANCELED', 'Canceled documents cannot be changed', HttpStatus.CONFLICT);
      await snapshotDocumentDossier(m, 'GR', id, user.id);
      await this.dossiers.save(m, 'GR', id, user.id, this.dossierContext(id, body.sessionKey), body.rows, false);
      if (body.added?.length || body.removed?.length) {
        await this.dossiers.saveSupplements(m, 'GR', id, user.id, this.dossierContext(id, body.sessionKey), body.added ?? [], body.removed ?? []);
      }
      return this.readDossier(m, id, true);
    });
  }

  /** GR-CREATE-01: dossier rows of the PNK being created from `grrId` (template; manage = GR.DOSSIER_MANAGE on the draft). */
  newDossierTemplate(user: CurrentUser, grrId: number) {
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, user.id);
      const [grr] = await m.query('SELECT warehouse_id FROM goods_receipt_requests WHERE id = $1', [grrId]);
      if (!grr || !(await inScope(m, scope, GRR_VIEW, GRR_SOURCE, grrId))) throw new NotFoundException('GRR not found');
      const draft = { creatorId: user.id, warehouseId: grr.warehouse_id };
      if (!canAccessDraft(scope, GR_VIEW, GR_CREATE, draft)) throw new ForbiddenException(`Missing permission: ${GR_CREATE}`);
      return { ...await dossierTemplate(m, 'GR'), canManage: matchesDraft(scope, GR_DOSSIER, draft) };
    });
  }

  async stageNewDossier(user: CurrentUser, grrId: number, typeId: number | null, session: string, file: IncomingDossierFile) {
    const dossier = await this.newDossierTemplate(user, grrId);
    if (!dossier.canManage) throw new ForbiddenException(`Missing permission: ${GR_DOSSIER}`);
    if (typeId !== null && !dossier.rows.some(row => row.dossierTypeId === typeId)) throw new NotFoundException('Dossier type is not configured for this goods receipt');
    return this.dossiers.stage(user.id, this.dossierContext('new', session), typeId, file);
  }

  async downloadNewDossier(user: CurrentUser, grrId: number, fileId: number, session: string) {
    if (!(await this.newDossierTemplate(user, grrId)).canManage) throw new ForbiddenException(`Missing permission: ${GR_DOSSIER}`);
    return this.ds.transaction('REPEATABLE READ', m => this.dossiers.download(m, 'GR', null, fileId, { actor: user.id, context: this.dossierContext('new', session) }));
  }

  async stageDossier(user: CurrentUser, id: number, typeId: number | null, session: string, file: IncomingDossierFile) {
    const dossier = await this.dossier(user, id);
    if (!dossier.canManage) throw new ForbiddenException(`Missing permission: ${GR_DOSSIER}`);
    if (typeId !== null && !dossier.rows.some(row => row.dossierTypeId === typeId)) throw new NotFoundException('Dossier type is not configured for this goods receipt');
    return this.dossiers.stage(user.id, this.dossierContext(id, session), typeId, file);
  }

  downloadDossier(user: CurrentUser, id: number, fileId: number, session?: string) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const scope = await loadDataScope(m, user.id);
      await assertCanRead(m, scope, GR_VIEW, GR_SOURCE, id);
      const canManage = await this.dossierManageable(m, scope, id);
      return this.dossiers.download(m, 'GR', id, fileId, session && canManage ? { actor: user.id, context: this.dossierContext(id, session) } : undefined);
    });
  }

  private async dossierManageable(m: EntityManager, scope: DataScope, id: number) {
    const [{ status }] = await m.query('SELECT approval_status AS status FROM goods_receipts WHERE id = $1', [id]);
    return status !== 'CANCELED' && hasPermission(scope, GR_DOSSIER) && await inScope(m, scope, GR_DOSSIER, GR_SOURCE, id);
  }

  private dossierContext(id: number | 'new', session?: string) { return `GR:${id}:${session?.toLowerCase() ?? ''}`; }

  private async readDossier(m: EntityManager, id: number, canManage: boolean) {
    return { rows: await this.dossiers.list(m, 'GR', id), supplements: await this.dossiers.supplements(m, 'GR', id), canManage };
  }
}
