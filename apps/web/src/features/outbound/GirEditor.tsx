import { girActionResult } from './gir-action-result';
import { useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Divider, Alert, Stack, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material';
import { api } from '../../services/api-client';
import { ApprovalStatusChip, DetailPageLayout, DetailTabs, FormDialog, GridText, ScrollTable, StatusChip } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentWorkflowNodes, DocumentWorkflowStepper, WorkflowCardField } from '../../shared/components/DocumentWorkflow';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { LineTraceButton } from '../../shared/components/DocumentTrace';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { formatQuantity, quantityHundredths, quantityIssue } from '../../shared/utils/quantity';
import { useMe } from '../identity';
import type { GirDetail, PrLineOption } from './types';
import { DocumentDossierPanel, usePrDossier } from '../procurement';
import { ActionResultDialog, type ActionResult } from '../../shared/components/ActionResultDialog';
import { GirSourcePicker, sourceKey } from './GirSourcePicker';
import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import { IconButton, Tooltip } from '@mui/material';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { useActionValidation, ValidationMessage, type ValidationAttempt } from '../../shared/components/DocumentValidation';

export interface GirCreateSource {
  contract: { id: number; documentNumber: string };
  selected: PrLineOption[];
}

interface EditorLine {
  key: string;
  id?: number;
  sourceId?: number;
  prId?: number | null;
  productId: number;
  number: string | null;
  partNumber: string;
  name: string;
  uom: string;
  serial: boolean;
  contractItemCode?: string | null;
  contractItem?: string | null;
  max?: number;
  quantity: string;
}

const basePath = '/goods-issue-requests';
const fromSource = (line: PrLineOption): EditorLine => ({
  key: sourceKey(line), sourceId: line.id, prId: line.purchaseRequisitionId, productId: line.productId, number: line.prNumber,
  partNumber: line.partNumber, name: line.productName, uom: line.uom, serial: line.isSerialTracked,
  contractItemCode: line.contractItemCode, contractItem: line.contractItem, max: line.remainingQuantity, quantity: String(line.remainingQuantity),
});

export function GirEditor({ source, detail, onClose, onCancelDocument }: { source?: GirCreateSource; detail?: GirDetail; onClose: () => void; onCancelDocument?: () => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const router = useContext(UNSAFE_DataRouterContext);
  const { data: me } = useMe();
  const dossier = usePrDossier(detail?.id ?? 0, Boolean(me), false, 'gir');
  const [savedId, setSavedId] = useState<number | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const allowNavigation = useRef(false);
  const contractId = source?.contract.id ?? detail?.salesContractId;
  const contractInfo = detail ?? source?.selected[0];
  const category = source?.selected[0]?.category ?? detail?.category;
  const [purpose, setPurpose] = useState(detail?.purpose ?? '');
  const [approver, setApprover] = useState<number | ''>(detail?.draftApproverId ?? '');
  const [approverName, setApproverName] = useState(detail?.draftApproverName ?? '');
  const [tab, setTab] = useState('general');
  const { attempt, begin, reveal } = useActionValidation(setTab);
  const [discard, setDiscard] = useState(false);
  const [discardToCancel, setDiscardToCancel] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [lines, setLines] = useState<EditorLine[]>(() => (detail?.lines.map(line => ({
    key: line.purchaseRequisitionLineId ? `${line.purchaseRequisitionLineId}:${line.productId}` : String(line.id), id: line.id,
    sourceId: line.purchaseRequisitionLineId ?? undefined, prId: line.purchaseRequisitionId, productId: line.productId, number: line.prNumber, partNumber: line.partNumber,
    name: line.productName, uom: line.uom, serial: line.isSerialTracked, contractItemCode: line.contractItemCode, contractItem: line.contractItem, quantity: String(line.quantity),
  })) ?? source?.selected.map(fromSource) ?? []));
  const [initial] = useState(() => JSON.stringify([purpose, approver, lines]));
  const dirty = dossier.dirty || JSON.stringify([purpose, approver, lines]) !== initial;
  const limits = useQuery({ queryKey: ['gir-pr-lines', contractId, detail?.id], enabled: Boolean(detail && contractId),
    queryFn: () => api<PrLineOption[]>(`/sales-contracts/${contractId}/gir-pr-lines?excludeGirId=${detail!.id}`) });
  const limitsByLine = new Map((limits.data ?? []).map(line => [sourceKey(line), line.remainingQuantity]));
  const group = useQuery({ queryKey: ['gir-project-group'], enabled: !detail,
    queryFn: () => api<{ id: number; code: string; name: string }>(`${basePath}/project-group`) });
  const approverPath = `${basePath}/${detail?.id ?? 'project-group'}/approvers`;
  const candidates = useQuery({ queryKey: ['gir-approvers', approverPath],
    queryFn: () => api<{ approvers: { id: number; fullName: string }[] }>(approverPath) });
  const checked = useSelectedPerson(approverPath, String(approver), Boolean(approver), 'approvers');
  const canSubmit = Boolean(approver && checked.data && !checked.isFetching);
  const save = useMutation({
    mutationFn: (submit: boolean) => api<{ id: number; documentNumber: string } | undefined>(detail ? `${basePath}/${detail.id}` : basePath, {
      method: detail ? 'PATCH' : 'POST',
      body: JSON.stringify({ ...(detail ? { version: detail.version } : { salesContractId: contractId }),
        purpose: purpose.trim(), draftApproverId: approver || null, ...(submit && { submitApproverId: approver }),
        ...(dossier.dirty && dossier.payload ? { dossier: dossier.payload } : {}),
        lines: lines.map(line => ({ ...(line.id ? { id: line.id } : { purchaseRequisitionLineId: line.sourceId, productId: line.productId }),
          quantity: Number(line.quantity) })),
      }),
    }),
    onSuccess: (saved, submit) => {
      allowNavigation.current = !detail;
      setSavedId(detail?.id ?? saved?.id ?? null);
      setResult(girActionResult(t, t(submit ? 'doc.submit' : 'grr.save'), detail?.documentNumber ?? saved?.documentNumber,
        { success: true }, submit ? t('status.WAITING_FOR_APPROVE') : !detail ? t('status.DRAFT') : undefined));
    },
    onError: (error, submit) => setResult(girActionResult(t, t(submit ? 'doc.submit' : 'grr.save'), detail?.documentNumber, { success: false, error })),
  });
  const closeResult = async () => {
    setResult(null);
    if (savedId === null) return;
    await Promise.all([qc.invalidateQueries({ queryKey: ['girs'] }), qc.invalidateQueries({ queryKey: ['gir'] })]);
    void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
    if (!detail) navigate(basePath + '/' + savedId, { replace: true });
    setSavedId(null);
  };
  useEffect(() => {
    if (!dirty && !save.isPending && !dossier.pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, save.isPending, dossier.pending]);
  const close = () => { setDiscardToCancel(false); if (dirty) setDiscard(true); else onClose(); };
  const groupLabel = detail ? [detail.warehouseGroupCode, detail.warehouseGroupName].join(' · ')
    : group.data ? [group.data.code, group.data.name].join(' · ') : undefined;
  // FE-VALIDATION-001 (COM1.3): errors follow the last action pressed and the current values; the project group, a running
  // request or check and an unchanged Edit still decide whether the buttons can be pressed (action availability, COM3).
  const linesError = attempt && !lines.length ? t('po.lineRequired') : undefined;
  const badLines = lines.filter(line => quantityIssue(line.quantity, line.serial));
  const badLine = badLines[0];
  // COMMON-EDITABLE-GRID-002: one message row for the grid; the cause of each cell is in its tooltip.
  const gridError = linesError ?? (attempt && badLines.length ? t('scDoc.lineErrors', { count: badLines.length }) : undefined);
  const dossierError = Boolean(attempt && dossier.invalid);
  const approverError = attempt === 'submit' && !approver ? t('po.approverRequired')
    : attempt && approver && checked.isSuccess && !checked.data ? t('gir.approverUnavailable') : undefined;
  const busy = save.isPending || dossier.pending || Boolean(approver && checked.isFetching);
  function validate(action: ValidationAttempt) {
    begin(action);
    if (!lines.length) return;
    if (badLine) { reveal(undefined, 'gir-quantity-' + badLine.key); return; }
    if (dossier.invalid) { setTab('dossier'); return; }
    if ((action === 'submit' && !approver) || (approver && checked.isSuccess && !checked.data)) { reveal('workflow', 'gir-draft-approver'); return; }
    if (action === 'submit') setConfirm(true); else save.mutate(false);
  }
  const workflow = [
    { key: 'create', label: t('pr.step.CREATE'), state: 'creating' as const,
      status: <StatusChip label={t('pr.stepState.creating')} tone="neutral" />,
      details: <><WorkflowCardField person label={t('gr.createdBy')} value={detail?.createdByName ?? me?.fullName} />
        <WorkflowCardField label={t('pr.workflowRole')} value={detail?.creatorRole} /></> },
    { key: 'approve', label: t('pr.step.APPROVAL'), state: 'future' as const, status: <StatusChip label={t('pr.stepState.future')} tone="neutral" />, details: <>
      <PersonPickerField fieldId="gir-draft-approver" label={t('gr.approver')} id={String(approver)} name={approverName}
        path={approverPath} pageType="approvers" disabled={save.isPending}
        helperText={t('common.requiredToSubmit')} error={approverError} onChange={(id, name) => {
          setApprover(id ? Number(id) : '');
          setApproverName(name);
        }} />
      <WorkflowCardField label={t('pr.workflowRole')} value={checked.data?.role} />
      {candidates.isSuccess && !candidates.data.approvers.length && <Alert severity="info">{t('gir.noApprovers')}</Alert>}
      {!approverError && checked.isSuccess && Boolean(approver) && !checked.data && <Alert severity="warning">{t('gir.approverUnavailable')}</Alert>}
    </> },
  ];
  const goods = <Stack spacing={1} sx={{ px: 2, py: 1.25, minHeight: 0 }}>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end', alignItems: 'center' }}>
          {gridError && <ValidationMessage warning>{gridError}</ValidationMessage>}
          <Tooltip title={contractId ? '' : t('gir.chooseContractFirst')}><span>
            <ActionButton action="add" variant="outlined" disabled={!contractId || save.isPending} onClick={() => setPicking(true)}>
              {t('pr.addGoods')}
            </ActionButton>
          </span></Tooltip>
        </Stack>
        <ScrollTable label={t('gir.selectLines')} minWidth={966}
          columnWidths={[49, 157, 113, 133, undefined, 54, 162, 96, 86]} visibleScrollbar>
          <TableHead><TableRow>{['gir.lineNumber', 'gir.prCode', 'gir.contractItem', 'product.partNumber', 'product.name', 'product.uom', 'gir.remainingLabel', 'gir.requested'].map(key =>
            <TableCell key={key} align={['gir.lineNumber', 'gir.remainingLabel', 'gir.requested'].includes(key) ? 'right' : 'left'}>{key === 'gir.lineNumber' ? '#' : t(key)}</TableCell>)}
            <TableCell align="center">{t('common.actions')}</TableCell></TableRow></TableHead>
          <TableBody>{lines.map((line, index) => {
            const used = line.sourceId === undefined ? 0 : lines.filter(other => other.sourceId === line.sourceId)
              .reduce((total, other) => total + quantityHundredths(other.quantity), 0) - quantityHundredths(line.quantity);
            const limit = limitsByLine.get(line.key) ?? line.max;
            const max = limit == null ? undefined : Math.max(0, (quantityHundredths(limit) - used) / 100);
            return <TableRow key={line.key}>
              <TableCell align="right">{index + 1}</TableCell>
              <TableCell><GridText value={line.number || '—'} to={line.prId ? `/purchase-requisitions/${line.prId}` : undefined} /></TableCell>
              <TableCell><GridText value={[line.contractItemCode, line.contractItem].filter(Boolean).join(' / ')} /></TableCell>
              <TableCell><GridText value={line.partNumber} trailing={line.sourceId && <LineTraceButton entry="PR" id={line.sourceId}
                compact partNumber={line.partNumber} productName={line.name} reference={line.number ?? undefined} />} /></TableCell><TableCell><GridText value={line.name} /></TableCell><TableCell>{line.uom}</TableCell>
              <TableCell align="right">{limit == null ? '—' : formatQuantity(limit, i18n.language)}</TableCell>
              <TableCell align="right"><QuantityInput id={'gir-quantity-' + line.key} grid validationRequested={Boolean(attempt)} required sx={{ width: '100%' }} inputLabel={`${t('gir.requested')} ${line.partNumber}`} value={line.quantity}
                serialTracked={line.serial} max={max} overText={max == null ? undefined : t('gir.overRemaining', { max: formatQuantity(max, i18n.language) })}
                onChange={quantity => setLines(current => current.map(item => item.key === line.key ? { ...item, quantity } : item))} /></TableCell>
              <TableCell align="center"><IconButton size="small" color="error" aria-label={`${t('grr.removeLine')} ${line.partNumber}`}
                onClick={() => setLines(current => current.filter(item => item.key !== line.key))}><DeleteOutline fontSize="small" /></IconButton></TableCell>
            </TableRow>;
          })}</TableBody>
        </ScrollTable>
  </Stack>;
  return <DetailPageLayout title={t('gir.title')} documentNumber={detail?.documentNumber} onBack={close}
    status={detail && <ApprovalStatusChip status={detail.approvalStatus} />}
    error={group.error ?? candidates.error ?? limits.error} loading={!detail && group.isLoading}
    footerAside={approver && checked.isFetching ? t('common.loading') : undefined}
    footer={<Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      <ActionButton action="cancel" variant="outlined" disabled={save.isPending} onClick={close}>{t('common.cancel')}</ActionButton>
      {onCancelDocument && <ActionButton action="void" variant="outlined" color="error" disabled={save.isPending} onClick={() => {
        if (dirty) { setDiscardToCancel(true); setDiscard(true); } else onCancelDocument();
      }}>{t('doc.cancel')}</ActionButton>}
      <ActionButton action="save" variant="outlined" disabled={!groupLabel || busy || Boolean(detail && !dirty)}
        onClick={() => validate('save')}>{t('grr.save')}</ActionButton>
      <ActionButton action="submit" disabled={!groupLabel || busy} onClick={() => validate('submit')}>{t('doc.submit')}</ActionButton>
    </Stack>}>
    <DocumentWorkflowStepper steps={workflow} />
    <DetailTabs compact below={<><Divider />{goods}</>} value={tab} onChange={setTab} tabs={[
      { key: 'general', label: t('gr.tabGeneral'), content: <>
        <DocumentFormGrid compact>
          <DocumentFormCell span={4}><ReadOnlyField label={t('gir.salesContract')} value={detail?.salesContractNumber ?? source?.contract.documentNumber}
            to={contractId ? `/sales-contracts/${contractId}` : undefined} /></DocumentFormCell>
          <DocumentFormCell span={4}><ReadOnlyField label={t('nav.warehouseGroups')} value={groupLabel} /></DocumentFormCell>
          <DocumentFormCell span={4}><ReadOnlyField label={t('pr.category')} value={category && t(`category.${category}`)} /></DocumentFormCell>
                <DocumentFormCell span={4}><ReadOnlyField label={t('gir.customer')} value={contractInfo?.customerName} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('gir.salesOwner')} value={contractInfo?.responsibleSalesName} /></DocumentFormCell>
      <DocumentFormCell span={4}><ReadOnlyField label={t('gir.pmOwner')} value={contractInfo?.responsiblePmName} /></DocumentFormCell>
          <DocumentFormCell><TextField fullWidth size="small" multiline minRows={2} label={t('gir.description')} value={purpose}
            onChange={event => setPurpose(event.target.value)} /></DocumentFormCell>
        </DocumentFormGrid>
      </> },
      { key: 'dossier', label: t('pr.dossier'), invalid: dossierError, content: <DocumentDossierPanel model={dossier} saving={save.isPending} onResult={setResult} /> },
      { key: 'workflow', label: t('gr.tabApprovers'), invalid: Boolean(approverError), content: <DocumentWorkflowNodes steps={workflow} compact /> },
    ]} />
    {router && <RouteDiscardGuard dirty={dirty} pending={save.isPending} allowNavigation={() => allowNavigation.current} />}
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => { allowNavigation.current = true; if (discardToCancel) onCancelDocument?.(); else onClose(); }} />}
    {confirm && <FormDialog title={t('doc.submit')} submitAction="submit" submitLabel={t('doc.submit')} canSubmit={canSubmit}
      error={null} pending={false} onClose={() => setConfirm(false)} onSubmit={() => { setConfirm(false); save.mutate(true); }}>
      {t('grr.submitConfirm', { name: approverName })}
    </FormDialog>}
    {result && <ActionResultDialog result={result} onClose={closeResult} />}
    {picking && contractId && <GirSourcePicker contract={{ id: contractId, documentNumber: detail?.salesContractNumber ?? source?.contract.documentNumber ?? '' }}
      category={category} documentId={detail?.id} exclude={new Set(lines.map(line => line.key))} onClose={() => setPicking(false)}
      onPick={picked => { setLines(current => [...current, ...picked.map(fromSource)]); setPicking(false); }} />}
  </DetailPageLayout>;
}
