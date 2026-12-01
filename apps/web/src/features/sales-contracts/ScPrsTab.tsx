import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Box, Link, Stack } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { ApprovalStatusChip, DataTable } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { formatDocumentDate } from '../../shared/utils/document-date';
import { useServerList } from '../../shared/utils/server-list';
import { pagePath } from '../../shared/navigation';

interface PrRow {
  id: number; documentNumber: string; name: string | null; category: string; requesterName: string; requisitionDate: string | null;
  requiredDate: string | null; total: string | null; currencyCode: string | null; currencyDecimalPlaces: number | null;
  approvalStatus: string; assignedApproverName: string | null;
}

/**
 * PRs of this contract (P6): the PR list API filtered by sales_contract_id, paged on the server under PR.VIEW and its
 * Data Scope. "Tạo PR" (canCreatePr) opens the PR create page with this contract chosen and locked; no line is copied.
 */
export function ScPrsTab({ contractId, documentNumber, canCreate }: { contractId: number; documentNumber: string; canCreate: boolean }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [page, setPage] = useState({ page: 0, pageSize: 25 });
  const params = useMemo(() => new URLSearchParams({ salesContractId: String(contractId), page: String(page.page + 1), size: String(page.pageSize) }), [contractId, page]);
  const prs = useServerList<PrRow>('/purchase-requisitions', params);
  // A value the PR does not have yet reads as a muted dash, not as data.
  const dash = <Box component="span" sx={{ color: 'text.disabled' }}>—</Box>;
  const date = (v: string | null) => (v ? formatDocumentDate(v, i18n.language) : dash);
  const columns: GridColDef<PrRow>[] = [
    { field: 'documentNumber', headerName: t('scDoc.prCode'), width: 160, sortable: false,
      renderCell: p => <Link component={RouterLink} to={pagePath('purchaseRequisitions', p.row.id)}>{p.value}</Link> },
    { field: 'name', headerName: t('scDoc.prName'), flex: 1, minWidth: 180, sortable: false, renderCell: p => p.value || dash },
    { field: 'category', headerName: t('pr.category'), width: 110, sortable: false, valueFormatter: (v: string) => t(`category.${v}`) },
    { field: 'requesterName', headerName: t('scDoc.prRequester'), width: 160, sortable: false },
    { field: 'requisitionDate', headerName: t('scDoc.prDate'), width: 120, sortable: false, renderCell: p => date(p.value) },
    { field: 'requiredDate', headerName: t('scDoc.prRequired'), width: 120, sortable: false, renderCell: p => date(p.value) },
    { field: 'total', headerName: t('scDoc.prTotal'), width: 150, type: 'number', sortable: false,
      renderCell: p => (p.value == null ? dash : displayDocumentNumber(String(p.value), i18n.language, p.row.currencyDecimalPlaces ?? 0, true)) },
    { field: 'currencyCode', headerName: t('scDoc.prCurrency'), width: 90, sortable: false },
    { field: 'approvalStatus', headerName: t('common.status'), width: 150, sortable: false, renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { field: 'assignedApproverName', headerName: t('scDoc.prAssignee'), width: 170, sortable: false, renderCell: p => p.value || dash },
  ];
  const createPath = `${pagePath('purchaseRequisitions')}/new?` + new URLSearchParams({ salesContractId: String(contractId), salesContractNumber: documentNumber });
  return <Stack spacing={1.5}>
    {canCreate && <ActionButton action="add" onClick={() => navigate(createPath)} sx={{ alignSelf: 'flex-end' }}>{t('scDoc.createPr')}</ActionButton>}
    <DataTable rows={prs.data?.items ?? []} rowCount={prs.data?.total ?? 0} columns={columns} loading={prs.isFetching} error={prs.error}
      paginationMode="server" paginationModel={page} onPaginationModelChange={setPage} emptyHint={t('sc.noPrs')} disableColumnFilter />
  </Stack>;
}
