import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Divider, Stack, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { UNSAFE_DataRouterContext, useBeforeUnload, useLocation, useNavigate } from 'react-router-dom';
import { useMe } from '../identity';
import { DocumentDossierPanel, FinanceStatus, PrNotes, usePrDossier } from '../procurement';
import { DocumentHistoryTable } from '../workflow';
import { api, ApiError } from '../../services/api-client';
import { useActionValidation, ValidationMessage } from '../../shared/components/DocumentValidation';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { giErrorMessage } from './gi-errors';
import { ApprovalStatusChip, DetailPageLayout, DetailTabs, FormDialog, GridText, PageBreadcrumbs, ScrollTable, StatusChip } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActionResultDialog, type ActionResult } from '../../shared/components/ActionResultDialog';
import { LineTraceButton } from '../../shared/components/DocumentTrace';
import { DocumentWorkflowNodes, DocumentWorkflowStepper, WorkflowCardField } from '../../shared/components/DocumentWorkflow';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { formatQuantity, quantityHundredths, quantityIssue } from '../../shared/utils/quantity';
import { fmtDate } from '../../shared/utils/format';
import { formatDocumentAmount, issueValueExact, issueValueVnd } from '../../shared/utils/document-money';
import { DocumentFinanceLayout, DocumentFinanceRow } from '../../shared/components/DocumentFinanceLayout';
import { LotPicker, SerialPicker } from './GiStockPickers';
import { GiAllocationWorkspace } from './GiAllocationWorkspace';
import { GiDocumentHeader } from './GiDocumentHeader';
import { GiWarehouseDialog } from './GiWarehouseDialog';
import type { AvailableLot, GiDetail, GiSourceLine } from './types';

type Serial = { goodsReceiptDetailId: number; serialNumber: string; unitCost?: string; unavailable?: boolean };
type DraftLine = { quantity?: string; lots?: Record<number, string>; serials?: Serial[] };

export function GiCreatePage({ detail: openedDetail, onClose, onCancel, onSaved, submitOnOpen }: {
  detail?: GiDetail; onClose?: () => void; onCancel?: () => void; onSaved?: (submitting: boolean) => void; submitOnOpen?: boolean;
} = {}) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const router = useContext(UNSAFE_DataRouterContext);
  const client = useQueryClient();
  const { data: me } = useMe();
  const detail = useRef(openedDetail).current;
  // COMMON-PRICE-001: the saved GI carries the API flag; a new one follows the reader's GI.VIEW_PRICE (the API sends costs only then).
  const priced = detail ? Boolean(detail.canViewPrice) : Boolean(me?.permissions?.includes('GI.VIEW_PRICE'));
  const search = new URLSearchParams(location.search);
  const requestId = detail?.goodsIssueRequestId ?? Number(search.get('requestId'));
  // UAT-F03: the warehouse is chosen before Create (GiWarehouseDialog) and arrives in the URL; it is fixed here.
  const urlWarehouse = Number(search.get('warehouseId')) || 0;
  const sources = useQuery({
    queryKey: ['gi-sources', requestId], enabled: Number.isInteger(requestId) && requestId > 0,
    queryFn: () => api<GiSourceLine[]>(`/goods-issues/sources?requestId=${requestId}`),
  });
  const [sourceSnapshot, setSourceSnapshot] = useState<GiSourceLine[]>([]);
  useEffect(() => {
    const incoming = sources.data;
    if (!incoming?.length) return;
    setSourceSnapshot(previous => {
      const known = new Set(previous.map(line => `${line.warehouseId}:${line.lineId}`));
      return [...previous, ...incoming.filter(line => !known.has(`${line.warehouseId}:${line.lineId}`))];
    });
  }, [sources.data]);
  const snapshots = sourceSnapshot.length ? sourceSnapshot : sources.data ?? [];
  const warehouses = [...new Map(snapshots.map(row => [row.warehouseId, row])).values()];
  const warehouse = warehouses.find(row => row.warehouseId === urlWarehouse);
  const selected = detail?.warehouseId ?? warehouse?.warehouseId ?? 0;
  const dossier = usePrDossier(detail?.id ?? 0, selected > 0, false, 'gi', selected);
  const [drafts, setDrafts] = useState<Record<number, Record<number, DraftLine>>>({});
  // F07: free quantity per lot; seeded from the saved draft so a lot taken elsewhere counts as unavailable before its picker opens.
  const [lotLimits, setLotLimits] = useState<Record<string, Map<number, number>>>(() => Object.fromEntries(detail?.lines
    .filter(line => line.lots.some(lot => lot.availableQuantity !== undefined))
    .map(line => [detail.warehouseId + ':' + line.goodsIssueRequestLineId,
      new Map(line.lots.map(lot => [lot.inventoryLotId, quantityHundredths(lot.availableQuantity ?? 0)]))]) ?? []));
  const [lotNames, setLotNames] = useState(() => new Map(detail?.lines.flatMap(line => line.lots.map(lot => [lot.inventoryLotId, lot.goodsReceiptNumber] as const)) ?? []));
  // INV5.5 F01: exact lot unit costs (GI.VIEW_PRICE) of saved and offered lots; the estimate is computed here, no API call per change.
  const [lotCosts, setLotCosts] = useState(() => new Map(detail?.lines.flatMap(line => line.lots.map(lot => [lot.inventoryLotId, lot.unitCost] as const)) ?? []));
  const rememberLots = useCallback((lineId: number, warehouseId: number, lots: AvailableLot[]) => {
    setLotCosts(previous => new Map([...previous, ...lots.map(lot => [lot.inventoryLotId, lot.unitCost] as const)]));
    setLotNames(previous => new Map([...previous, ...lots.map(lot => [lot.inventoryLotId, lot.goodsReceiptNumber] as const)]));
    setLotLimits(previous => ({ ...previous, [warehouseId + ':' + lineId]: new Map(
      lots.map(lot => [lot.inventoryLotId, quantityHundredths(lot.availableQuantity)]),
    ) }));
  }, []);
  const [approver, setApprover] = useState({ id: String(detail?.draftApproverId ?? ''), name: detail?.draftApproverName ?? undefined });
  const [confirm, setConfirm] = useState(false);
  const [tab, setTab] = useState('general');
  const { attempt, begin, reveal } = useActionValidation(setTab);
  const initialSubmit = useRef(submitOnOpen);
  const [description, setDescription] = useState(detail?.description ?? '');
  const [message, setMessage] = useState<{ text: string; cause?: ValidationCause }>({ text: '' });
  const setValidation = (text: string, cause?: ValidationCause) => setMessage({ text, cause });
  const [focusLine, setFocusLine] = useState<{ id: number }>();
  const savedAsSubmit = useRef(false);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const draft = drafts[selected] ?? {};
  const [result, setResult] = useState<ActionResult>();
  const nextId = useRef<number>(undefined);
  const canLeave = useRef(false);
  const liveSources = new Map((sources.data ?? []).filter(line => line.warehouseId === selected).map(line => [line.lineId, line]));
  const prefills = new Map(snapshots.filter(line => line.warehouseId === selected).map(line => [line.lineId, line.defaultQuantity]));
  const lineSet = new Map(snapshots.filter(line => line.warehouseId === selected).map(line => [line.lineId,
    liveSources.get(line.lineId) ?? { ...line, availableQuantity: '0', remainingQuantity: '0', defaultQuantity: '0' }]));
  const existing = new Map(detail?.lines.map(line => [line.goodsIssueRequestLineId, line]) ?? []);
  for (const [id, line] of existing) {
    if (lineSet.has(id) || !detail) continue;
    lineSet.set(id, {
      requestId, requestNumber: detail.girNumber, warehouseId: detail.warehouseId, warehouseCode: detail.warehouseCode, warehouseName: '',
      lineId: id, requestLineNumber: line.requestLineNumber, partNumber: line.partNumber, productName: line.productName, uom: line.uom, isSerialTracked: line.isSerialTracked,
      prId: line.prId, prLineId: line.prLineId, prNumber: line.prNumber,
      availableQuantity: '0', remainingQuantity: '0', defaultQuantity: '0',
    });
  }
  const lines = [...lineSet.values()];
  const quantities = lines.map(line => {
    const original = existing.get(line.lineId);
    const input = draft[line.lineId];
    const value = input?.quantity ?? original?.quantity ?? (detail ? '0' : prefills.get(line.lineId) ?? '0');
    const lotValues = input?.lots ?? Object.fromEntries(original?.lots.map(lot => [lot.inventoryLotId, String(lot.quantity)]) ?? []);
    const lots = Object.entries(lotValues).filter(([, quantity]) => Number(quantity) > 0)
      .map(([id, quantity]) => ({ inventoryLotId: Number(id), quantity: Number(quantity) }));
    const serials = input?.serials ?? original?.serials ?? [];
    const hundredths = quantityHundredths(value || 0);
    const allocated = lots.reduce((sum, lot) => sum + quantityHundredths(lot.quantity), 0);
    // UAT-F02: a saved quantity may outlive the stock it was picked from, never the GIR quota (drafts hold none);
    // a line no longer in the source list keeps its saved quantity and the backend re-checks the quota.
    const saved = Number(original?.quantity ?? 0);
    const limit = Math.max(Number(line.defaultQuantity), liveSources.has(line.lineId) ? Math.min(saved, Number(line.remainingQuantity)) : saved);
    const lotFormatInvalid = Object.values(lotValues).some(quantity => Boolean(quantity && Number(quantity) !== 0 && quantityIssue(quantity)));
    const quantityValid = !value || Number(value) === 0 || (!quantityIssue(value, line.isSerialTracked)
      && hundredths <= quantityHundredths(limit));
    // F03: a draft SN taken by another GI since it was saved blocks the line until it is unselected.
    const stale = serials.filter(serial => serial.unavailable);
    const availability = lotLimits[selected + ':' + line.lineId];
    // F07: a lot that no longer covers its pick stays selected but, like a stale SN, is not a valid allocation; D1: it blocks Save too.
    const shortLots = availability ? lots.filter(lot => quantityHundredths(lot.quantity) > (availability.get(lot.inventoryLotId) ?? 0)) : [];
    const lotShort = shortLots.length > 0;
    const allocationValid = allocated <= hundredths && serials.length <= Number(value || 0) && !lotFormatInvalid && !stale.length && !lotShort;
    const valid = quantityValid && allocationValid;
    // F06/F07: the one count of valid allocation shared by progress, counters, value and submit checks.
    const validAllocated = line.isSerialTracked ? (serials.length - stale.length) * 100
      : allocated - shortLots.reduce((sum, lot) => sum + quantityHundredths(lot.quantity), 0);
    // F01: a line is valued only when valid and fully allocated, never from a partial allocation.
    const covered = valid && !lotShort && hundredths > 0 && Number(value) <= Number(line.defaultQuantity) && validAllocated === hundredths;
    const exact = priced && covered ? issueValueExact(line.isSerialTracked
      ? serials.map(serial => ({ quantity: 1, unitCost: serial.unitCost }))
      : lots.map(lot => ({ quantity: String(lot.quantity), unitCost: lotCosts.get(lot.inventoryLotId) }))) : null;
    return { line, value, lots, lotValues, serials, stale, shortLots, allocated, validAllocated, hundredths, limit, valid, lotShort, quantityValid, allocationValid, exact };
  });
  // UAT-F01: a line's message disappears once that line's input changed and no longer has the problem; other messages stay.
  const cause = message.cause;
  const causeRow = cause && quantities.find(row => row.line.lineId === cause.lineId);
  const resolved = cause && (!causeRow || (causeKey(causeRow) !== cause.key && (cause.kind === 'quantity' ? causeRow.quantityValid
    : causeRow.quantityValid && causeRow.allocationValid && (!cause.complete || causeRow.validAllocated === causeRow.hundredths))));
  const validation = resolved ? '' : message.text;
  const chosen = quantities.filter(row => row.hundredths > 0);
  const estimate = chosen.length && chosen.every(row => row.exact !== null)
    ? issueValueVnd(chosen.reduce((sum, row) => sum + row.exact!, BigInt(0))) : null;
  const vnd = (value: string | null) => value === null ? t('gi.valueIncomplete') : formatDocumentAmount(value, 0, i18n.language);
  const lineDirty = detail ? chosen.length !== existing.size || quantities.some(row => {
    const saved = existing.get(row.line.lineId);
    if (!row.valid) return true;
    if (!saved) return row.hundredths > 0;
    return row.hundredths !== quantityHundredths(saved.quantity)
      || row.serials.length !== saved.serials.length
      || row.serials.some(serial => !saved.serials.some(item => item.goodsReceiptDetailId === serial.goodsReceiptDetailId))
      || row.lots.length !== saved.lots.length
      || row.lots.some(lot => !saved.lots.some(item => item.inventoryLotId === lot.inventoryLotId && Number(item.quantity) === lot.quantity));
  }) : Object.keys(drafts).length > 0;
  const dirty = Boolean(lineDirty || dossier.dirty || description.trim() !== (detail?.description ?? '')
    || approver.id !== String(detail?.draftApproverId ?? ''));
  const valid = chosen.length > 0 && quantities.every(row => row.valid) && !dossier.invalid && !dossier.pending;
  const canSubmit = valid && Boolean(approver.id) && chosen.every(({ line, validAllocated, hundredths, value }) =>
    Number(value) <= Number(line.defaultQuantity) && validAllocated === hundredths);
  const setLine = (id: number, change: DraftLine) => setDrafts(previous => ({
    ...previous, [selected]: { ...previous[selected], [id]: { ...previous[selected]?.[id], ...change } },
  }));
  const save = useMutation({
    mutationFn: async (submit: boolean) => {
      const payload = { description: description.trim() || (detail?.description ? '' : undefined), dossier: dossier.dirty ? dossier.payload : undefined,
        draftApproverId: approver.id ? Number(approver.id) : detail?.draftApproverId ? null : undefined,
        submitApproverId: submit ? Number(approver.id) : undefined,
        lines: chosen.map(row => ({
        goodsIssueRequestLineId: row.line.lineId, quantity: Number(row.value), lots: row.lots,
        goodsReceiptDetailIds: row.serials.map(serial => serial.goodsReceiptDetailId),
      })) };
      if (detail) {
        await api('/goods-issues/' + detail.id, { method: 'PATCH', body: JSON.stringify({ ...payload, version: detail.version }) });
        return detail;
      }
      return api<{ id: number; documentNumber: string }>('/goods-issues', {
        method: 'POST', body: JSON.stringify({ ...payload, goodsIssueRequestId: requestId, warehouseId: selected }),
      });
    },
    onSuccess: (response, submit) => {
      nextId.current = response.id;
      savedAsSubmit.current = submit;
      canLeave.current = true;
      void client.invalidateQueries({ queryKey: ['/goods-issues'] });
      void client.invalidateQueries({ queryKey: ['gi-sources'] });
      void client.invalidateQueries({ queryKey: ['pr-notifications'] });
      const outcome: ActionResult = { success: true, action: t(submit ? 'doc.submit' : 'grr.save'),
        message: response.documentNumber, status: t('status.' + (submit ? 'WAITING_FOR_APPROVE' : detail?.approvalStatus ?? 'DRAFT')) };
      if (detail) setResult(outcome);
      else navigate('/goods-issues/' + response.id, { replace: true, state: { giResult: outcome } });
    },
    onError: (error, submit) => {
      const row = error instanceof ApiError && error.fieldIssue?.field === 'allocation' ? chosen[error.fieldIssue.index] : undefined;
      if (row) {
        // F07: the backend is the final check; refresh this line's stock so the picker marks what was taken meanwhile.
        void client.invalidateQueries({ queryKey: [row.line.isSerialTracked ? 'serials' : 'gi-lots', row.line.lineId] });
        showAllocationError(row, submit, (error as ApiError).code === 'SN_NOT_AVAILABLE', (error as ApiError).code === 'INSUFFICIENT_AVAILABLE_STOCK');
      }
      else {
        if (error instanceof ApiError && error.code === 'WORKFLOW_NO_ELIGIBLE_CANDIDATE') setTab('approval');
        setResult({ success: false, error: new Error(giErrorMessage(i18n, error)),
          action: t(submit ? 'doc.submit' : 'grr.save'), reference: detail?.documentNumber });
      }
    },
  });
  const sourceList = (location.state as { sourceList?: string } | null)?.sourceList ?? '?eligibleFor=GI';
  const back = onClose ?? (() => navigate(`/goods-issue-requests${sourceList}`));
  const leaveEditor = (next: () => void) => {
    if (save.isPending || dossier.pending || nextId.current) return;
    if (dirty) setLeave(() => next);
    else next();
  };
  const approverPath = detail ? '/goods-issues/' + detail.id + '/candidates' : '/goods-issues/catalog/approvers?warehouseId=' + selected;
  const approverCheck = useSelectedPerson(approverPath, approver.id, Boolean(approver.id && selected), 'approvers');
  // FE-VALIDATION-001 (COM1.3): field and tab errors follow the last action pressed and the current values.
  const approverError = attempt !== 'submit' ? undefined : !approver.id ? t('po.approverRequired')
    : approverCheck.isSuccess && !approverCheck.isFetching && approverCheck.data === null ? t('gir.approverUnavailable') : undefined;
  const emptyError = attempt && !chosen.length ? t('gi.checkQuantity') : '';
  const dossierError = Boolean(attempt && dossier.invalid);
  function showAllocationError(row: typeof quantities[number], complete: boolean, serialTaken = false, lotTaken = false) {
    const cause: ValidationCause = { lineId: row.line.lineId, kind: 'allocation', complete, key: causeKey(row) };
    setTab('details');
    setFocusLine({ id: row.line.lineId });
    const where = { line: row.line.requestLineNumber, part: row.line.partNumber };
    if (row.stale.length || serialTaken) {
      setValidation(t('gi.serialUnavailable', { ...where, serials: row.stale.map(serial => serial.serialNumber).join(', ') || t('gi.serialUnavailableUnknown') }), cause);
      return;
    }
    if (!row.line.isSerialTracked && (row.shortLots.length || lotTaken)) {
      setValidation(t('gi.lotUnavailable', { ...where, lots: row.shortLots.map(lot => lotNames.get(lot.inventoryLotId) ?? '#' + lot.inventoryLotId).join(', ')
        || t('gi.serialUnavailableUnknown') }), cause);
      return;
    }
    setValidation(t('gi.allocationError', { line: row.line.requestLineNumber, part: row.line.partNumber,
      quantity: formatQuantity(row.value, i18n.language), uom: row.line.uom }), cause);
  }
  async function requestAction(submit: boolean) {
    setValidation('');
    begin(submit ? 'submit' : 'save');
    if (dossier.invalid) { setTab('dossier'); return; }
    const invalid = quantities.find(row => !row.valid);
    if (invalid) {
      if (invalid.quantityValid) showAllocationError(invalid, submit);
      else {
        const issue = quantityIssue(invalid.value, invalid.line.isSerialTracked);
        const reason = issue ? t(`qty.${issue}`) : t('gi.remaining', {
          remaining: formatQuantity(invalid.limit, i18n.language), uom: invalid.line.uom,
        });
        setValidation(t('gi.quantityError', { line: invalid.line.requestLineNumber, part: invalid.line.partNumber, reason }),
          { lineId: invalid.line.lineId, kind: 'quantity', complete: submit, key: causeKey(invalid) });
        reveal('general', 'gi-quantity-' + invalid.line.lineId);
      }
      return;
    }
    if (!chosen.length) {
      if (quantities.length) reveal('general', 'gi-quantity-' + quantities[0].line.lineId); else setTab('general');
      return;
    }
    if (!submit) { if (!detail || dirty) save.mutate(false); return; }
    const incomplete = chosen.find(row => Number(row.value) > Number(row.line.defaultQuantity) || row.validAllocated !== row.hundredths);
    if (incomplete) { showAllocationError(incomplete, true); return; }
    if (!approver.id || !(await approverCheck.refetch()).data) {
      reveal('approval', 'gi-draft-approver'); return;
    }
    setConfirm(true);
  }
  useEffect(() => {
    if (!initialSubmit.current || !sources.isSuccess || dossier.loading) return;
    initialSubmit.current = false;
    void requestAction(true);
  });
  const steps = [
    { key: 'create', label: t('pr.step.CREATE'), state: 'creating' as const,
      status: <StatusChip label={t('pr.stepState.creating')} tone="neutral" />,
      details: <><WorkflowCardField person label={t('gr.createdBy')} value={detail?.createdByName ?? me?.fullName} />
        {detail?.creatorRole && <WorkflowCardField label={t('pr.workflowRole')} value={detail.creatorRole} />}
        {detail?.createdAt && <WorkflowCardField label={t('pr.createdAt')} value={fmtDate(detail.createdAt)} />}</> },
    { key: 'approval', label: t('pr.step.APPROVAL'), state: 'future' as const,
      status: <StatusChip label={t('pr.stepState.future')} tone="neutral" />, details: <><PersonPickerField fieldId="gi-draft-approver"
      label={t('gr.approver')} id={approver.id} name={approver.name} disabled={!selected || save.isPending}
      path={approverPath} pageType="approvers" helperText={t('common.requiredToSubmit')} error={approverError} onChange={(id, name) => setApprover({ id, name })} />
      {approverCheck.data?.role && <WorkflowCardField label={t('pr.workflowRole')} value={approverCheck.data.role} />}</> },
  ];
  const pending = save.isPending || Boolean(nextId.current);
  const ready = Boolean(detail || selected);
  // A link whose warehouse cannot issue from this request (out of scope, no stock, wrong id): explained, nothing to save.
  const unusable = !ready && urlWarehouse > 0 && sources.isSuccess;
  useBeforeUnload(event => {
    if (!canLeave.current && (dirty || pending || dossier.pending)) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  return <DetailPageLayout compact naturalFlow title={t(detail ? 'gi.title' : 'gi.create')} documentNumber={detail?.documentNumber}
    breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.warehouseOps') }, { label: t('nav.goodsIssues') },
      { label: detail?.documentNumber ?? t('gi.create') }]} />}
    status={detail && <ApprovalStatusChip status={detail.approvalStatus} />} onBack={() => leaveEditor(back)} backLabel={t(detail ? 'nav.goodsIssues' : 'nav.goodsIssueRequests')}
    loading={sources.isLoading} error={sources.error}
    footer={<Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
      <ActionButton action="cancel" variant="outlined" onClick={() => leaveEditor(back)} disabled={pending}>{t('common.cancel')}</ActionButton>
      {onCancel && <ActionButton action="void" onClick={() => leaveEditor(onCancel)} disabled={pending}>{t('doc.cancel')}</ActionButton>}
      {ready && <><ActionButton action="save" variant="outlined" onClick={() => void requestAction(false)}
        disabled={pending || dossier.pending}>{t('grr.save')}</ActionButton>
      <ActionButton action="submit" onClick={() => void requestAction(true)} disabled={pending || dossier.pending || approverCheck.isFetching}>{t('doc.submit')}</ActionButton></>}
    </Stack>}>
    {unusable && <ValidationMessage warning>{t(warehouses.length ? 'gi.warehouseNotEligible' : 'gi.noEligibleSource')}</ValidationMessage>}
    {ready && <>
      <DocumentWorkflowStepper steps={steps} />
      <DetailTabs compact value={tab} onChange={setTab} tabs={[
        { key: 'general', label: t('gr.tabGeneral'), invalid: Boolean(emptyError) || (Boolean(validation) && quantities.some(row => !row.quantityValid)),
          content: <DocumentFinanceLayout rows status={priced ? <FinanceStatus chip complete={estimate !== null} /> : undefined}
            finance={priced && <DocumentFinanceRow total muted={estimate === null} label={t('gi.valueEstimated')} hint={t('gi.valueHint.DRAFT')}>
              {vnd(estimate)}</DocumentFinanceRow>} business={<GiDocumentHeader beside={priced} source={detail ?? (sources.data ?? [])[0]}
          requestId={requestId} requestNumber={detail?.girNumber ?? warehouses[0]?.requestNumber} creator={detail?.createdByName} createdAt={detail?.createdAt}
          description={<TextField fullWidth size="small" multiline minRows={2} label={t('gir.description')}
            value={description} onChange={event => setDescription(event.target.value)} disabled={pending} />}
          warehouse={<ReadOnlyField label={t('inventory.warehouse')} value={detail ? [detail.warehouseCode, detail.warehouseName].filter(Boolean).join(' · ')
            : warehouse && `${warehouse.warehouseCode} · ${warehouse.warehouseName}`} />} />} /> },
        { key: 'details', label: t('gi.issueDetails'), invalid: Boolean(validation) && quantities.some(row => row.quantityValid && !row.allocationValid),
          content: <>{validation && <ValidationMessage warning>{validation}</ValidationMessage>}
            <GiAllocationWorkspace key={selected} focusLine={focusLine} lines={quantities.filter(row => row.hundredths > 0 || !row.valid).map(row => ({
            ...row.line, id: row.line.lineId, quantity: row.value,
            allocated: row.validAllocated / 100,
            invalid: !row.valid || row.lotShort || Number(row.value) > Number(row.line.defaultQuantity), row,
          }))} renderDetail={({ row: { line, value, serials, allocated, hundredths, lotValues } }) => <>
            {line.isSerialTracked
              ? <SerialPicker girLineId={line.lineId} warehouseId={selected} max={Number(value)} value={serials} saved={existing.get(line.lineId)?.serials} disabled={pending}
                focusRequest={focusLine?.id === line.lineId ? focusLine : undefined}
                priced={priced} onChange={items => setLine(line.lineId, { serials: items })} />
              : <LotPicker girLineId={line.lineId} warehouseId={selected} quantity={Number(value)} uom={line.uom} disabled={pending}
                focusRequest={focusLine?.id === line.lineId ? focusLine : undefined}
                savedLots={existing.get(line.lineId)?.lots} value={lotValues} valueLabel={priced ? t('gi.valueEstimated') : undefined} mismatch={allocated > hundredths} onAvailability={rememberLots}
                onChange={lots => setLine(line.lineId, { lots })} />}
          </>} /></> },
        { key: 'dossier', label: t('pr.dossier'), invalid: dossierError, content: <>{dossierError && <ValidationMessage warning>{t('gi.checkDossier')}</ValidationMessage>}
          <DocumentDossierPanel model={dossier} saving={pending} onResult={setResult} /></> },
        { key: 'approval', label: t('gr.tabApprovers'), invalid: Boolean(approverError), content: <DocumentWorkflowNodes steps={steps} compact /> },
        { key: 'notes', label: t('pr.notes'), hidden: !detail, content: detail && <PrNotes basePath="/goods-issues" id={detail.id}
          notes={openedDetail?.notes ?? []} nextCursor={openedDetail?.notesCursor ?? null}
          onSaved={() => void client.invalidateQueries({ queryKey: ['gi', detail.id] })} /> },
        { key: 'history', label: t('pr.history'), hidden: !detail, content: detail && <DocumentRecordList
          path={'/goods-issues/' + detail.id + '/history'} items={openedDetail?.history ?? []} nextCursor={openedDetail?.historyCursor}
          render={history => <DocumentHistoryTable history={history} />} /> },
      ]} below={tab !== 'details' && (lines.length > 0 || (tab === 'general' && (validation || emptyError))) && <><Divider /><Stack spacing={1} sx={{ px: 2, py: 1.25 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Typography variant="subtitle2">{t('gir.goods')}</Typography>
          {tab === 'general' && (validation || emptyError) && <ValidationMessage warning>{validation || emptyError}</ValidationMessage>}
        </Stack>
        <ScrollTable label={t('gir.goods')} maxHeight="min(340px, 44vh)" columnWidths={priced ? ['48px', '150px', '140px', undefined, '60px', '115px', '120px', '130px', '160px'] : ['48px', '170px', '170px', undefined, '60px', '115px', '120px', '130px']}>
        <TableHead><TableRow>
          <TableCell title={t('gi.requestLine')}>#</TableCell>
          {['gir.prCode', 'product.partNumber', 'product.name', 'product.uom', 'gi.available', 'gi.remainingColumn', 'gi.issueQuantity'].map((key, index) =>
            <TableCell key={key} align={index >= 4 ? 'right' : 'left'}>{t(key)}</TableCell>)}
          {priced && <TableCell align="right">{t('gi.valueEstimated')}</TableCell>}
        </TableRow></TableHead>
        <TableBody>{quantities.map(({ line, value, limit, exact }) => <TableRow key={line.lineId}>
          <TableCell>{line.requestLineNumber}</TableCell>
          <TableCell><GridText value={line.prNumber ?? '—'} to={line.prId ? '/purchase-requisitions/' + line.prId : undefined} /></TableCell>
          <TableCell><GridText value={line.partNumber} trailing={line.prLineId && <LineTraceButton entry="PR" id={line.prLineId}
            compact partNumber={line.partNumber} productName={line.productName} reference={line.prNumber ?? undefined} />} /></TableCell>
          <TableCell><GridText value={line.productName} /></TableCell>
          <TableCell>{line.uom}</TableCell>
          <TableCell align="right">{formatQuantity(line.availableQuantity, i18n.language)}</TableCell>
          <TableCell align="right">{formatQuantity(line.remainingQuantity, i18n.language)}</TableCell>
          <TableCell align="right"><QuantityInput grid validationRequested={Boolean(validation)} id={'gi-quantity-' + line.lineId}
            inputLabel={t('gi.issueQuantity')} size="small" value={value} disabled={pending}
            serialTracked={line.isSerialTracked} max={limit} allowZero
            overText={t('gi.remaining', { remaining: formatQuantity(limit, i18n.language), uom: line.uom })}
            onChange={quantity => setLine(line.lineId, { quantity })} /></TableCell>
          {priced && <TableCell align="right" sx={{ color: exact === null ? 'text.disabled' : undefined }}>
            {Number(value) ? vnd(exact === null ? null : issueValueVnd(exact)) : '—'}</TableCell>}
        </TableRow>)}</TableBody>
      </ScrollTable></Stack></>} />
    </>}
    {!detail && warehouses.length === 0 && validation && <ValidationMessage warning>{validation}</ValidationMessage>}
    {!detail && !urlWarehouse && requestId > 0 && <GiWarehouseDialog requestId={requestId} replace sourceList={sourceList} onClose={back} />}
    {router && <RouteDiscardGuard dirty={dirty} pending={save.isPending || dossier.pending} allowNavigation={() => canLeave.current} />}
    {leave && <DiscardDialog onKeep={() => setLeave(null)} onDiscard={() => {
      canLeave.current = true;
      setLeave(null);
      leave();
    }} />}
    {confirm && <FormDialog title={t('doc.submit')} submitAction="submit" submitLabel={t('doc.submit')} canSubmit={canSubmit}
      error={null} pending={pending} onClose={() => setConfirm(false)} onSubmit={() => { setConfirm(false); save.mutate(true); }}>
      {t('gi.submitConfirm', { name: approver.name })}
    </FormDialog>}
    {result && <ActionResultDialog result={result} onClose={() => {
      setResult(undefined);
      if (nextId.current) {
        if (onSaved) onSaved(savedAsSubmit.current);
        else navigate(`/goods-issues/${nextId.current}`, { replace: true });
      }
    }} />}
  </DetailPageLayout>;
}

type ValidationCause = { lineId: number; kind: 'quantity' | 'allocation'; complete: boolean; key: string };
/** The line input a message was raised on: the message survives until the user changes it. */
function causeKey(row: { value: string; lotValues: Record<string, string>; serials: { goodsReceiptDetailId: number }[] }) {
  return JSON.stringify([row.value, row.lotValues, row.serials.map(serial => serial.goodsReceiptDetailId)]);
}
