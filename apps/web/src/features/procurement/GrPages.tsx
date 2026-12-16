import { ReactNode, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { measureElement, observeElementRect, useVirtualizer } from '@tanstack/react-virtual';
import { Link, Navigate, UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Checkbox, CircularProgress, FormControlLabel, MenuItem, Stack, TableBody, TableCell,
  TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import Add from '@mui/icons-material/Add';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import SwapHoriz from '@mui/icons-material/SwapHoriz';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlined';
import type { GridColDef } from '@mui/x-data-grid';
import { ApiError, api } from '../../services/api-client';
import { ApprovalStatusChip, DataTable, DetailPageLayout, DocumentFooter, DetailTabs, FilterToolbar, FilterToolbarItem, GridText, StatusFilterSelect, ListPageLayout, PageBreadcrumbs, rowActionColumn, ScrollTable, type RowAction } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActionResultDialog, type ActionResult } from '../../shared/components/ActionResultDialog';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { useListLeaveAction } from './ListLeaveAction';
import { DocumentWorkflowNodes, DocumentWorkflowStepper, WorkflowCardField, type WorkflowStepState } from '../../shared/components/DocumentWorkflow';
import { LineTraceButton } from '../../shared/components/DocumentTrace';
import { DiscardDialog, FormDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { SearchInput } from '../../shared/components/SearchInput';
import { StatusChip } from '../../shared/components/StatusChip';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { fmtDate, fmtDay, trimDecimal } from '../../shared/utils/format';
import { useServerList } from '../../shared/utils/server-list';
import { useMe } from '../identity';
import { DocActionDialog, DocumentActivityDialog, DocumentHistoryTable, type DocAction, type HistoryEntry, type WorkflowActionContext } from '../workflow';
import { DocumentDossierPanel } from './DocumentDossierPanel';
import { GrrDocInfoSection, GrrFinancePanel, docInfoFrom, type GrrHeaderFinance, type GrrLineFinance, type PurchaseType } from './GrrFinance';
import { DescriptionInput, GrrGeneral, GrrLineGrid } from './GrrPages';
import { useListParams } from '../../shared/utils/list-params';
import { PrNotes } from './PrNotes';
import { usePrDossier } from './pr-dossier';
import type { DocDetail, DocRow, PrNode } from './types';

const GR_SOURCES = '/goods-receipt-requests?eligibleFor=GR';
const STATUSES = ['DRAFT', 'WAITING_FOR_REVIEW', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'];
const STEPS = ['CREATE', 'REVIEW', 'APPROVAL'] as const;
const stepTones = { future: 'neutral', creating: 'info', pending: 'pending', completed: 'success', rejected: 'danger' } as const;
type Option = { id: number; code: string; name: string };
const warehouseLabel = (w: Record<string, unknown>) => [w.warehouseCode, w.warehouseName].filter(Boolean).join(' · ');
const text = (field: string, headerName: string, width: number): GridColDef<DocRow> => ({
  field, headerName, width, valueFormatter: value => value || '—',
  renderCell: p => <GridText value={String(p.formattedValue)} tabIndex={p.tabIndex} />,
});

/** B03: Kho vận › Phiếu nhập kho › current. */
function GrBreadcrumbs({ current, onList }: { current?: string; onList?: () => void }) {
  const { t } = useTranslation();
  return <PageBreadcrumbs items={[{ label: t('nav.warehouseOps') }, { label: t('nav.goodsReceipts'), onClick: current ? onList : undefined },
    ...(current ? [{ label: current }] : [])]} />;
}

/** INV2.7: GR list as the GRR list (ListPageLayout fill + FilterToolbar + server paging, filters in the URL). */
function GrList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useMe();
  const { params, get, page, pageSize, paginationModel, filter, onPage, refresh, search, setSearch, applied, searching, filtered } = useListParams();
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  // URL filters (COMMON-LIST-003) and their valid values; anything else reads as no filter.
  const filters = { status: get('status', STATUSES), warehouseId: get('warehouseId', /^\d+$/), assignedToMe: get('assignedToMe', ['true']) };
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (applied) query.set('q', applied);
  const list = useServerList<DocRow>('/goods-receipts', query, Boolean(me.data));
  const warehouses = (list.data as { warehouses?: Option[] } | undefined)?.warehouses ?? [];
  const detailPath = (id: unknown) => `/goods-receipts/${id}${params.size ? '?' + params : ''}`;
  // COMMON-ROW-ACTION-001 (BA01): Xem chi tiết, then Thu hồi/Hủy as the detail (DOC-LIST-ACT-01); Xem xét/Phê duyệt stay in the detail.
  const leave = useListLeaveAction({ kind: 'gr', path: 'goods-receipts', listKey: '/goods-receipts' });
  const actions = (row: DocRow): RowAction[] => [{ key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(detailPath(row.id)) },
    ...leave.actions(row as Parameters<typeof leave.actions>[0])];
  const columns: GridColDef<DocRow>[] = [
    { ...text('documentNumber', t('gr.number'), 168), renderCell: p =>
      <GridText value={p.value} to={detailPath(p.id)} tabIndex={p.tabIndex} /> },
    { ...text('approvalStatus', t('common.status'), 120), renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { ...text('grrNumber', t('gr.sourceGrr'), 176), renderCell: p => <GridText value={p.value} to={`/goods-receipt-requests/${p.row.grrId}`} tabIndex={p.tabIndex} /> },
    text('poNumber', t('grr.po'), 150),
    { ...text('supplierName', t('po.supplier'), 140), flex: 1, minWidth: 140 },
    { ...text('warehouseName', t('grr.warehouse'), 130), flex: 0.4, minWidth: 130, valueGetter: (_v, row) => warehouseLabel(row) },
    { ...text('createdByName', t('gr.createdBy'), 130), flex: 0.3, minWidth: 130 },
    { ...text('createdAt', t('pr.createdAt'), 100), valueFormatter: value => value ? fmtDay(String(value)) : '—' },
    { ...text('assignedApproverName', t('gr.assignee'), 130), flex: 0.3, minWidth: 130 },
    rowActionColumn(t('common.actions'), actions, row => row.documentNumber),
  ];
  return <ListPageLayout fill title={t('gr.title')} error={list.error}
    // COMMON-LIST-SOURCE-001: Tạo PNK opens the GRR list filtered to sources; it needs GR.CREATE and the right to read GRRs.
    actions={me.data?.permissions.includes('GR.CREATE') && me.data.permissions.includes('GRR.VIEW') && <Button component={Link}
      to={GR_SOURCES} variant="contained" startIcon={<Add />}>{t('gr.create')}</Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching} onRefresh={() => refresh(list.refetch)}>
      <SearchInput label={t('common.search')} placeholder={t('gr.search')} maxLength={200} value={search} onChange={setSearch} sx={{ flex: '1 1 240px', maxWidth: 360 }} />
      <StatusFilterSelect label={t('common.status')} value={filters.status} values={STATUSES} width={170}
        renderStatus={status => <ApprovalStatusChip status={status} />} onChange={value => filter('status', value)} />
      <TextField select size="small" label={t('grr.warehouse')} value={filters.warehouseId || 'all'} sx={{ width: 200 }}
        onChange={e => filter('warehouseId', e.target.value === 'all' ? '' : e.target.value)}>
        <MenuItem value="all">{t('common.all')}</MenuItem>
        {filters.warehouseId && !warehouses.some(w => String(w.id) === filters.warehouseId) && <MenuItem value={filters.warehouseId} disabled>—</MenuItem>}
        {warehouses.map(w => <MenuItem key={w.id} value={String(w.id)}>{warehouseLabel({ warehouseCode: w.code, warehouseName: w.name })}</MenuItem>)}
      </TextField>
      <FilterToolbarItem><FormControlLabel label={t('gr.waitingForMe')} control={<Checkbox size="small" checked={filters.assignedToMe === 'true'}
        onChange={e => filter('assignedToMe', e.target.checked ? 'true' : '')} />} /></FilterToolbarItem>
    </FilterToolbar>}>
    <DataTable fill tableId="goodsReceipts" rows={list.error ? [] : list.data?.items ?? []} columns={columns}
      loading={list.isFetching || searching} error={list.error}
      emptyHint={t(filtered ? 'common.emptyFiltered' : 'gr.empty')} disableColumnSorting
      paginationMode="server" paginationModel={paginationModel} rowCount={list.error ? 0 : list.data?.total ?? 0} onPaginationModelChange={onPage} />
    {leave.dialogs}
  </ListPageLayout>;
}


interface GrDetailRow {
  id: number; lineId: number; unit: number; quantity: string; serialNumber: string | null; storageLocationId: number | null; storageLocationCode: string | null;
  storageLocationName: string | null; storageLocationActive: boolean | null; warrantyStartDate: string | null; warrantyEndDate: string | null;
}
interface GrLine { id: number; grrLineId: number; ref: string | null; prId: number | null; partNumber: string; productName: string; isSerialTracked: boolean; uom: string; quantity: string; finance?: GrrLineFinance | null }
type GrDoc = DocDetail & {
  warehouseId: number; source: { id: number | null; documentNumber: string; approvalStatus: string }; details: GrDetailRow[];
  canDeclareDetails: boolean; canReview: boolean; canSubmit: boolean; canReject: boolean; nodes?: (PrNode & { step: string })[];
  draftReviewerId: number | null; draftReviewerName: string | null; draftApproverId: number | null; draftApproverName: string | null;
};
const FIELDS = ['serialNumber', 'storageLocationId', 'warrantyStartDate', 'warrantyEndDate'] as const;
type Field = typeof FIELDS[number];
type Edit = Partial<Record<Field, string>>;
/** BA05: the cell the API named (fieldIssue: detail id + field), or every SN still missing. */
type FieldError = { id?: number; field: Field; message: string; allMissing?: boolean };
const saved = (row: GrDetailRow, field: Field) => field === 'storageLocationId' ? row.storageLocationId ? String(row.storageLocationId) : '' : row[field] ?? '';
const locationLabel = (t: (key: string) => string, row: { code: string | null; name: string | null; active?: boolean | null }) =>
  row.code ? `${row.code} · ${row.name}${row.active === false ? ` (${t('master.inactive')})` : ''}` : '';

/** GR-DET-01/02: a detail is missing while its line is serial tracked and has no SN. */
const missingSerial = (line: GrLine | undefined, value: string | null | undefined) => Boolean(line?.isSerialTracked && !value?.trim());

type Location = { id: number; code: string; name: string };
/** The error shown on one row: the cell the API named, or its SN while every missing SN is marked. */
const rowIssue = (fieldError: FieldError | undefined, id: number, lacks: boolean) =>
  fieldError && (fieldError.id === id || fieldError.allMissing && lacks) ? fieldError : undefined;
const ROW_HEIGHT = 44;
const INITIAL_RECT = { width: 1300, height: 600 };
/** While the tab is hidden (kept mounted) the scroller measures 0: keep the last size so the rows stay built. Module level: a new
 * function per render would make the virtualizer re-subscribe on every render (update loop). */
const observeVisibleRect: typeof observeElementRect = (instance, cb) => observeElementRect(instance, rect => { if (rect.height > 0) cb(rect); });
/** Same for rows: a hidden row measures 0, which would let every row fit the viewport and build all of them. */
const measureVisibleRow: typeof measureElement = (element, entry, instance) => measureElement(element, entry, instance) || ROW_HEIGHT;

/**
 * UAT-06: one row of the details grid, memoized so typing in one row re-renders only that row. Values live in the page's
 * `edits`, so a row unmounted by scrolling shows the same data when it comes back.
 */
const DetailRow = memo(function DetailRow({ row, line, index, edit, editable, locations, issue, onChange, measure }: {
  row: GrDetailRow; line: GrLine | undefined; index: number; edit: Edit | undefined; editable: boolean; locations: Location[] | undefined;
  issue: FieldError | undefined; onChange: (id: number, field: Field, value: string) => void; measure: (el: Element | null) => void;
}) {
  const { t } = useTranslation();
  const value = (field: Field) => edit?.[field] ?? saved(row, field);
  const lacks = missingSerial(line, value('serialNumber'));
  return <TableRow ref={measure} data-index={index - 1}
    sx={lacks ? { '& td:first-of-type': { boxShadow: theme => `inset 3px 0 0 ${theme.palette.warning.main}` } } : undefined}>
    <TableCell align="right">{index}</TableCell>
    <TableCell><GridText value={line?.partNumber ?? ''} /></TableCell>
    <TableCell><GridText value={line?.productName ?? ''} /></TableCell>
    <TableCell align="right">{trimDecimal(row.quantity)} {line?.uom}</TableCell>
    {FIELDS.map(field => {
      const canEdit = editable && (field !== 'serialNumber' || Boolean(line?.isSerialTracked));
      const shown = value(field);
      const marked = issue && (issue.id === row.id && issue.field === field || field === 'serialNumber' && issue.allMissing && lacks);
      const props = { size: 'small' as const, fullWidth: true, id: `gr-${field}-${row.id}`, error: Boolean(marked),
        helperText: marked && issue.id === row.id ? issue.message : undefined,
        sx: { '& .MuiFormHelperText-root': { whiteSpace: 'normal', mx: 0 }, '& .MuiInputBase-input': { px: 1 }, '& .MuiInputBase-root': { pr: 0.5 } } };
      const aria = `${t(`gr.field.${field}`)} #${index}`;
      if (!canEdit) {
        const display = field === 'serialNumber' ? line?.isSerialTracked ? shown : t('gr.noSerial')
          : field === 'storageLocationId' ? locationLabel(t, { code: row.storageLocationCode, name: row.storageLocationName, active: row.storageLocationActive })
          : displayDocumentDate(shown);
        return <TableCell key={field}><GridText value={display || '—'} /></TableCell>;
      }
      if (field === 'storageLocationId') {
        const options = [...(locations ?? [])];
        if (row.storageLocationId && !options.some(o => o.id === row.storageLocationId)) {
          options.push({ id: row.storageLocationId, code: locationLabel(t, { code: row.storageLocationCode, name: row.storageLocationName, active: false }), name: '' });
        }
        return <TableCell key={field}><TextField {...props} select value={options.some(o => String(o.id) === shown) ? shown : ''}
          slotProps={{ htmlInput: { 'aria-label': aria } }} onChange={e => onChange(row.id, field, e.target.value)}>
          <MenuItem value=""><em>{t('gr.noLocation')}</em></MenuItem>
          {options.map(o => <MenuItem key={o.id} value={String(o.id)}>{o.name ? `${o.code} · ${o.name}` : o.code}</MenuItem>)}
        </TextField></TableCell>;
      }
      if (field === 'serialNumber') {
        return <TableCell key={field}><TextField {...props} value={shown} placeholder={t('gr.serialPlaceholder')}
          slotProps={{ htmlInput: { maxLength: 100, 'aria-label': aria } }} onChange={e => onChange(row.id, field, e.target.value)} /></TableCell>;
      }
      return <TableCell key={field}><DocumentDatePicker {...props} inputLabel={aria} value={shown} onChange={next => onChange(row.id, field, next)} /></TableCell>;
    })}
  </TableRow>;
});

function DetailsTab({ d, editable, edits, onChange, fieldError }: {
  d: GrDoc; editable: boolean; edits: Map<number, Edit>; onChange: (id: number, field: Field, value: string) => void; fieldError?: FieldError;
}) {
  const { t } = useTranslation();
  const [onlyMissing, setOnlyMissing] = useState(false);
  // INV4 follow-up: the first open paints a local loading state, then builds the grid after that frame (rAF → task), so the
  // click is answered at once. No delay is added: the grid builds in the next task after paint.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let task: ReturnType<typeof setTimeout>;
    const frame = requestAnimationFrame(() => { task = setTimeout(() => setReady(true)); });
    return () => { cancelAnimationFrame(frame); clearTimeout(task); };
  }, []);
  // GR-DET-04: Active locations of the receiving warehouse; a stored inactive one stays shown from the detail row.
  const locations = useQuery({ queryKey: ['storage-locations', 'gr', d.warehouseId], enabled: editable,
    queryFn: () => api<Location[]>(`/storage-locations?warehouseId=${d.warehouseId}&activeOnly=true`) });
  const lines = useMemo(() => new Map(d.lines.map(line => [line.id, line as unknown as GrLine])), [d.lines]);
  const numbers = useMemo(() => new Map(d.details.map((row, i) => [row.id, i + 1])), [d.details]);
  const lacking = (row: GrDetailRow) => missingSerial(lines.get(row.lineId), edits.get(row.id)?.serialNumber ?? saved(row, 'serialNumber'));
  const missing = d.details.filter(lacking);
  const rows = onlyMissing ? missing : d.details;
  // The parent passes a new callback on every render; rows keep one stable callback so memo holds.
  const latest = useRef(onChange);
  latest.current = onChange;
  const change = useCallback((id: number, field: Field, value: string) => latest.current(id, field, value), []);
  // UAT-06: only the rows in view (plus overscan) are mounted; heights are measured, so a row with an error message fits.
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW_HEIGHT, overscan: 10,
    getItemKey: i => rows[i].id, initialRect: INITIAL_RECT, observeElementRect: observeVisibleRect,
    measureElement: measureVisibleRow });
  const items = virtual.getVirtualItems();
  // BA05: the wrong cell may be out of view (not mounted): scroll its row in, then focus it.
  useEffect(() => {
    if (!fieldError) return;
    const index = rows.findIndex(row => fieldError.id !== undefined ? row.id === fieldError.id : lacking(row));
    if (index < 0) return;
    virtual.scrollToIndex(index, { align: 'center' });
    const id = `gr-${fieldError.field}-${rows[index].id}`;
    const timer = setTimeout(() => document.getElementById(id)?.focus(), 60);
    return () => clearTimeout(timer);
  }, [fieldError]); // once per new error
  // GR12: code, SN and storage location get fixed widths that fit their content; the product name (read only) takes what is left;
  // quantity and warranty dates fit their header and dd/mm/yyyy. UAT-07: # fits 4 digits (3.000 rows). Below the minimum the
  // Common horizontal scrollbar takes over.
  const widths = [64, 160, undefined, 96, 220, 240, 168, 168];
  const top = items[0]?.start ?? 0;
  const bottom = items.length ? virtual.getTotalSize() - items[items.length - 1].end : 0;
  // Spacer rows keep zebra striping in step with the row number (ScrollTable stripes by nth-of-type).
  const spacers = (items[0]?.index ?? 0) % 2 === 0 ? [top, 0] : [top];
  return <Stack spacing={1.5} sx={{ minWidth: 0 }}>
    {/* INV4 final: one compact toolbar instead of a heading and banners (the tab already names the content). Hidden when no
        line is serial tracked; one fixed height in every state, so the grid does not shift. */}
    {d.lines.some(line => (line as unknown as GrLine).isSerialTracked) && <Stack direction="row" spacing={1}
      sx={{ alignItems: 'center', justifyContent: 'space-between', minHeight: 38, height: 38 }}>
      <Tooltip title={t('gr.serialRule')} describeChild>
        <Stack direction="row" spacing={0.75} tabIndex={0}
          sx={{ alignItems: 'center', color: missing.length ? 'warning.dark' : 'success.dark' }}>
          {missing.length ? <WarningAmberOutlined fontSize="small" /> : <CheckCircleOutline fontSize="small" />}
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {missing.length ? t('gr.missingCount', { count: missing.length }) : t('gr.serialComplete')}</Typography>
        </Stack>
      </Tooltip>
      {/* R03: the filter only helps while something is missing or the user can still declare. */}
      {(editable || missing.length > 0) && <FormControlLabel label={t('gr.onlyMissing', { count: missing.length })} sx={{ mr: 0 }}
        control={<Checkbox size="small" checked={onlyMissing} disabled={!missing.length && !onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} />} />}
    </Stack>}
    {!ready ? <Stack data-gr-details-loading role="status" spacing={1} sx={{ py: 3, alignItems: 'center' }}>
      <CircularProgress size={28} /><Typography variant="body2" color="text.secondary">{t('gr.loadingDetails', { count: d.details.length })}</Typography>
    </Stack> : <ScrollTable label={t('gr.tabDetails')} maxHeight="55dvh" visibleScrollbar minWidth={1300} columnWidths={widths} containerRef={scroller}>
      <TableHead><TableRow>
        {['#', 'needs.partNumber', 'needs.productName', 'gr.quantity', ...FIELDS.map(field => `gr.field.${field}`)]
          .map((key, index) => <TableCell key={key} scope="col" align={index === 0 || index === 3 ? 'right' : 'left'}><GridText value={key === '#' ? '#' : t(key)} /></TableCell>)}
      </TableRow></TableHead>
      <TableBody>
        {!rows.length && <TableRow><TableCell colSpan={8}><Typography variant="body2" color="text.secondary">{t(onlyMissing ? 'gr.noMissing' : 'gr.noDetails')}</Typography></TableCell></TableRow>}
        {rows.length > 0 && spacers.map((height, i) => <tr key={`top-${i}`} aria-hidden style={{ height, border: 0, padding: 0 }} />)}
        {items.map(item => {
          const row = rows[item.index];
          const line = lines.get(row.lineId);
          const edit = edits.get(row.id);
          return <DetailRow key={row.id} row={row} line={line} index={numbers.get(row.id)!} edit={edit} editable={editable}
            locations={locations.data} onChange={change} measure={virtual.measureElement}
            issue={rowIssue(fieldError, row.id, missingSerial(line, edit?.serialNumber ?? saved(row, 'serialNumber')))} />;
        })}
        {bottom > 0 && <tr aria-hidden style={{ height: bottom }} />}
      </TableBody>
    </ScrollTable>}
    <Typography variant="body2" color="text.secondary">{t('gr.detailCount', { count: d.details.length })}</Typography>
  </Stack>;
}

/** INB-DESC-01: `description` is the editable input while the PNK can be saved; otherwise the read-only field. */
function GrGeneral({ d, description }: { d: GrDoc; description?: ReactNode }) {
  const { t } = useTranslation();
  const type = d.purchaseType as PurchaseType;
  const finance = d.finance as GrrHeaderFinance | null | undefined;
  return <GrrGeneral purchaseType={type} complete={Boolean(d.financeComplete)}
    description={description || <ReadOnlyField label={t('grr.description')} value={String(d.description ?? '')} multiline />}
    docInfo={<GrrDocInfoSection type={type} info={docInfoFrom(d)} span={finance ? 4 : 3} />}
    finance={finance && <GrrFinancePanel type={type} finance={finance} />}
    source={<ReadOnlyField label={t('gr.sourceGrr')} value={d.source.documentNumber} to={d.source.id ? `/goods-receipt-requests/${d.source.id}` : undefined} />}
    po={<ReadOnlyField label={t('gr.po')} value={String(d.poNumber ?? '')} to={`/purchase-orders/${d.purchaseOrderId}`} />}
    supplier={String(d.supplierName ?? '')} contract={d.supplierContractNumber as string | null} creator={d.createdByName} createdAt={d.createdAt}
    warehouse={<ReadOnlyField label={t('grr.warehouse')} value={warehouseLabel(d)} />} />;
}

/**
 * INV2.7 PNK detail: Common Document page (COMMON-DETAIL-PAGE-001), two steps Xem xét → Phê duyệt, details tab per GR-DET-01/02.
 * `id` 0 = Create form from ĐNNK `grrId` (GR-CREATE-01): the server preview, nothing saved until Lưu or Gửi xem xét.
 */
function GrDetailPage({ id, grrId, onBack }: { id: number; grrId?: number; onBack: () => void }) {
  const creating = id === 0;
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const router = useContext(UNSAFE_DataRouterContext);
  const doc = useQuery<GrDoc>({ queryKey: ['gr', id, grrId], queryFn: creating
    // The preview's detail ids are not real: number them in order (create errors point at the position in the request).
    ? async () => { const preview = await api<GrDoc>(`/goods-receipts/new?grrId=${grrId}`); return { ...preview, details: preview.details.map((row, index) => ({ ...row, id: index + 1 })) }; }
    : () => api<GrDoc>(`/goods-receipts/${id}`), staleTime: creating ? Infinity : 0 });
  const allowNavigation = useRef(false);
  const [discard, setDiscard] = useState(false);
  const [tab, setTab] = useState('general');
  const [edits, setEdits] = useState(new Map<number, Edit>());
  const [fieldError, setFieldError] = useState<FieldError>();
  // BA11: reviewer and approver are chosen in the Approvers tab (COMMON approver slot); Gửi xem xét only confirms.
  const [assignees, setAssignees] = useState({ reviewer: { id: '', name: '' }, approver: { id: '', name: '' } });
  const [submitAttempt, setSubmitAttempt] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [action, setAction] = useState<{ action: DocAction; context: WorkflowActionContext; assignee?: string | null } | null>(null);
  const [result, setResult] = useState<ActionResult | null>(location.state?.prResult ?? null);
  const [reason, setReason] = useState<HistoryEntry | null>(null);
  const [blocked, setBlocked] = useState<'details' | 'dossier' | null>(null);
  const dossier = usePrDossier(id, Boolean(me.data && doc.data), Boolean(me.data?.permissions.includes('GR.DOSSIER_MANAGE')), 'gr', grrId);
  const dossierSave = useMutation({ mutationFn: dossier.save, onSuccess: () => {
    setResult({ success: true, title: t('prDossier.savedTitle'), message: t('prDossier.saved', { number: doc.data?.documentNumber }) });
    void doc.refetch();
  }, onError: error => setResult({ success: false, title: t('prDossier.saveFailed'), error }) });
  const dirty = edits.size > 0;
  // GR14 (COMMON-DOC-SAVE-001): the planned reviewer/approver are form data: restored from the saved Draft, part of the dirty
  // state, saved by Lưu (none, one or both). Reset to the saved pair whenever a new version is read (after Lưu, Gửi, Thu hồi…).
  const savedAssignees = (data?: GrDoc) => ({ reviewer: { id: data?.draftReviewerId ? String(data.draftReviewerId) : '', name: data?.draftReviewerName ?? '' },
    approver: { id: data?.draftApproverId ? String(data.draftApproverId) : '', name: data?.draftApproverName ?? '' } });
  useEffect(() => { if (doc.data && !creating) setAssignees(savedAssignees(doc.data)); }, [doc.data?.version, doc.data?.draftReviewerId, doc.data?.draftApproverId]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved0 = savedAssignees(creating ? undefined : doc.data);
  const assigneesDirty = assignees.reviewer.id !== saved0.reviewer.id || assignees.approver.id !== saved0.approver.id;
  const planned = () => ({ reviewerId: assignees.reviewer.id ? Number(assignees.reviewer.id) : null, approverId: assignees.approver.id ? Number(assignees.approver.id) : null });
  // INB-DESC-01: Diễn giải starts empty on Create (never copied from the ĐNNK) and resets to the saved text on each new version.
  const savedDescription = creating ? '' : String(doc.data?.description ?? '');
  const [description, setDescription] = useState(savedDescription);
  useEffect(() => setDescription(savedDescription), [doc.data?.version, savedDescription]); // eslint-disable-line react-hooks/exhaustive-deps
  const descriptionDirty = description !== savedDescription;
  const formDirty = dirty || dossier.dirty || assigneesDirty || descriptionDirty;
  const refresh = () => {
    setEdits(new Map());
    setFieldError(undefined);
    void qc.invalidateQueries({ queryKey: ['gr', id] });
    void qc.invalidateQueries({ queryKey: ['/goods-receipts'] });
  };
  const body = () => doc.data!.details.filter(row => edits.has(row.id)).map(row => {
    const edit = edits.get(row.id)!;
    return { id: row.id, ...Object.fromEntries(Object.entries(edit).map(([field, value]) =>
      [field, field === 'serialNumber' ? value : !value ? null : field === 'storageLocationId' ? Number(value) : value])) };
  });
  /**
   * BA05: a detail error (API fieldIssue = detail id + field) closes the confirmation, opens the details tab and marks and focuses
   * the first wrong cell; GR_SERIAL_MISSING marks every SN still missing. Returns false for other errors (result dialog).
   */
  const focusError = useCallback((error: unknown) => {
    if (!(error instanceof ApiError) || !doc.data || !(error.fieldIssue || error.code === 'GR_SERIAL_MISSING')) return false;
    const field = (FIELDS as readonly string[]).includes(error.fieldIssue?.field ?? '') ? error.fieldIssue!.field as Field : 'serialNumber';
    const target = !error.fieldIssue ? undefined : creating ? sent.current[error.fieldIssue.index]
      : doc.data.details.find(row => row.id === error.fieldIssue!.index);
    setTab('details');
    setFieldError({ id: target?.id, field, message: t(`errors.${error.code}`, { defaultValue: error.message }), allMissing: error.code === 'GR_SERIAL_MISSING' });
    return true;
  }, [creating, doc.data, edits, t]);
  const sent = useRef<GrDetailRow[]>([]);
  /** GR-CREATE-01: Lưu creates a Draft; Gửi xem xét creates and submits in one request. */
  const create = useMutation({
    mutationFn: (submitting: boolean) => {
      const lineOf = new Map(doc.data!.lines.map(line => [line.id, line as unknown as GrLine]));
      sent.current = doc.data!.details.filter(row => edits.has(row.id));
      const values = new Map(body().map(({ id: rowId, ...fields }) => [rowId, fields]));
      return api<{ id: number; documentNumber: string }>('/goods-receipts', { method: 'POST', body: JSON.stringify({
        goodsReceiptRequestId: grrId, description: description.trim() || null,
        details: sent.current.map(row => ({ sourceLineId: lineOf.get(row.lineId)!.grrLineId, unit: row.unit, ...values.get(row.id) })),
        ...(submitting ? { submitReviewerId: Number(assignees.reviewer.id), submitApproverId: Number(assignees.approver.id) } : planned()),
        ...(dossier.dirty && dossier.payload ? { dossier: dossier.payload } : {}) }) });
    },
    onSuccess: (saved, submitting) => {
      allowNavigation.current = true;
      void qc.invalidateQueries({ queryKey: ['/goods-receipts'] });
      void qc.invalidateQueries({ queryKey: ['/goods-receipt-requests'] });
      navigate(`/goods-receipts/${saved.id}`, { replace: true, state: { prResult: { success: true,
        message: t(submitting ? 'gr.result.success.submit' : 'gr.result.create', { number: saved.documentNumber }),
        status: t('pr.resultStatus', { status: t(`status.${submitting ? 'WAITING_FOR_REVIEW' : 'DRAFT'}`) }) } } });
    },
    onError: error => {
      setConfirmSubmit(false);
      if (focusError(error)) return;
      if (error instanceof ApiError && error.candidateSlots?.length) setTab('approvers');
      if (error instanceof ApiError && error.code === 'PR_DOSSIER_TEMPLATE_CHANGED') setTab('dossier');
      setResult({ success: false, title: t('gr.createFailed'), error });
    },
  });
  /** GR10 (COMMON-DOC-FOOTER-001): Lưu of a Draft writes every allowed change (details and dossier) in one request, as ĐNNK Edit. */
  const unsaved = () => ({ ...(dirty && { details: body() }), ...(descriptionDirty && { description: description.trim() || null }), ...(dossier.dirty && dossier.payload ? { dossier: dossier.payload } : {}) });
  const unsavedDraft = () => ({ ...unsaved(), ...(assigneesDirty && planned()) });
  const savedAll = () => { refresh(); dossier.revert(); void qc.invalidateQueries({ queryKey: ['gr-dossier', id] }); };
  const save = useMutation({
    mutationFn: () => api(`/goods-receipts/${id}/details`, { method: 'PATCH', body: JSON.stringify({ version: doc.data!.version, details: [], ...unsavedDraft() }) }),
    onSuccess: () => { savedAll(); setResult({ success: true, action: t('doc.save'), message: t('gr.result.saveDetails', { number: doc.data?.documentNumber }) }); },
    onError: error => { if (!focusError(error)) setResult({ success: false, action: t('doc.save'), reference: doc.data?.documentNumber, error }); },
  });
  const submit = useMutation({
    mutationFn: () => api(`/goods-receipts/${id}/submit`, { method: 'POST', body: JSON.stringify({ version: doc.data!.version,
      round: doc.data!.approvalRound ?? 0, step: 'CREATE', reviewerId: Number(assignees.reviewer.id), approverId: Number(assignees.approver.id), ...unsaved() }) }),
    onSuccess: () => {
      setConfirmSubmit(false); setSubmitAttempt(false);
      savedAll(); void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
      setResult({ success: true, action: t('gr.submitReview'), message: t('gr.result.success.submit', { number: doc.data?.documentNumber }),
        status: t('pr.resultStatus', { status: t('status.WAITING_FOR_REVIEW') }) });
    },
    onError: error => {
      setConfirmSubmit(false);
      if (focusError(error)) return;
      if (error instanceof ApiError && error.candidateSlots?.length) setTab('approvers');
      setResult({ success: false, action: t('gr.submitReview'), message: t('gr.result.failure.submit', { number: doc.data?.documentNumber }), error });
    },
  });
  useEffect(() => {
    if (!formDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [formDirty]);
  const closeResult = useCallback(() => {
    setResult(null);
    if (location.state?.prResult) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location, navigate]);
  const pickable = creating || Boolean(doc.data?.canSubmit);
  const candidatePath = creating ? `/goods-receipts/new/candidates?grrId=${grrId}` : `/goods-receipts/${id}/candidates?version=${doc.data?.version}`;
  const reviewerCheck = useSelectedPerson(candidatePath, assignees.reviewer.id, pickable, 'reviewers');
  const approverCheck = useSelectedPerson(candidatePath, assignees.approver.id, pickable, 'approvers');
  // GR09: a GRR that can no longer source a PNK (already has one, not approved…) keeps the page header with the way back to the
  // GRR list; never jumps to the existing PNK. 403/404 stay the shared error pages.
  const forbidden = doc.error instanceof ApiError && (doc.error.status === 403 || doc.error.status === 404);
  if (creating && doc.error && !forbidden) return <DetailPageLayout title={t('gr.create')} error={doc.error} onBack={onBack} backLabel={t('grr.title')}
    breadcrumbs={<GrBreadcrumbs current={t('gr.create')} onList={onBack} />} />;
  if (!me.data || !doc.data) return <DetailPageLayout title={t(creating ? 'gr.create' : 'gr.title')} loading error={doc.error ?? me.error}
    onBack={creating ? onBack : undefined} backLabel={creating ? t('grr.title') : undefined} />;
  const d = doc.data;
  const status = d.approvalStatus;
  const waiting = status === 'WAITING_FOR_REVIEW' || status === 'WAITING_FOR_APPROVE';
  const completed = status === 'APPROVED';
  const activeStep = completed ? 3 : status === 'WAITING_FOR_APPROVE' ? 2 : status === 'WAITING_FOR_REVIEW' ? 1 : 0;
  const editable = creating || d.canDeclareDetails || d.canReview;
  const canPick = creating || d.canSubmit;
  const leave = () => formDirty ? setDiscard(true) : onBack();
  const lineById = new Map(d.lines.map(line => [line.id, line as unknown as GrLine]));
  const missingCount = d.details.filter(row => missingSerial(lineById.get(row.lineId), edits.get(row.id)?.serialNumber ?? row.serialNumber)).length;
  const openAction = (next: DocAction) => {
    // Workflow actions run on saved data: unsaved details or dossier edits block first, except Xem xét (sends the details) and
    // Gửi xem xét (GR10: saves details and dossier with the submit). A dossier upload in progress always waits.
    const sends = next === 'review' || next === 'submit';
    if (!creating && (dirty || descriptionDirty) && !sends) { setBlocked('details'); return; }
    if (!creating && (dossier.pending || (dossier.dirty && next !== 'submit'))) { setBlocked('dossier'); return; }
    if (next === 'submit') {
      setSubmitAttempt(true);
      const empty = !assignees.reviewer.id ? 'gr-reviewer' : !assignees.approver.id ? 'gr-approver' : '';
      if (empty) { setTab('approvers'); setTimeout(() => document.getElementById(empty)?.focus(), 50); return; }
      setConfirmSubmit(true);
      return;
    }
    setAction({ action: next, assignee: d.assignedApproverName, context: { version: d.version, round: d.approvalRound ?? 0,
      step: status === 'WAITING_FOR_REVIEW' ? 'REVIEW' : status === 'WAITING_FOR_APPROVE' ? 'APPROVAL' : ['DRAFT', 'REJECTED'].includes(status) ? 'CREATE' : 'CLOSED' } });
  };
  // GR05 (BA11): Người xem xét / Người duyệt are chosen in their workflow card, under the field label (Common approver slot).
  const picker = (slot: 'reviewer' | 'approver') => <PersonPickerField fieldId={`gr-${slot}`} label={t(`gr.${slot}`)} required
    pageType={slot === 'reviewer' ? 'reviewers' : 'approvers'} path={candidatePath} id={assignees[slot].id} name={assignees[slot].name}
    helperText={t('common.requiredToSubmit')}
    error={submitAttempt && !assignees[slot].id ? t(slot === 'reviewer' ? 'gr.reviewerRequired' : 'po.approverRequired') : undefined}
    onChange={(personId, name) => setAssignees(previous => ({ ...previous, [slot]: { id: personId, name } }))} />;
  // GR11: the role of the person just picked, as the PR approver card (Common selected-person check).
  const picked = { reviewer: reviewerCheck.data?.role, approver: approverCheck.data?.role };
  const round = d.approvalRound ?? d.nodes?.[0]?.round;
  const steps = STEPS.map((key, index) => {
    const node = d.nodes?.find(n => n.step === key && n.round === round);
    const state: WorkflowStepState = index === 0 ? status === 'DRAFT' ? 'creating' : 'completed'
      : node?.invalidatedAt ? 'future' : node?.result === 'REJECTED' ? 'rejected' : node?.result === 'APPROVED' ? 'completed'
      : waiting && index === activeStep ? 'pending' : 'future';
    return {
      key, label: t(`pr.step.${key}`), state,
      details: () => <>
        <WorkflowCardField person label={t(index === 0 ? 'gr.createdBy' : index === 1 ? 'gr.reviewer' : 'gr.approver')} alignControl={canPick}
          control={canPick && index > 0 ? picker(index === 1 ? 'reviewer' : 'approver') : undefined}
          value={index === 0 ? d.createdByName : node?.actorName ?? node?.assigneeName} />
        <WorkflowCardField label={t('pr.workflowRole')} value={index === 0 ? d.creatorRole : canPick ? picked[index === 1 ? 'reviewer' : 'approver'] : node?.assigneeRoleLabel} />
        <WorkflowCardField label={t(index === 0 ? 'pr.createdAt' : 'pr.processedAt')}
          value={index === 0 && d.createdAt ? fmtDate(d.createdAt) : node?.actedAt ? fmtDate(node.actedAt) : null} />
        {waiting && index === activeStep && d.pendingAssigneeEligible === false &&
          <Alert severity="warning" sx={{ py: 0 }}>{t('doc.assigneeIneligible', { reassign: d.canReassign ? t('doc.orReassign') : '', recall: d.canRecall ? t('doc.orRecall') : '' })}</Alert>}
      </>,
      status: <StatusChip label={t(node?.invalidatedAt ? 'pr.invalidated' : state === 'completed' ? `pr.stepDone.${key}` : `pr.stepState.${state}`)}
        tone={node?.invalidatedAt ? 'muted' : stepTones[state]} />,
      action: state === 'rejected' && d.rejection
        ? <Button variant="outlined" startIcon={<InfoOutlined />} onClick={() => setReason(d.rejection ?? null)}>{t('pr.viewReason')}</Button>
        : d.canReassign && state === 'pending' && index > 0
          ? <Button variant="outlined" startIcon={<SwapHoriz />} onClick={() => openAction('reassign')}>{t('doc.reassign')}</Button> : undefined,
    };
  });
  // COMMON-DOC-FOOTER-001: Hủy bỏ (editing) or Quay lại (view) → Hủy chứng từ → Thu hồi → Lưu → Gửi → Từ chối → Xem xét → Duyệt;
  // both navigation buttons leave through the dirty guard (`leave`). Lưu stays outlined (BA-C3-03); Gửi/Xem xét/Duyệt is the step.
  const footer = creating ? <DocumentFooter
    navigation={<ActionButton action="cancel" disabled={create.isPending} onClick={leave}>{t('common.cancel')}</ActionButton>}
    compose={<>
      <ActionButton action="save" variant="outlined" disabled={create.isPending || dossier.pending} onClick={() => create.mutate(false)}>{t('doc.save')}</ActionButton>
      <ActionButton action="submit" disabled={create.isPending || dossier.pending} onClick={() => openAction('submit')}>{t('gr.submitReview')}</ActionButton>
    </>} /> : <DocumentFooter
    navigation={d.canDeclareDetails
      ? <ActionButton action="cancel" disabled={save.isPending || submit.isPending} onClick={leave}>{t('common.cancel')}</ActionButton>
      : <ActionButton action="back" disabled={save.isPending} onClick={leave}>{t('common.goBack')}</ActionButton>}
    leave={<>
      {d.canCancel && <ActionButton action="void" onClick={() => openAction('cancel')}>{t('doc.cancel')}</ActionButton>}
      {d.canRecall && <ActionButton action="recall" onClick={() => openAction('recall')}>{t('doc.recall')}</ActionButton>}
    </>}
    compose={<>
      {d.canDeclareDetails && <ActionButton action="save" variant="outlined" disabled={!formDirty || save.isPending || dossier.pending}
        onClick={() => save.mutate()}>{t('doc.save')}</ActionButton>}
      {d.canSubmit && <ActionButton action="submit" disabled={submit.isPending || dossier.pending} onClick={() => openAction('submit')}>{t('gr.submitReview')}</ActionButton>}
    </>}
    workflow={<>
      {d.canReject && <ActionButton action="reject" onClick={() => openAction('reject')}>{t('doc.reject')}</ActionButton>}
      {d.canReview && <ActionButton action="confirm" onClick={() => openAction('review')}>{t('gr.review')}</ActionButton>}
      {d.canDecide && <ActionButton action="confirm" onClick={() => openAction('approve')}>{t('doc.approve')}</ActionButton>}
    </>} />;
  const price = d.finance as GrrHeaderFinance | null | undefined;
  const nextStatus: Partial<Record<DocAction, string>> = { submit: 'WAITING_FOR_REVIEW', review: 'WAITING_FOR_APPROVE', approve: 'APPROVED',
    recall: 'DRAFT', reject: 'REJECTED', cancel: 'CANCELED' };
  return <>
    <DetailPageLayout title={t(creating ? 'gr.create' : 'gr.title')} documentNumber={d.documentNumber || undefined}
      onBack={creating ? leave : () => onBack()} backLabel={t(creating ? 'grr.title' : 'gr.backToList')}
      breadcrumbs={<GrBreadcrumbs current={creating ? t('gr.create') : d.documentNumber} onList={creating ? leave : onBack} />} naturalFlow
      status={creating ? undefined : <ApprovalStatusChip status={status} prominent />} footer={footer}>
      <DocumentWorkflowStepper steps={steps} />
      <DetailTabs compact value={tab} onChange={setTab}
        below={tab !== 'details' ? <GrrLineGrid lines={(d.lines as unknown as GrLine[]).map(line => ({ sourceLineId: line.id, ref: line.ref, prId: line.prId,
          partNumber: line.partNumber, productName: line.productName, uom: line.uom, quantity: line.quantity, finance: line.finance ?? undefined }))}
          lineAction={creating ? undefined : line => <LineTraceButton entry="GR" id={line.sourceLineId} compact
            partNumber={line.partNumber} productName={line.productName} reference={d.documentNumber} />}
          price={price ? { type: d.purchaseType as PurchaseType, decimals: price.currencyDecimalPlaces, editable: false } : undefined} /> : undefined}
        tabs={[
          { key: 'general', label: t('gr.tabGeneral'), content: <GrGeneral d={d} description={(creating || d.canDeclareDetails) && <DescriptionInput id="gr-description" value={description}
            onChange={setDescription} disabled={create.isPending || save.isPending || submit.isPending} />} /> },
          { key: 'details', label: t('gr.tabDetails'), invalid: fieldError !== undefined, keepMounted: true,
            content: <DetailsTab d={d} editable={editable} edits={edits} fieldError={fieldError} onChange={(detailId, field, value) => {
              setFieldError(undefined);
              setEdits(previous => {
                const next = new Map(previous);
                const row = d.details.find(item => item.id === detailId)!;
                const change = { ...next.get(detailId), [field]: value };
                if (FIELDS.every(key => (change[key] ?? saved(row, key)) === saved(row, key))) next.delete(detailId); else next.set(detailId, change);
                return next;
              });
            }} /> },
          { key: 'dossier', label: t('pr.dossier'), content: <DocumentDossierPanel model={dossier} saving={dossierSave.isPending || create.isPending}
            onSave={creating || d.canDeclareDetails ? undefined : () => dossierSave.mutate()} onResult={setResult} /> },
          { key: 'approvers', label: t('pr.approvers'), invalid: submitAttempt && canPick && (!assignees.reviewer.id || !assignees.approver.id),
            content: <DocumentWorkflowNodes compact steps={steps.map(step => ({ ...step, details: step.details() }))} /> },
          { key: 'notes', label: t('pr.notes'), hidden: creating, content: <PrNotes basePath="/goods-receipts" id={id} notes={d.notes ?? []} nextCursor={d.notesCursor} onSaved={() => void doc.refetch()} /> },
          { key: 'history', label: t('pr.history'), hidden: creating, content: <DocumentRecordList key={`${id}-${d.version}`} path={`/goods-receipts/${id}/history`} items={d.history}
            nextCursor={d.historyCursor} render={history => <Stack sx={{ pb: history.length ? 1 : 0 }}><DocumentHistoryTable history={history} actionLabels="gr.historyAction" /></Stack>} /> },
        ]} />
    </DetailPageLayout>
    {router && <RouteDiscardGuard dirty={formDirty} pending={save.isPending || create.isPending || dossier.pending || dossierSave.isPending}
      allowNavigation={() => allowNavigation.current} />}
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => { allowNavigation.current = true; onBack(); }} />}
    {reason && <DocumentActivityDialog title={t('pr.viewReason')} entry={reason} onClose={() => setReason(null)} />}
    {blocked && <FormDialog title={t(blocked === 'details' ? 'gr.unsavedDetails' : 'prDossier.dirty')} closeLabel={t('prDossier.continueEditing')}
      submitLabel={t('common.discard')} submitAction="delete" pageGuardsNavigation canSubmit pending={false} error={null}
      onClose={() => setBlocked(null)} onSubmit={() => { if (blocked === 'details') { setEdits(new Map()); setDescription(savedDescription); } else dossier.revert(); setBlocked(null); }}>
      {t(blocked === 'details' ? 'gr.unsavedDetailsHint' : 'prDossier.workflowWarning')}
    </FormDialog>}
    {confirmSubmit && <FormDialog title={t('gr.submitReview')} description={d.documentNumber || d.source.documentNumber} submitAction="submit" submitLabel={t('gr.submitReview')}
      pending={submit.isPending || create.isPending} error={null} canSubmit onClose={() => setConfirmSubmit(false)}
      onSubmit={() => creating ? create.mutate(true) : submit.mutate()}>
      <Stack spacing={1.5}>
        <Typography variant="body2">{t('gr.submitConfirm', { reviewer: assignees.reviewer.name, approver: assignees.approver.name })}</Typography>
        {missingCount > 0 && <Alert severity="warning">{t('gr.submitMissing', { count: missingCount })}</Alert>}
      </Stack>
    </FormDialog>}
    {result && <ActionResultDialog result={result} onClose={closeResult} />}
    {action && <DocActionDialog basePath={`/goods-receipts/${id}`} action={action.action} context={action.context}
      hintNamespace="gr" currentAssignee={action.assignee} currentAssigneeId={d.assignedApproverId}
      contextChanged={action.context.version !== d.version || action.context.round !== (d.approvalRound ?? 0)}
      document={{ type: t('gr.title'), number: d.documentNumber }}
      extension={action.action === 'review' ? { body: { details: body() }, valid: true, dirty: false,
        content: missingCount > 0 ? <Alert severity="warning">{t('gr.reviewMissing', { count: missingCount })}</Alert> : null }
        : undefined}
      onReload={action.action === 'reassign' ? async () => {
        const fresh = (await doc.refetch({ throwOnError: true })).data;
        if (!fresh?.canReassign || fresh.approvalStatus !== status || (fresh.approvalRound ?? 0) !== action.context.round) return false;
        setAction({ ...action, assignee: fresh.assignedApproverName, context: { ...action.context, version: fresh.version } });
        return true;
      } : undefined}
      onClose={() => setAction(null)}
      onDone={() => { setAction(null); refresh(); void qc.invalidateQueries({ queryKey: ['pr-notifications'] }); }}
      onResult={outcome => {
        setAction(null);
        if (!outcome.success && focusError(outcome.error)) return;
        setResult(outcome.success ? { ...outcome, action: t(`doc.history.${action.action.toUpperCase()}`), message: t(`gr.result.success.${action.action}`, { number: d.documentNumber }),
          status: nextStatus[action.action] ? t('pr.resultStatus', { status: t(`status.${nextStatus[action.action]}`) }) : undefined }
          : { ...outcome, action: t(`doc.history.${action.action.toUpperCase()}`), message: t(`gr.result.failure.${action.action}`, { number: d.documentNumber }) });
      }} />}
  </>;
}

/**
 * `/goods-receipts` list, `/goods-receipts/:id` Common Document page (INV2.7). `/goods-receipts/new?grrId=` is the Create form opened by
 * Tạo PNK on a List ĐNNK row (GR-CREATE-01); without a source it goes to the eligible ĐNNK list.
 */
export function GoodsReceiptsPage({ initialId }: { initialId?: number } = {}) {
  const navigate = useNavigate();
  const { search, key } = useLocation();
  if (initialId === undefined) return <GrList />;
  if (initialId === 0) {
    const grrId = Number(new URLSearchParams(search).get('grrId'));
    if (!grrId) return <Navigate to={GR_SOURCES} replace />;
    return <GrDetailPage key={`new-${grrId}`} id={0} grrId={grrId} onBack={() => key !== 'default' ? navigate(-1) : navigate(GR_SOURCES)} />;
  }
  return <GrDetailPage key={initialId} id={initialId} onBack={() => navigate(`/goods-receipts${search}`)} />;
}
