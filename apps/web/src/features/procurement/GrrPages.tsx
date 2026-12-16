import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, UNSAFE_DataRouterContext, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, Button, Checkbox, Link as MuiLink, FormControlLabel, IconButton, MenuItem, Stack, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import Add from '@mui/icons-material/Add';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import type { GridColDef } from '@mui/x-data-grid';
import { ApiError, api, catalogSelectionPath } from '../../services/api-client';
import { ApprovalStatusChip, DataTable, FilterToolbar, FilterToolbarItem, GridText, StatusFilterSelect, ListPageLayout, PageBreadcrumbs, rowActionColumn, ScrollTable, type RowAction } from '../../shared/components';
import { useListParams } from '../../shared/utils/list-params';
import { useListLeaveAction } from './ListLeaveAction';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentNumericInput, displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { ValidationMessage, ValidationTooltip } from '../../shared/components/DocumentValidation';
import { DiscardDialog, FormDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { SearchInput } from '../../shared/components/SearchInput';
import { fmtDate, fmtDay, trimDecimal } from '../../shared/utils/format';
import { QUANTITY_PRECISION, quantityIssue } from '../../shared/utils/quantity';
import { useServerList } from '../../shared/utils/server-list';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { useMe } from '../identity';
import { ChangeProduct, productChangeInput, type PendingProductChange } from './ChangeProduct';
import type { PrEditorModel } from './PrPageEditor';
import type { DocDetail, DocRow } from './types';
import { Alert } from '@mui/material';
import { DocumentFinanceLayout } from '../../shared/components/DocumentFinanceLayout';
import { FinanceStatus, GrrDocInfoSection, GrrFinancePanel, docInfoBody, docInfoFrom, missingDocInfo, previewGrrFinance, useMoney,
  type GrrDocInfo, type GrrHeaderFinance, type GrrLineFinance, type PurchaseType } from './GrrFinance';

const statuses = ['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'];
type Option = { id: number; code: string; name: string };

/** One warehouse label on list, filter, form, view and the PO tab (R03): "code · name". */
const warehouseLabel = (w: Record<string, unknown>) => [w.warehouseCode, w.warehouseName].filter(Boolean).join(' · ');

/** B03: one breadcrumb for GRR list, PO source list and the document page. */
export function GrrBreadcrumbs({ current, onList }: { current?: string; onList?: () => void }) {
  const { t } = useTranslation();
  return <PageBreadcrumbs items={[{ label: t('nav.warehouseOps') }, { label: t('nav.goodsReceiptRequests'), onClick: current ? onList : undefined },
    ...(current ? [{ label: current }] : [])]} />;
}

const text = (field: string, headerName: string, width: number): GridColDef<DocRow> => ({
  field, headerName, width, valueFormatter: value => value || '—',
  renderCell: p => <GridText value={String(p.formattedValue)} tabIndex={p.tabIndex} />,
});

/**
 * ĐNNK list (ListPageLayout fill + FilterToolbar + server paging, state on the URL). COMMON-LIST-SOURCE-001: the PNK list's
 * "Tạo PNK" opens it with `eligibleFor=GR`, a visible filter the user can clear; "Tạo PNK" in the row menu follows the row
 * flag whatever the filters. COMMON-ROW-ACTION-001: Xem chi tiết · Tạo PNK · Thu hồi, Hủy chứng từ.
 */
export function GrrList() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const { params, get, page, pageSize, paginationModel, filter, onPage, refresh, search, setSearch, applied, searching, filtered } = useListParams();
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  // URL filters (COMMON-LIST-003) and their valid values; anything else reads as no filter.
  const filters = { status: get('status', statuses), warehouseId: get('warehouseId', /^\d+$/), purchaseType: get('purchaseType', ['DOMESTIC', 'IMPORT']),
    eligibleFor: get('eligibleFor', ['GR']), assignedToMe: get('assignedToMe', ['true']) };
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (applied) query.set('q', applied);
  const list = useServerList<DocRow>('/goods-receipt-requests', query, Boolean(me.data));
  const warehouses = (list.data as { warehouses?: Option[] } | undefined)?.warehouses ?? [];
  const detailPath = (id: number) => `/goods-receipt-requests/${id}${params.size ? '?' + params : ''}`;
  const leave = useListLeaveAction({ kind: 'grr', path: 'goods-receipt-requests', listKey: '/goods-receipt-requests' });
  // BA (INV2.7): Tạo PNK writes the PNK at once, no confirmation; the pending mutation locks every Tạo PNK of the list.
  const actions = (row: DocRow): RowAction[] => [
    { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(detailPath(row.id)) },
    ...(row.canCreateGr ? [{ key: 'createGr', label: t('gr.createShort'), icon: Add, group: 'create' as const,
      // GR-CREATE-01: opens the Create form; the PNK is written by Lưu / Gửi xem xét there.
      onClick: () => navigate(`/goods-receipts/new?grrId=${row.id}`) }] : []),
    ...leave.actions(row as Parameters<typeof leave.actions>[0]),
  ];
  const columns: GridColDef<DocRow>[] = [
    { ...text('documentNumber', t('grr.number'), 168), renderCell: p =>
      <GridText value={p.value} to={detailPath(p.row.id)} tabIndex={p.tabIndex} /> },
    { ...text('approvalStatus', t('common.status'), 120), renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { ...text('poNumber', t('grr.po'), 168), renderCell: p => <GridText value={p.value} to={`/purchase-orders/${p.row.purchaseOrderId ?? ''}`} tabIndex={p.tabIndex} /> },
    { ...text('supplierName', t('po.supplier'), 220), flex: 1, minWidth: 220, maxWidth: 420 },
    { ...text('warehouseName', t('grr.warehouse'), 150), flex: 0.5, minWidth: 150, valueGetter: (_v, row) => warehouseLabel(row) },
    { ...text('purchaseType', t('po.purchaseType'), 136), valueFormatter: (value: string) => value ? t(`purchaseType.${value}`) : '—' },
    { ...text('createdByName', t('gr.createdBy'), 160), flex: 0.5, minWidth: 160 },
    { ...text('createdAt', t('pr.createdAt'), 100), valueFormatter: value => value ? fmtDay(String(value)) : '—' },
    { ...text('assignedApproverName', t('gr.approver'), 160), flex: 0.5, minWidth: 160 },
    rowActionColumn(t('common.actions'), actions, row => row.documentNumber),
  ];
  const can = (permission: string) => Boolean(me.data?.permissions.includes(permission));
  return <ListPageLayout fill title={t('grr.title')} error={list.error}
    // COMMON-LIST-SOURCE-001: Tạo ĐNNK needs GRR.CREATE and the right to read the source PO.
    actions={can('GRR.CREATE') && can('PO.VIEW') && <Button component={Link} to="/purchase-orders?eligibleFor=GRR"
      variant="contained" startIcon={<Add />}>{t('grr.create')}</Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching} onRefresh={() => refresh(list.refetch)}>
      <SearchInput label={t('common.search')} placeholder={t('grr.search')} maxLength={200} value={search} onChange={setSearch} sx={{ flex: '1 1 240px', maxWidth: 360 }} />
      <StatusFilterSelect label={t('common.status')} value={filters.status} values={statuses} width={170}
        renderStatus={status => <ApprovalStatusChip status={status} />} onChange={value => filter('status', value)} />
      <TextField select size="small" label={t('grr.warehouse')} value={filters.warehouseId || 'all'} sx={{ width: 200 }}
        onChange={e => filter('warehouseId', e.target.value === 'all' ? '' : e.target.value)}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {filters.warehouseId && !warehouses.some(w => String(w.id) === filters.warehouseId) && <MenuItem value={filters.warehouseId} disabled>—</MenuItem>}
        {warehouses.map(w => <MenuItem key={w.id} value={String(w.id)}>{warehouseLabel({ warehouseCode: w.code, warehouseName: w.name })}</MenuItem>)}
      </TextField>
      <TextField select size="small" label={t('po.purchaseType')} value={filters.purchaseType || 'all'} sx={{ width: 150 }}
        onChange={e => filter('purchaseType', e.target.value === 'all' ? '' : e.target.value)}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {['DOMESTIC', 'IMPORT'].map(type => <MenuItem key={type} value={type}>{t(`purchaseType.${type}`)}</MenuItem>)}
      </TextField>
      {/* Both list toggles stay together when the toolbar wraps. */}
      <FilterToolbarItem><FormControlLabel label={t('grr.eligibleForGr')} control={<Checkbox size="small" checked={filters.eligibleFor === 'GR'}
        onChange={e => filter('eligibleFor', e.target.checked ? 'GR' : '')} />} />
      <FormControlLabel label={t('doc.waitingForMe')} control={<Checkbox size="small" checked={filters.assignedToMe === 'true'}
        onChange={e => filter('assignedToMe', e.target.checked ? 'true' : '')} />} /></FilterToolbarItem>
    </FilterToolbar>}>
    <DataTable fill tableId="goodsReceiptRequests" rows={list.error ? [] : list.data?.items ?? []} columns={columns}
      loading={list.isFetching || searching} error={list.error}
      emptyHint={t(filters.eligibleFor ? 'grr.emptyEligible' : filtered ? 'common.emptyFiltered' : 'grr.empty')} disableColumnSorting
      paginationMode="server" paginationModel={paginationModel} rowCount={list.error ? 0 : list.data?.total ?? 0} onPaginationModelChange={onPage} />
    {leave.dialogs}
  </ListPageLayout>;
}

/** One GRR line in the editor/view grid. `max` = Còn được lập ĐNNK (+ what this GRR already holds, 03 §2c). */
export interface GrrLine {
  sourceLineId: number; savedId?: number; ref: string | null; prId?: number | null; partNumber: string; productName: string; uom: string;
  productId?: number | null; uomId?: number; productChangeReason?: string | null;
  ordered?: string; max?: string; quantity: string; pendingProduct?: PendingProductChange;
  /** GRR.VIEW_PRICE only (from the API); `taxRate`/`importDuty` are the editable values, '' = chưa khai báo. */
  finance?: GrrLineFinance; taxRate?: string; importDuty?: string; savedQuantity?: string;
}
type SourceRow = { id: number; prNumber?: string | null; prId?: number | null; partNumber: string; productName: string; uom: string;
  productId?: number | null; uomId?: number; productChangeReason?: string | null; remaining: string; ordered?: string; finance?: GrrLineFinance };
type Source = { purchaseOrder: { id: number; documentNumber: string; supplierName: string; supplierContractNumber?: string | null; purchaseType: PurchaseType;
  finance: { currencyCode: string; currencyDecimalPlaces: number; exchangeRate: string } | null }; lines: SourceRow[]; creatorRole?: string | null;
  canViewPrice: boolean; canEditFinance: boolean };

const fromSource = (row: SourceRow): GrrLine => ({ sourceLineId: row.id, ref: row.prNumber ?? null, prId: row.prId, partNumber: row.partNumber,
  productName: row.productName, uom: row.uom, productId: row.productId, uomId: row.uomId, productChangeReason: row.productChangeReason,
  ordered: row.ordered, max: row.remaining, quantity: trimDecimal(row.remaining),
  // GRR-FIN-03/04: a new DOMESTIC line starts with the PO VAT rate; IMPORT duty starts undeclared.
  finance: row.finance, taxRate: row.finance?.taxRate ?? '', importDuty: '' });
export const grrLineFromSaved = (line: DocDetail['lines'][number]): GrrLine => ({ sourceLineId: line.sourceLineId!, savedId: line.id, ref: line.ref, prId: line.prId,
  partNumber: line.partNumber, productName: line.productName, uom: line.uom, productId: line.productId, uomId: line.uomId,
  productChangeReason: line.productChangeReason, ordered: line.orderedQuantity, max: line.availableQuantity, quantity: trimDecimal(line.quantity),
  savedQuantity: trimDecimal(line.quantity), finance: (line as { finance?: GrrLineFinance }).finance,
  taxRate: (line as { finance?: GrrLineFinance }).finance?.taxRate ?? '', importDuty: (line as { finance?: GrrLineFinance }).finance?.importDutyAmount ?? '' });
const lineIssue = (line: GrrLine) => {
  const issue = quantityIssue(line.quantity, line.pendingProduct?.isSerialTracked);
  return issue ? `qty.${issue}` : line.max != null && Number(line.quantity) > Number(line.max) ? 'grr.overRemaining' : undefined;
};

export function GrrLineGrid({ lines, onChange, removed = [], onRestore, validation, price, notice, importValues, lineAction }: {
  lines: GrrLine[]; onChange?: (lines: GrrLine[]) => void; removed?: GrrLine[]; onRestore?: () => void; validation?: string;
  lineAction?: (line: GrrLine) => React.ReactNode;
  /** Finance columns (GRR.VIEW_PRICE); `editable` = canEditFinance in the editor. */ price?: { type: PurchaseType; decimals: number; editable: boolean };
  /** GRR-FIN-08 reset warning shown above the lines. */ notice?: string;
  /** Editor: value previewed from the data being typed, by source line (null = not computable yet). */ importValues?: Map<number, string | null>;
}) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const qty = (value?: string) => value == null ? '—' : displayDocumentNumber(trimDecimal(value), i18n.language, QUANTITY_PRECISION, true);
  const update = (line: GrrLine, fields: Partial<GrrLine>) => onChange?.(lines.map(row => row.sourceLineId === line.sourceLineId ? { ...row, ...fields } : row));
  // Name takes the remaining width (undefined = flexible, at least 156px), as PoLineGrid.
  const columns: [string, number | undefined, boolean?][] = [['needs.prNumber', 160], ['needs.partNumber', 184], ['needs.productName', undefined], ['needs.uom', 64],
    ...(lines.some(line => line.ordered != null) ? [['grr.ordered', 80, true] as [string, number, boolean]] : []), ...(onChange ? [['grr.remaining', 116, true] as [string, number, boolean]] : []), ['grr.quantity', 132, true],
    ...(price ? [['grrFin.unitPrice', 120, true], [price.type === 'IMPORT' ? 'grrFin.importDuty' : 'grrFin.taxRate', price.type === 'IMPORT' ? 140 : 124, true],
      ['grrFin.importValueShort', 164, true]] as [string, number, boolean][] : [])];
  const financeCells = (line: GrrLine) => {
    if (!price) return null;
    const imported = price.type === 'IMPORT';
    const value = imported ? line.importDuty ?? '' : line.taxRate ?? '';
    const editable = price.editable && onChange;
    return <>
      <TableCell align="right">{line.finance ? displayDocumentNumber(line.finance.unitPrice, i18n.language, 4, true) : '—'}</TableCell>
      <TableCell align="right">{editable
        ? <DocumentNumericInput id={`grr-${imported ? 'duty' : 'tax'}-${line.sourceLineId}`} value={value} precision={imported ? 0 : 2} alignRight
          inputLabel={t(imported ? 'grrFin.importDuty' : 'grrFin.taxRate')}
          onChange={next => update(line, imported ? { importDuty: next } : { taxRate: next })} />
        : imported ? money(line.finance?.importDutyAmount) : line.finance?.taxRate == null ? t('grrFin.undeclared') : `${trimDecimal(line.finance.taxRate)}%`}</TableCell>
      <TableCell align="right">{money(importValues ? importValues.get(line.sourceLineId) : line.finance?.importValue)}</TableCell>
    </>;
  };
  return <Stack spacing={1} sx={{ px: 2, pb: 1.5, minWidth: 0 }}>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', minHeight: 36 }}>
      <Typography variant="subtitle2" sx={{ flexShrink: 0 }}>{t('po.items')}</Typography>
      {onChange && <Stack sx={{ flex: 1, minWidth: 0 }}><ValidationMessage warning={Boolean(validation)}>{validation}</ValidationMessage></Stack>}
      {onChange && removed.length > 0 && <ActionButton action="add" variant="outlined" onClick={onRestore}>{t('grr.restoreLines', { count: removed.length })}</ActionButton>}
    </Stack>
    {notice && <Alert severity="warning" variant="outlined">{notice}</Alert>}
    <ScrollTable label={t('po.items')} maxHeight="50dvh" visibleScrollbar minWidth={columns.reduce((sum, [, width]) => sum + (width ?? 156), 0) + (onChange ? 96 : 0)}
      columnWidths={[...columns.map(([, width]) => width), ...(onChange ? [96] : [])]} stickyRightWidth={onChange ? 96 : 0}>
      <TableHead><TableRow>
        {columns.map(([key, , right]) => <TableCell key={key} scope="col" align={right ? 'right' : 'left'}><GridText value={t(key)} /></TableCell>)}
        {onChange && <TableCell scope="col" data-grid-actions align="center">{t('common.actions')}</TableCell>}
      </TableRow></TableHead>
      <TableBody>
        {!lines.length && <TableRow><TableCell colSpan={columns.length + (onChange ? 1 : 0)}>
          <Typography variant="body2" color="text.secondary">{t('grr.noLines')}</Typography></TableCell></TableRow>}
        {lines.map(line => {
          const issue = onChange ? lineIssue(line) : undefined;
          return <TableRow key={line.sourceLineId}>
            <TableCell><GridText value={line.ref ?? '—'} to={line.prId ? `/purchase-requisitions/${line.prId}` : undefined} /></TableCell>
            {/* UAT-04: line trace sits on the part number on every goods grid (as PO). */}
            <TableCell><GridText value={line.pendingProduct?.code ?? line.partNumber} trailing={lineAction?.(line)} /></TableCell>
            <TableCell><GridText value={line.pendingProduct?.name ?? line.productName} />
              {(line.pendingProduct?.reason ?? line.productChangeReason) && <Typography variant="caption" color="text.secondary" component="div">
                {line.pendingProduct?.reason ?? line.productChangeReason}</Typography>}</TableCell>
            <TableCell>{line.uom}</TableCell>
            {columns.some(([key]) => key === 'grr.ordered') && <TableCell align="right">{qty(line.ordered)}</TableCell>}
            {onChange && <TableCell align="right">{qty(line.max)}</TableCell>}
            <TableCell align="right">{onChange
              ? <ValidationTooltip title={issue ? t(issue, { max: qty(line.max) }) : ''} hint={t('grr.quantityHint', { max: qty(line.max) })}><span>
                <DocumentNumericInput id={`grr-qty-${line.sourceLineId}`} value={line.quantity} inputLabel={t('grr.quantity')}
                  precision={QUANTITY_PRECISION} alignRight error={Boolean(issue)} onChange={quantity => update(line, { quantity })} />
              </span></ValidationTooltip>
              : qty(line.quantity)}</TableCell>
            {financeCells(line)}
            {onChange && <TableCell data-grid-actions><Stack direction="row" spacing={0.5} sx={{ justifyContent: 'center' }}>
              {line.productId === null && <ChangeProduct compact line={line} quantity={line.quantity} pending={line.pendingProduct}
                onChange={pendingProduct => update(line, { pendingProduct })} />}
              <Tooltip title={t('grr.removeLine')}><IconButton size="small" color="error" aria-label={t('grr.removeLine')}
                onClick={() => onChange(lines.filter(row => row.sourceLineId !== line.sourceLineId))}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>
            </Stack></TableCell>}
          </TableRow>;
        })}
      </TableBody>
    </ScrollTable>
    <Typography variant="body2" color="text.secondary">{t('grr.lineCount', { count: lines.length })}</Typography>
  </Stack>;
}

/** Thông tin chung: PO source fixed; Kho nhập chosen in the header (BA 09/12/2026); business fields only (finance: INV2.6d). */
export function GrrGeneral({ po, supplier, contract, warehouse, creator, createdAt, receipt, purchaseType, docInfo, finance, complete, source, description }: {
  po: ReactNode; supplier: string; contract?: string | null; warehouse: ReactNode; creator: string; createdAt?: string;
  /** Saved GRR: the current (non-canceled) PNK reference (COMMON-DOC-REF-001); omitted on Create. */ receipt?: { id: number; documentNumber: string } | null;
  /** INV2.6d: inherited from the PO, read only (PURCHASE-TYPE-05). */ purchaseType: PurchaseType;
  /** PNK (INV2.7): the source ĐNNK reference cell. */ source?: ReactNode;
  /** INB-DESC-01: Diễn giải (multiline input or read-only field), full row of the business grid. */ description: ReactNode;
  docInfo: ReactNode; /** Finance panel (GRR.VIEW_PRICE) or nothing. */ finance?: ReactNode; /** Shown when there is no panel (PRICE-AUTH-11). */ complete?: boolean;
}) {
  const { t } = useTranslation();
  // With the ~60:40 finance panel the business area is narrower: short fields take 4 of 12 columns, long ones 8.
  const [s, l] = finance ? [4, 8] : [3, 6];
  return <DocumentFinanceLayout rows finance={finance} status={finance && complete !== undefined ? <FinanceStatus chip complete={complete} /> : undefined}
    business={<Stack spacing={2}><DocumentFormGrid compact>
    {source && <DocumentFormCell span={s}>{source}</DocumentFormCell>}
    <DocumentFormCell span={s}>{po}</DocumentFormCell>
    {/* PNK (GR13): Kho closes row 1 so Nhà cung cấp and Số HĐ NCC share row 2. */}
    {source && <DocumentFormCell span={finance ? s : l}>{warehouse}</DocumentFormCell>}
    <DocumentFormCell span={l}><ReadOnlyField label={t('po.supplier')} value={supplier} /></DocumentFormCell>
    <DocumentFormCell span={s}><ReadOnlyField label={t('po.supplierContractNumber')} value={contract ?? ''} /></DocumentFormCell>
    {!source && <DocumentFormCell span={finance && receipt !== undefined ? s : l}>{warehouse}</DocumentFormCell>}
    {receipt !== undefined && <DocumentFormCell span={s}><ReadOnlyField label={t('grr.receipt')} value={receipt?.documentNumber}
      to={receipt ? `/goods-receipts/${receipt.id}` : undefined} /></DocumentFormCell>}
    <DocumentFormCell span={s}><ReadOnlyField label={t('gr.createdBy')} value={creator} /></DocumentFormCell>
    <DocumentFormCell span={s}><ReadOnlyField label={t('pr.createdAt')} value={createdAt ? fmtDate(createdAt) : ''} /></DocumentFormCell>
    <DocumentFormCell span={s}><ReadOnlyField label={t('po.purchaseType')} value={t(`purchaseType.${purchaseType}`)} /></DocumentFormCell>
    {!finance && complete !== undefined && <DocumentFormCell span={receipt !== undefined ? 6 : 9}><FinanceStatus complete={complete} /></DocumentFormCell>}
    <DocumentFormCell span={12}>{description}</DocumentFormCell>
  </DocumentFormGrid>{docInfo}</Stack>} />;
}

/** INB-DESC-01: Diễn giải of ĐNNK/PNK, multiline as PXK; the 1,000-character limit is enforced while typing and by the API. */
export const DESCRIPTION_MAX = 1000;
export function DescriptionInput({ id, value, onChange, disabled }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return <TextField id={id} fullWidth size="small" multiline minRows={2} label={t('grr.description')} value={value} disabled={disabled}
    onChange={event => onChange(event.target.value)} slotProps={{ htmlInput: { maxLength: DESCRIPTION_MAX } }}
    helperText={value.length > DESCRIPTION_MAX * 0.9 ? `${value.length}/${DESCRIPTION_MAX}` : undefined} />;
}

export function GrrReadonlyGeneral({ detail }: { detail: DocDetail }) {
  const { t } = useTranslation();
  const type = detail.purchaseType as PurchaseType;
  const finance = detail.finance as GrrHeaderFinance | null | undefined;
  return <GrrGeneral purchaseType={type} complete={Boolean(detail.financeComplete)}
    description={<ReadOnlyField label={t('grr.description')} value={String(detail.description ?? '')} multiline />}
    docInfo={<GrrDocInfoSection type={type} info={docInfoFrom(detail)} span={finance ? 4 : 3} />}
    finance={finance && <GrrFinancePanel type={type} finance={finance} />} po={<ReadOnlyField label={t('gr.po')} value={String(detail.poNumber ?? '')} to={`/purchase-orders/${detail.purchaseOrderId}`} />}
    receipt={(detail.receipt as { id: number; documentNumber: string } | null | undefined) ?? null} supplier={String(detail.supplierName ?? '')}
    contract={detail.supplierContractNumber as string | null} creator={detail.createdByName} createdAt={detail.createdAt}
    warehouse={<ReadOnlyField label={t('grr.warehouse')} value={warehouseLabel(detail)} />} />;
}

/** Create (`poId`) or Edit (`detail`) page model for DocDetailView, as PoPageEditor (COMMON-DETAIL-PAGE-001). */
export function GrrPageEditor({ poId, detail, onBack, onResult, onSaved, children, dossier }: {
  poId?: number; detail?: DocDetail; onBack: () => void; onResult: (result: ActionResult) => void;
  onSaved: (id: number, number: string, submitted: boolean) => void | Promise<void>;
  children: (editor: PrEditorModel, header?: Source['purchaseOrder']) => ReactNode;
  dossier?: { dirty: boolean; pending: boolean; invalid: boolean; payload?: unknown };
}) {
  const { t, i18n } = useTranslation();
  const router = useContext(UNSAFE_DataRouterContext);
  const me = useMe().data;
  const qc = useQueryClient();
  const purchaseOrderId = Number(detail?.purchaseOrderId ?? poId);
  const source = useQuery({ queryKey: ['po-lines-for-grr', purchaseOrderId], retry: false,
    queryFn: () => api<Source>(`/purchase-orders/${purchaseOrderId}/lines-available-for-grr`) });
  const warehouses = useQuery({ queryKey: ['warehouses', 'selection', detail?.warehouseId],
    queryFn: () => api<(Option & { isActive?: boolean; branchName?: string; inProjectGroup?: boolean })[]>(catalogSelectionPath('/warehouses', Number(detail?.warehouseId) || undefined)) });
  const [warehouseId, setWarehouseId] = useState(String(detail?.warehouseId ?? ''));
  const [lines, setLinesState] = useState<GrrLine[] | null>(() => detail ? detail.lines.map(grrLineFromSaved) : null);
  const [docInfo, setDocInfo] = useState<GrrDocInfo>(() => docInfoFrom(detail ?? {}));
  // INB-DESC-01: the ĐNNK's own text; Create starts empty (never copied from the PO).
  const [description, setDescription] = useState(String(detail?.description ?? ''));
  const savedFinance = detail?.finance as GrrHeaderFinance | null | undefined;
  const [rate, setRate] = useState(savedFinance?.exchangeRate ?? '');
  const [vat, setVat] = useState(savedFinance?.importVatAmount ?? '');
  const [resetNotice, setResetNotice] = useState(false);
  const [all, setAll] = useState<GrrLine[]>([]);
  const [version] = useState(detail?.version);
  const [approver, setApprover] = useState({ id: String(detail?.draftApproverId ?? ''), name: detail?.draftApproverName ?? '' });
  const [tab, setTab] = useState('general');
  const [checkWarehouse, setCheckWarehouse] = useState(false);
  const [approverRemoved, setApproverRemoved] = useState(false);
  const [attempt, setAttempt] = useState<'save' | 'submit'>();
  const [confirm, setConfirm] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [templateConflict, setTemplateConflict] = useState(false);
  const allowNavigation = useRef(false);
  useEffect(() => {
    if (!source.data) return;
    const listed = source.data.lines.map(fromSource);
    // Edit: saved lines first (their max includes what this GRR holds); PO lines not on the GRR can be added back.
    const saved = detail ? detail.lines.map(grrLineFromSaved) : [];
    setAll([...saved, ...listed.filter(line => !saved.some(row => row.sourceLineId === line.sourceLineId))]);
    setLinesState(previous => previous ?? listed);
    if (!detail && source.data.purchaseOrder.finance) setRate(previous => previous || source.data.purchaseOrder.finance!.exchangeRate);
  }, [source.data, detail]);
  const type = (detail?.purchaseType ?? source.data?.purchaseOrder.purchaseType ?? 'DOMESTIC') as PurchaseType;
  const imported = type === 'IMPORT';
  // COMMON-PRICE-001: the API decides (canEditFinance on the GRR, canViewPrice on the Create source).
  const canEditFinance = Boolean(detail ? detail.canEditFinance : source.data?.canEditFinance);
  /**
   * GRR-FIN-08 mirrored on the page so what is shown matches what the backend will store: a quantity change clears that
   * line's import duty and the header import VAT; adding/removing a line clears the VAT. The backend enforces it anyway.
   */
  const setLines = (next: GrrLine[]) => {
    const before = lines ?? [];
    const structural = next.length !== before.length || next.some(line => before.find(row => row.sourceLineId === line.sourceLineId)?.quantity !== line.quantity);
    if (imported && structural) {
      setResetNotice(true);
      setVat('');
      next = next.map(line => before.find(row => row.sourceLineId === line.sourceLineId)?.quantity !== line.quantity ? { ...line, importDuty: '' } : line);
    }
    setLinesState(next);
  };
  const changeRate = (value: string) => {
    setRate(value);
    if (value === rate) return;
    setResetNotice(true);
    setVat('');
    setLinesState(current => current && current.map(line => ({ ...line, importDuty: '' })));
  };
  const decimals = savedFinance?.currencyDecimalPlaces ?? source.data?.purchaseOrder.finance?.currencyDecimalPlaces ?? 0;
  // G2: totals follow the data being typed (same formulas as the backend, which recomputes on save).
  const preview = previewGrrFinance(type, rate, vat, (lines ?? []).map(line => ({ quantity: line.quantity, unitPrice: line.finance?.unitPrice,
    taxRate: line.taxRate, importDuty: line.importDuty })));
  const editorState = JSON.stringify([warehouseId, lines, approver, docInfo, rate, vat, description]);
  const initialState = useRef<string | undefined>(undefined);
  if (lines && initialState.current === undefined) initialState.current = editorState;
  const dirty = initialState.current !== undefined && editorState !== initialState.current;
  const current = lines ?? [];
  const removed = all.filter(line => !current.some(row => row.sourceLineId === line.sourceLineId));
  const header = source.data?.purchaseOrder;
  const save = useMutation({
    mutationFn: (submit: boolean) => api<{ id: number; documentNumber: string } | undefined>(
      detail ? `/goods-receipt-requests/${detail.id}` : '/goods-receipt-requests',
      { method: detail ? 'PATCH' : 'POST', body: JSON.stringify({
        ...(detail ? { version } : { purchaseOrderId }), warehouseId: Number(warehouseId), ...docInfoBody(docInfo), description: description.trim() || null,
        // PRICE-AUTH-08: finance keys only when the API allows editing them; absent = kept by the backend.
        ...(canEditFinance && imported && { importVatAmount: vat || null,
          ...(rate && rate !== (savedFinance?.exchangeRate ?? source.data?.purchaseOrder.finance?.exchangeRate) && { exchangeRate: rate }) }),
        lines: current.map(line => ({ id: line.savedId, sourceLineId: line.sourceLineId, quantity: Number(line.quantity),
          productChange: productChangeInput(line.pendingProduct),
          ...(canEditFinance && (imported ? { importDutyAmount: line.importDuty || null } : { taxRate: line.taxRate || null })) })),
        ...(submit ? { submitApproverId: Number(approver.id) } : { draftApproverId: Number(approver.id) || null }),
        ...(dossier?.dirty && dossier.payload ? { dossier: dossier.payload } : {}),
      }) }),
    onSuccess: (created, submit) => {
      allowNavigation.current = true;
      for (const key of [['grr-source-pos'], ['/goods-receipt-requests'], ['/purchase-orders/list'], ['po-lines-for-grr'], ['po']])
        void qc.invalidateQueries({ queryKey: key });
      if (submit) void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
      return onSaved(created?.id ?? detail!.id, created?.documentNumber ?? detail!.documentNumber, submit);
    },
    // I-GRR-20: a stale PO or quantity is refused by the backend; the entered data stays on the page.
    onError: error => {
      if (error instanceof ApiError && error.code === 'PR_DOSSIER_TEMPLATE_CHANGED') { setTemplateConflict(true); setTab('dossier'); }
      onResult({ success: false, title: t('grr.saveFailed'), error });
    },
  });
  useEffect(() => {
    if (!dirty && !save.isPending && !dossier?.dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, save.isPending, dossier?.dirty]);
  const invalidLines = current.filter(line => lineIssue(line));
  const qty = (value?: string) => displayDocumentNumber(trimDecimal(value ?? ''), i18n.language, QUANTITY_PRECISION, true);
  const validation = attempt && !current.length ? t('grr.lineRequired')
    : invalidLines.length === 1 ? t(lineIssue(invalidLines[0])!, { max: qty(invalidLines[0].max) })
    : invalidLines.length ? t('scDoc.lineErrors', { count: invalidLines.length }) : undefined;
  const focus = (id: string) => requestAnimationFrame(() => {
    const input = document.getElementById(id);
    input?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    input?.focus({ preventScroll: true });
  });
  const missing = attempt === 'submit' ? missingDocInfo(type, docInfo) : [];
  const badRate = canEditFinance && imported && (!rate || Number(rate) <= 0);
  function validate(submit: boolean) {
    setAttempt(submit ? 'submit' : 'save');
    if (!warehouseId) { setTab('general'); focus('grr-warehouse'); return; }
    if (badRate) { setTab('general'); focus('grr-exchangeRate'); return; }
    // GRR-DOCINFO-01: invoice/customs required to submit, not to save a draft.
    const [firstMissing] = submit ? missingDocInfo(type, docInfo) : [];
    if (firstMissing) { setTab('general'); focus(`grr-${firstMissing}`); return; }
    if (dossier?.invalid) { setTab('dossier'); return; }
    if (!current.length) return;
    if (invalidLines.length) { setTab('general'); focus(`grr-qty-${invalidLines[0].sourceLineId}`); return; }
    if (submit && !approver.id) { setTab('approvers'); focus('grr-approver'); return; }
    if (submit) setConfirm(true); else save.mutate(false);
  }
  const candidatePath = detail ? `/goods-receipt-requests/${detail.id}/candidates?version=${version}&warehouseId=${warehouseId}`
    : `/goods-receipt-requests/new/candidates?warehouseId=${warehouseId}`;
  const candidate = useSelectedPerson(candidatePath, approver.id, checkWarehouse, 'approvers');
  const approverCheck = useSelectedPerson(candidatePath, approver.id, Boolean(warehouseId), 'approvers');
  useEffect(() => {
    if (!checkWarehouse || !candidate.isSuccess || candidate.isFetching) return;
    if (!candidate.data) {
      setApprover({ id: '', name: '' });
      setApproverRemoved(true);
    }
    setCheckWarehouse(false);
  }, [checkWarehouse, candidate.isSuccess, candidate.isFetching, candidate.data]);
  // GRR-01: only Active warehouses of the project warehouse group; a saved one outside it stays visible so the API can explain.
  const choices = (warehouses.data ?? []).filter(w => (w.isActive !== false && w.inProjectGroup) || String(w.id) === warehouseId);
  const noWarehouse = warehouses.isSuccess && !choices.length;
  return <>
    {children({
      general: <GrrGeneral supplier={header?.supplierName ?? String(detail?.supplierName ?? '')} contract={header?.supplierContractNumber ?? detail?.supplierContractNumber as string | null | undefined}
        creator={detail?.createdByName ?? me?.fullName ?? ''} createdAt={detail?.createdAt}
        po={<ReadOnlyField label={t('gr.po')} value={header?.documentNumber ?? String(detail?.poNumber ?? '')} to={`/purchase-orders/${purchaseOrderId}`} />}
        receipt={detail ? (detail.receipt as { id: number; documentNumber: string } | null | undefined) ?? null : undefined}
        purchaseType={type} complete={canEditFinance ? preview.complete : detail ? Boolean(detail.financeComplete) : undefined}
        description={<DescriptionInput id="grr-description" value={description} onChange={setDescription} disabled={save.isPending} />}
        docInfo={<GrrDocInfoSection type={type} info={docInfo} onChange={setDocInfo} errors={missing} span={canEditFinance ? 4 : 3} />}
        finance={canEditFinance && (savedFinance ?? source.data?.purchaseOrder.finance) && <GrrFinancePanel type={type}
          finance={{ ...(savedFinance ?? { ...source.data!.purchaseOrder.finance!, poExchangeRate: source.data!.purchaseOrder.finance!.exchangeRate, importVatAmount: null }), ...preview.totals }}
          edit={{ rate, onRate: changeRate, vat, onVat: setVat, rateError: Boolean(attempt) && badRate }} />}
        warehouse={<TextField select fullWidth size="small" id="grr-warehouse" label={t('grr.warehouse')} required value={warehouseId}
          error={Boolean(attempt) && !warehouseId} helperText={noWarehouse ? t('grr.noProjectWarehouse') : attempt && !warehouseId ? t('grr.warehouseRequired') : t(approverRemoved ? 'grr.approverRemoved' : 'grr.warehouseHint')}
          onChange={e => { setWarehouseId(e.target.value); setCheckWarehouse(Boolean(approver.id)); setApproverRemoved(false); }}>
          {choices.map(w => <MenuItem key={w.id} value={String(w.id)}>{warehouseLabel({ warehouseCode: w.code, warehouseName: w.name })}</MenuItem>)}
        </TextField>} />,
      grid: <GrrLineGrid lines={current} onChange={setLines} removed={removed} validation={validation}
        price={canEditFinance ? { type, decimals, editable: true } : undefined}
        importValues={new Map(current.map((line, index) => [line.sourceLineId, preview.lines[index].importValue]))}
        notice={resetNotice ? t(canEditFinance ? 'grrFin.resetNotice' : 'grrFin.resetNoticeGeneric') : imported && !canEditFinance && detail ? t('grrFin.resetNoticeGeneric') : undefined}
        onRestore={() => setLines([...current, ...removed])} />,
      footer: <>
        <ActionButton action="save" variant="outlined" disabled={Boolean(detail && !dirty && !dossier?.dirty) || save.isPending || dossier?.pending || !lines || (checkWarehouse && candidate.isFetching)} onClick={() => validate(false)}>{t('doc.save')}</ActionButton>
        <ActionButton action="submit" variant="contained" disabled={save.isPending || dossier?.pending || !lines || (checkWarehouse && candidate.isFetching)} onClick={() => validate(true)}>{t('doc.submit')}</ActionButton>
      </>,
      approver: { role: approverCheck.data?.role, control: warehouseId
        ? <PersonPickerField key={warehouseId} fieldId="grr-approver" label={t('gr.approver')} path={candidatePath} pageType="approvers"
          id={approver.id} name={approver.name} helperText={t('grr.approverHint')}
          error={attempt === 'submit' && !approver.id ? t('po.approverRequired') : undefined} onChange={(id, name) => { setCheckWarehouse(false); setApproverRemoved(false); setApprover({ id, name }); }} />
        : <Typography variant="body2" color="text.secondary">{t('grr.chooseWarehouseFirst')}</Typography> },
      receiver: { control: null },
      tab, setTab, invalidTab: attempt && (!warehouseId || missing.length || badRate) ? 'general' : attempt && dossier?.invalid ? 'dossier' : attempt === 'submit' && !approver.id ? 'approvers' : '',
      assignmentNotice: null, onBack: () => dirty || dossier?.dirty ? setDiscard(true) : onBack(),
      saving: save.isPending, templateConflict, onTemplateResolved: () => setTemplateConflict(false), creatorRole: detail ? undefined : source.data?.creatorRole,
    }, header)}
    {router && <RouteDiscardGuard dirty={dirty || Boolean(dossier?.dirty)} pending={save.isPending || Boolean(dossier?.pending)}
      allowNavigation={() => allowNavigation.current} />}
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => { allowNavigation.current = true; onBack(); }} />}
    {confirm && <FormDialog title={t('doc.submit')} description={detail?.documentNumber} submitAction="submit" submitLabel={t('doc.submit')}
      pending={false} error={null} canSubmit onClose={() => setConfirm(false)} onSubmit={() => { setConfirm(false); save.mutate(true); }}>
      {t('grr.submitConfirm', { name: approver.name })}
    </FormDialog>}
  </>;
}

/** I-PG-03 (tab "Nhập kho" of a PO): readable GRRs with their current PNK, as ScPrsTab (COMMON-DOC-REF-001). */
export function PoInboundPanel({ poId }: { poId: number }) {
  const { t } = useTranslation();
  const data = useQuery({ queryKey: ['po', poId, 'receipts'], queryFn: () => api<{ items: DocRow[] | null }>(`/purchase-orders/${poId}/receipts`) });
  const dash = <Box component="span" sx={{ color: 'text.disabled' }}>—</Box>;
  const columns: GridColDef<DocRow>[] = [
    { field: 'documentNumber', headerName: t('grr.number'), width: 168, sortable: false,
      renderCell: p => <MuiLink component={Link} to={`/goods-receipt-requests/${p.row.id}`}>{p.value}</MuiLink> },
    { field: 'warehouseName', headerName: t('grr.warehouse'), flex: 0.7, minWidth: 130, sortable: false, valueGetter: (_v, row) => warehouseLabel(row) },
    { field: 'createdByName', headerName: t('gr.createdBy'), flex: 0.6, minWidth: 130, sortable: false },
    { field: 'createdAt', headerName: t('pr.createdAt'), width: 116, sortable: false, renderCell: p => p.value ? fmtDate(String(p.value)) : dash },
    { field: 'approvalStatus', headerName: t('common.status'), width: 118, sortable: false, renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { field: 'receiptNumber', headerName: t('grr.receipt'), width: 168, sortable: false,
      renderCell: p => p.value ? <MuiLink component={Link} to={`/goods-receipts/${p.row.receiptId}`}>{p.value}</MuiLink> : dash },
    { field: 'receiptStatus', headerName: t('grr.receiptStatus'), width: 124, sortable: false, renderCell: p => p.value ? <ApprovalStatusChip status={p.value} /> : dash },
  ];
  // items null = no GRR.VIEW: nothing to list (R06), shown as the empty hint.
  return <DataTable rows={data.data?.items ?? []} columns={columns} loading={data.isFetching} error={data.error}
    emptyHint={t('grr.noRequests')} disableColumnFilter />;
}
