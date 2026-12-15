import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, ParseIntPipe, Patch, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DataSource, EntityManager } from 'typeorm';
import { AuthedRequest, RequirePermissions } from '../identity/auth';
import { canViewPrice } from '../identity/authorization';
import { loadDataScope } from '../identity/data-scope';
import { InboundFacade } from '../inbound/inbound.service';
import { SalesContractFacade, readSnapshot } from '../sales-contracts/sales-contracts.service';
import { findTraceSerials, tracePrLine, traceSerial } from './inventory-trace';
import { informationHistory, informationLocations, InventoryInformationDto, readInformation, updateInformation,
  UPDATE_INVENTORY_INFO } from './inventory-information';

function informationTarget(value: string) {
  if (value === 'lots' || value === 'serials') return value;
  throw new BadRequestException('Invalid inventory information target');
}

const warehouseFilters = ['warehouseId'] as const;
const lotFilters = [...warehouseFilters, 'productId', 'lotId', 'sourceSalesContractId', 'ownerUserId', 'goodsReceiptId'] as const;
const quantities = ['onHandQuantity', 'reservedQuantity', 'availableQuantity'];
const balanceSort = ['warehouseCode', 'partNumber', 'productName', 'uom', ...quantities];
const lotSort = ['warehouseCode', 'partNumber', 'productName', 'sourceSalesContractNumber', 'ownerName',
  'goodsReceiptNumber', 'approvedAt', 'receivedQuantity', ...quantities];
const serialSort = ['serialNumber', 'serialStatus'];
const serialLotJoin = `JOIN goods_receipt_details d ON d.id = sn.goods_receipt_detail_id
  JOIN inventory_lots l ON l.goods_receipt_line_id = d.goods_receipt_line_id
    AND l.warehouse_id = sn.warehouse_id AND l.product_id = sn.product_id`;

/**
 * INV5.5 (INV-FIN-02/04, BA B): value of a movement at the lot cost of INV-FIN-01, unrounded until the column.
 * IN: the receipt line of the GR. OUT: the allocations the approved GI issued. Lot and SN views value the movement of that lot.
 */
function transactionValue(bySerial: boolean, byLot: boolean) {
  const cost = InboundFacade.inventoryLotCostSql;
  if (bySerial) return `LEFT JOIN LATERAL (SELECT c.unit_cost AS value FROM (${cost('x."lotReceiptLineId"')}) c) val ON true`;
  if (byLot) return `LEFT JOIN LATERAL (SELECT coalesce(a.quantity, x.quantity) * c.unit_cost AS value
    FROM (${cost('l.goods_receipt_line_id')}) c) val ON true`;
  return `LEFT JOIN LATERAL (SELECT CASE WHEN count(*) FILTER (WHERE c.unit_cost IS NULL) = 0 THEN sum(m.quantity * c.unit_cost) END AS value
    FROM (SELECT grl.id AS receipt_line, x.quantity WHERE grl.id IS NOT NULL
      UNION ALL SELECT vl.goods_receipt_line_id, va.quantity FROM goods_issue_line_allocations va
        JOIN inventory_lots vl ON vl.id = va.inventory_lot_id WHERE va.goods_issue_line_id = gil.id) m
    JOIN LATERAL (${cost('m.receipt_line')}) c ON true) val ON true`;
}

const financeSource = `JOIN LATERAL (${InboundFacade.inventoryLotCostSql('l.goods_receipt_line_id')}) cost ON true`;

function integer(value: unknown, max: number) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return n > 0 && n <= max ? n : undefined;
}

async function page(m: EntityManager, source: string, params: unknown[], query: Record<string, unknown>,
  filters: readonly string[], searchFields: string[], sorts: string[], projection: string,
  defaultOrder = '"warehouseId", "productId", id') {
  const conditions: string[] = [];
  const bind = (value: unknown) => '$' + params.push(value);
  for (const field of filters) {
    const id = integer(query[field], 2147483647);
    if (id !== undefined) conditions.push(`"${field}" = ${bind(id)}`);
  }
  if (typeof query.q === 'string' && query.q.trim()) {
    const keyword = bind(query.q.trim().slice(0, 200));
    conditions.push('(' + searchFields.map(field => `strpos(lower("${field}"), lower(${keyword})) > 0`).join(' OR ') + ')');
  }
  const from = `FROM (${source}) scoped ${conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''}`;
  const [{ total }] = await m.query(`SELECT count(*)::int AS total ${from}`, params);
  const order = typeof query.sort === 'string' && sorts.includes(query.sort)
    ? `"${query.sort}" ${query.dir === 'desc' ? 'DESC' : 'ASC'} NULLS LAST, ` : '';
  const size = ['25', '50', '100'].includes(String(query.size)) ? Number(query.size) : 25;
  const offset = ((integer(query.page, 1000000) ?? 1) - 1) * size;
  const limit = bind(size);
  const skip = bind(offset);
  const items = await m.query(`SELECT ${projection} ${from}
    ORDER BY ${order}${defaultOrder} LIMIT ${limit} OFFSET ${skip}`, params);
  return { items, total };
}

function transactionDay(value: unknown) {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')) {
    const date = new Date(value + 'T00:00:00Z');
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) return value;
  }
  throw new BadRequestException('Invalid transaction date');
}

function balanceSource(canViewPrice: boolean) {
  return `SELECT i.id, w.id AS "warehouseId", w.code AS "warehouseCode", w.name AS "warehouseName",
    p.id AS "productId", p.part_number AS "partNumber", p.name AS "productName", u.code AS uom,
    i.on_hand_quantity AS "onHandQuantity", i.reserved_quantity AS "reservedQuantity",
    round(i.on_hand_quantity - i.reserved_quantity, 2) AS "availableQuantity"
    ${canViewPrice ? `, v."stockValue"` : ''}
    FROM inventories i
    JOIN warehouses w ON w.id = i.warehouse_id
    JOIN products p ON p.id = i.product_id
    JOIN units_of_measure u ON u.id = p.unit_of_measure_id
    ${canViewPrice ? `LEFT JOIN LATERAL (
      SELECT CASE WHEN count(*) FILTER (WHERE cost.unit_cost IS NULL) = 0
        THEN round(coalesce(sum(l.on_hand_quantity * cost.unit_cost), 0)) END AS "stockValue"
      FROM inventory_lots l
      ${financeSource}
      WHERE l.warehouse_id = i.warehouse_id AND l.product_id = i.product_id AND l.on_hand_quantity > 0
    ) v ON true` : ''}
    WHERE i.warehouse_id = ANY($1)`;
}

const lotSource = `FROM inventory_lots l
  JOIN warehouses w ON w.id = l.warehouse_id
  JOIN products p ON p.id = l.product_id
  JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id
  JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id
  LEFT JOIN sales_contracts s ON s.id = l.source_sales_contract_id AND SCOPE_PREDICATE
  LEFT JOIN users u ON u.id = l.owner_user_id AND s.id IS NOT NULL`;

async function lotScope(m: EntityManager, req: AuthedRequest) {
  const scope = await loadDataScope(m, req.user.id);
  const filter = SalesContractFacade.readFilter(scope, 2);
  return {
    source: lotSource.replace('SCOPE_PREDICATE', filter?.sql ?? 'FALSE'),
    params: [scope.warehouseIds, ...(filter?.params ?? [])] as unknown[],
  };
}

@ApiTags('inventory')
@ApiBearerAuth()
@Controller('inventories')
@RequirePermissions('INVENTORY.VIEW')
export class InventoryController {
  constructor(private readonly ds: DataSource) {}

  @Get(':kind/:id/information')
  @Header('Cache-Control', 'private, no-store')
  information(@Req() req: AuthedRequest, @Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    return readSnapshot(this.ds, m => readInformation(m, informationTarget(kind), id, req.user.id));
  }

  @Get(':kind/:id/information/history')
  @Header('Cache-Control', 'private, no-store')
  informationHistory(@Req() req: AuthedRequest, @Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    return readSnapshot(this.ds, m => informationHistory(m, informationTarget(kind), id, req.user.id));
  }

  @Get(':kind/:id/information/locations')
  @RequirePermissions('INVENTORY.VIEW', UPDATE_INVENTORY_INFO)
  @Header('Cache-Control', 'private, no-store')
  informationLocations(@Req() req: AuthedRequest, @Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    return readSnapshot(this.ds, m => informationLocations(m, informationTarget(kind), id, req.user.id));
  }

  @Patch(':kind/:id/information')
  @RequirePermissions('INVENTORY.VIEW', UPDATE_INVENTORY_INFO)
  @HttpCode(204)
  async updateInformation(@Req() req: AuthedRequest, @Param('kind') kind: string, @Param('id', ParseIntPipe) id: number,
    @Body() dto: InventoryInformationDto) {
    await this.ds.transaction(m => updateInformation(m, informationTarget(kind), id, req.user.id, dto));
  }

  @Get('line-trace')
  @RequirePermissions()
  @Header('Cache-Control', 'private, no-store')
  traceLine(@Req() req: AuthedRequest, @Query('entry') entry: unknown, @Query('id') value: unknown) {
    const id = integer(value, 2147483647);
    if (!id || typeof entry !== 'string') throw new BadRequestException('Invalid trace entry');
    return readSnapshot(this.ds, m => tracePrLine(m, req.user.id, entry, id));
  }

  @Get('serial-lookup')
  @Header('Cache-Control', 'private, no-store')
  lookupSerial(@Req() req: AuthedRequest, @Query('q') query: unknown, @Query('serialId') value: unknown) {
    if (value !== undefined) {
      const id = integer(value, 2147483647);
      if (id === undefined) throw new BadRequestException('Invalid serial');
      return readSnapshot(this.ds, m => traceSerial(m, req.user.id, id));
    }
    const keyword = typeof query === 'string' ? query.trim().slice(0, 200) : '';
    return keyword ? readSnapshot(this.ds, m => findTraceSerials(m, req.user.id, keyword)) : [];
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() req: AuthedRequest, @Query() query: Record<string, unknown>) {
    const priced = canViewPrice(req.user, 'INVENTORY');
    return readSnapshot(this.ds, async m => ({
      canViewPrice: priced,
      ...await page(m, balanceSource(priced), [req.user.warehouseIds], query, warehouseFilters,
        ['partNumber', 'productName'], balanceSort, `id,
        json_build_object('id', "warehouseId", 'code', "warehouseCode", 'name', "warehouseName") AS warehouse,
        json_build_object('id', "productId", 'partNumber', "partNumber", 'name', "productName", 'uom', uom) AS product,
        "onHandQuantity", "reservedQuantity", "availableQuantity"${priced ? ', "stockValue"' : ''}`),
    }));
  }

  @Get('transactions')
  @Header('Cache-Control', 'private, no-store')
  transactions(@Req() req: AuthedRequest, @Query() query: Record<string, unknown>) {
    const from = transactionDay(query.from);
    const to = transactionDay(query.to);
    if (from && to && from > to) throw new BadRequestException('Invalid transaction date range');
    const lotId = integer(query.lotId, 2147483647);
    if (query.lotId !== undefined && lotId === undefined) throw new BadRequestException('Invalid lot');
    const serialId = integer(query.serialId, 2147483647);
    if (query.serialId !== undefined && serialId === undefined) throw new BadRequestException('Invalid serial');
    const bySerial = query.view === 'serials' || serialId !== undefined;
    const priced = canViewPrice(req.user, 'INVENTORY');
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, req.user.id);
      const params: unknown[] = [scope.warehouseIds];
      const bind = (value: unknown) => '$' + params.push(value);
      const conditions = ['x.warehouse_id = ANY($1)', '(gr.id IS NOT NULL OR gi.id IS NOT NULL)'];
      if (query.movementType === 'IN' || query.movementType === 'OUT') {
        conditions.push('x.movement_type = ' + bind(query.movementType));
      }
      if (from) conditions.push(`x.created_at >= (${bind(from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
      if (to) conditions.push(`x.created_at < ((${bind(to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
      let lotJoins = '';
      let quantity = bySerial ? '1::numeric' : 'x.quantity';
      if (bySerial) {
        if (lotId !== undefined) conditions.push('x."lotId" = ' + bind(lotId));
        if (serialId !== undefined) conditions.push('x."serialId" = ' + bind(serialId));
      } else if (lotId !== undefined) {
        const lot = bind(lotId);
        lotJoins = `JOIN inventory_lots l ON l.id = ${lot} AND l.warehouse_id = x.warehouse_id AND l.product_id = x.product_id
          LEFT JOIN goods_issue_line_allocations a ON a.inventory_lot_id = l.id AND a.goods_issue_line_id = gil.id`;
        conditions.push('(l.goods_receipt_line_id = grl.id OR a.inventory_lot_id IS NOT NULL)');
        quantity = 'coalesce(a.quantity, x.quantity)';
      }
      const movements = bySerial ? `(SELECT t.*, sn.warehouse_id, sn.product_id,
        sn.id AS "serialId", sn.serial_number AS "serialNumber", sn.status AS "serialStatus", l.id AS "lotId",
        l.goods_receipt_line_id AS "lotReceiptLineId"
        FROM inventory_serial_transactions t
        JOIN inventory_serials sn ON sn.id = t.inventory_serial_id
        ${serialLotJoin})` : 'inventory_transactions';
      const source = `SELECT x.id, x.created_at AS "createdAt", x.warehouse_id AS "warehouseId", w.code AS "warehouseCode",
        w.name AS "warehouseName", x.product_id AS "productId", p.part_number AS "partNumber", p.name AS "productName",
        u.code AS uom, x.movement_type AS "movementType", ${quantity} AS quantity,
        x.source_document_type AS "sourceDocumentType", coalesce(gr.document_number, gi.document_number) AS "documentNumber",
        coalesce(gr.id, gi.id) AS "documentId"
        ${priced ? ', round(val.value) AS "transactionValue"' : ''}
        ${bySerial ? ', x."serialId", x."serialNumber", x."serialStatus", x."lotId"' : ''}
        FROM ${movements} x
        JOIN warehouses w ON w.id = x.warehouse_id
        JOIN products p ON p.id = x.product_id
        JOIN units_of_measure u ON u.id = p.unit_of_measure_id
        LEFT JOIN goods_receipt_lines grl ON x.source_document_type = 'GR' AND grl.id = x.source_line_id
        LEFT JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id AND gr.approval_status = 'APPROVED'
        LEFT JOIN goods_issue_lines gil ON x.source_document_type = 'GI' AND gil.id = x.source_line_id
        LEFT JOIN goods_issues gi ON gi.id = gil.goods_issue_id AND gi.approval_status = 'APPROVED'
        ${lotJoins}
        ${priced ? transactionValue(bySerial, lotId !== undefined) : ''}
        WHERE ${conditions.join(' AND ')}`;
      return { canViewPrice: priced, ...await page(m, source, params, query, ['warehouseId', 'productId'],
        bySerial ? ['serialNumber', 'partNumber', 'productName'] : ['partNumber', 'productName'],
        ['createdAt', 'warehouseCode', 'partNumber', 'productName', 'movementType', 'quantity', 'documentNumber',
          ...(bySerial ? serialSort : [])],
        '*', '"createdAt" DESC, id DESC') };
    });
  }

  @Get('serials')
  @Header('Cache-Control', 'private, no-store')
  serials(@Req() req: AuthedRequest, @Query() query: Record<string, unknown>) {
    const lotId = integer(query.lotId, 2147483647);
    if (query.lotId !== undefined && lotId === undefined) throw new BadRequestException('Invalid lot');
    const status = query.serialStatus;
    if (status !== undefined && status !== 'IN_STOCK' && status !== 'RESERVED') {
      throw new BadRequestException('Invalid serial status');
    }
    return readSnapshot(this.ds, async m => {
      const scope = await loadDataScope(m, req.user.id);
      const source = `SELECT sn.id, sn.serial_number AS "serialNumber", sn.status AS "serialStatus",
        w.id AS "warehouseId", w.code AS "warehouseCode", w.name AS "warehouseName",
        p.id AS "productId", p.part_number AS "partNumber", p.name AS "productName",
        l.id AS "lotId", gr.id AS "goodsReceiptId", gr.document_number AS "goodsReceiptNumber"
        FROM inventory_serials sn
        ${serialLotJoin}
        JOIN warehouses w ON w.id = sn.warehouse_id
        JOIN products p ON p.id = sn.product_id
        JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id
        JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id AND gr.approval_status = 'APPROVED'
        WHERE sn.warehouse_id = ANY($1) AND sn.status IN ('IN_STOCK', 'RESERVED')
        ${status ? 'AND sn.status = $2' : ''}`;
      return page(m, source, status ? [scope.warehouseIds, status] : [scope.warehouseIds], query, ['warehouseId', 'productId', 'lotId'],
        ['serialNumber', 'partNumber', 'productName'],
        [...serialSort, 'warehouseCode', 'partNumber', 'productName', 'goodsReceiptNumber'], '*',
        '"serialNumber", "productId", id');
    });
  }

  @Get('lots/context')
  @Header('Cache-Control', 'private, no-store')
  lotContext(@Req() req: AuthedRequest, @Query('lotId') rawLotId: unknown) {
    const lotId = integer(rawLotId, 2147483647);
    if (lotId === undefined) throw new BadRequestException('Invalid lot');
    return readSnapshot(this.ds, async m => {
      const { warehouseIds } = await loadDataScope(m, req.user.id);
      const [label] = await m.query(`SELECT gr.document_number AS "goodsReceiptNumber",
        l.warehouse_id AS "warehouseId", l.product_id AS "productId"
        FROM inventory_lots l
        JOIN goods_receipt_lines grl ON grl.id = l.goods_receipt_line_id
        JOIN goods_receipts gr ON gr.id = grl.goods_receipt_id AND gr.approval_status = 'APPROVED'
        WHERE l.id = $1 AND l.warehouse_id = ANY($2)`, [lotId, warehouseIds]);
      return { label: label ?? null };
    });
  }

  @Get('lots')
  @Header('Cache-Control', 'private, no-store')
  lots(@Req() req: AuthedRequest, @Query() query: Record<string, unknown>) {
    const priced = canViewPrice(req.user, 'INVENTORY');
    return readSnapshot(this.ds, async m => {
      const scoped = await lotScope(m, req);
      const source = `SELECT l.id, l.id AS "lotId", w.id AS "warehouseId", w.code AS "warehouseCode", w.name AS "warehouseName",
        p.id AS "productId", p.part_number AS "partNumber", p.name AS "productName", p.is_serial_tracked AS "isSerialTracked",
        s.id AS "sourceSalesContractId", s.document_number AS "sourceSalesContractNumber",
        u.id AS "ownerUserId", u.full_name AS "ownerName", gr.id AS "goodsReceiptId", gr.document_number AS "goodsReceiptNumber",
        l.goods_receipt_line_id AS "goodsReceiptLineId", l.approved_at AS "approvedAt", l.received_quantity AS "receivedQuantity",
        l.on_hand_quantity AS "onHandQuantity", l.reserved_quantity AS "reservedQuantity",
        l.on_hand_quantity - l.reserved_quantity AS "availableQuantity",
        CASE WHEN p.is_serial_tracked THEN serials.in_stock END AS "serialsInStock",
        CASE WHEN p.is_serial_tracked THEN serials.reserved END AS "serialsReserved",
        CASE WHEN p.is_serial_tracked THEN serials.issued END AS "serialsIssued"
        ${priced ? `, cost.currency_code AS "currencyCode", cost.unit_price AS "unitPrice",
          cost.exchange_rate AS "exchangeRate", round(cost.unit_cost) AS "receiptUnitPriceVnd",
          CASE WHEN l.on_hand_quantity = 0 THEN 0 ELSE round(l.on_hand_quantity * cost.unit_cost) END AS "stockValue"` : ''}
        ${scoped.source}
        ${priced ? financeSource : ''}
        LEFT JOIN LATERAL (
          SELECT count(*) FILTER (WHERE x.status = 'IN_STOCK')::int AS in_stock,
            count(*) FILTER (WHERE x.status = 'RESERVED')::int AS reserved,
            count(*) FILTER (WHERE x.status = 'ISSUED')::int AS issued
          FROM inventory_serials x JOIN goods_receipt_details d ON d.id = x.goods_receipt_detail_id
          WHERE d.goods_receipt_line_id = l.goods_receipt_line_id AND p.is_serial_tracked
        ) serials ON true
        WHERE l.warehouse_id = ANY($1)`;
      return {
        canViewPrice: priced,
        ...await page(m, source, scoped.params, query, lotFilters,
          ['partNumber', 'productName', 'goodsReceiptNumber'], lotSort, '*'),
      };
    });
  }

  @Get('filter-options')
  @Header('Cache-Control', 'private, no-store')
  async balanceOptions(@Req() req: AuthedRequest) {
    return { warehouseId: await this.ds.query(`SELECT id, code || ' · ' || name AS label FROM warehouses
      WHERE id = ANY($1) ORDER BY code, id`, [req.user.warehouseIds]) };
  }

  @Get('lots/filter-options')
  @Header('Cache-Control', 'private, no-store')
  lotOptions(@Req() req: AuthedRequest, @Query() query: Record<string, unknown>) {
    const fields: Record<string, [string, string]> = {
      sourceSalesContractId: ['s.id', 's.document_number'],
      ownerUserId: ['u.id', 'u.full_name'],
      goodsReceiptId: ['gr.id', 'gr.document_number'],
    };
    const field = typeof query.field === 'string' && Object.hasOwn(fields, query.field) ? fields[query.field] : undefined;
    if (!field) return { items: [], total: 0 };
    return readSnapshot(this.ds, async m => {
      const { source, params } = await lotScope(m, req);
      const [id, name] = field;
      const conditions = ['l.warehouse_id = ANY($1)', id + ' IS NOT NULL'];
      for (const [key, column] of [['warehouseId', 'l.warehouse_id'], ['productId', 'l.product_id'], ['candidateId', id]]) {
        const value = integer(query[key], 2147483647);
        if (value !== undefined) conditions.push(column + ' = $' + params.push(value));
      }
      if (typeof query.q === 'string' && query.q.trim()) {
        conditions.push('strpos(lower(' + name + '), lower($' + params.push(query.q.trim().slice(0, 200)) + ')) > 0');
      }
      // Fetch one extra row for the picker's "type to narrow" hint, without counting the full catalog.
      const rows = await m.query(`SELECT DISTINCT ${id} AS id, ${name} AS name, '' AS code ${source}
        WHERE ${conditions.join(' AND ')} ORDER BY name, id LIMIT 26`, params);
      return { items: rows.slice(0, 25), total: rows.length };
    });
  }
}
