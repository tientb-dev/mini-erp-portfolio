import { isQuantity } from '../../common/quantity';
import { createHash } from 'node:crypto';
import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CurrentUser } from '../identity/auth';
import { DataScope, ScopeDraft, ScopeSource, assertCanAct, assertCanRead, canAccessDraft, hasPermission, inScope, loadDataScope, loadDataScopes, matchesDraft, ownerOrgUnit, scopeFilter } from '../identity/data-scope';
import { appendActivity, documentPage, insertNote } from '../document-records/document-records';
import { eligibleGroupOptions, loadCandidateAccess } from '../workflow/candidate-eligibility';
import * as wf from '../workflow/workflow';
import { BusinessError } from '../workflow/workflow';

import { CatalogFacade } from '../master-data/catalog.facade';
import { DossierStorage, IncomingDossierFile } from '../document-dossier/dossier-storage';

/** Contract file change (OA6.2 D02): `fileId` null removes, a number claims a file staged under `session`. */
export interface ScFileInput { fileId: number | null; session?: string }

export interface ScLineInput { id?: number; itemCode: string; itemName: string; itemDescription?: string | null; note?: string | null; unitOfMeasureId: number; quantity: number }

/** Whole-document save from the Create/Edit page (Phase 5.2.3); intent ACTIVATE also performs Chốt in the same transaction. */
export interface ScDocumentInput {
  intent: 'DRAFT' | 'ACTIVATE';
  name: string; customerId: number; responsibleSalesUserId: number; contractDate: string;
  externalNumber?: string | null; expectedDeliveryDate?: string | null; description?: string | null;
  /** undefined keeps the PM; a change needs SALES_CONTRACT.ASSIGN_PM (P4). */
  responsiblePmUserId?: number | null; pmReason?: string;
  file?: ScFileInput; lines: ScLineInput[];
}

/** Business error tied to a header field or a line cell (fieldIssue in Problem Details, COMMON-EDITABLE-GRID-002). */
export class ScFieldError extends BusinessError {
  constructor(code: string, detail: string, readonly fieldIssue: { field: string; index?: number }, status = HttpStatus.UNPROCESSABLE_ENTITY) {
    super(code, detail, status);
  }
}

/** HĐ list filters/sort/paging; without `page` the plain array is returned. */
export interface ScListQuery {
  q?: string; status?: string; responsibleSalesUserId?: number; customerId?: number; contractDateFrom?: string; contractDateTo?: string;
  sort?: 'createdAt' | 'documentNumber' | 'contractDate'; order?: 'asc' | 'desc'; page?: number; pageSize?: number;
}

const VIEW = 'SALES_CONTRACT.VIEW';
const CREATE = 'SALES_CONTRACT.CREATE';
const ASSIGN_PM = 'SALES_CONTRACT.ASSIGN_PM';
type Slot = 'SALES' | 'PM';
const GROUP = { SALES: 'SC_RESPONSIBLE_SALES', PM: 'SC_RESPONSIBLE_PM' } as const;
interface ScAssignmentRow {
  status: string;
  version: number;
  customer_id: number;
  created_by: number;
  owner_org_unit_id: number | null;
  contract_file_id: number | null;
  responsible_sales_user_id: number | null;
  responsible_pm_user_id: number | null;
}
const assignmentColumns = 'status, version, customer_id, created_by, responsible_sales_user_id, responsible_pm_user_id, owner_org_unit_id, contract_file_id';
const fileContext = (session: string) => 'SC:' + session.toLowerCase();
const fileJson = `CASE WHEN f.id IS NOT NULL THEN jsonb_build_object('id', f.id, 'name', f.original_name, 'mediaType', f.media_type, 'size', f.size_bytes) END`;

function assignmentDraft(row: ScAssignmentRow, slot: Slot, userId: number | null): ScopeDraft {
  return {
    creatorId: row.created_by, orgUnitId: row.owner_org_unit_id,
    responsibleIds: slot === 'SALES' ? [userId, row.responsible_pm_user_id] : [row.responsible_sales_user_id, userId],
  };
}

function eligibleOnContract(scope: DataScope, slot: Slot, draft: ScopeDraft) {
  if (slot === 'SALES') return canAccessDraft(scope, VIEW, CREATE, draft);
  // D01: only the HĐ has a concrete scope context at assignment time.
  return !!scope.grants['PR.CREATE']?.length && !!scope.grants['PR.VIEW']?.length && matchesDraft(scope, VIEW, draft);
}

interface ScActionScope {
  status: string;
  createdBy: number;
  ownerOrgUnitId: number | null;
  responsibleSalesUserId: number | null;
  responsiblePmUserId: number | null;
}
/** HĐ scope columns (§5.3): creator, responsible Sales/PM, owner unit. */
const SC_SOURCE: ScopeSource = { from: 'sales_contracts s', id: 's.id',
  cols: { creator: 's.created_by', responsible: ['s.responsible_sales_user_id', 's.responsible_pm_user_id'], orgUnit: 's.owner_org_unit_id' } };

/** Read boundary (OA3.2 F02): scope and data from one snapshot. */
export const readSnapshot = <T>(ds: DataSource, run: (m: EntityManager) => Promise<T>) =>
  ds.transaction('REPEATABLE READ', async (m) => { await m.query('SET TRANSACTION READ ONLY'); return run(m); });

/**
 * Facade for other modules (Procurement, Outbound). Runs inside the caller's transaction.
 * Lock order: HĐ line first (ARCHITECTURE §2.1a).
 */
export class SalesContractFacade {
  static canRead(m: EntityManager, scope: DataScope, id: number) {
    return inScope(m, scope, VIEW, SC_SOURCE, id);
  }

  /** Predicate for projections joined to the owning contract as s. */
  static readFilter(scope: DataScope, first: number) {
    return scopeFilter(scope, VIEW, SC_SOURCE.cols, first);
  }

  static assertReadable(m: EntityManager, scope: DataScope, id: number) {
    return assertCanRead(m, scope, VIEW, SC_SOURCE, id);
  }

  static async lockReadable(m: EntityManager, scope: DataScope, ids: number[]) {
    await m.query('SELECT id FROM sales_contracts WHERE id = ANY($1) ORDER BY id FOR SHARE', [ids]);
    for (const id of new Set(ids)) await this.assertReadable(m, scope, id);
  }

  /** PR source picker: responsible Sales/PM invariant plus SALES_CONTRACT.VIEW scope (§7). Call inside `readSnapshot`. */
  static async prOptions(m: EntityManager, userId: number, q: string, page: number) {
    const f = scopeFilter(await loadDataScope(m, userId), VIEW, SC_SOURCE.cols, 4);
    if (!f) return [];
    return m.query(`SELECT s.id, s.document_number AS "documentNumber", c.name AS "customerName",
      s.responsible_sales_user_id AS "responsibleSalesUserId", s.responsible_pm_user_id AS "responsiblePmUserId"
      FROM sales_contracts s JOIN customers c ON c.id = s.customer_id
      WHERE s.status = 'ACTIVE' AND $1 IN (s.responsible_sales_user_id, s.responsible_pm_user_id)
        AND (strpos(lower(s.document_number), lower($2)) > 0 OR strpos(lower(c.name), lower($2)) > 0) AND ${f.sql}
      ORDER BY s.document_number DESC, s.id DESC LIMIT 25 OFFSET $3`, [userId, q.trim(), (page - 1) * 25, ...f.params]);
  }

  /** Locks HĐ lines (id order) of an ACTIVE contract; throws if any line is missing or the contract is not ACTIVE. */
  static async lockActiveLines(m: EntityManager, salesContractId: number, lineIds: number[]): Promise<Map<number, { quantity: string }>> {
    const [sc] = await m.query(`SELECT status FROM sales_contracts WHERE id = $1 FOR SHARE`, [salesContractId]);
    if (!sc) throw new NotFoundException('Sales contract not found');
    if (sc.status !== 'ACTIVE') throw new BusinessError('SALES_CONTRACT_NOT_ACTIVE', 'Only ACTIVE sales contracts can be referenced');
    const ids = [...new Set(lineIds)].sort((a, b) => a - b);
    const rows: { id: number; quantity: string }[] = await m.query(
      `SELECT id, quantity FROM sales_contract_lines WHERE sales_contract_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`,
      [salesContractId, ids],
    );
    if (rows.length !== ids.length) throw new BusinessError('SALES_CONTRACT_LINE_MISMATCH', 'Every line must belong to the selected sales contract');
    return new Map(rows.map((r) => [r.id, r]));
  }

  /**
   * Responsible sales per contract, read FOR SHARE so it cannot change while the caller's transaction uses it
   * (it is locked once ACTIVE anyway, CT17). Throws when a contract has none (legacy data, runbook PR 1).
   */
  static async responsibleSales(m: EntityManager, salesContractIds: number[]): Promise<Map<number, number>> {
    const ids = [...new Set(salesContractIds)].sort((a, b) => a - b);
    const rows: { id: number; responsible_sales_user_id: number | null }[] = await m.query(
      `SELECT id, responsible_sales_user_id FROM sales_contracts WHERE id = ANY($1) ORDER BY id FOR SHARE`,
      [ids],
    );
    if (rows.some(row => row.responsible_sales_user_id === null)) {
      throw new BusinessError('SOURCE_RESPONSIBLE_SALES_MISSING', 'A stock source has no responsible sales', HttpStatus.CONFLICT);
    }
    return new Map(rows.map((r) => [r.id, r.responsible_sales_user_id!]));
  }

  /** A contract referenced as a stock source (B/D), read FOR SHARE: status and responsible Sales. */
  static async sourceContract(m: EntityManager, id: number, lock = true): Promise<{ status: string; responsibleSalesUserId: number | null; responsiblePmUserId: number | null } | undefined> {
    const [r] = await m.query(`SELECT status, responsible_sales_user_id AS "responsibleSalesUserId", responsible_pm_user_id AS "responsiblePmUserId" FROM sales_contracts WHERE id = $1${lock ? ' FOR SHARE' : ''}`, [id]);
    return r;
  }

  /** Number and status of contracts, for pickers. */
  static async summaries(m: EntityManager, scope: DataScope, ids: number[]): Promise<Map<number, { documentNumber: string; status: string }>> {
    const filter = scopeFilter(scope, VIEW, SC_SOURCE.cols, 2);
    if (!filter) return new Map<number, { documentNumber: string; status: string }>();
    const rows: { id: number; documentNumber: string; status: string }[] = await m.query(
      `SELECT id, document_number AS "documentNumber", status FROM sales_contracts s WHERE id = ANY($1) AND ${filter.sql}`, [ids, ...filter.params]);
    return new Map(rows.map((r) => [r.id, r]));
  }

}

/** HĐ (DRAFT/ACTIVE/CANCELED, no approval workflow) and its lines (ADR-0009). The internal product is mapped on the PR. */
/** A PR or GIR not CANCELED references the HĐ (blocks Hủy, 03 §9.1); `id`: SQL expression of the HĐ id. */
const inUseSql = (id: string) => `EXISTS (SELECT 1 FROM purchase_requisitions WHERE sales_contract_id = ${id} AND approval_status <> 'CANCELED'
  UNION ALL SELECT 1 FROM goods_issue_requests WHERE sales_contract_id = ${id} AND approval_status <> 'CANCELED')`;

/** Why Hủy is not available, in the order `cancel` checks (permission/scope/H-01, status, references); null = allowed. */
function cancelBlockReason(actions: string[], status: string, inUse: boolean): string | null {
  if (!actions.includes(CREATE)) return 'NOT_ALLOWED';
  if (status === 'CANCELED') return 'INVALID_STATUS';
  return inUse ? 'SALES_CONTRACT_IN_USE' : null;
}

@Injectable()
export class SalesContractsService {
  constructor(private readonly ds: DataSource, private readonly storage: DossierStorage) {}

  assignmentCandidates(user: CurrentUser, query: { q?: string; candidateId?: number; page?: number; pageSize?: number },
    context: { ownerOrgUnitId?: number | null; slot?: Slot; responsibleSalesUserId?: number | null } | { id: number; slot: Slot; version: number }) {
    return readSnapshot(this.ds, async m => {
      const actor = await loadDataScope(m, user.id);
      const slot = context.slot ?? 'SALES';
      const action = slot === 'SALES' ? CREATE : ASSIGN_PM;
      let project: (userId: number) => ScopeDraft;
      if ('id' in context) {
        await assertCanAct(m, actor, VIEW, action, SC_SOURCE, context.id);
        const [row]: ScAssignmentRow[] = await m.query(`SELECT ${assignmentColumns} FROM sales_contracts WHERE id = $1`, [context.id]);
        this.assertAssignmentContext(user, row, slot, context.version);
        project = userId => assignmentDraft(row, slot, userId);
      } else {
        if (!hasPermission(actor, VIEW) || !hasPermission(actor, action)) throw new ForbiddenException();
        const owner = await ownerOrgUnit(m, user.id, context.ownerOrgUnitId);
        // Create page (P4): the PM is projected next to the Sales already chosen on the form.
        const sales = 'responsibleSalesUserId' in context ? context.responsibleSalesUserId ?? null : null;
        project = userId => ({ creatorId: user.id, orgUnitId: owner, responsibleIds: slot === 'SALES' ? [userId] : [sales, userId] });
      }
      const options = await eligibleGroupOptions(m, GROUP[slot], query.q, query.candidateId);
      const scopes = new Map((await loadDataScopes(m, options.map(option => option.id))).map(scope => [scope.userId, scope]));
      const eligible = options.filter(option => {
        const draft = project(option.id);
        return canAccessDraft(actor, VIEW, action, draft) && eligibleOnContract(scopes.get(option.id)!, slot, draft);
      });
      const size = query.pageSize ?? 25;
      const start = ((query.page ?? 1) - 1) * size;
      return { items: eligible.slice(start, start + size), total: eligible.length };
    });
  }

  responsibleSalesFilter(user: CurrentUser) {
    return readSnapshot(this.ds, async m => {
      const actor = await loadDataScope(m, user.id);
      if (!hasPermission(actor, VIEW)) throw new ForbiddenException();
      const scope = scopeFilter(actor, VIEW, SC_SOURCE.cols);
      if (!scope) return [];
      return m.query(`SELECT DISTINCT u.id, u.full_name AS "fullName"
        FROM sales_contracts s JOIN users u ON u.id = s.responsible_sales_user_id
        WHERE ${scope.sql} ORDER BY "fullName", u.id`, scope.params);
    });
  }

  private async assertCandidate(m: EntityManager, slot: Slot, userId: number | null, draft: ScopeDraft) {
    if (userId === null) return;
    const { access } = await loadCandidateAccess(m, GROUP[slot], userId);
    if (!access || !eligibleOnContract(access, slot, draft)) {
      throw new BusinessError(slot === 'SALES' ? 'RESPONSIBLE_SALES_INVALID' : 'PR_PM_NOT_ELIGIBLE',
        'Select an eligible candidate for this contract');
    }
  }

  /**
   * Create page save (Phase 5.2.3): header, lines, PM and file in one transaction, optionally activated in the same
   * transaction. Idempotent per creator and `requestKey`: a retry with the same payload returns the same contract, the
   * same key with other data is rejected (fingerprint).
   */
  create(user: CurrentUser, doc: ScDocumentInput & { ownerOrgUnitId?: number | null; requestKey: string }) {
    const requestKey = doc.requestKey.toLowerCase(); // PostgreSQL UUID equality ignores case.
    const { requestKey: _key, ...payload } = doc;
    const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return this.ds.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [user.id, 'SC:create:' + requestKey]);
      const [existing] = await m.query(`SELECT id, document_number AS "documentNumber", create_request_fingerprint AS fingerprint
        FROM sales_contracts WHERE created_by = $1 AND create_request_key = $2`, [user.id, requestKey]);
      if (existing) {
        await assertCanRead(m, await loadDataScope(m, user.id), VIEW, SC_SOURCE, existing.id);
        if (existing.fingerprint !== fingerprint) throw new BusinessError('SC_REQUEST_REUSED', 'The request key was already used for different data', HttpStatus.CONFLICT);
        return { id: existing.id as number, documentNumber: existing.documentNumber as string };
      }
      const s = await loadDataScope(m, user.id, true);
      const owner = await ownerOrgUnit(m, user.id, doc.ownerOrgUnitId);
      const header = await this.headerValues(m, doc);
      const pm = doc.responsiblePmUserId ?? null;
      // F-OA0-03: CREATE and VIEW scope on the projected contract.
      const draft = { creatorId: user.id, responsibleIds: [header.salesId, pm], orgUnitId: owner };
      if (!canAccessDraft(s, VIEW, CREATE, draft)) throw new ForbiddenException(`Missing permission: ${CREATE}`);
      await this.assertCandidate(m, 'SALES', header.salesId, draft);
      if (pm !== null) {
        // P4: choosing the PM on Create needs ASSIGN_PM on the projected contract, like assigning on a saved one.
        if (!canAccessDraft(s, VIEW, ASSIGN_PM, draft)) throw new ForbiddenException(`Missing permission: ${ASSIGN_PM}`);
        await this.assertCandidate(m, 'PM', pm, draft);
      }
      const lines = this.normalizeLines(doc.lines);
      const number = await wf.nextDocumentNumber(m, 'SC');
      const [sc] = await this.uniqueExternalNumber(() => m.query(
        `INSERT INTO sales_contracts (document_number, name, customer_id, responsible_sales_user_id, responsible_pm_user_id, contract_date,
           external_number, expected_delivery_date, description, created_by, owner_org_unit_id, create_request_key, create_request_fingerprint)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [number, header.name, header.customerId, header.salesId, pm, header.contractDate, header.externalNumber,
          header.expectedDeliveryDate, header.description, user.id, owner, requestKey, fingerprint],
      ));
      for (const [index, l] of lines.entries()) await this.insertLine(m, sc.id, l, index);
      if (doc.file?.fileId) await this.setFile(m, user, sc.id, null, doc.file);
      await appendActivity(m, 'SALES_CONTRACT', sc.id, 'CREATE', user.id, undefined, { nextStatus: 'DRAFT', metadata: { after: await this.state(m, sc.id) } });
      if (doc.intent === 'ACTIVATE') await this.activateIn(m, user, sc.id);
      return { id: sc.id as number, documentNumber: number };
    });
  }

  /**
   * Edit page save of a DRAFT (Phase 5.2.3): the whole document in one transaction. Lines with `id` keep their id,
   * new lines are inserted, omitted lines are deleted. `responsiblePmUserId` undefined keeps the PM (no ASSIGN_PM
   * needed); a different value needs ASSIGN_PM and, when replacing a saved PM, a reason. `file` undefined keeps it.
   */
  save(user: CurrentUser, id: number, version: number, doc: ScDocumentInput) {
    return this.ds.transaction(async (m) => {
      const { s, sc: current } = await this.lockDraft(m, user, id, version);
      const before = await this.state(m, id);
      const header = await this.headerValues(m, doc, current.customer_id);
      const pm = doc.responsiblePmUserId === undefined ? current.responsible_pm_user_id : doc.responsiblePmUserId;
      const after: ScopeDraft = { creatorId: current.created_by, orgUnitId: current.owner_org_unit_id, responsibleIds: [header.salesId, pm] };
      if (header.salesId !== current.responsible_sales_user_id) {
        // Prospective scope: changing the responsible Sales must not leave the actor without VIEW/CREATE scope.
        this.assertProspectiveActor(s, CREATE, after);
        await this.assertCandidate(m, 'SALES', header.salesId, after);
      }
      const pmReason = doc.pmReason?.trim() || undefined;
      if (pm !== current.responsible_pm_user_id) {
        await assertCanAct(m, s, VIEW, ASSIGN_PM, SC_SOURCE, id);
        this.assertProspectiveActor(s, ASSIGN_PM, after);
        if (current.responsible_pm_user_id !== null && !pmReason) throw new ScFieldError('REASON_REQUIRED', 'Provide a reason for changing the assigned PM', { field: 'pmReason' });
        await this.assertCandidate(m, 'PM', pm, after);
      }
      const lines = this.normalizeLines(doc.lines);
      await wf.deleteOmittedLines(m, 'sales_contract_lines', 'sales_contract_id', id, lines.flatMap((l) => (l.id ? [l.id] : [])));
      for (const [index, l] of lines.entries()) {
        if (l.id) await this.updateLine(m, id, l.id, l, index);
        else await this.insertLine(m, id, l, index);
      }
      await this.uniqueExternalNumber(() => m.query(
        `UPDATE sales_contracts SET name = $2, customer_id = $3, responsible_sales_user_id = $4, responsible_pm_user_id = $5,
           contract_date = $6, external_number = $7, expected_delivery_date = $8, description = $9,
           version = version + 1, updated_by = $10, updated_at = now() WHERE id = $1`,
        [id, header.name, header.customerId, header.salesId, pm, header.contractDate, header.externalNumber,
          header.expectedDeliveryDate, header.description, user.id],
      ));
      if (doc.file) await this.setFile(m, user, id, current.contract_file_id, doc.file);
      await this.recordChanges(m, id, user.id, before, pmReason);
      if (doc.intent === 'ACTIVATE') await this.activateIn(m, user, id);
    });
  }

  /** Trimmed header values; the customer is re-checked only when it changes (one inactivated later stays valid on a draft). */
  private async headerValues(m: EntityManager, doc: ScDocumentInput, currentCustomerId?: number) {
    const name = doc.name.trim();
    if (!name) throw new ScFieldError('SC_NAME_REQUIRED', 'Enter the contract name', { field: 'name' });
    if (doc.customerId !== currentCustomerId) await CatalogFacade.assertActive(m, 'customer', doc.customerId);
    return {
      name, customerId: doc.customerId, salesId: doc.responsibleSalesUserId, contractDate: doc.contractDate,
      externalNumber: doc.externalNumber?.trim() || null, expectedDeliveryDate: doc.expectedDeliveryDate ?? null,
      description: doc.description?.trim() || null,
    };
  }

  /** The external contract number is unique case-insensitively, canceled contracts included (unique index, no pre-read). */
  private async uniqueExternalNumber<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (err) {
      const e = err as { driverError?: { code?: string; constraint?: string } };
      if (e.driverError?.code === '23505' && e.driverError.constraint === 'uq_sales_contract_external_number') {
        throw new ScFieldError('SC_EXTERNAL_NUMBER_DUPLICATE', 'Another contract already uses this contract number', { field: 'externalNumber' }, HttpStatus.CONFLICT);
      }
      throw err;
    }
  }

  assignResponsiblePm(user: CurrentUser, id: number, version: number, userId: number | null, reason?: string | null) {
    return this.ds.transaction(async m => {
      const { s, sc } = await this.lockForAction(m, user, id, ASSIGN_PM);
      this.assertAssignmentContext(user, sc, 'PM', version);
      if (sc.responsible_pm_user_id === userId) return;
      // An ACTIVE contract always has a PM (required at Chốt); it can be reassigned, not removed.
      if (sc.status === 'ACTIVE' && userId === null) throw new BusinessError('RESPONSIBLE_PM_REQUIRED', 'An active contract keeps a responsible PM');
      const after = assignmentDraft(sc, 'PM', userId);
      this.assertProspectiveActor(s, ASSIGN_PM, after);
      const note = reason?.trim();
      if (sc.responsible_pm_user_id !== null && !note) throw new BusinessError('REASON_REQUIRED', 'Provide a reason for changing the assigned PM');
      await this.assertCandidate(m, 'PM', userId, after);
      await m.query(`UPDATE sales_contracts SET responsible_pm_user_id = $2, version = version + 1,
        updated_by = $3, updated_at = now() WHERE id = $1`, [id, userId, user.id]);
      // Names next to ids, like an assignment saved with the contract, so History reads PM before → after.
      const name = async (pmId: number | null) => pmId === null ? null
        : ((await m.query('SELECT full_name FROM users WHERE id = $1', [pmId]))[0]?.full_name ?? null) as string | null;
      await appendActivity(m, 'SALES_CONTRACT', id, 'ASSIGN_PM', user.id, note, { metadata: {
        before: { responsiblePmUserId: sc.responsible_pm_user_id, responsiblePmName: await name(sc.responsible_pm_user_id), version: sc.version },
        after: { responsiblePmUserId: userId, responsiblePmName: await name(userId), version: sc.version + 1 },
      } });
    });
  }

  private assertProspectiveActor(scope: DataScope, action: string, draft: ScopeDraft) {
    if (!canAccessDraft(scope, VIEW, action, draft)) {
      throw new BusinessError('SCOPE_WOULD_BE_LOST', 'After this change you would no longer have access to the contract', HttpStatus.FORBIDDEN);
    }
  }

  private assertAssignmentContext(user: CurrentUser, sc: ScAssignmentRow, slot: Slot, version: number) {
    if (sc.status !== 'DRAFT' && (slot === 'SALES' || sc.status !== 'ACTIVE')) {
      throw new BusinessError('INVALID_STATUS', 'Cannot assign this slot in the current contract status', HttpStatus.CONFLICT);
    }
    if (sc.status === 'DRAFT') this.assertDraftOwner(user, sc);
    if (sc.version !== version) throw new BusinessError('STALE_VERSION', 'The document was changed by someone else; reload and retry', HttpStatus.CONFLICT);
  }

  /**
   * Action boundary (OA3.2 F02): `grants` gate shared before any row lock → contract FOR UPDATE (serializes with
   * activate/cancel and PR/GIR creation, FOR SHARE in lockActiveLines) → VIEW + CREATE scope on the locked row.
   */
  private async lockForAction(m: EntityManager, user: CurrentUser, id: number, action = CREATE) {
    const s = await loadDataScope(m, user.id, true);
    const [sc]: ScAssignmentRow[] = await m.query(`SELECT ${assignmentColumns} FROM sales_contracts WHERE id = $1 FOR UPDATE`, [id]);
    await assertCanAct(m, s, VIEW, action, SC_SOURCE, id);
    return { s, sc };
  }

  /** H-01 (F-OA0-07): a DRAFT is handled only by its creator or responsible Sales, on top of permission and scope; no ADMIN bypass. */
  private assertDraftOwner(user: CurrentUser, sc: { created_by: number; responsible_sales_user_id: number | null }) {
    if (sc.created_by !== user.id && sc.responsible_sales_user_id !== user.id) {
      throw new BusinessError('SALES_CONTRACT_NOT_OWNER', 'Only the creator or the responsible sales can change a DRAFT contract', HttpStatus.FORBIDDEN);
    }
  }

  private async lockDraft(m: EntityManager, user: CurrentUser, id: number, version: number) {
    const locked = await this.lockForAction(m, user, id);
    if (locked.sc.status !== 'DRAFT') throw new BusinessError('INVALID_STATUS', 'Only DRAFT sales contracts can be edited', HttpStatus.CONFLICT);
    this.assertDraftOwner(user, locked.sc);
    if (locked.sc.version !== version) throw new BusinessError('STALE_VERSION', 'The document was changed by someone else; reload and retry', HttpStatus.CONFLICT);
    return locked;
  }

  /** Trimmed lines; every entered line must be valid, even on a draft (03 §9.2). */
  private normalizeLines(lines: ScLineInput[]): ScLineInput[] {
    const ids = lines.flatMap((l) => (l.id ? [l.id] : []));
    const dup = ids.find((x, i) => ids.indexOf(x) !== i);
    if (dup !== undefined) throw new BusinessError('DUPLICATE_LINE', `Line ${dup} appears more than once`);
    return lines.map((l, index) => {
      const itemCode = l.itemCode.trim();
      const itemName = l.itemName.trim();
      if (!itemCode) throw new ScFieldError('SC_LINE_CODE_REQUIRED', 'Enter the item code', { index, field: 'itemCode' });
      if (!itemName) throw new ScFieldError('SC_LINE_NAME_REQUIRED', 'Enter the item name', { index, field: 'itemName' });
      if (!isQuantity(l.quantity)) {
        throw new ScFieldError('SC_LINE_QUANTITY_INVALID', 'Enter a quantity from 0.01 to 999999999.99 with up to 2 decimal places', { index, field: 'quantity' });
      }
      return { ...l, itemCode, itemName, itemDescription: l.itemDescription?.trim() || null, note: l.note?.trim() || null };
    });
  }

  private async insertLine(m: EntityManager, id: number, line: ScLineInput, index: number): Promise<number> {
    await this.assertUom(m, line.unitOfMeasureId, index);
    const [row] = await m.query(
      `INSERT INTO sales_contract_lines (sales_contract_id, item_code, item_name, item_description, note, unit_of_measure_id, quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [id, line.itemCode, line.itemName, line.itemDescription, line.note, line.unitOfMeasureId, line.quantity],
    );
    return row.id;
  }

  private async updateLine(m: EntityManager, id: number, lineId: number, line: ScLineInput, index: number) {
    const [existing] = await m.query(`SELECT unit_of_measure_id AS uom FROM sales_contract_lines WHERE id = $1 AND sales_contract_id = $2`, [lineId, id]);
    if (!existing) throw new ScFieldError('LINE_NOT_EDITABLE', `Line ${lineId} is not on this contract`, { index, field: 'id' }, HttpStatus.CONFLICT);
    // A UoM inactivated after it was saved on this line stays valid; a newly chosen one must be active.
    if (existing.uom !== line.unitOfMeasureId) await this.assertUom(m, line.unitOfMeasureId, index);
    wf.assertLineUpdated(await m.query(
      `UPDATE sales_contract_lines SET item_code = $3, item_name = $4, item_description = $5, note = $6, unit_of_measure_id = $7, quantity = $8
        WHERE id = $1 AND sales_contract_id = $2`,
      [lineId, id, line.itemCode, line.itemName, line.itemDescription, line.note, line.unitOfMeasureId, line.quantity],
    ), lineId);
  }

  private async assertUom(m: EntityManager, uomId: number, index: number) {
    try {
      await CatalogFacade.assertActive(m, 'uom', uomId);
    } catch (err) {
      if (err instanceof BusinessError) throw new ScFieldError(err.code, err.message, { index, field: 'unitOfMeasureId' }, err.getStatus());
      throw err;
    }
  }

  /**
   * DRAFT → ACTIVE inside a save (Phase 5.2.3: Chốt from Create/Edit); ACTIVE never returns to DRAFT (H2). Requires a line,
   * an eligible responsible Sales and PM, and the contract file (D02). The caller holds the contract lock.
   */
  private async activateIn(m: EntityManager, user: CurrentUser, id: number) {
    const [sc]: ScAssignmentRow[] = await m.query(`SELECT ${assignmentColumns} FROM sales_contracts WHERE id = $1`, [id]);
    const [{ hasLines }] = await m.query(`SELECT EXISTS (SELECT 1 FROM sales_contract_lines WHERE sales_contract_id = $1) AS "hasLines"`, [id]);
    if (!hasLines) throw new BusinessError('SALES_CONTRACT_NO_LINES', 'Add at least one line before activating the contract');
    await this.assertCandidate(m, 'SALES', sc.responsible_sales_user_id, assignmentDraft(sc, 'SALES', sc.responsible_sales_user_id));
    if (sc.responsible_pm_user_id === null) throw new ScFieldError('RESPONSIBLE_PM_REQUIRED', 'Assign a responsible PM before activating the contract', { field: 'responsiblePmUserId' });
    await this.assertCandidate(m, 'PM', sc.responsible_pm_user_id, assignmentDraft(sc, 'PM', sc.responsible_pm_user_id));
    if (sc.contract_file_id === null) throw new ScFieldError('CONTRACT_FILE_REQUIRED', 'Attach the contract file before activating the contract', { field: 'file' });
    // One save = one version step: the save (or Create) already set the version this Chốt commits with.
    await m.query(`UPDATE sales_contracts SET status = 'ACTIVE', updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
    await appendActivity(m, 'SALES_CONTRACT', id, 'ACTIVATE', user.id, undefined, { previousStatus: 'DRAFT', nextStatus: 'ACTIVE',
      metadata: { before: { status: 'DRAFT' }, after: { status: 'ACTIVE' }, version: sc.version } });
  }

  /** Only DRAFT/ACTIVE contracts with no PR/GIR that is not CANCELED (H2, 03 §9.1); reason, version and History (OA6 D03). */
  cancel(user: CurrentUser, id: number, version: number, reason: string) {
    return this.ds.transaction(async (m) => {
      // FOR UPDATE waits for PR/GIR creation, which holds the contract FOR SHARE (lockActiveLines).
      const { sc } = await this.lockForAction(m, user, id);
      if (sc.status === 'CANCELED') throw new BusinessError('INVALID_STATUS', 'The sales contract is already canceled', HttpStatus.CONFLICT);
      if (sc.status === 'DRAFT') this.assertDraftOwner(user, sc);
      if (sc.version !== version) throw new BusinessError('STALE_VERSION', 'The document was changed by someone else; reload and retry', HttpStatus.CONFLICT);
      const note = reason.trim();
      if (!note) throw new BusinessError('REASON_REQUIRED', 'Provide a reason for canceling the contract');
      if (await this.inUse(m, id)) throw new BusinessError('SALES_CONTRACT_IN_USE', 'The contract is referenced by a PR or GIR that is not canceled', HttpStatus.CONFLICT);
      await m.query(`UPDATE sales_contracts SET status = 'CANCELED', version = version + 1, updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
      await appendActivity(m, 'SALES_CONTRACT', id, 'CANCEL', user.id, note, { previousStatus: sc.status, nextStatus: 'CANCELED',
        metadata: { before: { status: sc.status, version: sc.version }, after: { status: 'CANCELED', version: sc.version + 1 } } });
    });
  }

  /** Append-only note (OA6 D08): VIEW + scope, any status. FOR SHARE keeps the read check valid until commit. */
  addNote(user: CurrentUser, id: number, body: string) {
    return this.ds.transaction(async (m) => {
      const s = await loadDataScope(m, user.id, true);
      await SalesContractFacade.lockReadable(m, s, [id]);
      const text = body.trim();
      if (!text) throw new BusinessError('NOTE_REQUIRED', 'Enter a note');
      await insertNote(m, 'SALES_CONTRACT', id, user.id, text);
    });
  }

  /** Notes or History pages under the detail's read rule (out of scope → 404, no VIEW → 403). */
  records(user: CurrentUser, id: number, kind: 'notes' | 'history', before?: number) {
    return readSnapshot(this.ds, async (m) => {
      await assertCanRead(m, await loadDataScope(m, user.id), VIEW, SC_SOURCE, id);
      return documentPage(m, 'SALES_CONTRACT', id, kind, before);
    });
  }

  /** Claims a staged file (Common staging) as the current contract file, or clears it; the caller holds the DRAFT lock. */
  private async setFile(m: EntityManager, user: CurrentUser, id: number, current: number | null, file: ScFileInput) {
    if (file.fileId === current) return;
    let fileId: number | null = null;
    if (file.fileId !== null) {
      if (!file.session) throw new BusinessError('CONTRACT_FILE_SESSION_REQUIRED', 'A staged contract file needs its upload session', HttpStatus.BAD_REQUEST);
      fileId = (await this.storage.claim(m, file.fileId, user.id, fileContext(file.session), null)).id;
    }
    // The replaced file stays committed: History keeps pointing at it and cleanup only removes uncommitted files.
    await m.query('UPDATE sales_contracts SET contract_file_id = $2 WHERE id = $1', [id, fileId]);
  }

  /** Staging writes outside any transaction; scope, DRAFT and H-01 are checked when the contract is saved. */
  stageFile(user: CurrentUser, session: string, file: IncomingDossierFile) {
    if (!user.permissions.includes(VIEW) || !user.permissions.includes(CREATE)) throw new ForbiddenException(`Missing permission: ${CREATE}`);
    return this.storage.stage(user.id, fileContext(session), null, file);
  }

  /**
   * Current or historical contract file under the detail's read rule (OA3: out of scope → 404, no VIEW → 403);
   * the file row is locked FOR SHARE in the same transaction, the stream is read after commit.
   */
  downloadFile(user: CurrentUser, id: number, fileId: number) {
    return this.ds.transaction('REPEATABLE READ', async (m) => {
      await assertCanRead(m, await loadDataScope(m, user.id), VIEW, SC_SOURCE, id);
      const [file]: { name: string; mediaType: string; size: number; key: string }[] = await m.query(
        `SELECT f.original_name AS name, f.media_type AS "mediaType", f.size_bytes::int AS size, f.storage_key AS key
           FROM document_dossier_files f WHERE f.id = $2 AND f.committed_at IS NOT NULL AND (
             EXISTS (SELECT 1 FROM sales_contracts s WHERE s.id = $1 AND s.contract_file_id = f.id)
             OR EXISTS (SELECT 1 FROM approval_histories h WHERE h.document_type = 'SALES_CONTRACT' AND h.document_id = $1
               AND jsonb_path_exists(h.metadata, '$.**.contractFile.id ? (@ == $f)', jsonb_build_object('f', f.id))))
           FOR SHARE OF f`, [id, fileId]);
      if (!file) throw new NotFoundException('Contract file not found');
      return { name: file.name, mediaType: file.mediaType, size: file.size, stream: await this.storage.open(file.key) };
    });
  }

  /** Business state kept in History (OA6 D05, OA6.5a): header values, PM, file and line snapshots. */
  private async state(m: EntityManager, id: number): Promise<ScState> {
    const [header] = await m.query(
      `SELECT s.status, s.name, s.external_number AS "externalNumber", s.contract_date::text AS "contractDate",
              s.expected_delivery_date::text AS "expectedDeliveryDate", s.description,
              s.customer_id AS "customerId", c.name AS "customerName",
              s.responsible_sales_user_id AS "responsibleSalesUserId", u.full_name AS "responsibleSalesName",
              s.responsible_pm_user_id AS "responsiblePmUserId", pm.full_name AS "responsiblePmName", ${fileJson} AS "contractFile"
         FROM sales_contracts s JOIN customers c ON c.id = s.customer_id LEFT JOIN users u ON u.id = s.responsible_sales_user_id
         LEFT JOIN users pm ON pm.id = s.responsible_pm_user_id LEFT JOIN document_dossier_files f ON f.id = s.contract_file_id
        WHERE s.id = $1`, [id]);
    const lines = await m.query(
      `SELECT l.id, l.item_code AS "itemCode", l.item_name AS "itemName", l.item_description AS "itemDescription", l.note,
              l.unit_of_measure_id AS "unitOfMeasureId", uom.code AS "unitOfMeasureCode",
              round(l.quantity, 2) AS quantity -- exact (CHECK ≤ 2 decimals); one text per value, so 2 and 2.00 never diff
         FROM sales_contract_lines l JOIN units_of_measure uom ON uom.id = l.unit_of_measure_id
        WHERE l.sales_contract_id = $1 ORDER BY l.id`, [id]);
    return { header, lines };
  }

  /**
   * One activity per business change since `before`, same transaction: header fields, PM (with its reason), file, then
   * deleted/added/edited lines. Nothing is recorded for a save that changed nothing.
   */
  private async recordChanges(m: EntityManager, id: number, actorId: number, before: ScState, pmReason?: string) {
    const after = await this.state(m, id);
    const record = (action: string, metadata: Record<string, unknown>, note?: string) =>
      appendActivity(m, 'SALES_CONTRACT', id, action, actorId, note, { metadata });
    const split = ({ contractFile, responsiblePmUserId, responsiblePmName, ...header }: Record<string, unknown>) =>
      ({ file: contractFile, pm: { responsiblePmUserId, responsiblePmName }, header });
    const was = split(before.header);
    const now = split(after.header);
    const header = diff(was.header, now.header);
    if (header) await record('UPDATE_HEADER', header);
    const pm = diff(was.pm, now.pm);
    if (pm) await record('ASSIGN_PM', pm, pmReason);
    if (JSON.stringify(was.file) !== JSON.stringify(now.file)) {
      let fileAction = 'REMOVE';
      if (now.file) fileAction = was.file ? 'REPLACE' : 'UPLOAD';
      await record('CONTRACT_FILE', { fileAction, before: { contractFile: was.file }, after: { contractFile: now.file } });
    }
    const current = new Map(after.lines.map((l) => [l.id, l]));
    const old = new Map(before.lines.map((l) => [l.id, l]));
    for (const l of before.lines) if (!current.has(l.id)) await record('DELETE_LINE', { lineId: l.id, before: l });
    for (const l of after.lines) {
      const o = old.get(l.id);
      if (!o) { await record('ADD_LINE', { lineId: l.id, after: l }); continue; }
      const changed = diff(o, l);
      if (changed) await record('UPDATE_LINE', { lineId: l.id, ...changed });
    }
  }

  /** Server-side search/filter/sort; with `page` it returns `{ items, total }`, otherwise the plain array. */
  list(user: CurrentUser, f: ScListQuery = {}) {
    return readSnapshot(this.ds, (m) => this.listIn(m, user, f));
  }

  /** One scope load; items and total share the same predicate and snapshot (F02). */
  private async listIn(m: EntityManager, user: CurrentUser, f: ScListQuery) {
    const where: string[] = [];
    const params: unknown[] = [];
    const access = await loadDataScope(m, user.id);
    const scope = scopeFilter(access, VIEW, SC_SOURCE.cols, 1);
    if (!scope) return f.page ? { items: [], total: 0 } : [];
    where.push(scope.sql);
    params.push(...scope.params);
    const add = (sql: (n: string) => string, v: unknown) => { params.push(v); where.push(sql(`$${params.length}`)); };
    // strpos instead of ILIKE: no wildcard escaping needed for user input.
    if (f.q?.trim()) {
      const match = (n: string) => ['s.document_number', 's.external_number', 's.name', 'c.name'].map((col) => `strpos(lower(${col}), lower(${n})) > 0`);
      add((n) => `(${match(n).join(' OR ')})`, f.q.trim());
    }
    if (f.status) add((n) => `s.status = ${n}`, f.status);
    if (f.responsibleSalesUserId) add((n) => `s.responsible_sales_user_id = ${n}`, f.responsibleSalesUserId);
    if (f.customerId) add((n) => `s.customer_id = ${n}`, f.customerId);
    if (f.contractDateFrom) add((n) => `s.contract_date >= ${n}::date`, f.contractDateFrom);
    if (f.contractDateTo) add((n) => `s.contract_date <= ${n}::date`, f.contractDateTo);
    const from = `FROM sales_contracts s JOIN customers c ON c.id = s.customer_id
         LEFT JOIN users rs ON rs.id = s.responsible_sales_user_id WHERE ${where.join(' AND ')}`;
    const sortColumn = { documentNumber: 's.document_number', contractDate: 's.contract_date', createdAt: 's.created_at' }[f.sort ?? 'createdAt'];
    const order = `${sortColumn} ${f.order === 'asc' ? 'ASC' : 'DESC'}, s.id DESC`;
    const size = f.pageSize ?? 25;
    const rows = await m.query<(ScActionScope & Record<string, unknown>)[]>(
      `SELECT s.id, s.document_number AS "documentNumber", s.external_number AS "externalNumber", s.name, s.status, s.version,
              s.customer_id AS "customerId", c.name AS "customerName", s.contract_date::text AS "contractDate",
              s.expected_delivery_date::text AS "expectedDeliveryDate", s.created_at AS "createdAt",
              s.created_by AS "createdBy", s.owner_org_unit_id AS "ownerOrgUnitId",
              s.responsible_sales_user_id AS "responsibleSalesUserId", rs.full_name AS "responsibleSalesName", s.responsible_pm_user_id AS "responsiblePmUserId",
              (SELECT COUNT(*)::int FROM sales_contract_lines l WHERE l.sales_contract_id = s.id) AS "lineCount",
              ${inUseSql('s.id')} AS "inUse"
         ${from} ORDER BY ${order} ${f.page ? `LIMIT ${size} OFFSET ${(f.page - 1) * size}` : ''}`,
      params,
    );
    // COMMON-ROW-ACTION-001: Hủy chứng từ with the detail's rule (cancelBlockReason) in the same query (no N+1).
    const items = rows.map(({ createdBy, ownerOrgUnitId, inUse, ...row }) => {
      const actionPermissions = this.actionPermissions(access, { ...row, createdBy, ownerOrgUnitId });
      return { ...row, actionPermissions, canCancel: cancelBlockReason(actionPermissions, String(row.status), Boolean(inUse)) === null };
    });
    if (!f.page) return items;
    const [{ total }] = await m.query(`SELECT COUNT(*)::int AS total ${from}`, params);
    return { items, total };
  }

  private actionPermissions(access: DataScope, sc: ScActionScope) {
    const draftOwner = sc.createdBy === access.userId || sc.responsibleSalesUserId === access.userId;
    return [CREATE, ASSIGN_PM].filter(permission =>
      (permission !== ASSIGN_PM || sc.status !== 'CANCELED') && (sc.status !== 'DRAFT' || draftOwner) && matchesDraft(access, permission, {
        creatorId: sc.createdBy, orgUnitId: sc.ownerOrgUnitId,
        responsibleIds: [sc.responsibleSalesUserId, sc.responsiblePmUserId],
      }));
  }

  /**
   * P3: whether the viewer can cancel now, and why not. Same order as `cancel` (permission/scope/H-01, status, references);
   * a reference is reported only as IN_USE, never which PR/GIR (they may be outside the viewer's scope).
   */
  private async cancelBlock(m: EntityManager, id: number, status: string, actions: string[]): Promise<string | null> {
    return cancelBlockReason(actions, status, actions.includes(CREATE) && status !== 'CANCELED' && await this.inUse(m, id));
  }

  // shortcut: reads Procurement/Outbound tables directly; both import SalesContractFacade, so a facade call back would be a
  // cycle (ARCHITECTURE §module boundaries, OA7.1). Replace with a reference mark kept by them when the HĐ schema next changes.
  private async inUse(m: EntityManager, id: number): Promise<boolean> {
    const [{ used }] = await m.query(`SELECT ${inUseSql('$1')} AS used`, [id]);
    return used;
  }

  get(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async (m) => {
      const access = await loadDataScope(m, user.id);
      await assertCanRead(m, access, VIEW, SC_SOURCE, id);
      const [sc] = await m.query(
        `SELECT s.id, s.document_number AS "documentNumber", s.name, s.external_number AS "externalNumber",
                s.contract_date::text AS "contractDate", s.expected_delivery_date::text AS "expectedDeliveryDate", s.description,
                s.status, s.version, s.customer_id AS "customerId", c.code AS "customerCode", c.name AS "customerName",
                s.created_by AS "createdBy", u.full_name AS "createdByName", s.created_at AS "createdAt",
                s.responsible_sales_user_id AS "responsibleSalesUserId", rs.full_name AS "responsibleSalesName", s.responsible_pm_user_id AS "responsiblePmUserId",
                pm.full_name AS "responsiblePmName",
                s.updated_at AS "updatedAt", (SELECT full_name FROM users WHERE id = s.updated_by) AS "updatedByName",
                s.owner_org_unit_id AS "ownerOrgUnitId", (SELECT code || ' · ' || name FROM org_units WHERE id = s.owner_org_unit_id) AS "ownerOrgUnitName",
                ${fileJson} AS "contractFile"
           FROM sales_contracts s JOIN customers c ON c.id = s.customer_id JOIN users u ON u.id = s.created_by
           LEFT JOIN users rs ON rs.id = s.responsible_sales_user_id LEFT JOIN users pm ON pm.id = s.responsible_pm_user_id
           LEFT JOIN document_dossier_files f ON f.id = s.contract_file_id WHERE s.id = $1`,
        [id],
      );
      if (!sc) throw new NotFoundException();
      const draft = { creatorId: sc.createdBy, orgUnitId: sc.ownerOrgUnitId,
        responsibleIds: [sc.responsibleSalesUserId, sc.responsiblePmUserId] };
      const eligible = async (slot: Slot, userId: number | null) => {
        if (userId === null) return null;
        const { access: candidate } = await loadCandidateAccess(m, GROUP[slot], userId);
        return Boolean(candidate && eligibleOnContract(candidate, slot, draft));
      };
      const responsibleSalesEligible = await eligible('SALES', sc.responsibleSalesUserId);
      const responsiblePmEligible = await eligible('PM', sc.responsiblePmUserId);
      const actionPermissions = this.actionPermissions(access, sc);
      const cancelBlockedReason = await this.cancelBlock(m, id, sc.status, actionPermissions);
      // Same rule as the PR source picker (prOptions): ACTIVE, the viewer is its responsible Sales/PM and may create PRs.
      const canCreatePr = sc.status === 'ACTIVE' && hasPermission(access, 'PR.CREATE') && hasPermission(access, 'PR.VIEW') && hasPermission(access, 'PR.VIEW_PRICE')
        && [sc.responsibleSalesUserId, sc.responsiblePmUserId].includes(user.id);
      return { ...sc, responsibleSalesEligible, responsiblePmEligible, actionPermissions,
        canCancel: cancelBlockedReason === null, cancelBlockedReason, canCreatePr, lines: await this.linesIn(m, id) };
    });
  }

  /** Lines of one contract (GIR and PR forms). */
  lines(user: CurrentUser, id: number) {
    return readSnapshot(this.ds, async (m) => {
      await assertCanRead(m, await loadDataScope(m, user.id), VIEW, SC_SOURCE, id);
      return this.linesIn(m, id);
    });
  }

  private linesIn(m: EntityManager, id: number) {
    return m.query(
      `SELECT l.id, l.item_code AS "itemCode", l.item_name AS "itemName", l.item_description AS "itemDescription", l.note,
              l.unit_of_measure_id AS "unitOfMeasureId", uom.name AS "uomName", uom.code AS "uomCode", l.quantity
         FROM sales_contract_lines l JOIN units_of_measure uom ON uom.id = l.unit_of_measure_id
        WHERE l.sales_contract_id = $1 ORDER BY l.id`,
      [id],
    );
  }
}

interface ScState { header: Record<string, unknown>; lines: ({ id: number } & Record<string, unknown>)[] }

/** Changed fields only, as { before, after }; undefined when nothing changed. */
function diff(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (!keys.length) return undefined;
  return { before: Object.fromEntries(keys.map((k) => [k, a[k]])), after: Object.fromEntries(keys.map((k) => [k, b[k]])) };
}
