import { GirDetailView } from './GirDetailView';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AddOutlined from '@mui/icons-material/AddOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { DataTable, ApprovalStatusChip, DetailPageLayout, FilterToolbar, GridText,
  ListPageLayout, PageBreadcrumbs, rowActionColumn } from '../../shared/components';
import { fmtDay } from '../../shared/utils/format';
import { SearchInput } from '../../shared/components/SearchInput';
import { useListParams } from '../../shared/utils/list-params';
import { useMe } from '../identity';
import { ExecutionChip } from './ExecutionChip';
import { GirEditor, type GirCreateSource } from './GirEditor';
import { type GiSourceLine, GirRow } from './types';
import { useListLeaveAction } from '../procurement';
import { GiWarehouseDialog } from './GiWarehouseDialog';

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
  const { params, get, filter, onPage, onSort, paginationModel, reset, search, setSearch, applied, searching } = useListParams();
  const mine = get('assignedToMe') === 'true';
  const list = useQuery({ queryKey: ['girs', mine], queryFn: () => api<GirRow[]>(`/goods-issue-requests?assignedToMe=${mine}`) });
  const canCreateGi = ['GI.VIEW', 'GI.CREATE', 'GIR.VIEW'].every(permission => me.data?.permissions.includes(permission));
  const eligibleGi = get('eligibleFor') === 'GI';
  const sources = useQuery({ queryKey: ['gi-sources'], enabled: canCreateGi,
    queryFn: () => api<GiSourceLine[]>('/goods-issues/sources') });
  const eligibleIds = new Set((sources.data ?? []).map(source => source.requestId));
  const leave = useListLeaveAction({ kind: 'gir', path: 'goods-issue-requests', listKey: 'girs' });
  const path = (id: number) => `/goods-issue-requests/${id}${params.size ? `?${params}` : ''}`;
  const keyword = applied.toLocaleLowerCase();
  const rows = (list.data ?? []).filter(row => (!eligibleGi || eligibleIds.has(row.id)) && (!get('status') || row.approvalStatus === get('status'))
    && (!get('category') || row.category === get('category')) && (!get('execution') || row.executionStatus === get('execution'))
    && (!keyword || [row.documentNumber, row.salesContractNumber].some(value => value?.toLocaleLowerCase().includes(keyword))));
  const columns: GridColDef<GirRow>[] = [
    { field: 'documentNumber', headerName: t('gir.documentCode'), width: 157, renderCell: p => <GridText value={p.value} to={path(p.row.id)} tabIndex={p.tabIndex} /> },
    { field: 'approvalStatus', headerName: t('common.status'), width: 116, renderCell: (p) => <ApprovalStatusChip status={p.value} /> },
    { field: 'salesContractNumber', headerName: t('gir.contractCode'), width: 158, renderCell: p => <GridText value={p.value ?? '—'} tabIndex={p.tabIndex} /> },
    { field: 'warehouseGroupName', headerName: t('nav.warehouseGroups'), width: 132, flex: 1, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'category', headerName: t('pr.category'), width: 89, valueFormatter: (v: string) => t(`category.${v}`) },
    { field: 'executionStatus', headerName: t('gir.execution'), width: 145, renderCell: ({ value, row }) => <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', height: '100%' }}>
      <ExecutionChip status={value} />{row.lineCount ? <Typography variant="caption" title={t('gir.fulfilledLines')}>{row.fulfilledLineCount ?? 0}/{row.lineCount}</Typography> : null}
    </Stack> },
    { field: 'createdAt', headerName: t('pr.createdAt'), width: 108, valueFormatter: fmtDay },
    { field: 'assignedApproverName', headerName: t('gr.approver'), flex: 1, minWidth: 140 },
    rowActionColumn<GirRow>(t('common.actions'), row => [
      { key: 'view', label: t('common.viewDetail'), icon: VisibilityOutlined, group: 'view', onClick: () => navigate(path(row.id)) },
      ...(eligibleIds.has(row.id) ? [{ key: 'createGi', label: t('gi.create'), icon: AddOutlined, group: 'create' as const,
        onClick: () => setIssueFrom(row.id) }] : []),
      ...leave.actions(row),
    ], row => row.documentNumber),
  ];
  const canCreate = ['GIR.CREATE', 'SALES_CONTRACT.VIEW', 'PR.VIEW'].every(permission => me.data?.permissions.includes(permission));
  return <ListPageLayout fill title={t('nav.goodsIssueRequests')} error={list.error ?? sources.error}
    breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.warehouseOps') }, { label: t('nav.goodsIssueRequests') }]} />}
    actions={canCreate && <Button component={Link} to="/sales-contracts?status=ACTIVE" variant="contained" startIcon={<AddOutlined />}>
      {t('gir.create')}
    </Button>}
    toolbar={<FilterToolbar refreshing={list.isFetching || sources.isFetching} onRefresh={() => {
      reset();
      if (!mine) void list.refetch();
      if (canCreateGi) void sources.refetch();
    }}>
        <SearchInput label={t('common.search')} placeholder={t('gir.search')} value={search} onChange={setSearch} sx={{ width: 210 }} />
        {[
          { key: 'status', label: 'common.status', ns: 'status', values: ['DRAFT', 'WAITING_FOR_APPROVE', 'APPROVED', 'REJECTED', 'CANCELED'] },
          { key: 'category', label: 'pr.category', ns: 'category', values: ['SALES_GOODS', 'MATERIAL'] },
          { key: 'execution', label: 'gir.execution', ns: 'execution', values: ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] },
        ].map(({ key, label, ns, values }) => <TextField key={key} select size="small" label={t(label)} value={get(key) || 'all'}
          onChange={event => filter(key, event.target.value === 'all' ? '' : event.target.value)} sx={{ width: 125 }}>
          <MenuItem value="all">{t('common.all')}</MenuItem>
          {values.map(value => <MenuItem key={value} value={value}>{t(`${ns}.${value}`)}</MenuItem>)}
        </TextField>)}
        <FormControlLabel control={<Checkbox checked={mine} onChange={e => filter('assignedToMe', e.target.checked ? 'true' : '')} />} label={t('doc.waitingForMe')} />
        {canCreateGi && <FormControlLabel control={<Checkbox checked={eligibleGi}
          onChange={event => filter('eligibleFor', event.target.checked ? 'GI' : '')} />} label={t('gi.eligibleSource')} />}
      </FilterToolbar>}>
    <DataTable tableId="goodsIssueRequests" rows={rows} columns={columns} loading={list.isLoading || searching || (eligibleGi && sources.isLoading)}
      paginationModel={paginationModel} onPaginationModelChange={onPage}
      sortModel={get('sort') ? [{ field: get('sort'), sort: get('dir') === 'asc' ? 'asc' : 'desc' }] : []}
      onSortModelChange={model => onSort(model[0]?.field, model[0]?.sort ?? undefined)}
      emptyHint={eligibleGi ? t('gi.noEligibleSource') : applied || get('status') || get('category') || get('execution') || mine ? t('common.noResults') : t('gir.empty')}
      onRowClick={(p, event) => { if (!(event.target as HTMLElement).closest('a,button')) navigate(path(Number(p.id))); }} />
    {leave.dialogs}
    {issueFrom && <GiWarehouseDialog requestId={issueFrom} sourceList={params.size ? `?${params}` : ''} onClose={() => setIssueFrom(undefined)} />}
  </ListPageLayout>;
}
