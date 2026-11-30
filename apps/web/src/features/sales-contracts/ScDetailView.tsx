import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { api, ApiError } from '../../services/api-client';
import { ActionResultDialog, DetailPageLayout, DetailTabs, PageBreadcrumbs } from '../../shared/components';
import { fmtDate } from '../../shared/utils/format';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { useMe } from '../identity';
import { DecideDialog, DeleteLineDialog, ProposeDialog, ScStatusDialog } from './ScDialogs';
import { ScPmDialog } from './ScPmDialog';
import { ScHeaderDialog } from './ScHeaderDialog';
import { ScLineDialog } from './ScLineDialog';
import { LineAction, ScLinesTab } from './ScLinesTab';
import { ScPrsTab } from './ScPrsTab';
import { ScStatusChip } from './ScStatusChip';
import { listUrl, ScDetail } from './types';
import { downloadContractFile, fileSize } from './contract-file';

/** Label above value; an optional second line (code, time) in the muted colour. */
function InfoItem({ label, value, detail, muted }: { label: string; value: string; detail?: string; muted?: boolean }) {
  return (
    <Stack spacing={0.25} sx={{ minWidth: 0 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography sx={{ fontWeight: 500, color: muted ? 'text.secondary' : 'text.primary', overflowWrap: 'anywhere' }}>{value}</Typography>
      {detail && <Typography variant="body2" color="text.secondary">{detail}</Typography>}
    </Stack>
  );
}

type Dialog = LineAction | { kind: 'activate' | 'cancel' | 'header' | 'pm' };

/**
 * HĐ detail: header always visible, tabs Hàng hóa (default) and Đề nghị mua hàng. Every save (header, one line, status)
 * is its own API call; there is no "save all". No History tab: the backend keeps no audit trail for HĐ yet.
 */
export function ScDetailView({ id }: { id: number }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [result, setResult] = useState<ActionResult>();
  const [fileError, setFileError] = useState(false);
  const closeResult = useCallback(() => setResult(undefined), []);
  const sc = useQuery({ queryKey: ['sc', id], queryFn: () => api<ScDetail>(`/sales-contracts/${id}`) });
  const scopeDenied = sc.error instanceof ApiError && [403, 404].includes(sc.error.status);
  const d = scopeDenied ? undefined : sc.data;
  const can = (p: string) => Boolean(me.data?.permissions.includes(p));
  const close = () => setDialog(null);
  const done = () => { close(); void qc.invalidateQueries({ queryKey: ['sc', id] }); void qc.invalidateQueries({ queryKey: ['scs'] }); };
  const lineSaved = (outcome: ActionResult) => { done(); setResult(outcome); };
  const breadcrumbs = (
    <PageBreadcrumbs items={[{ label: t('common.home'), to: '/' }, { label: t('nav.sales') }, { label: t('nav.salesContracts'), to: listUrl() }, { label: d?.documentNumber ?? '…' }]} />
  );
  const canAct = (permission: string) => can(permission) && Boolean(d?.actionPermissions?.includes(permission));
  const manage = canAct('SALES_CONTRACT.CREATE');
  // Header keeps only secondary actions; the decision (Chốt) sits in the bottom bar.
  // Header: only Sửa thông tin (DRAFT). Decisions (Hủy, Chốt) share the bottom bar, right-aligned.
  const actions = d && manage && d.status === 'DRAFT' && (
    <Button variant="outlined" startIcon={<EditOutlined />} onClick={() => setDialog({ kind: 'header' })}>{t('sc.editHeader')}</Button>
  );
  // Same conditions the server checks on activate: at least one line and a responsible sales.
  const blocker = d && (!d.lines.length ? t('sc.activateNeedLines') : !d.responsibleSalesUserId ? t('sc.activateNeedSales') : null);
  const draft = d?.status === 'DRAFT';
  const assignPm = Boolean(d?.actionPermissions?.includes('SALES_CONTRACT.ASSIGN_PM'));
  const footer = d && (manage || assignPm) && d.status !== 'CANCELED' && (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }} sx={{ alignItems: { sm: 'center' }, justifyContent: 'flex-end' }}>
      {draft && manage && (
        <Typography variant="body2" color={blocker ? 'warning.main' : 'text.secondary'}
          sx={{ textAlign: { sm: 'right' }, display: { xs: blocker ? 'block' : 'none', sm: 'block' } }}>{blocker ?? t('sc.activateBar')}</Typography>
      )}
      <Stack direction="row" spacing={1} sx={{ flexShrink: 0, justifyContent: 'flex-end', '& > *': { flex: { xs: 1, sm: 'none' } } }}>
        {manage && <Button variant="outlined" color="error" onClick={() => setDialog({ kind: 'cancel' })}>{t('sc.cancel')}</Button>}
        {assignPm && <Button variant="outlined" startIcon={<EditOutlined />} onClick={() => setDialog({ kind: 'pm' })}>Phân công PM</Button>}
        {actions}
        {draft && manage && <Button variant="contained" disabled={Boolean(blocker)}
          onClick={() => (d.contractFile ? setDialog({ kind: 'activate' }) : setFileError(true))}>{t('sc.activate')}</Button>}
      </Stack>
    </Stack>
  );
  return (
    <DetailPageLayout title={d?.documentNumber ?? t('sc.title')} loading={!d || !me.data} error={sc.error ?? me.error}
      status={d && <ScStatusChip status={d.status} />} subtitle={t('sc.title')}
      breadcrumbs={breadcrumbs} backTo={listUrl()} footer={footer}>
      {d && (
        <>
          <Paper sx={{ p: { xs: 2, md: 2.5 } }}>
            <Box sx={{ display: 'grid', gap: { xs: 2, md: 3 }, gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(4, 1fr)' } }}>
              <InfoItem label={t('sc.customer')} value={d.customerName} detail={d.customerCode} />
              <InfoItem label={t('sc.responsibleSales')} value={d.responsibleSalesName ?? t('sc.noResponsibleSales')} detail={d.responsibleSalesEligible === false ? 'Không còn đủ điều kiện phân công' : undefined} muted={!d.responsibleSalesName} />
              <InfoItem label="PM phụ trách" value={d.responsiblePmName ?? 'Chưa phân công'} detail={d.responsiblePmEligible === false ? 'Không còn đủ điều kiện phân công' : undefined} muted={!d.responsiblePmName} />
              <InfoItem label={t('gr.createdBy')} value={d.createdByName} detail={fmtDate(d.createdAt)} />
              <InfoItem label={t('sc.updatedBy')} value={(d.updatedAt && d.updatedByName) || '—'} detail={d.updatedAt ? fmtDate(d.updatedAt) : undefined} />
              <InfoItem label={t('scope.owner')} value={d.ownerOrgUnitName ?? t('scope.noOwner')} />
              <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                <Typography variant="body2" color="text.secondary">{t('sc.contractFile')}</Typography>
                {d.contractFile ? (
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Typography sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{d.contractFile.name}</Typography>
                    <Button size="small" onClick={() => void downloadContractFile(d.id, d.contractFile!)}>{t('sc.downloadFile')}</Button>
                  </Stack>
                ) : <Typography sx={{ fontWeight: 500, color: 'text.secondary' }}>{t('sc.noContractFile')}</Typography>}
                {d.contractFile && <Typography variant="body2" color="text.secondary">{fileSize(d.contractFile.size)}</Typography>}
                {!d.contractFile && draft && (
                  <Typography variant="body2" role={fileError ? 'alert' : undefined} color={fileError ? 'error' : 'text.secondary'}>
                    {t(fileError ? 'sc.activateNeedFile' : 'sc.contractFileHint')}
                  </Typography>
                )}
              </Stack>
            </Box>
          </Paper>
          <DetailTabs tabs={[
            { key: 'lines', label: `${t('sc.tabLines')} (${d.lines.length})`, content: <ScLinesTab d={d} can={canAct} onAction={setDialog} /> },
            { key: 'prs', label: t('sc.tabPrs'), hidden: !can('PR.VIEW'), content: <ScPrsTab contractId={d.id} /> },
          ]} />
          {result && <ActionResultDialog result={result} onClose={closeResult} />}
          {(dialog?.kind === 'activate' || dialog?.kind === 'cancel') && <ScStatusDialog id={id} version={d.version} kind={dialog.kind} onClose={close} onDone={done} />}
          {dialog?.kind === 'pm' && <ScPmDialog contract={d} onClose={close} onSaved={lineSaved} onReload={async () => (await sc.refetch({ throwOnError: true })).data} />}
          {dialog?.kind === 'header' && <ScHeaderDialog edit={d} onClose={close} onSaved={done} />}
          {dialog?.kind === 'add' && <ScLineDialog lines={d.lines} contractId={id} version={d.version} onClose={close} onSaved={lineSaved} />}
          {dialog?.kind === 'edit' && <ScLineDialog lines={d.lines} contractId={id} version={d.version} line={dialog.line} onClose={close} onSaved={lineSaved} />}
          {dialog?.kind === 'delete' && <DeleteLineDialog line={dialog.line} version={d.version} onClose={close} onDone={done} />}
          {dialog?.kind === 'propose' && <ProposeDialog line={dialog.line} onClose={close} onDone={done} />}
          {(dialog?.kind === 'approve' || dialog?.kind === 'reject') && (
            <DecideDialog proposal={dialog.proposal} approve={dialog.kind === 'approve'} onClose={close} onDone={done} />
          )}
        </>
      )}
    </DetailPageLayout>
  );
}
