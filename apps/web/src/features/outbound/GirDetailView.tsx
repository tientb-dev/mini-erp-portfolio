import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { ApprovalStatusChip, DataTable, ErrorAlert, Field, PageHeader } from '../../shared/components';
import { fmtDate, num } from '../../shared/utils/format';
import { useMe } from '../identity';
import { DocAction, DocActionDialog, HistoryList } from '../workflow';
import { ExecutionChip } from './ExecutionChip';
import { CreateGiDialog } from './CreateGiDialog';
import { GiDetailView } from './GiDetailView';
import { GirDetail, GirLine } from './types';

export function GirDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const [tab, setTab] = useState(0);
  const [action, setAction] = useState<DocAction | null>(null);
  const [creatingGi, setCreatingGi] = useState(false);
  const [openGi, setOpenGi] = useState<number | null>(null);
  const gir = useQuery({ queryKey: ['gir', id], queryFn: () => api<GirDetail>(`/goods-issue-requests/${id}`) });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['gir', id] }); void qc.invalidateQueries({ queryKey: ['girs'] }); };
  if (openGi) return <GiDetailView id={openGi} onBack={() => { setOpenGi(null); refresh(); }} />;
  if (!gir.data || !me.data) return <ErrorAlert error={gir.error ?? me.error} />;
  const d = gir.data;
  const isCreator = d.createdBy === me.data.id;
  const isApprover = d.approvalStatus === 'WAITING_FOR_APPROVE' && d.assignedApproverId === me.data.id;
  const open = d.approvalStatus === 'APPROVED' && d.executionStatus !== 'COMPLETED';
  const actions = (
    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
      <Button onClick={onBack}>{t('gr.back')}</Button>
      {isCreator && ['DRAFT', 'REJECTED'].includes(d.approvalStatus) && <Button onClick={() => setAction('cancel')}>{t('doc.cancel')}</Button>}
      {isCreator && ['WAITING_FOR_APPROVE', 'APPROVED'].includes(d.approvalStatus) && d.executionStatus === 'NOT_STARTED' && <Button onClick={() => setAction('recall')}>{t('doc.recall')}</Button>}
      {isCreator && ['DRAFT', 'REJECTED'].includes(d.approvalStatus) && <Button variant="contained" onClick={() => setAction('submit')}>{t('doc.submit')}</Button>}
      {isApprover && <Button color="error" onClick={() => setAction('reject')}>{t('doc.reject')}</Button>}
      {isApprover && <Button variant="contained" onClick={() => setAction('approve')}>{t('doc.approve')}</Button>}
      {open && me.data.permissions.includes('GIR.COMPLETE') && <Button onClick={() => setAction('complete')}>{t('doc.complete')}</Button>}
      {open && d.canCreateGi && <Button variant="contained" onClick={() => setCreatingGi(true)}>{t('gi.create')}</Button>}
    </Stack>
  );
  const lineColumns: GridColDef<GirLine>[] = [
    { field: 'prNumber', headerName: t('gir.prLine'), width: 150 },
    { field: 'contractItem', headerName: t('gir.contractItem'), flex: 1, minWidth: 160, valueFormatter: (v: string | null) => v ?? '—' },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 150 },
    { field: 'quantity', headerName: t('gir.requested'), type: 'number', width: 110, valueGetter: (v: string) => num(v) },
    { field: 'committedQuantity', headerName: t('gir.committed'), type: 'number', width: 130, valueGetter: (v: string) => num(v) },
    { field: 'issuedQuantity', headerName: t('gir.issued'), type: 'number', width: 110, valueGetter: (v: string) => num(v) },
    { field: 'firstGoodsReceipt', headerName: t('gir.firstReceipt'), width: 190, sortable: false,
      valueGetter: (v: GirLine['firstGoodsReceipt'], row: GirLine) => v ? `${v.documentNumber} · ${v.warehouseCode}`
        : row.purchaseRequisitionLineId === null ? '—' : t('gir.notReceived') },
    { field: 'receivedQuantity', headerName: t('gir.received'), type: 'number' as const, width: 120 },
    { field: 'uom', headerName: t('product.uom'), width: 70 },
  ];
  return (
    <>
      <PageHeader title={`${t('gir.title')} ${d.documentNumber}`} action={actions} />
      <Paper>
        <Tabs value={tab} onChange={(_e, v: number) => setTab(v)} variant="scrollable" sx={{ px: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Tab label={t('gr.tabGeneral')} /><Tab label={t('gi.tabIssues')} /><Tab label={t('gr.tabApprovers')} />
        </Tabs>
        <Stack sx={{ p: 2 }} spacing={1.5}>
          {tab === 0 && (
            <>
              <Field label={t('common.status')}><ApprovalStatusChip status={d.approvalStatus} /></Field>
              <Field label={t('gir.execution')}><ExecutionChip status={d.executionStatus} /></Field>
              <Field label={t('pr.category')}>{t(`category.${d.category}`)}</Field>
              <Field label={t('gir.salesContract')}>{d.salesContractNumber}</Field>
              <Field label={t('inventory.warehouse')}>{d.warehouseCode}</Field>
              <Field label={t('gr.createdBy')}>{d.createdByName}, {fmtDate(d.createdAt)}</Field>
              <Field label={t('gr.approver')}>{d.assignedApproverName ?? '—'}</Field>
              {d.purpose && <Field label={t('gir.purpose')}>{d.purpose}</Field>}
              {d.completionReason && <Field label={t('gir.completionReason')}>{d.completionReason}</Field>}
              <Typography variant="body2" color="text.secondary">{t('gir.referenceHint')}</Typography>
              <DataTable rows={d.lines} columns={lineColumns} hideFooter />
            </>
          )}
          {tab === 1 && (d.goodsIssues.length
            ? d.goodsIssues.map((g) => (
                <Stack key={g.documentNumber} direction="row" spacing={2} sx={{ alignItems: 'center' }}>
                  {g.id === null ? <Typography>{g.documentNumber}</Typography>
                    : <Button onClick={() => setOpenGi(g.id!)}>{g.documentNumber}</Button>}
                  <ApprovalStatusChip status={g.approvalStatus} />
                </Stack>
              ))
            : <Typography variant="body2" color="text.secondary">{t('gi.none')}</Typography>)}
          {tab === 2 && <HistoryList history={d.history} />}
        </Stack>
      </Paper>
      {action && <DocActionDialog basePath={`/goods-issue-requests/${id}`} action={action} approversPath={`/goods-issue-requests/${id}/approvers`}
        onClose={() => setAction(null)} onDone={() => { setAction(null); refresh(); }} />}
      {creatingGi && <CreateGiDialog gir={d} onClose={() => setCreatingGi(false)} onCreated={(giId) => { setCreatingGi(false); setOpenGi(giId); }} />}
    </>
  );
}
