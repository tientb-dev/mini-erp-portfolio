import { MouseEvent, useEffect, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Stack, TextField, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { ActionResultDialog, DataTable, FormDialog, GridText, ListPageLayout, rowActionColumn } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import Block from '@mui/icons-material/Block';
import AddOutlined from '@mui/icons-material/AddOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { GirSourcePicker } from '../outbound';
import { ActionButton } from '../../shared/components/ActionButton';
import { pagePath } from '../../shared/navigation';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { fmtDate, fmtDay } from '../../shared/utils/format';
import { useMe } from '../identity';
import { ScEditor } from './ScEditor';
import { ISO_DATE, SC_STATUSES, ScListFilters } from './ScListFilters';
import { ScStatusChip } from './ScStatusChip';
import { rememberListSearch, ScRow } from './types';
import { useListParams } from '../../shared/utils/list-params';

/** `/sales-contracts` lists, `/sales-contracts/new` creates (`initialId` 0), `/sales-contracts/:id` opens one contract. */
export function SalesContractsPage({ initialId }: { initialId?: number } = {}) {
  return initialId === undefined ? <ScListView /> : <ScEditor id={initialId} />;
}

const SORTS = ['documentNumber', 'contractDate', 'createdAt'];
const DEFAULT_SORT = { field: 'createdAt', dir: 'desc' } as const;
const toDetail = (id: number) => pagePath('salesContracts', id);

/**
 * COMMON-LIST-001/002: search, filters, date range, sort and page run on the server and live in the URL, so they survive
 * opening a contract and coming back. The row menu includes the outbound source action for eligible users.
 */
function ScListView() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const state = useListParams({ sorts: SORTS, defaultSort: DEFAULT_SORT });
  const narrow = useMediaQuery('(max-width:599.95px)');
  const can = (p: string) => Boolean(me.data?.permissions.includes(p));
  const manage = can('SALES_CONTRACT.CREATE');
  const canIssue = can('GIR.CREATE') && can('GIR.VIEW') && can('PR.VIEW');
  const [issueSource, setIssueSource] = useState<ScRow | null>(null);
  const [cancelRow, setCancelRow] = useState<ScRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [result, setResult] = useState<ActionResult | null>(null);
  const qc = useQueryClient();

  useEffect(() => { rememberListSearch(location.search); }, [location.search]);

  const from = state.get('contractDateFrom', ISO_DATE);
  const to = state.get('contractDateTo', ISO_DATE);
  const invalidRange = Boolean(from && to && from > to);
  // URL (COMMON-LIST-003) → API names of this endpoint (pageSize, order).
  const query = new URLSearchParams({ page: String(state.page + 1), pageSize: String(state.pageSize) });
  const filters = { status: state.get('status', SC_STATUSES), responsibleSalesUserId: state.get('responsibleSalesUserId', /^\d+$/),
    customerId: state.get('customerId', /^\d+$/), contractDateFrom: from, contractDateTo: to, q: state.applied };
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (state.sort) {
    query.set('sort', state.sort);
    query.set('order', state.dir);
  }
  const list = useQuery({
    queryKey: ['scs', query.toString()],
    queryFn: ({ signal }) => api<{ items: ScRow[]; total: number }>(`/sales-contracts?${query}`, { signal }),
    placeholderData: keepPreviousData, enabled: !invalidRange && !state.searching,
  });
  // BA-C3-09: Tạo ĐNXK only for rows the backend finds issuable (ACTIVE, scope, a PR line left); one request per page.
  const pageIds = (list.data?.items ?? []).map(row => row.id);
  const sources = useQuery({
    queryKey: ['gir-source-contracts', pageIds.join(',')],
    queryFn: ({ signal }) => api<number[]>(`/gir-source-contracts?ids=${pageIds.join(',')}`, { signal }),
    enabled: canIssue && pageIds.length > 0,
  });
  const issuable = new Set(sources.data ?? []);
  // Hủy chứng từ from the list: the detail's confirmation with the row the user saw (version); a stale row is refused (409).
  const cancel = useMutation({
    mutationFn: (row: ScRow) => api(`/sales-contracts/${row.id}/cancel`, { method: 'POST', body: JSON.stringify({ version: row.version, reason: cancelReason }) }),
    onSettled: (_data, error, row) => {
      setCancelRow(null);
      void qc.invalidateQueries({ queryKey: ['scs'] });
      void qc.invalidateQueries({ queryKey: ['sc', row.id] });
      // Same sentences as the detail (ScEditor).
      setResult(error ? { success: false, error, message: t('scDoc.result.cancelFailed', { number: row.documentNumber }) }
        : { success: true, message: t('scDoc.result.cancel', { number: row.documentNumber }) });
    },
  });
  // Filter options: candidates need SALES_CONTRACT.VIEW and customers CUSTOMER.VIEW; a filter without options is hidden.
  const salesUsers = useQuery({ queryKey: ['sc-responsible-sales-filter'], queryFn: () => api<{ id: number; fullName: string }[]>('/sales-contracts/responsible-sales-filter') });
  const customers = useQuery({ queryKey: ['customers'], queryFn: () => api<{ id: number; code: string; name: string }[]>('/customers'), enabled: can('CUSTOMER.VIEW') });

  const stop = (e: MouseEvent) => e.stopPropagation();
  const day = (v: string | null) => (v ? displayDocumentDate(v) : '');
  const columns: GridColDef<ScRow>[] = [
    {
      // On a phone the name moves under the code, so code, name, status fit without scrolling.
      field: 'documentNumber', headerName: t('scDoc.code'), width: 160, ...(narrow ? { flex: 1, minWidth: 140 } : {}),
      renderCell: (p) => (
        <Stack sx={{ justifyContent: 'center', height: '100%', minWidth: 0 }}>
          <Link component={RouterLink} to={toDetail(p.row.id)} onClick={stop} sx={{ fontWeight: 600, lineHeight: 1.4 }}>{p.value}</Link>
          {narrow && <Typography variant="body2" color="text.secondary" noWrap>{p.row.name}</Typography>}
        </Stack>
      ),
    },
    // COMMON-ROW-ACTION-001 (BA-C3-06): Mã → Trạng thái; the Thao tác column is the only sticky one.
    { field: 'status', headerName: t('common.status'), width: narrow ? 104 : 110, sortable: false, renderCell: (p) => <ScStatusChip status={p.value} /> },
    { field: 'externalNumber', headerName: t('scDoc.externalNumber'), width: 180, sortable: false, renderCell: (p) => <GridText value={p.value ?? ''} /> },
    { field: 'name', headerName: t('scDoc.name'), width: 280, flex: 2, sortable: false, renderCell: (p) => <GridText value={p.value} /> },
    { field: 'customerName', headerName: t('sc.customer'), width: 220, flex: 1.5, sortable: false, renderCell: (p) => <GridText value={p.value} /> },
    { field: 'responsibleSalesName', headerName: t('sc.responsibleSales'), width: 160, sortable: false, renderCell: (p) => <GridText value={p.value ?? ''} /> },
    { field: 'contractDate', headerName: t('scDoc.contractDate'), width: 130, valueFormatter: day },
    { field: 'expectedDeliveryDate', headerName: t('scDoc.expectedDeliveryDate'), width: 150, sortable: false, valueFormatter: day },
    { field: 'lineCount', headerName: t('sc.lineCount'), type: 'number', width: 80, sortable: false },
    { field: 'createdAt', headerName: t('scDoc.createdAt'), width: 120, renderCell: (p) => <Tooltip title={fmtDate(p.value)}><span>{fmtDay(p.value)}</span></Tooltip> },
    rowActionColumn<ScRow>(t('common.actions'), row => [
      { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(toDetail(row.id)) },
      ...(issuable.has(row.id) ? [{ key: 'issue', label: t('gir.issueForContract'), icon: AddOutlined,
        group: 'create' as const, onClick: () => setIssueSource(row) }] : []),
      ...(row.canCancel ? [{ key: 'cancel', label: t('doc.cancel'), icon: Block, group: 'leave' as const, destructive: true,
        onClick: () => { setCancelReason(''); setCancelRow(row); } }] : []),
    ], row => row.documentNumber),
  ];
  const open = (id: number, target: EventTarget) => {
    if ((target as HTMLElement).closest('a')) return; // the code link handles itself
    navigate(toDetail(id));
  };

  const toolbar = (
    <ScListFilters state={state} invalidRange={invalidRange} onRefresh={() => { if (sources.isEnabled) void sources.refetch(); state.refresh(list.refetch); }} refreshing={list.isFetching}
      salesOptions={salesUsers.data?.map((u) => ({ value: String(u.id), label: u.fullName }))}
      customerOptions={customers.data?.map((c) => ({ value: String(c.id), label: `${c.code}: ${c.name}` }))} />
  );
  const error = invalidRange ? new Error(t('scDoc.invalidRange')) : list.error;

  return (<>
    <ListPageLayout fill title={t('nav.salesContracts')} toolbar={toolbar} error={error}
      actions={manage && <ActionButton action="add" onClick={() => navigate(`${pagePath('salesContracts')}/new`)}>{t('sc.create')}</ActionButton>}>
      <DataTable tableId="salesContracts"
        fill rows={error ? [] : list.data?.items ?? []} rowCount={error ? 0 : list.data?.total ?? 0} columns={columns} loading={list.isFetching || list.isPlaceholderData || state.searching} error={list.error}
        emptyHint={t(state.filtered ? 'common.emptyFiltered' : manage ? 'scDoc.emptyCreate' : 'sc.empty')}
        paginationMode="server" sortingMode="server" disableColumnFilter
        // All columns stay rendered, so the sticky Thao tác column (right) is always present.
        columnBufferPx={2400}
        paginationModel={state.paginationModel} onPaginationModelChange={state.onPage}
        sortModel={state.sortModel} sortingOrder={['desc', 'asc']}
        onSortModelChange={(m) => state.onSort(m[0]?.field, m[0]?.sort ?? '')}
        onCellClick={(p, e) => open(Number(p.id), e.target)}
        onCellKeyDown={(p, e) => { if (e.key === 'Enter') open(Number(p.id), e.target); }}
        columnVisibilityModel={narrow ? { externalNumber: false, name: false, customerName: false, responsibleSalesName: false, contractDate: false,
          expectedDeliveryDate: false, lineCount: false, createdAt: false } : undefined}
        rowHeight={narrow ? 60 : undefined}
        sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' } }}
      />
    </ListPageLayout>
      {issueSource && <GirSourcePicker contract={issueSource} onClose={() => setIssueSource(null)} />}
      {cancelRow && <FormDialog title={t('scDoc.confirmCancel')} description={`${cancelRow.documentNumber} · ${cancelRow.name}`}
        submitLabel={t('scDoc.cancel')} submitAction="void" canSubmit={Boolean(cancelReason.trim())} pending={cancel.isPending} error={null}
        dirty={Boolean(cancelReason)} onClose={() => setCancelRow(null)} onSubmit={() => cancel.mutate(cancelRow)}>
        <Typography>{t('scDoc.cancelEffect')}</Typography>
        <TextField label={t('scDoc.cancelReason')} required multiline minRows={2} value={cancelReason} autoFocus
          slotProps={{ htmlInput: { maxLength: 4000 } }} onChange={e => setCancelReason(e.target.value)} />
      </FormDialog>}
      {result && <ActionResultDialog result={result} onClose={() => setResult(null)} />}
    </>
  );
}
