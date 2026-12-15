import { girActionResult } from './gir-action-result';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Divider, Stack, Tooltip, Typography } from '@mui/material';
import { UNSAFE_DataRouterContext } from 'react-router-dom';
import { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { ApprovalStatusChip, DataTable, DetailPageLayout, DetailTabs, GridText, StatusChip } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentWorkflowNodes, DocumentWorkflowStepper, WorkflowCardField, type WorkflowStepState } from '../../shared/components/DocumentWorkflow';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { fmtDate, num } from '../../shared/utils/format';
import { useMe } from '../identity';
import { DocAction, DocActionDialog, DocumentHistoryTable } from '../workflow';
import type { WorkflowActionContext } from '../workflow';
import { GirDetail, GirLine } from './types';
import { GirEditor } from './GirEditor';
import { DocumentDossierPanel, PrNotes, usePrDossier } from '../procurement';
import { ActionResultDialog, type ActionResult } from '../../shared/components/ActionResultDialog';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { formatQuantity } from '../../shared/utils/quantity';
import { LineTraceButton } from '../../shared/components/DocumentTrace';

export function GirDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const router = useContext(UNSAFE_DataRouterContext);
  const [command, setCommand] = useState<{ action: DocAction; context: WorkflowActionContext } | null>(null);
  const gir = useQuery({ queryKey: ['gir', id], queryFn: () => api<GirDetail>(`/goods-issue-requests/${id}`) });
  const dossier = usePrDossier(id, Boolean(gir.data) && !gir.data?.canEdit, false, 'gir');
  const [result, setResult] = useState<ActionResult | null>(null);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const dossierSave = useMutation({ mutationFn: dossier.save, onSuccess: () => setResult(girActionResult(t, t('prDossier.save'), gir.data?.documentNumber, { success: true })),
    onError: error => setResult(girActionResult(t, t('prDossier.save'), gir.data?.documentNumber, { success: false, error })) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['gir', id] });
    void qc.invalidateQueries({ queryKey: ['girs'] });
    void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
  };
  if (!gir.data || !me.data) return <DetailPageLayout title={t('gir.title')} loading error={gir.error ?? me.error} onBack={onBack} />;
  const d = gir.data;
  const guard = (next: () => void) => dossier.dirty ? setLeave(() => next) : next();
  const step = d.approvalStatus === 'WAITING_FOR_APPROVE' ? 'APPROVAL' : ['DRAFT', 'REJECTED'].includes(d.approvalStatus) ? 'CREATE' : 'CLOSED';
  const setAction = (action: DocAction | null) => setCommand(action ? { action, context: { version: d.version, round: d.approvalRound, step } } : null);
  const nextStatus: Partial<Record<DocAction, string>> = { approve: 'APPROVED', reject: 'REJECTED', recall: 'DRAFT', cancel: 'CANCELED' };
  const dialogs = <>
    {command && <DocActionDialog basePath={`/goods-issue-requests/${id}`} action={command.action} approved={command.action === 'cancel'}
      hintNamespace="gir" document={{ type: t('gir.title'), number: d.documentNumber }}
      requireReason={command.action === 'complete' && d.lines.some(line => num(line.issuedQuantity) < num(line.quantity))}
      context={command.context} contextChanged={command.context.version !== d.version || command.context.round !== d.approvalRound}
      currentAssignee={d.assignedApproverName} currentAssigneeId={d.assignedApproverId}
      reportValidationErrors onResult={outcome => {
        setAction(null);
        const status = nextStatus[command.action];
        setResult(girActionResult(t, t(`doc.${command.action}`), d.documentNumber, outcome,
          status ? t(`status.${status}`) : command.action === 'complete' ? t('execution.COMPLETED') : undefined));
      }} onClose={() => setAction(null)} onDone={() => { setAction(null); refresh(); }} />}
    {result && <ActionResultDialog result={result} onClose={() => setResult(null)} />}
  </>;
  if (d.canEdit) return <>
    <GirEditor key={d.version} detail={d} onClose={onBack} onCancelDocument={() => setAction('cancel')} />
    {dialogs}
  </>;
  const showRecall = d.isOwner && d.executionStatus !== 'COMPLETED' && ['WAITING_FOR_APPROVE', 'APPROVED'].includes(d.approvalStatus);
  const recallBlocked = d.approvalStatus === 'APPROVED' && (d.executionStatus !== 'NOT_STARTED'
    || d.goodsIssues.some(issue => issue.approvalStatus !== 'CANCELED'));
  const completionBlocked = d.goodsIssues.some(issue => ['DRAFT', 'WAITING_FOR_APPROVE', 'REJECTED'].includes(issue.approvalStatus));
  const actions = (showRecall || d.canApprove || d.canComplete) && (
    <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      {showRecall && <Tooltip title={recallBlocked ? t('gir.recallBlocked') : ''}>
        <span tabIndex={recallBlocked ? 0 : undefined}><ActionButton action="refresh" disabled={recallBlocked} onClick={() => guard(() => setAction('recall'))}>{t('doc.recall')}</ActionButton></span>
      </Tooltip>}
      {d.canApprove && <ActionButton action="reject" onClick={() => guard(() => setAction('reject'))}>{t('doc.reject')}</ActionButton>}
      {d.canApprove && <ActionButton action="confirm" onClick={() => guard(() => setAction('approve'))}>{t('doc.approve')}</ActionButton>}
      {d.canComplete && <Tooltip title={completionBlocked ? t('gir.completionBlocked') : ''}>
        <span><ActionButton action="confirm" variant="outlined" disabled={completionBlocked} onClick={() => guard(() => setAction('complete'))}>{t('doc.complete')}</ActionButton></span>
      </Tooltip>}
    </Stack>
  );
  const goodsRows = d.lines.map((line, index) => ({ ...line, lineNumber: index + 1 }));
  const lineColumns = ([
    { field: 'lineNumber', headerName: '#', type: 'number', sortable: false, width: 51 },
    { field: 'prNumber', headerName: t('gir.prCode'), width: 157, renderCell: ({ row, tabIndex }) => <GridText value={row.prNumber ?? '—'}
      to={row.purchaseRequisitionId ? `/purchase-requisitions/${row.purchaseRequisitionId}` : undefined} tabIndex={tabIndex} /> },
    { field: 'contractItem', headerName: t('gir.contractItem'), width: 113, valueGetter: (_, row) => [row.contractItemCode, row.contractItem].filter(Boolean).join(' / '), renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 145, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex}
      trailing={p.row.purchaseRequisitionLineId && <LineTraceButton entry="PR" id={p.row.purchaseRequisitionLineId} compact tabIndex={p.tabIndex}
        partNumber={p.row.partNumber} productName={p.row.productName} reference={p.row.prNumber ?? undefined} />} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 105, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'uom', headerName: t('product.uom'), width: 55 },
    { field: 'quantity', headerName: t('gir.requested'), type: 'number', width: 85, valueGetter: (v: string) => num(v) },
    { field: 'issuedQuantity', headerName: t('gir.issued'), type: 'number', width: 82, valueGetter: (v: string) => num(v) },
    { field: 'firstGoodsReceipt', headerName: t('gir.firstReceipt'), width: 245, sortable: false,
      valueGetter: (v: GirLine['firstGoodsReceipt'], row: GirLine) => v ? `${v.documentNumber} · ${v.warehouseCode}`
        : row.purchaseRequisitionLineId === null ? '—' : t('gir.notReceived'),
      renderCell: ({ row, value, tabIndex }) => <GridText value={value} tabIndex={tabIndex}
        to={row.firstGoodsReceipt ? `/goods-receipts/${row.firstGoodsReceipt.goodsReceiptId}` : undefined} /> },
  ] satisfies GridColDef<(typeof goodsRows)[number]>[]).map(column => column.type === 'number' ? { ...column, valueFormatter: (value: number | string | null) => value == null ? '—' : formatQuantity(value, i18n.language) } : column);
  const warehouseRows = goodsRows.flatMap(line => (line.warehouseProgress ?? []).map(progress => ({
    ...progress, id: `${line.id}:${progress.warehouseId}`, lineNumber: line.lineNumber, partNumber: line.partNumber, productName: line.productName,
    prNumber: line.prNumber, purchaseRequisitionId: line.purchaseRequisitionId, uom: line.uom,
  })));
  const warehouseColumns: GridColDef<(typeof warehouseRows)[number]>[] = [
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 120, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'lineNumber', headerName: t('gir.lineNumber'), type: 'number', width: 58 },
    { field: 'prNumber', headerName: t('gir.prCode'), width: 157, renderCell: ({ row, tabIndex }) => <GridText value={row.prNumber ?? '—'}
      to={row.purchaseRequisitionId ? `/purchase-requisitions/${row.purchaseRequisitionId}` : undefined} tabIndex={tabIndex} /> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 112, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, width: 168, renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    ...(['received', 'committed', 'issued'] as const).map(key => ({ field: `${key}Quantity`, headerName: t(`gir.${key}`), type: 'number' as const,
      width: key === 'committed' ? 120 : 100, valueFormatter: (value: number) => formatQuantity(value, i18n.language) })),
    { field: 'uom', headerName: t('product.uom'), width: 60 },
  ];
  const workflowState: WorkflowStepState = d.approvalStatus === 'WAITING_FOR_APPROVE' ? 'pending'
    : d.approvalStatus === 'APPROVED' ? 'completed' : d.approvalStatus === 'REJECTED' ? 'rejected' : 'future';
  const decision = [...d.history].reverse().find(entry => entry.action === 'APPROVE' || entry.action === 'REJECT');
  const steps = [
    { key: 'create', label: t('pr.step.CREATE'), state: d.approvalStatus === 'DRAFT' ? 'creating' as const : 'completed' as const,
      status: <StatusChip label={t(`pr.stepState.${d.approvalStatus === 'DRAFT' ? 'creating' : 'completed'}`)} tone={d.approvalStatus === 'DRAFT' ? 'neutral' : 'success'} />,
      details: <><WorkflowCardField person label={t('gr.createdBy')} value={d.createdByName} />
        <WorkflowCardField label={t('pr.workflowRole')} value={d.creatorRole} />
        <WorkflowCardField label={t('pr.createdAt')} value={fmtDate(d.createdAt)} /></> },
    { key: 'approve', label: t('pr.step.APPROVAL'), state: workflowState,
      status: <StatusChip label={t(`pr.stepState.${workflowState}`)} tone={workflowState === 'pending' ? 'pending' : workflowState === 'completed' ? 'success' : 'neutral'} />,
      details: <><WorkflowCardField person label={t('gr.approver')} value={workflowState === 'pending' ? d.assignedApproverName
        : workflowState === 'future' ? d.draftApproverName : decision?.actorName} />
        <WorkflowCardField label={t('pr.workflowRole')} value={workflowState === 'completed' || workflowState === 'rejected'
          ? typeof decision?.metadata?.role === 'string' ? decision.metadata.role : undefined : d.approverRole} />
        <WorkflowCardField label={t('pr.processedAt')} value={decision?.createdAt && (workflowState === 'completed' || workflowState === 'rejected') ? fmtDate(decision.createdAt) : undefined} /></>,
      action: d.canReassign && <ActionButton action="replace" variant="outlined" onClick={() => guard(() => setAction('reassign'))}>{t('doc.reassign')}</ActionButton> },

  ];
  const general = <>
    <DocumentFormGrid compact>
      <DocumentFormCell span={4}><ReadOnlyField label={t('gir.salesContract')} value={d.salesContractNumber}
        to={d.salesContractId ? `/sales-contracts/${d.salesContractId}` : undefined} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('nav.warehouseGroups')} value={[d.warehouseGroupCode, d.warehouseGroupName].filter(Boolean).join(' · ')} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('pr.category')} value={t(`category.${d.category}`)} /></DocumentFormCell>
            <DocumentFormCell span={4}><ReadOnlyField label={t('gir.customer')} value={d?.customerName} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('gir.salesOwner')} value={d?.responsibleSalesName} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('gir.pmOwner')} value={d?.responsiblePmName} /></DocumentFormCell>
      <DocumentFormCell span={8}><ReadOnlyField label={t('gir.description')} value={d.purpose} multiline minRows={2} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('gir.execution')} value={t(`execution.${d.executionStatus}`)} /></DocumentFormCell>
      {d.completionReason && <DocumentFormCell><ReadOnlyField label={t('gir.completionReason')} value={d.completionReason} /></DocumentFormCell>}
    </DocumentFormGrid>
  </>;
  const issues = <DataTable rows={d.goodsIssues} columns={[
    { field: 'documentNumber', headerName: t('gi.number'), width: 165, renderCell: p => <GridText value={p.value} to={`/goods-issues/${p.row.id}`} tabIndex={p.tabIndex} /> },
    { field: 'approvalStatus', headerName: t('common.status'), width: 130, renderCell: p => <ApprovalStatusChip status={p.value} /> },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), minWidth: 180, flex: 1,
      renderCell: p => <GridText value={[p.row.warehouseCode, p.row.warehouseName].filter(Boolean).join(' · ') || '—'} tabIndex={p.tabIndex} /> },
    { field: 'lineCount', headerName: t('gi.lineCount'), width: 125, align: 'right', headerAlign: 'right', valueFormatter: value => value ?? '—' },
    { field: 'createdAt', headerName: t('gr.createdAt'), width: 160, valueFormatter: value => value ? fmtDate(value) : '—' },
  ]} hideFooter emptyHint={t('gi.none')} />;
  return <DetailPageLayout title={t('gir.title')} documentNumber={d.documentNumber} onBack={() => guard(onBack)}
    status={<ApprovalStatusChip status={d.approvalStatus} />} footer={actions}>
      <DocumentWorkflowStepper steps={steps} />
      <DetailTabs compact below={<><Divider /><Stack spacing={1} sx={{ px: 2, py: 1.25, minHeight: 0 }}>
        <Typography variant="subtitle2">{t('gir.goods')}</Typography>
        <DataTable rows={goodsRows} columns={lineColumns} hideFooter />
      </Stack></>} tabs={[
        { key: 'general', label: t('gr.tabGeneral'), content: general },
        { key: 'dossier', label: t('pr.dossier'), content: <DocumentDossierPanel model={dossier} saving={dossierSave.isPending}
          onSave={() => dossierSave.mutate()} onResult={setResult} /> },
        { key: 'workflow', label: t('gr.tabApprovers'), content: <DocumentWorkflowNodes steps={steps} compact /> },
        { key: 'notes', label: t('pr.notes'), content: <PrNotes basePath="/goods-issue-requests" id={id}
          notes={d.notes ?? []} nextCursor={d.notesCursor} onSaved={refresh} onResult={outcome => setResult(girActionResult(t, t('pr.sendNote'), d.documentNumber, outcome))} /> },
        { key: 'history', label: t('pr.history'), content: <DocumentHistoryTable history={d.history} /> },
        { key: 'issues', label: t('gi.tabIssues'), content: issues },
        { key: 'progress', label: t('gir.warehouseProgress'), content: <>
          {warehouseRows.length > 0 && <Typography variant="caption" color="text.secondary">{t('gir.progressHint')}</Typography>}
          <DataTable rows={warehouseRows} columns={warehouseColumns} emptyHint={t('gir.noWarehouseProgress')} hideFooter />
        </> },
      ]} />
      {dialogs}
      {router && <RouteDiscardGuard dirty={dossier.dirty} pending={dossier.pending || dossierSave.isPending} />}
      {leave && <DiscardDialog onKeep={() => setLeave(null)} onDiscard={() => { dossier.revert(); setLeave(null); leave(); }} />}
    </DetailPageLayout>;
}
