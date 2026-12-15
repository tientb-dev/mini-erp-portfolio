import { useContext, useEffect, useState } from 'react';
import { UNSAFE_DataRouterContext, useBeforeUnload, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Divider, Stack, Typography } from '@mui/material';
import type { GridColDef } from '@mui/x-data-grid';
import { api } from '../../services/api-client';
import { ApprovalStatusChip, DataTable, DetailPageLayout, DetailTabs, GridText, PageBreadcrumbs, StatusChip } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActionResultDialog, type ActionResult } from '../../shared/components/ActionResultDialog';
import { LineTraceButton } from '../../shared/components/DocumentTrace';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { DocumentWorkflowNodes, DocumentWorkflowStepper, WorkflowCardField } from '../../shared/components/DocumentWorkflow';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { fmtDate } from '../../shared/utils/format';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { DocumentFinanceLayout, DocumentFinanceRow } from '../../shared/components/DocumentFinanceLayout';
import { formatQuantity } from '../../shared/utils/quantity';
import { DocumentDossierPanel, FinanceStatus, PrNotes, usePrDossier } from '../procurement';
import { DocAction, DocActionDialog, DocumentHistoryTable, type WorkflowActionContext } from '../workflow';
import type { GiDetail } from './types';
import { GiCreatePage } from './GiCreatePage';
import { GiAllocationWorkspace } from './GiAllocationWorkspace';
import { GiSavedAllocation } from './GiStockPickers';
import { GiDocumentHeader } from './GiDocumentHeader';
import { giErrorMessage } from './gi-errors';

const results: Partial<Record<DocAction, string>> = {
  submit: 'WAITING_FOR_APPROVE', approve: 'APPROVED', reject: 'REJECTED', recall: 'DRAFT', cancel: 'CANCELED',
};

export function GiDetailView({ id, onBack, backTo }: { id: number; onBack?: () => void; backTo?: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const routeResult = (location.state as { giResult?: ActionResult } | null)?.giResult;
  const router = useContext(UNSAFE_DataRouterContext);
  const [command, setCommand] = useState<{ action: DocAction; context: WorkflowActionContext } | null>(null);
  const [result, setResult] = useState<ActionResult | undefined>(routeResult);
  const [editing, setEditing] = useState<boolean>();
  const [submitOnOpen, setSubmitOnOpen] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);
  const [tab, setTab] = useState('general');
  const [discardDossier, setDiscardDossier] = useState<'edit' | 'submit'>();
  const basePath = '/goods-issues/' + id;
  const gi = useQuery({ queryKey: ['gi', id], queryFn: () => api<GiDetail>(basePath) });
  useEffect(() => {
    if (routeResult) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [routeResult, navigate, location.pathname, location.search]);
  const canEdit = gi.data?.canEdit;
  useEffect(() => {
    if (canEdit !== undefined) setEditing(previous => previous ?? canEdit);
  }, [canEdit]);
  const isEditing = (editing ?? canEdit) && !command;
  const dossier = usePrDossier(id, Boolean(gi.data) && !isEditing, false, 'gi');
  const dossierSave = useMutation({ mutationFn: dossier.save,
    onSuccess: () => setResult({ success: true, action: t('prDossier.save'), reference: gi.data?.documentNumber }),
    onError: error => setResult({ success: false, error, action: t('prDossier.save'), reference: gi.data?.documentNumber }) });
  useBeforeUnload(event => {
    if (!isEditing && (dossier.dirty || dossier.pending || dossierSave.isPending)) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  const back = onBack ?? (() => navigate(backTo ?? '/goods-issues'));
  if (!gi.data) return <DetailPageLayout title={t('gi.title')} onBack={back} loading={gi.isLoading} error={gi.error} />;
  const d = gi.data;
  const context = { version: d.version, round: d.approvalRound, step: d.step };
  const setAction = (action: DocAction) => setCommand({ action, context });
  const openEditor = (intent: 'edit' | 'submit') => {
    if (dossier.dirty) { setDiscardDossier(intent); return; }
    setSubmitOnOpen(intent === 'submit');
    setEditing(true);
  };
  const refresh = () => {
    for (const key of [['gi', id], ['/goods-issues'], ['girs'], ['gir', d.goodsIssueRequestId], ['gi-sources'], ['pr-notifications']]) {
      void qc.invalidateQueries({ queryKey: key });
    }
  };
  const finish = (label: string, outcome: ActionResult, status?: string) => setResult({
    ...outcome,
    action: label,
    reference: d.documentNumber,
    status: outcome.success && status ? t('pr.resultStatus', { status: t('status.' + status) }) : undefined,
  });
  const state = d.approvalStatus === 'WAITING_FOR_APPROVE' ? 'pending' : d.approvalStatus === 'APPROVED' ? 'completed'
    : d.approvalStatus === 'REJECTED' ? 'rejected' : 'future';
  const createState = d.approvalRound > 0 || d.approvalStatus === 'CANCELED' ? 'completed' : 'creating';
  const assignment = state === 'pending' ? d.history.find(item => item.round === d.approvalRound &&
    ['SUBMIT', 'RESUBMIT', 'REASSIGN'].includes(item.action)) : undefined;
  const steps = [
    { key: 'create', label: t('pr.step.CREATE'), state: createState,
      status: <StatusChip label={t('pr.stepState.' + createState)} tone={createState === 'completed' ? 'success' : 'neutral'} />,
      details: <><WorkflowCardField person label={t('gr.createdBy')} value={d.createdByName} />
        {d.creatorRole && <WorkflowCardField label={t('pr.workflowRole')} value={d.creatorRole} />}
        <WorkflowCardField label={t('pr.createdAt')} value={fmtDate(d.createdAt)} /></> },
    { key: 'approval', label: t('pr.step.APPROVAL'), state, status: <StatusChip label={t('pr.stepState.' + state)}
      tone={state === 'completed' ? 'success' : state === 'pending' ? 'pending' : 'neutral'} />,
      details: <>
        <WorkflowCardField person label={t('gr.approver')} value={d.assignedApproverName ?? d.processedByName ?? d.draftApproverName} />
        {(d.processedRole ?? d.approverRole) && <WorkflowCardField label={t('pr.workflowRole')} value={d.processedRole ?? d.approverRole} />}
        {d.processedAt && <WorkflowCardField label={t('pr.processedAt')} value={fmtDate(d.processedAt)} />}
        {assignment && <WorkflowCardField label={t('gi.assignedAt')} value={fmtDate(assignment.createdAt)} />}
      </> },
  ] as const;
  // INV5.5 (COMMON-PRICE-001): the panel and column exist only when the API sent a value (GI.VIEW_PRICE, not canceled).
  const valued = d.issueValueKind !== undefined;
  const valueLabel = t(d.issueValueKind === 'ACTUAL' ? 'gi.valueActual' : 'gi.valueEstimated');
  const money = (value?: string | null) => value == null ? t('gi.valueIncomplete') : formatDocumentAmount(value, 0, i18n.language);
  const columns: GridColDef<GiDetail['lines'][number]>[] = [
    { field: 'requestLineNumber', headerName: '#', description: t('gi.requestLine'), width: 48 },
    { field: 'prNumber', headerName: t('gir.prCode'), width: 170, renderCell: ({ row, tabIndex }) =>
      <GridText value={row.prNumber ?? '—'} to={row.prId ? '/purchase-requisitions/' + row.prId : undefined} tabIndex={tabIndex} /> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 170, renderCell: ({ row, tabIndex }) =>
      <GridText value={row.partNumber} tabIndex={tabIndex} trailing={row.prLineId && <LineTraceButton entry="PR" id={row.prLineId}
        compact tabIndex={tabIndex} partNumber={row.partNumber} productName={row.productName} reference={row.prNumber ?? undefined} />} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 150, renderCell: cell => <GridText value={cell.value} /> },
    { field: 'uom', headerName: t('product.uom'), width: 60 },
    { field: 'quantity', headerName: t('gi.issueQuantity'), width: 130, align: 'right', headerAlign: 'right',
      valueFormatter: value => formatQuantity(value, i18n.language) },
    ...(valued ? [{ field: 'issueValue', headerName: valueLabel, width: 160, align: 'right', headerAlign: 'right', sortable: false,
      valueFormatter: (value: string | null) => money(value) } satisfies GridColDef<GiDetail['lines'][number]>] : []),
  ];
  const actions = (d.canEdit || d.canCancel || d.canRecall || d.canApprove) && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
    {d.canCancel && <ActionButton action="void" onClick={() => setAction('cancel')}>{t('doc.cancel')}</ActionButton>}
    {d.canEdit && <ActionButton action="edit" variant="outlined" onClick={() => {
      openEditor('edit');
    }}>{t('doc.edit')}</ActionButton>}
    {d.canRecall && <ActionButton action="refresh" onClick={() => setAction('recall')}>{t('doc.recall')}</ActionButton>}
    {d.canEdit && <ActionButton action="submit" onClick={() => openEditor('submit')}>{t('doc.submit')}</ActionButton>}
    {d.canApprove && <ActionButton action="reject" onClick={() => setAction('reject')}>{t('doc.reject')}</ActionButton>}
    {d.canApprove && <ActionButton action="confirm" onClick={() => setAction('approve')}>{t('doc.approve')}</ActionButton>}
  </Stack>;
  const approvalStep = { ...steps[1],
    action: d.canReassign ? <ActionButton action="replace" variant="outlined" onClick={() => setAction('reassign')}>
      {t('doc.reassign')}
    </ActionButton> : undefined };
  if (isEditing) return <><GiCreatePage key={id + ':' + editorRevision} detail={d} submitOnOpen={submitOnOpen}
    onClose={() => { setSubmitOnOpen(false); setEditing(false); }}
    onSaved={async submitting => {
      setSubmitOnOpen(false);
      refresh();
      void qc.invalidateQueries({ queryKey: ['gi-dossier', id] });
      const updated = await gi.refetch();
      if (!updated.isSuccess) { setEditing(false); return; }
      if (submitting) setEditing(false);
      else setEditorRevision(previous => previous + 1);
    }}
    onCancel={() => { setEditing(false); setAction('cancel'); }} />
    {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}</>;
  return <DetailPageLayout compact naturalFlow title={t('gi.title')} documentNumber={d.documentNumber} onBack={back} backLabel={t('nav.goodsIssues')}
    breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.warehouseOps') }, { label: t('nav.goodsIssues'), onClick: back }, { label: d.documentNumber }]} />}
    status={<ApprovalStatusChip status={d.approvalStatus} />} footer={actions}>
    <DocumentWorkflowStepper steps={[...steps]} />
    <DetailTabs compact value={tab} onChange={setTab} below={tab !== 'details' && <><Divider /><Stack spacing={1} sx={{ px: 2, py: 1.25 }}>
      <Typography variant="subtitle2">{t('gir.goods')}</Typography>
      <DataTable rows={d.lines} columns={columns} maxHeight="min(340px, 44vh)" />
    </Stack></>} tabs={[
      { key: 'general', label: t('gr.tabGeneral'), content: <DocumentFinanceLayout rows business={<GiDocumentHeader beside={valued} source={d} requestId={d.goodsIssueRequestId}
        requestNumber={d.girNumber} creator={d.createdByName} createdAt={d.createdAt}
        description={<ReadOnlyField label={t('gir.description')} value={d.description} multiline />}
        warehouse={<ReadOnlyField label={t('inventory.warehouse')} value={[d.warehouseCode, d.warehouseName].filter(Boolean).join(' · ')} />} />}
        status={valued ? <FinanceStatus chip complete={Boolean(d.issueValueComplete)} /> : undefined}
        finance={valued && <DocumentFinanceRow total muted={d.issueValue == null} label={valueLabel}
          hint={t(`gi.valueHint.${d.approvalStatus}`)}>{money(d.issueValue)}</DocumentFinanceRow>} /> },
      { key: 'details', label: t('gi.issueDetails'), content: <GiAllocationWorkspace lines={d.lines.map(line => ({
        // F06/F07: a draft pick no longer available is not a valid allocation.
        ...line, invalid: line.serials.some(serial => serial.unavailable) || line.lots.some(lot => lot.unavailable),
        allocated: line.isSerialTracked ? line.serials.filter(serial => !serial.unavailable).length
          : line.lots.reduce((sum, lot) => lot.unavailable ? sum : sum + Number(lot.quantity), 0),
      }))} renderDetail={line => <GiSavedAllocation line={line} valueLabel={valued ? valueLabel : undefined} />} /> },
      { key: 'dossier', label: t('pr.dossier'), content: <DocumentDossierPanel model={dossier} saving={dossierSave.isPending}
        onSave={() => dossierSave.mutate()} onResult={setResult} /> },
      { key: 'approval', label: t('gr.tabApprovers'), content: <DocumentWorkflowNodes steps={[steps[0], approvalStep]} compact /> },
      { key: 'notes', label: t('pr.notes'), content: <PrNotes basePath="/goods-issues" id={id}
        notes={d.notes} nextCursor={d.notesCursor} onSaved={refresh} onResult={outcome => finish(t('pr.sendNote'), outcome)} /> },
      { key: 'history', label: t('pr.history'), content: <DocumentRecordList key={d.version} path={basePath + '/history'}
        items={d.history} nextCursor={d.historyCursor} render={history => <DocumentHistoryTable history={history} />} /> },
    ]} />
    {router && <RouteDiscardGuard dirty={dossier.dirty} pending={dossierSave.isPending || dossier.pending} />}
    {discardDossier && <DiscardDialog onKeep={() => setDiscardDossier(undefined)} onDiscard={() => {
      dossier.revert();
      setSubmitOnOpen(discardDossier === 'submit');
      setDiscardDossier(undefined);
      setEditing(true);
    }} />}
    {command && <DocActionDialog basePath={basePath} action={command.action} singleApprover hintNamespace="gi"
      suspended={Boolean(result)} formatError={error => new Error(giErrorMessage(i18n, error))}
      context={command.context} contextChanged={d.version !== command.context.version}
      onReload={async () => {
        const refreshed = (await gi.refetch()).data;
        if (!refreshed || refreshed.step !== command.context.step) return false;
        setCommand({ action: command.action,
          context: { version: refreshed.version, round: refreshed.approvalRound, step: refreshed.step } });
        return true;
      }}
      currentAssignee={d.assignedApproverName} currentAssigneeId={d.assignedApproverId}
      draftCandidates={{ approverId: d.draftApproverId, approverName: d.draftApproverName }}
      requireReason={command.action === 'cancel'} reportValidationErrors document={{ type: t('gi.title'), number: d.documentNumber }}
      onClose={() => setCommand(null)} onDone={() => { setCommand(null); refresh(); }}
      onResult={outcome => {
        finish(t('doc.' + command.action), outcome.success ? outcome : { success: false, error: new Error(giErrorMessage(i18n, outcome.error)) },
          results[command.action]);
      }} />}
    {result && <ActionResultDialog result={result} onClose={() => setResult(undefined)} />}
  </DetailPageLayout>;
}
