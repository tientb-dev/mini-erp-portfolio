import { GirDetailView } from './GirDetailView';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AddOutlined from '@mui/icons-material/AddOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { DataTable, ApprovalStatusChip, DetailPageLayout, FilterToolbar, FilterToolbarItem, GridText, StatusFilterSelect,
  ListPageLayout, rowActionColumn } from '../../shared/components';
import { fmtDay } from '../../shared/utils/format';
import { SearchInput } from '../../shared/components/SearchInput';
import { useListParams } from '../../shared/utils/list-params';
import { useMe } from '../identity';
import { ExecutionChip } from './ExecutionChip';
import { GirEditor, type GirCreateSource } from './GirEditor';
import { GirRow } from './types';
import { useListLeaveAction } from '../procurement';
import { GiWarehouseDialog } from './GiWarehouseDialog';

const SORTS = ['documentNumber', 'approvalStatus', 'warehouseGroupName', 'category', 'executionStatus', 'createdAt', 'assignedApproverName'];
const FILTERS = [
  { key: 'status', label: 'common.status', ns: 'status', values: ['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'], width: 160 },
  { key: 'category', label: 'pr.category', ns: 'category', values: ['SALES_GOODS', 'MATERIAL'], width: 150 },
  { key: 'execution', label: 'gir.execution', ns: 'execution', values: ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'], width: 160 },
];

export function GoodsIssueRequestsPage({ initialId }: { initialId?: number } = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const goToContracts = () => navigate('/sales-contracts?status=ACTIVE');
  if (initialId === 0) {
    const source = location.state as GirCreateSource | null;
    if (!source?.contract || !source.selected?.length) {
      return <DetailPageLayout title={t('gir.title')} onBack={goToContracts} notice={t('gir.chooseContractFirst')} />;
    }
    return <GirEditor source={source} onClose={goToContracts} />;
  }
  return initialId ? <GirDetailView id={initialId} onBack={() => navigate(`/goods-issue-requests${location.search}`)} /> : <GirList />;
}

function GirList() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const [issueFrom, setIssueFrom] = useState<number>();
  const { params, get, filter, onPage, onSort, paginationModel, sortModel, sort, dir, page, pageSize, refresh, search, setSearch, applied, searching, filtered } =
    useListParams({ sorts: SORTS });
  const canCreateGi = ['GI.VIEW', 'GI.CREATE', 'GIR.VIEW'].every(permission => me.data?.permissions.includes(permission));
  // COM2.3 (F2-01): search, filters, sort and paging on the server (COMMON-LIST-003); eligibility comes with each row.
  const filters = Object.fromEntries(FILTERS.map(({ key, values }) => [key, get(key, values)]));
  const eligibleGi = get('eligibleFor', ['GI']) === 'GI';
  const mine = get('assignedToMe') === 'true';
  const query = new URLSearchParams({ page: String(page + 1), size: String(pageSize) });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (mine) query.set('assignedToMe', 'true');
  if (eligibleGi) query.set('eligibleFor', 'GI');
  if (applied) query.set('q', applied);
  if (sort) {
    query.set('sort', sort);
    query.set('dir', dir);
  }
  const list = useQuery({
    queryKey: ['girs', query.toString()], enabled: !searching, placeholderData: keepPreviousData,
    queryFn: ({ signal }) => api<{ items: GirRow[]; total: number }>(`/goods-issue-requests?${query}`, { signal }),
  });
  const leave = useListLeaveAction({ kind: 'gir', path: 'goods-issue-requests', listKey: 'girs' });
  const path = (id: number) => `/goods-issue-requests/${id}${params.size ? `?${params}` : ''}`;
  const columns: GridColDef<GirRow>[] = [
    { field: 'documentNumber', headerName: t('gir.documentCode'), width: 157, renderCell: p => <GridText value={p.value} to={path(p.row.id)} tabIndex={p.tabIndex} /> },
    { field: 'approvalStatus', headerName: t('common.status'), width: 116, renderCell: (p) => <ApprovalStatusChip status={p.value} /> },
    // Not sortable: the number is hidden where the contract is not readable, so its order must not leak (COM2.3).
    { field: 'salesContractNumber', headerName: t('gir.contractCode'), width: 158, sortable: false, renderCell: p => <GridText value={p.value ?? '—'} tabIndex={p.tabIndex} /> },
    { field: 'warehouseGroupName', headerName: t('nav.warehouseGroups'), width: 132, flex: 1, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'category', headerName: t('pr.category'), width: 89, valueFormatter: (v: string) => t(`category.${v}`) },
    { field: 'executionStatus', headerName: t('gir.execution'), width: 145, renderCell: ({ value, row }) => <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', height: '100%' }}>
      <ExecutionChip status={value} />{row.lineCount ? <Typography variant="caption" title={t('gir.fulfilledLines')}>{row.fulfilledLineCount ?? 0}/{row.lineCount}</Typography> : null}
    </Stack> },
    { field: 'createdAt', headerName: t('pr.createdAt'), width: 108, valueFormatter: fmtDay },
    { field: 'assignedApproverName', headerName: t('gr.approver'), flex: 1, minWidth: 140 },
    rowActionColumn<GirRow>(t('common.actions'), row => [
      { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(path(row.id)) },
      ...(row.canCreateGi ? [{ key: 'createGi', label: t('gi.create'), icon: AddOutlined, group: 'create' as const,
        onClick: () => setIssueFrom(row.id) }] : []),
      ...leave.actions(row),
    ], row => row.documentNumber),
  ];
  const canCreate = ['GIR.CREATE', 'SALES_CONTRACT.VIEW', 'PR.VIEW'].every(permission => me.data?.permissions.includes(permission));
  return <ListPageLayout fill title={t('nav.goodsIssueRequests')} error={list.error}
    actions={canCreate && <Button component={Link} to="/sales-contracts?status=ACTIVE" variant="contained" startIcon={<AddOutlined />}>
      {t('gir.create')}
    </Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching} onRefresh={() => refresh(list.refetch)}>
        <SearchInput label={t('common.search')} placeholder={t('gir.search')} value={search} onChange={setSearch} maxLength={200}
          sx={{ flex: '1 1 240px', maxWidth: 360 }} />
        {FILTERS.map(({ key, label, ns, values, width }) => ns === 'category'
          ? <TextField key={key} select size="small" label={t(label)} value={filters[key] || 'all'}
            onChange={event => filter(key, event.target.value === 'all' ? '' : event.target.value)} sx={{ width }}>
            <MenuItem value="all">{t('common.all')}</MenuItem>
            {values.map(value => <MenuItem key={value} value={value}>{t(`${ns}.${value}`)}</MenuItem>)}
          </TextField>
          : <StatusFilterSelect key={key} label={t(label)} value={filters[key]} values={values} width={width}
            renderStatus={status => ns === 'status' ? <ApprovalStatusChip status={status} /> : <ExecutionChip status={status} />}
            onChange={value => filter(key, value)} />)}
        <FilterToolbarItem>
          <FormControlLabel control={<Checkbox size="small" checked={mine} onChange={e => filter('assignedToMe', e.target.checked ? 'true' : '')} />} label={t('doc.waitingForMe')} />
          {canCreateGi && <FormControlLabel control={<Checkbox size="small" checked={eligibleGi}
            onChange={event => filter('eligibleFor', event.target.checked ? 'GI' : '')} />} label={t('gi.eligibleSource')} />}
        </FilterToolbarItem>
      </FilterToolbar>}>
    <DataTable fill tableId="goodsIssueRequests" rows={list.error ? [] : list.data?.items ?? []} columns={columns}
      loading={list.isFetching || searching} error={list.error}
      paginationMode="server" sortingMode="server" rowCount={list.error ? 0 : list.data?.total ?? 0}
      paginationModel={paginationModel} onPaginationModelChange={onPage}
      sortModel={sortModel} onSortModelChange={model => onSort(model[0]?.field, model[0]?.sort ?? '')}
      emptyHint={eligibleGi ? t('gi.noEligibleSource') : filtered ? t('common.emptyFiltered') : t('gir.empty')}
      onRowClick={(p, event) => { if (!(event.target as HTMLElement).closest('a,button')) navigate(path(Number(p.id))); }} />
    {leave.dialogs}
    {issueFrom && <GiWarehouseDialog requestId={issueFrom} sourceList={params.size ? `?${params}` : ''} onClose={() => setIssueFrom(undefined)} />}
  </ListPageLayout>;
}
