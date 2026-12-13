import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { DataScope, hasPermission, inScope, loadDataScope } from '../identity/data-scope';
import { GRR_SOURCE, grSource } from '../inbound/grr.service';
import { PO_SOURCE, PR_SOURCE } from '../procurement/procurement.service';
import { SalesContractFacade } from '../sales-contracts/sales-contracts.service';
import { DocumentTarget, legacyActivityList } from '../document-records/document-records';
import { canReadIssue, canReadIssueRequest } from '../outbound/outbound-read';
import { effectiveInformation } from './inventory-information';

type TraceDocument = {
  id: number;
  kind: DocumentTarget;
  documentNumber: string;
  status: string;
  quantity: string | null;
  warehouseId: number | null;
  createdBy: number;
  createdAt: Date;
  assignedTo: number | null;
  round: number | null;
  parentId?: number | null;
  contractItemName?: string | null;
};
type Activity = { action: string; round: number | null; actorName: string; createdAt: Date; previousStatus: string | null };
type StockLot = {
  id: number;
  productId: number;
  partNumber: string;
  warehouseId: number;
  warehouseCode: string;
  receiptId: number;
  receiptNumber: string;
  serials: { id: number; serialNumber: string }[];
};
type IssueAllocation = { issueId: number; lotId: number; quantity: string };

const traceActions = new Set(['CREATE', 'ACTIVATE', 'APPROVE', 'REVIEW', 'RECEIVE', 'CONFIRM_ORDER', 'REJECT']);

const scopedSources = {
  PR: PR_SOURCE,
  PO: PO_SOURCE,
  GRR: GRR_SOURCE,
  GR: grSource(),
};

async function canRead(m: EntityManager, scope: DataScope, userId: number, row: TraceDocument) {
  const { kind, id, warehouseId, createdBy, assignedTo } = row;
  if (kind === 'SALES_CONTRACT') return SalesContractFacade.canRead(m, scope, id);
  if (kind === 'GI') return hasPermission(scope, 'GI.VIEW') && canReadIssue(userId, scope.warehouseIds, row);
  if (kind === 'GIR') return hasPermission(scope, 'GIR.VIEW') &&
    canReadIssueRequest(userId, scope.warehouseIds, { warehouseId, createdBy, assignedApproverId: assignedTo });
  return inScope(m, scope, kind + '.VIEW', scopedSources[kind], id);
}

export function effectiveActivity(history: Activity[], round: number | null, status: string) {
  if (status === 'DRAFT') return [];
  const entries = round === null ? history : history.filter(entry => entry.round === round);
  let start = entries.length - 1;
  while (start >= 0 && !['SUBMIT', 'RECALL'].includes(entries[start].action)) start--;
  return entries.slice(Math.max(0, start));
}

const projection = (kind: DocumentTarget, alias: string, quantity: string, warehouse = false, round = false,
  parent = 'NULL', itemName = 'NULL') =>
  `SELECT '${kind}' AS kind, ${alias}.id, ${alias}.document_number AS "documentNumber",
    ${alias}.${kind === 'SALES_CONTRACT' ? 'status' : 'approval_status'} AS status, ${quantity}::text AS quantity,
    ${warehouse ? alias + '.warehouse_id' : 'NULL'}::int AS "warehouseId",
    ${alias}.created_by AS "createdBy", ${alias}.created_at AS "createdAt", ${kind === 'GIR' ? alias + '.assigned_approver_id' : 'NULL'}::int AS "assignedTo",
    ${round ? alias + '.approval_round' : 'NULL'}::int AS round, ${parent}::int AS "parentId",
    ${itemName}::text AS "contractItemName"`;

const inbound = `FROM goods_receipt_lines grl
  JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
  LEFT JOIN goods_receipt_request_lines rl ON rl.id = grl.goods_receipt_request_line_id
  LEFT JOIN goods_receipt_requests grr ON grr.id = rl.goods_receipt_request_id
  LEFT JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
  LEFT JOIN purchase_orders po ON po.id = pol.purchase_order_id
  LEFT JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
  LEFT JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id`;

export async function findTraceSerials(m: EntityManager, userId: number, query: string) {
  const scope = await loadDataScope(m, userId);
  if (!hasPermission(scope, 'INVENTORY.VIEW')) throw new ForbiddenException();
  return m.query(`SELECT sn.id, sn.serial_number AS "serialNumber", p.part_number AS "partNumber"
    FROM inventory_serials sn JOIN products p ON p.id = sn.product_id
    WHERE sn.warehouse_id = ANY($1) AND strpos(lower(sn.serial_number), lower($2)) > 0
    ORDER BY (lower(sn.serial_number) = lower($2)) DESC, sn.serial_number, p.part_number, sn.id LIMIT 25`,
  [scope.warehouseIds, query]);
}

export async function traceSerial(m: EntityManager, userId: number, serialId: number) {
  const scope = await loadDataScope(m, userId);
  if (!hasPermission(scope, 'INVENTORY.VIEW')) throw new ForbiddenException();
  const [serial] = await m.query(`SELECT sn.serial_number AS "serialNumber", sn.status AS "serialStatus",
    p.part_number AS "partNumber", p.name AS "productName", w.name AS "warehouseName",
    CASE WHEN sn.status <> 'ISSUED' THEN sl.name END AS "storageLocation",
    to_char(${effectiveInformation('warranty_start_date')}, 'YYYY-MM-DD') AS "warrantyStartDate",
    to_char(${effectiveInformation('warranty_end_date')}, 'YYYY-MM-DD') AS "warrantyEndDate",
    d.goods_receipt_line_id AS "receiptLineId", d.id AS "receiptDetailId", sn.warehouse_id AS "warehouseId",
    lot.source_sales_contract_id AS "sourceContractId",
    gr.id AS "receiptId", gr.document_number AS "receiptNumber"
    FROM inventory_serials sn JOIN products p ON p.id = sn.product_id JOIN warehouses w ON w.id = sn.warehouse_id
    LEFT JOIN goods_receipt_details d ON d.id = sn.goods_receipt_detail_id
    LEFT JOIN goods_receipt_lines grl ON grl.id = d.goods_receipt_line_id
    LEFT JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
    LEFT JOIN inventory_current_information info ON info.serial_id = sn.id
    LEFT JOIN storage_locations sl ON sl.id = ${effectiveInformation('storage_location_id')}
    LEFT JOIN inventory_lots lot ON lot.goods_receipt_line_id = d.goods_receipt_line_id
      AND lot.warehouse_id = sn.warehouse_id AND lot.product_id = sn.product_id
    WHERE sn.id = $1 AND sn.warehouse_id = ANY($2)`, [serialId, scope.warehouseIds]);
  if (!serial) throw new NotFoundException();

  const [outbound] = await m.query(`SELECT gl.id AS "issueLineId", gir.sales_contract_id AS "targetContractId"
    FROM goods_issue_serials gs JOIN goods_issue_lines gl ON gl.id = gs.goods_issue_line_id
    JOIN goods_issues gi ON gi.id = gl.goods_issue_id
    LEFT JOIN goods_issue_request_lines glr ON glr.id = gl.goods_issue_request_line_id
    LEFT JOIN goods_issue_requests gir ON gir.id = glr.goods_issue_request_id
    WHERE gs.goods_receipt_detail_id = $1 AND gi.warehouse_id = $2 AND (
      ($3 = 'RESERVED' AND gi.approval_status = 'WAITING_FOR_APPROVE') OR
      ($3 = 'ISSUED' AND gi.approval_status = 'APPROVED' AND EXISTS (
        SELECT 1 FROM inventory_serial_transactions t WHERE t.inventory_serial_id = $4
          AND t.source_document_type = 'GI' AND t.source_line_id = gl.id AND t.movement_type = 'OUT'
      ))
    )`, [serial.receiptDetailId, serial.warehouseId, serial.serialStatus, serialId]);

  const src = `${inbound} WHERE grl.id = $1 AND gr.approval_status = 'APPROVED'`;
  const dest = `FROM goods_issue_lines gl JOIN goods_issues gi ON gi.id = gl.goods_issue_id
    LEFT JOIN goods_issue_request_lines glr ON glr.id = gl.goods_issue_request_line_id
    LEFT JOIN goods_issue_requests gir ON gir.id = glr.goods_issue_request_id WHERE gl.id = $2`;
  const rows: TraceDocument[] = await m.query(`
    SELECT * FROM (
      ${projection('GI', 'gi', '1', true)} ${dest}
      UNION ALL ${projection('GIR', 'gir', '1', true)} ${dest}
      UNION ALL ${projection('GR', 'gr', '1', true, true)} ${src}
      UNION ALL ${projection('GRR', 'grr', '1', true, true)} ${src}
      UNION ALL ${projection('PO', 'po', '1', false, true)} ${src}
      UNION ALL ${projection('PR', 'pr', '1', false, true)} ${src}
    ) trace WHERE id IS NOT NULL
    ORDER BY array_position(ARRAY['GI','GIR','GR','GRR','PO','PR'], kind)`, [serial.receiptLineId, outbound?.issueLineId ?? null]);
  const contractIds = [...new Set([serial.sourceContractId, outbound?.targetContractId].filter(id => id != null))];
  const contracts: TraceDocument[] = await m.query(`${projection('SALES_CONTRACT', 's', 'NULL')}
    FROM sales_contracts s WHERE s.id = ANY($1) ORDER BY s.id`, [contractIds]);
  const nodes = await redactTrace(m, scope, userId, [...rows, ...contracts]);
  function visibleContract(id: number | null) {
    const node = nodes.find(node => node.kind === 'SALES_CONTRACT' && node.readable && node.id === id);
    return node ? { id, documentNumber: node.documentNumber } : null;
  }
  return {
    serialNumber: serial.serialNumber,
    serialStatus: serial.serialStatus,
    partNumber: serial.partNumber,
    productName: serial.productName,
    warehouseName: serial.warehouseName,
    storageLocation: serial.storageLocation,
    warrantyStartDate: serial.warrantyStartDate,
    warrantyEndDate: serial.warrantyEndDate,
    goodsReceipt: serial.receiptId ? { id: serial.receiptId, documentNumber: serial.receiptNumber } : null,
    sourceContract: visibleContract(serial.sourceContractId),
    targetContract: visibleContract(outbound?.targetContractId),
    hasPrTrace: rows.some(row => row.kind === 'PR'),
    nodes,
  };
}

async function redactTrace(m: EntityManager, scope: DataScope, userId: number, rows: TraceDocument[]) {
  const nodes = [];
  for (const row of rows) {
    const { kind, documentNumber, status } = row;
    const readable = await canRead(m, scope, userId, row);
    if (!readable) {
      nodes.push({ kind, documentNumber, status, readable: false as const });
      continue;
    }
    const history: Activity[] = await legacyActivityList(m, kind, row.id);
    const [creator] = await m.query('SELECT full_name AS "actorName" FROM users WHERE id = $1', [row.createdBy]);
    const actions = effectiveActivity(history, row.round, status)
      .filter(entry => traceActions.has(entry.action))
      .map(({ action, actorName, createdAt, previousStatus }) => ({
        action, actorName, createdAt, previousStatus: action === 'REJECT' ? previousStatus : null,
      }));
    if (creator && !actions.some(action => action.action === 'CREATE')) {
      actions.unshift({ action: 'CREATE', actorName: creator.actorName, createdAt: row.createdAt, previousStatus: null });
    }
    nodes.push({
      kind, documentNumber, status, readable: true as const, id: row.id, quantity: row.quantity, actions,
      ...(row.contractItemName && { contractItemName: row.contractItemName }),
    });
  }
  return nodes;
}

export async function tracePrLine(m: EntityManager, userId: number, entry: string, id: number) {
  const scope = await loadDataScope(m, userId);
  const entryQueries = {
    PR: `SELECT purchase_requisition_id AS "documentId", id AS "prLineId" FROM purchase_requisition_lines WHERE id = $1`,
    PO: `SELECT purchase_order_id AS "documentId", purchase_requisition_line_id AS "prLineId" FROM purchase_order_lines WHERE id = $1`,
    GR: `SELECT gr.id AS "documentId", prl.id AS "prLineId" ${inbound} WHERE grl.id = $1`,
    LOT: `SELECT purchase_requisition_line_id AS "prLineId" FROM inventory_lots WHERE id = $1 AND warehouse_id = ANY($2)`,
    SN: `SELECT prl.id AS "prLineId" FROM inventory_serials sn
      JOIN goods_receipt_details d ON d.id = sn.goods_receipt_detail_id
      JOIN goods_receipt_lines grl ON grl.id = d.goods_receipt_line_id
      JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id AND gr.approval_status = 'APPROVED'
      JOIN goods_receipt_request_lines rl ON rl.id = grl.goods_receipt_request_line_id
      JOIN purchase_order_lines pol ON pol.id = rl.purchase_order_line_id
      JOIN purchase_requisition_lines prl ON prl.id = pol.purchase_requisition_line_id
      WHERE sn.id = $1 AND sn.warehouse_id = ANY($2)`,
  };
  const isStock = entry === 'LOT' || entry === 'SN';
  if (entry !== 'PR' && entry !== 'PO' && entry !== 'GR' && !isStock) throw new NotFoundException();
  if (isStock && !hasPermission(scope, 'INVENTORY.VIEW')) throw new NotFoundException();
  const [root] = await m.query(entryQueries[entry], isStock ? [id, scope.warehouseIds] : [id]);
  if (!root?.prLineId) throw new NotFoundException();
  if (!isStock && !await inScope(m, scope, entry + '.VIEW', scopedSources[entry], root.documentId)) {
    throw new NotFoundException();
  }

  const rows: TraceDocument[] = await m.query(`
    WITH origin AS (
      SELECT prl.*, pr.sales_contract_id AS contract_id FROM purchase_requisition_lines prl
      JOIN purchase_requisitions pr ON pr.id = prl.purchase_requisition_id WHERE prl.id = $1
    ), ordered AS (
      SELECT pol.* FROM purchase_order_lines pol JOIN origin o ON o.id = pol.purchase_requisition_line_id
    ), requested AS (
      SELECT rl.* FROM goods_receipt_request_lines rl JOIN ordered pol ON pol.id = rl.purchase_order_line_id
    ), received AS (
      SELECT grl.* FROM goods_receipt_lines grl JOIN requested rl ON rl.id = grl.goods_receipt_request_line_id
    ), requested_out AS (
      SELECT glr.* FROM goods_issue_request_lines glr JOIN origin o ON o.id = glr.purchase_requisition_line_id
    ), issued AS (
      SELECT gl.* FROM goods_issue_lines gl JOIN requested_out glr ON glr.id = gl.goods_issue_request_line_id
    )
    ${projection('SALES_CONTRACT', 's', 'scl.quantity', false, false, 'NULL', 'scl.item_name')}
      FROM origin o JOIN sales_contracts s ON s.id = o.contract_id
      LEFT JOIN sales_contract_lines scl ON scl.id = o.sales_contract_line_id AND scl.sales_contract_id = s.id
    UNION ALL ${projection('PR', 'pr', 'o.quantity', false, true, 'o.contract_id')} FROM origin o
      JOIN purchase_requisitions pr ON pr.id = o.purchase_requisition_id
    UNION ALL ${projection('PO', 'po', 'sum(pol.quantity)', false, true, 'o.purchase_requisition_id')} FROM ordered pol
      JOIN origin o ON o.id = pol.purchase_requisition_line_id
      JOIN purchase_orders po ON po.id = pol.purchase_order_id GROUP BY po.id, o.purchase_requisition_id
    UNION ALL ${projection('GRR', 'grr', 'sum(rl.quantity)', true, true, 'pol.purchase_order_id')} FROM requested rl
      JOIN ordered pol ON pol.id = rl.purchase_order_line_id
      JOIN goods_receipt_requests grr ON grr.id = rl.goods_receipt_request_id GROUP BY grr.id, pol.purchase_order_id
    UNION ALL ${projection('GR', 'gr', 'sum(grl.quantity)', true, true, 'rl.goods_receipt_request_id')} FROM received grl
      JOIN requested rl ON rl.id = grl.goods_receipt_request_line_id
      JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id GROUP BY gr.id, rl.goods_receipt_request_id
    UNION ALL ${projection('GIR', 'gir', 'sum(glr.quantity)', true, false, 'o.purchase_requisition_id')} FROM requested_out glr
      JOIN origin o ON o.id = glr.purchase_requisition_line_id
      JOIN goods_issue_requests gir ON gir.id = glr.goods_issue_request_id GROUP BY gir.id, o.purchase_requisition_id
    UNION ALL ${projection('GI', 'gi', 'sum(gl.quantity)', true, false, 'glr.goods_issue_request_id')} FROM issued gl
      JOIN requested_out glr ON glr.id = gl.goods_issue_request_line_id
      JOIN goods_issues gi ON gi.id = gl.goods_issue_id GROUP BY gi.id, glr.goods_issue_request_id`, [root.prLineId]);
  const nodes = await redactTrace(m, scope, userId, rows);
  const parents: Partial<Record<DocumentTarget, DocumentTarget>> = { PR: 'SALES_CONTRACT', PO: 'PR', GRR: 'PO', GR: 'GRR', GIR: 'PR', GI: 'GIR' };
  const stock: StockLot[] = hasPermission(scope, 'INVENTORY.VIEW') ? await m.query(`
    SELECT l.id, l.product_id AS "productId", p.part_number AS "partNumber", l.warehouse_id AS "warehouseId",
      w.code AS "warehouseCode", gr.id AS "receiptId", gr.document_number AS "receiptNumber",
      coalesce(jsonb_agg(jsonb_build_object('id', sn.id, 'serialNumber', sn.serial_number)
        ORDER BY sn.serial_number) FILTER (WHERE sn.id IS NOT NULL), '[]') AS serials
    FROM inventory_lots l
    JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id
    JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id AND gr.approval_status = 'APPROVED'
    JOIN products p ON p.id = l.product_id
    JOIN warehouses w ON w.id = l.warehouse_id
    LEFT JOIN goods_receipt_details d ON d.goods_receipt_line_id = grl.id
    LEFT JOIN inventory_serials sn ON sn.goods_receipt_detail_id = d.id
      AND sn.product_id = l.product_id AND sn.warehouse_id = l.warehouse_id
    WHERE l.purchase_requisition_line_id = $1 AND l.warehouse_id = ANY($2)
    GROUP BY l.id, p.part_number, w.code, gr.id ORDER BY l.id`, [root.prLineId, scope.warehouseIds]) : [];
  const readableIssues = nodes.flatMap(node => node.readable && node.kind === 'GI' ? [node.id] : []);
  const allocations: IssueAllocation[] = stock.length && readableIssues.length ? await m.query(`
    SELECT gl.goods_issue_id AS "issueId", a.inventory_lot_id AS "lotId", sum(a.quantity)::text AS quantity
    FROM goods_issue_line_allocations a JOIN goods_issue_lines gl ON gl.id = a.goods_issue_line_id
    JOIN goods_issue_request_lines rl ON rl.id = gl.goods_issue_request_line_id
    WHERE gl.goods_issue_id = ANY($1) AND a.inventory_lot_id = ANY($2) AND rl.purchase_requisition_line_id = $3
    GROUP BY gl.goods_issue_id, a.inventory_lot_id ORDER BY a.inventory_lot_id`, [
    readableIssues, stock.map(lot => lot.id), root.prLineId,
  ]) : [];
  const publicLot = ({ id, productId, partNumber, warehouseId, warehouseCode, receiptNumber }: StockLot) => ({
    id, productId, partNumber, warehouseId, warehouseCode, receiptNumber,
  });
  const stockById = new Map(stock.map(lot => [lot.id, publicLot(lot)]));

  return nodes.map((node, index) => ({
    node,
    parent: rows.findIndex(row => row.kind === parents[node.kind] && row.id === rows[index].parentId),
    ...node.readable && node.kind === 'GR' && {
      stock: stock.filter(lot => lot.receiptId === rows[index].id).map(lot => ({ ...publicLot(lot), serials: lot.serials })),
    },
    ...node.readable && node.kind === 'GI' && {
      allocations: allocations.filter(link => link.issueId === node.id).map(link => ({
        ...stockById.get(link.lotId), quantity: link.quantity,
      })),
    },
  }));
}
