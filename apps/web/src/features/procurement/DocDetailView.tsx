import { useCallback, useContext, useEffect, useState } from 'react';
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { ApiError, api } from '../../services/api-client';
import { ApprovalStatusChip, DataTable, DetailPageLayout, PageBreadcrumbs, DetailTabs, Field } from '../../shared/components';
import { DocumentWorkflowNodes, DocumentWorkflowStepper, WorkflowCardField } from '../../shared/components/DocumentWorkflow';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { StatusChip } from '../../shared/components/StatusChip';
import type { WorkflowStepState } from '../../shared/components/DocumentWorkflow';
import { PrNotes } from './PrNotes';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { ActionResultDialog } from '../../shared/components/ActionResultDialog';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import SwapHoriz from '@mui/icons-material/SwapHoriz';
import { fmtDate, num } from '../../shared/utils/format';
import { defaultOwnerOrgUnit, useMe } from '../identity';
import type { HistoryEntry, WorkflowActionContext } from '../workflow';
import { DocAction, DocActionDialog, DocumentActivityDialog, DocumentHistoryTable, HistoryList } from '../workflow';
import { DocConfig, DocDetail, DocLine } from './types';
import { PrPageEditor, PrReadonlyField, type PrEditorModel } from './PrPageEditor';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { PrLineTable } from './PrLineTable';
import { DocumentFinanceLayout } from '../../shared/components/DocumentFinanceLayout';
import { fromSavedPrLine } from './pr-lines';
import { usePrDossier } from './pr-dossier';
import { FormDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { PoPageEditor, PoReadonlyGeneral, type CreatePoState } from './CreatePoPage';
import { PoLineGrid, poLineFromSaved } from './PoLineGrid';
import { DocumentDossierPanel } from './DocumentDossierPanel';
import { GrrApproveFinance, type ApproveFinanceState, type GrrHeaderFinance, type PurchaseType } from './GrrFinance';
import { GrrBreadcrumbs, GrrLineGrid, GrrPageEditor, GrrReadonlyGeneral, PoInboundPanel, grrLineFromSaved } from './GrrPages';

const stepTones = { future: 'neutral', creating: 'info', pending: 'pending', completed: 'success', rejected: 'danger' } as const;

export function DocDetailView({ cfg, id, onBack, initialPo }: { cfg: DocConfig; id: number; onBack: () => void; initialPo?: CreatePoState }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const router = useContext(UNSAFE_DataRouterContext);
  const [action, setAction] = useState<{ action: DocAction; context?: WorkflowActionContext; completed: boolean; assignee?: string | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(location.state?.prResult ?? null);
  const [editorRevision, setEditorRevision] = useState(0);
  const [reason, setReason] = useState<HistoryEntry | null>(null);
  const creating = id === 0;
  const sourcePoId = Number(new URLSearchParams(location.search).get('poId')) || undefined;
  const doc = useQuery({ queryKey: [cfg.key, id], queryFn: () => api<DocDetail>(`/${cfg.path}/${id}`), enabled: !creating });
  const [owner, setOwner] = useState<number>();
  const ownerId = owner ?? defaultOwnerOrgUnit(me.data?.ownerOrgUnits ?? []);
  const dossier = usePrDossier(id, Boolean(me.data) && (creating || Boolean(doc.data)),
    Boolean(me.data?.permissions.includes(`${cfg.perm}.DOSSIER_MANAGE`)), cfg.key === 'pr' ? 'pr' : cfg.key === 'po' ? 'po' : 'grr', ownerId);
  const [viewTab, setViewTab] = useState('general');
  const [workflowWarning, setWorkflowWarning] = useState(false);
  const [approveFinance, setApproveFinance] = useState<ApproveFinanceState>({ valid: true, dirty: false });
  const editorActive = cfg.key === 'pr' && (creating || Boolean(doc.data?.canEdit && me.data?.permissions.includes('PR.CREATE')));
  const dossierSave = useMutation({ mutationFn: dossier.save, onSuccess: () => {
    setResult({ success: true, title: t('prDossier.savedTitle'),
      message: t('prDossier.saved', { number: doc.data?.documentNumber }) });
    void doc.refetch();
  }, onError: error => {
    const status = error instanceof ApiError ? error.status : undefined;
    const hint = status === 409 ? 'saveConflict' : status === 404 ? 'saveMissingFile' : status === 403 ? 'savePermission' : 'saveRetry';
    setResult({ success: false, title: t('prDossier.saveFailed'), hint: t(`prDossier.${hint}`), error });
  } });
  const poEditorActive = cfg.key === 'po' && (creating || Boolean(doc.data?.canEdit));
  const grrEditorActive = cfg.key === 'grr' && (creating || Boolean(doc.data?.canEdit));
  const viewGuard = !editorActive && !poEditorActive && !grrEditorActive && (dossier.dirty || dossier.pending || dossierSave.isPending);
  useEffect(() => {
    if (!viewGuard) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [viewGuard]);
  const fromCreate = Boolean(location.state?.prResult);
  const closeResult = useCallback(() => {
    setResult(null);
    if (fromCreate) navigate(location.pathname + location.search, { replace: true, state: null });
    void qc.invalidateQueries({ queryKey: [cfg.key, id] });
  }, [cfg.key, id, qc, fromCreate, navigate, location.pathname, location.search]);
  const scopeDenied = doc.error instanceof ApiError && [403, 404].includes(doc.error.status);
  if (!me.data || (!creating && (!doc.data || scopeDenied))) return <DetailPageLayout title={t(cfg.key === 'pr' ? 'pr.detailTitle' : `${cfg.key}.title`)} loading error={doc.error ?? me.error} />;
  const d: DocDetail = doc.data ?? {
    id: 0, documentNumber: '', approvalStatus: 'DRAFT', version: 0, createdBy: me.data.id,
    createdByName: me.data.fullName ?? '', assignedApproverId: null, assignedApproverName: null,
    createdAt: '', lines: [], children: [], history: [],
  };
  const status = d.approvalStatus;
  const isCreator = d.createdBy === me.data.id;
  const isPr = cfg.key === 'pr';
  const isPo = cfg.key === 'po';
  const isGrr = cfg.key === 'grr';
  /** PR, PO (PO4) and GRR (INV2.6c) share the round/node workflow: stepper, action context, reassignment and paged history. */
  const flow = isPr || isPo || isGrr;
  const receiving = status === 'WAITING_FOR_RECEIPT';
  const confirming = status === 'WAITING_FOR_CONFIRMATION';
  const waiting = status === 'WAITING_FOR_APPROVE' || receiving || confirming;
  const actionPermission = receiving ? 'PR.RECEIVE' : cfg.perm + '.APPROVE';
  const isApprover = flow ? d.canDecide : waiting && !isCreator && d.assignedApproverId === me.data.id
    && me.data.permissions.includes(actionPermission);
  const createPermission = cfg.perm + '.CREATE';
  const canManage = isCreator && me.data.permissions.includes(createPermission) && (!flow || d.actionPermissions?.includes(createPermission));
  const price = d.canViewPrice !== false;
  const completed = status === (flow && !isGrr ? 'DONE' : 'APPROVED');
  const openAction = (action: DocAction) => {
    if (flow && (dossier.dirty || dossier.pending || dossierSave.isPending)) { setWorkflowWarning(true); return; }
    setAction({ action, completed, assignee: d.assignedApproverName, context: flow ? {
      version: d.version, round: d.approvalRound ?? 0,
      step: receiving ? 'RECEIPT' : confirming ? 'CONFIRMATION' : waiting ? 'APPROVAL' : editable ? 'CREATE' : 'CLOSED',
    } : undefined });
  };
  const activeStep = completed ? 3 : receiving || confirming ? 2 : waiting ? 1 : 0;
  const latestRound = d.approvalRound ?? d.nodes?.[0]?.round;
  const steps = (isGrr ? ['CREATE', 'APPROVAL'] : ['CREATE', 'APPROVAL', isPo ? 'CONFIRMATION' : 'RECEIPT']).map((key, index) => {
    const node = d.nodes?.find(n => n.step === key && n.round === latestRound);
    // AO3.3 F30 (BA table): Tạo mới/Nháp → Khởi tạo "Đang khởi tạo"; Rejected/recall/cancel keep the pre-AO3.3 rule.
    const state: WorkflowStepState = index === 0 ? status === 'DRAFT' ? 'creating' : 'completed'
      : node?.invalidatedAt ? 'future'
      : node?.result === 'REJECTED' ? 'rejected'
      : node?.result === 'APPROVED' ? 'completed'
      : waiting && index === activeStep ? 'pending' : 'future';
    return {
      key, label: t(`pr.step.${key}`), state,
      details: (editor?: PrEditorModel) => {
        const assignment = index === 1 ? editor?.approver : index === 2 ? editor?.receiver : undefined;
        return <>
        <WorkflowCardField person label={t(index === 0 ? 'gr.createdBy' : index === 1 ? 'gr.approver' : isPo ? 'po.confirmer' : 'pr.receiver')}
          control={assignment?.control} alignControl={(isPo || isGrr) && Boolean(editor)}
          value={index === 0 || (isPo && index === 2 && !node) ? d.createdByName : (isPo || isGrr) && index === 1 && status === 'DRAFT' ? d.draftApproverName : node?.actorName ?? node?.assigneeName} />
        {index === 0 && d.creatorRoute && <WorkflowCardField label={t('pr.route')} value={d.creatorRoute === 'SALES' ? 'Sales' : 'PM'} />}
        <WorkflowCardField label={t('pr.workflowRole')} value={index === 0 ? editor?.creatorRole ?? d.creatorRole : assignment ? assignment.role : node?.assigneeRoleLabel} />
        <WorkflowCardField label={t(index === 0 ? 'pr.createdAt' : 'pr.processedAt')}
          value={index === 0 && d.createdAt ? fmtDate(d.createdAt) : node?.actedAt ? fmtDate(node.actedAt) : null} />
        {waiting && index === activeStep && d.pendingAssigneeEligible === false &&
          <Alert severity="warning" sx={{ py: 0 }}>{t('doc.assigneeIneligible', { reassign: d.canReassign ? t('doc.orReassign') : '', recall: canManage ? t('doc.orRecall') : '' })}</Alert>}
        {waiting && index === 2 && index !== activeStep && d.receiptAssigneeEligible === false &&
          <Alert severity="warning" sx={{ py: 0 }}>{t('doc.receiverIneligible')}</Alert>}
        {index === activeStep && waiting && d.pendingAssigneeEligible === true && !d.canDecide &&
          <Typography variant="body2" color="text.secondary">{t('doc.noStepPermission')}</Typography>}
        </>;
      },
      status: <StatusChip label={t(node?.invalidatedAt ? 'pr.invalidated' : state === 'completed' ? `pr.stepDone.${key}` : `pr.stepState.${state}`)}
              tone={node?.invalidatedAt ? 'muted' : stepTones[state]} />,
      action: state === 'rejected' && d.rejection
        ? <Button variant="outlined" startIcon={<InfoOutlined />} onClick={() => setReason(d.rejection ?? null)}>{t('pr.viewReason')}</Button>
        : flow && d.canReassign && state === 'pending' && index > 0
          ? <Button variant="outlined" startIcon={<SwapHoriz />} onClick={() => openAction('reassign')}>{t('doc.reassign')}</Button>
          : undefined,
    };
  });
  const editable = ['DRAFT', 'REJECTED'].includes(status);
  const hasUsed = d.lines.some((l) => l.usedQuantity !== undefined);
  const hasReceived = d.lines.some((l) => l.receivedQuantity !== undefined);
  const lineColumns: GridColDef<DocLine>[] = [
    { field: 'ref', headerName: t(`${cfg.key}.lineRef`), flex: 1, minWidth: 150 },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 150 },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 160 },
    ...((isPo || cfg.key === 'grr') && d.lines.some(line => line.productChangeReason)
      ? [{ field: 'productChangeReason', headerName: t('productChange.reason'), flex: 1, minWidth: 180 }] : []),
    { field: 'quantity', headerName: t('gr.quantity'), type: 'number', width: 110, valueGetter: (v: string) => num(v) },
    ...(hasUsed ? [{ field: 'usedQuantity', headerName: t(`${cfg.key}.used`), type: 'number' as const, width: 130, valueGetter: (v: string) => num(v) }] : []),
    ...(hasReceived ? [{ field: 'receivedQuantity', headerName: t('po.received'), type: 'number' as const, width: 120, valueGetter: (v: string) => num(v) }] : []),
    { field: 'uom', headerName: t('product.uom'), width: 70 },
  ];
  const cancel = canManage && (flow ? d.canCancel : editable || completed)
    ? <ActionButton action="void" variant="outlined" onClick={() => openAction('cancel')}>{t('doc.cancel')}</ActionButton>
    : null;
  const actions = (
    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, justifyContent: 'flex-end' }}>
      {cancel}
      {canManage && (waiting || (!flow && completed) || (isGrr && completed && d.canRecall)) && <ActionButton action="refresh" onClick={() => openAction('recall')}>{t('doc.recall')}</ActionButton>}
      {!flow && canManage && editable && <ActionButton action="edit" variant="outlined" onClick={() => setEditing(true)}>{t('doc.edit')}</ActionButton>}
      {!flow && canManage && editable && <ActionButton action="submit" onClick={() => openAction('submit')}>{t('doc.submit')}</ActionButton>}
      {isPo && d.canConfirm && <ActionButton action="confirm" onClick={() => openAction('confirm')}>{t('po.confirmOrder')}</ActionButton>}
      {isApprover && <ActionButton action="reject" onClick={() => openAction('reject')}>{t('doc.reject')}</ActionButton>}
      {isApprover && <ActionButton action="confirm" onClick={() => openAction(receiving ? 'receive' : 'approve')}>{t(receiving ? 'pr.receive' : 'doc.approve')}</ActionButton>}
    </Stack>
  );
  const renderPage = (editor?: PrEditorModel) => (
      <DetailPageLayout
        title={t(creating ? isPo ? 'po.create' : isGrr ? 'grr.createTitle' : 'pr.createTitle' : flow ? `${cfg.key}.detailTitle` : `${cfg.key}.title`)} documentNumber={d.documentNumber}
        subtitle={isPr ? String(d.purpose || d.customerName || '') : undefined}
        onBack={isPr ? editor?.onBack ?? onBack : onBack} backLabel={t(isPr ? 'pr.backToList' : isPo ? creating ? 'needs.title' : 'po.title' : isGrr ? creating ? 'po.title' : 'grr.backToList' : 'gr.back')}
        breadcrumbs={isPr ? <PageBreadcrumbs items={[{ label: t('nav.purchasing') }, { label: t('nav.purchaseRequisitions'), onClick: editor?.onBack ?? onBack },
          { label: creating ? t('common.createNew') : d.documentNumber }]} />
          : isPo ? <PageBreadcrumbs items={[{ label: t('nav.purchasing') }, { label: t('nav.purchaseOrders'), onClick: creating ? () => navigate('/purchase-orders') : editor?.onBack ?? onBack },
            { label: creating ? t('common.createNew') : d.documentNumber }]} />
          : isGrr ? <GrrBreadcrumbs current={creating ? t('grr.createTitle') : d.documentNumber} onList={creating ? () => navigate('/goods-receipt-requests') : editor?.onBack ?? onBack} /> : undefined}
        naturalFlow={flow}
        status={flow && !creating ? <ApprovalStatusChip status={status} prominent /> : undefined}
        footer={editor ? <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {(isPo || isGrr) && <ActionButton action="cancel" variant="outlined" disabled={editor.saving || dossier.pending}
            onClick={editor.onBack}>{t('common.cancel')}</ActionButton>}
          {cancel}{editor.footer}
        </Stack>
          : (isApprover || cancel || d.canConfirm || (canManage && waiting) || (!flow && canManage && (editable || completed)) || (isGrr && canManage && completed && d.canRecall)) ? actions : undefined}
        notice={!flow && waiting && !isApprover && t('doc.waitingFor', { name: d.assignedApproverName })}
      >
        {flow && <DocumentWorkflowStepper steps={steps} />}
        <DetailTabs compact={isPo || isGrr} value={editor?.tab ?? (flow ? viewTab : undefined)} onChange={editor?.setTab ?? (flow ? setViewTab : undefined)}
          below={isPo ? editor?.grid ?? <PoLineGrid lines={d.lines.map(poLineFromSaved)} currency={String(d.currencyCode ?? '')}
            scale={Number(d.currencyDecimalPlaces ?? 0)} price={price} official={[d.subtotal, d.taxAmount, d.total].map(value => value == null ? undefined : String(value)) as [string?, string?, string?]} />
          : isGrr ? editor?.grid ?? <GrrLineGrid lines={d.lines.map(grrLineFromSaved)} price={d.finance
            ? { type: d.purchaseType as PurchaseType, decimals: (d.finance as GrrHeaderFinance).currencyDecimalPlaces, editable: false } : undefined} />
          : isPr ? editor?.grid ?? <PrLineTable lines={d.lines.map(fromSavedPrLine)} currency={String(d.currencyCode ?? '')}
            scale={Number(d.currencyDecimalPlaces ?? 0)} price={price} official={[d.subtotal, d.taxTotal, d.total].map(value => value == null ? null : String(value)) as [string | null, string | null, string | null]} /> : undefined} tabs={[
          {
            key: 'general', label: t('gr.tabGeneral'), invalid: editor?.invalidTab === 'general', content: editor?.general ?? (isPo ? <PoReadonlyGeneral detail={d} /> : isGrr ? <GrrReadonlyGeneral detail={d} /> : (
              <>
                {!isPr && <Field label={t('common.status')}><ApprovalStatusChip status={status} /></Field>}
                {isPr ? <DocumentFinanceLayout finance={price && <>
                  <PrReadonlyField label={t('prPhase.currency')} value={String(d.currencyCode ?? '')} />
                  <PrReadonlyField label={t('prPhase.rateSource')} value={d.exchangeRateSource ? t(d.exchangeRateSource === 'MANUAL' ? 'prPhase.manual' : 'prPhase.catalogRate') : ''} />
                  <PrReadonlyField label={t('prPhase.rate')} value={displayDocumentNumber(String(d.exchangeRate ?? ''), i18n.language, 8, true)} />
                </>} business={<DocumentFormGrid compact>
                  <DocumentFormCell span={8}><PrReadonlyField label={t('prPhase.name')} value={String(d.name ?? '')} /></DocumentFormCell>
                  <DocumentFormCell span={4}><PrReadonlyField label={t('pr.requester')} value={String(d.requesterName ?? d.createdByName ?? '')} /></DocumentFormCell>
                  <DocumentFormCell span={4}><PrReadonlyField label={t('pr.category')} value={t(`category.${d.category}`)} /></DocumentFormCell>
                  <DocumentFormCell span={8}><PrReadonlyField label={t('gir.salesContract')} value={[d.salesContractNumber, d.customerName].filter(Boolean).join(' · ')} to={d.salesContractId ? `/sales-contracts/${d.salesContractId}` : undefined} /></DocumentFormCell>
                  <DocumentFormCell span={3}><PrReadonlyField label={t('prPhase.requisitionDate')} value={displayDocumentDate(String(d.requisitionDate ?? ''))} /></DocumentFormCell>
                  <DocumentFormCell span={3}><PrReadonlyField label={t('prPhase.requiredDate')} value={displayDocumentDate(String(d.requiredDate ?? ''))} /></DocumentFormCell>
                  <DocumentFormCell span={6}><PrReadonlyField label={t('scope.owner')} value={d.ownerOrgUnitName ?? t('scope.noOwner')} /></DocumentFormCell>
                </DocumentFormGrid>} footer={<DocumentFormGrid compact>
                  <DocumentFormCell span={6}><PrReadonlyField label={t('prPhase.purpose')} value={String(d.purpose ?? '')} multiline /></DocumentFormCell>
                  <DocumentFormCell span={6}><PrReadonlyField label={t('prPhase.description')} value={String(d.description ?? '')} multiline /></DocumentFormCell>
                </DocumentFormGrid>} /> : <>
                  {cfg.fields(d, t).map(([label, value]) => <Field key={label} label={label}>{value}</Field>)}
                  <Field label={t('gr.createdBy')}>{d.createdByName}, {fmtDate(d.createdAt)}</Field>
                </>}
                {!flow && <Field label={t('gr.approver')}>{d.assignedApproverName ?? '—'}</Field>}
                {isPr && d.children.length > 0 && <Field label={t('pr.tabChildren')}>
                  <Stack spacing={1}>
                    {d.children.map(child => (
                      <Stack key={child.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        <Typography variant="body2">{child.documentNumber}</Typography>
                        <ApprovalStatusChip status={child.approvalStatus} />
                      </Stack>
                    ))}
                  </Stack>
                </Field>}
                {!isPr && <DataTable rows={d.lines} columns={lineColumns} hideFooter />}
              </>
            )),
          },
          {
            key: 'children', label: t(`${cfg.key}.tabChildren`), hidden: flow || creating || !me.data.permissions.includes(`${cfg.perm}.VIEW`), content: d.children.length
              ? d.children.map((c) => (
                  <Stack key={c.id} direction="row" spacing={2} sx={{ alignItems: 'center' }}>
                    <Typography variant="body2" sx={{ minWidth: 170 }}>{c.documentNumber}</Typography><ApprovalStatusChip status={c.approvalStatus} />
                  </Stack>
                ))
              : <Typography variant="body2" color="text.secondary">{t(`${cfg.key}.noChildren`)}</Typography>,
          },
          { key: 'inbound', label: t('po.tabInbound'), hidden: !isPo || creating || status !== 'DONE', content: <PoInboundPanel poId={id} /> },
          { key: 'dossier', label: t('pr.dossier'), hidden: !flow, invalid: editor?.invalidTab === 'dossier',
            content: <DocumentDossierPanel model={dossier} saving={Boolean(editor?.saving || dossierSave.isPending)}
              onSave={editor ? undefined : () => dossierSave.mutate()} onResult={setResult}
              templateConflict={editor?.templateConflict} onTemplateResolved={editor?.onTemplateResolved} /> },
          { key: 'approvers', label: t('pr.approvers'), invalid: editor?.invalidTab === 'approvers', hidden: !flow,
            content: <>{editor?.assignmentNotice}<DocumentWorkflowNodes compact steps={steps.map(step => ({ ...step, details: step.details(editor) }))} /></> },
          { key: 'notes', label: t('pr.notes'), hidden: !flow || creating, content: <PrNotes basePath={`/${cfg.path}`} id={id} notes={d.notes ?? []} nextCursor={d.notesCursor} onSaved={() => void doc.refetch()} /> },
          { key: 'history', label: t(flow ? 'pr.history' : 'gr.tabApprovers'), hidden: creating, content: flow
            ? <DocumentRecordList key={`${id}-${d.version}`} path={`/${cfg.path}/${id}/history`} items={d.history}
                nextCursor={d.historyCursor} render={history => <Stack sx={{ pb: history.length ? 1 : 0 }}><DocumentHistoryTable history={history} /></Stack>} />
            : <HistoryList history={d.history} /> },
        ]} />
      </DetailPageLayout>
  );
  const LegacyEditor = cfg.Create;
  return (
    <>
      {editorActive
        ? <PrPageEditor key={editorRevision} detail={creating ? undefined : d} user={me.data} onBack={onBack} dossier={dossier}
            onResult={setResult} onSaved={(savedId, number, submit) => {
              const outcome: ActionResult = { success: true, action: t(submit ? 'doc.submit' : 'grr.save'),
                message: t(`pr.result.success.${submit ? 'submit' : creating ? 'create' : 'save'}`, { number }),
                status: submit ? t('pr.resultStatus', { status: t('status.WAITING_FOR_APPROVE') }) : undefined };
              void qc.invalidateQueries({ queryKey: ['pr', 'list'] });
              void qc.invalidateQueries({ queryKey: ['/purchase-requisitions'] });
              void qc.invalidateQueries({ queryKey: ['sc-prs'] });
              void qc.invalidateQueries({ queryKey: ['pr-dossier', savedId] });
              if (submit) void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
              if (creating) navigate(`/${cfg.path}/${savedId}${location.search}`, { replace: true, state: { prResult: outcome } });
              else {
                setResult(outcome);
                void doc.refetch().then(response => { if (response.isSuccess) setEditorRevision(n => n + 1); });
              }
            }}>{renderPage}</PrPageEditor>
        : poEditorActive ? <PoPageEditor key={editorRevision} initial={initialPo} detail={creating ? undefined : d}
            dossier={{ ...dossier, pending: dossier.pending || dossierSave.isPending }} ownerId={ownerId} setOwner={setOwner}
            onBack={onBack} onResult={setResult} onSaved={async (savedId, number, submit) => {
              const outcome: ActionResult = { success: true, action: t(submit ? 'doc.submit' : 'grr.save'), message: t(submit ? 'po.result.success.submit' : 'po.saved', { number }),
                status: submit ? t('pr.resultStatus', { status: t('status.WAITING_FOR_APPROVE') }) : undefined };
              if (creating) navigate(`/${cfg.path}/${savedId}`, { replace: true, state: { prResult: outcome } });
              else {
                setResult(outcome);
                const [response] = await Promise.all([doc.refetch(), qc.invalidateQueries({ queryKey: ['po-dossier', savedId] })]);
                dossier.revert();
                if (response.isSuccess) setEditorRevision(n => n + 1);
              }
            }}>{renderPage}</PoPageEditor>
          : grrEditorActive ? <GrrPageEditor key={editorRevision} poId={sourcePoId} detail={creating ? undefined : d}
            dossier={{ ...dossier, pending: dossier.pending || dossierSave.isPending }} onBack={onBack} onResult={setResult}
            onSaved={async (savedId, number, submit) => {
              const outcome: ActionResult = { success: true, action: t(submit ? 'doc.submit' : 'grr.save'), message: t(submit ? 'grr.result.submit' : 'grr.result.save', { number }),
                status: submit ? t('pr.resultStatus', { status: t('status.WAITING_FOR_APPROVE') }) : undefined };
              if (creating) navigate(`/${cfg.path}/${savedId}`, { replace: true, state: { prResult: outcome } });
              else {
                setResult(outcome);
                const [response] = await Promise.all([doc.refetch(), qc.invalidateQueries({ queryKey: ['grr-dossier', savedId] })]);
                dossier.revert();
                if (response.isSuccess) setEditorRevision(n => n + 1);
              }
            }}>{renderPage}</GrrPageEditor>
          : renderPage()}
      {reason && <DocumentActivityDialog title={t('pr.viewReason')} entry={reason} onClose={() => setReason(null)} />}
      {router && flow && !editorActive && !poEditorActive && !grrEditorActive && <RouteDiscardGuard dirty={dossier.dirty} pending={dossier.pending || dossierSave.isPending} />}
      {workflowWarning && <FormDialog title={t('prDossier.dirty')} closeLabel={t('prDossier.continueEditing')}
        submitLabel={dossier.dirty ? t('common.discard') : undefined} submitAction="delete"
        pageGuardsNavigation canSubmit={!dossier.pending && !dossierSave.isPending} pending={false} error={null}
        onClose={() => setWorkflowWarning(false)} onSubmit={() => { dossier.revert(); setWorkflowWarning(false); }}>
        {t('prDossier.workflowWarning')}
      </FormDialog>}
      {result && <ActionResultDialog result={result} onClose={closeResult} />}
      {editing && LegacyEditor && <LegacyEditor edit={d} onClose={() => setEditing(false)} onCreated={() => { setEditing(false); void qc.invalidateQueries({ queryKey: [cfg.key] }); }} />}
      {action && (
        <DocActionDialog basePath={`/${cfg.path}/${id}`} action={action.action} approversPath={flow ? undefined : `/${cfg.path}/${id}/approvers`} approved={isPo || isGrr || action.completed} singleApprover={isPo || isGrr} hintNamespace={isGrr ? 'grr' : undefined} context={action.context}
          extension={isGrr && action.action === 'approve' && d.canEditFinance && d.finance ? { ...approveFinance, content:
            <GrrApproveFinance type={d.purchaseType as PurchaseType} finance={d.finance as GrrHeaderFinance}
              lines={d.lines as never} onChange={setApproveFinance} /> } : undefined}
          onReload={action.action === 'reassign' ? async () => {
            const latest = await doc.refetch({ throwOnError: true });
            const fresh = latest.data;
            if (!fresh?.canReassign || !action.context) return false;
            const step = fresh.approvalStatus === 'WAITING_FOR_RECEIPT' ? 'RECEIPT'
              : fresh.approvalStatus === 'WAITING_FOR_APPROVE' ? 'APPROVAL' : null;
            if (step !== action.context.step || (fresh.approvalRound ?? 0) !== action.context.round) return false;
            setAction({ ...action, assignee: fresh.assignedApproverName, context: { ...action.context, version: fresh.version } });
            return true;
          } : undefined}
          currentAssignee={action.assignee} currentAssigneeId={d.assignedApproverId} contextChanged={Boolean(action.context && (action.context.version !== d.version || action.context.round !== (d.approvalRound ?? 0)))}
          document={flow ? { type: t(`${cfg.key}.detailTitle`), number: d.documentNumber } : undefined}
          onResult={flow ? outcome => {
            setAction(null);
            const nextStatus: Partial<Record<DocAction, string>> = {
              approve: isPo ? 'WAITING_FOR_CONFIRMATION' : isGrr ? 'APPROVED' : 'WAITING_FOR_RECEIPT', receive: 'DONE', confirm: 'DONE',
              submit: 'WAITING_FOR_APPROVE', recall: 'DRAFT', reject: 'REJECTED', cancel: 'CANCELED',
            };
            setResult(outcome.success ? {
              ...outcome, action: t(`doc.history.${isPo && action.action === 'confirm' ? 'CONFIRM_ORDER' : action.action.toUpperCase()}`), message: t(`${cfg.key}.result.success.${action.action}`, { number: d.documentNumber }),
              status: nextStatus[action.action] ? t('pr.resultStatus', { status: t(`status.${nextStatus[action.action]}`) }) : undefined,
            } : { ...outcome, action: t(`doc.history.${isPo && action.action === 'confirm' ? 'CONFIRM_ORDER' : action.action.toUpperCase()}`), message: t(`${cfg.key}.result.failure.${action.action}`, { number: d.documentNumber }) });
          } : undefined}
          draftCandidates={flow ? { approverId: d.draftApproverId, receiverId: d.draftReceiverId, approverName: d.draftApproverName, receiverName: d.draftReceiverName } : undefined}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            void qc.invalidateQueries({ queryKey: [cfg.key] });
            if (isPr) {
              void qc.invalidateQueries({ queryKey: ['/purchase-requisitions'] });
              void qc.invalidateQueries({ queryKey: ['sc-prs'] });
              void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
            }
            if (isPo) void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
            if (isPo) void qc.invalidateQueries({ queryKey: ['/purchase-orders/list'] });
          }} />
      )}
    </>
  );
}
