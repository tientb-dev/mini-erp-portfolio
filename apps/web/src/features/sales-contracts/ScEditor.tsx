import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { api, ApiError, catalogSelectionPath } from '../../services/api-client';
import { ActionResultDialog, DetailPageLayout, DocumentFooter, DetailTabs, FormDialog, PageBreadcrumbs } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { ErrorAlert } from '../../shared/components/ErrorAlert';
import { FileAttachmentCell } from '../../shared/components/FileAttachmentCell';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { displayDocumentDate } from '../../shared/utils/document-date';
import { defaultOwnerOrgUnit, OwnerOrgUnitField, useMe } from '../identity';
import { downloadContractFile, fileSize, openContractFile, stageContractFile, type ContractFile } from './contract-file';
import { cellId, firstIssue, lineIssues, ScLineGrid, type LineField, type LineIssues, type ScDraftLine, type Uom } from './ScLineGrid';
import { ScNotes, ScHistory } from './ScRecords';
import { ScPrsTab } from './ScPrsTab';
import { ScStatusChip } from './ScStatusChip';
import { listUrl, type ScDetail } from './types';
import { openFile, saveBlob } from '../../shared/utils/file-open';

const CREATE = 'SALES_CONTRACT.CREATE';
const ASSIGN_PM = 'SALES_CONTRACT.ASSIGN_PM';
const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(v => String(v).padStart(2, '0')).join('-');
};
/** Header field → input id, for focusing a client or server (fieldIssue) error. */
const FIELD_IDS: Record<string, string> = {
  name: 'sc-name', customerId: 'sc-customer', responsibleSalesUserId: 'sc-sales', contractDate: 'sc-contractDate', externalNumber: 'sc-externalNumber',
  expectedDeliveryDate: 'sc-expectedDeliveryDate', responsiblePmUserId: 'sc-pm', pmReason: 'sc-pmReason', file: 'sc-file', ownerOrgUnitId: 'sc-owner',
};
/** Business codes without fieldIssue that still belong to one field or the lines tab. */
const CODE_FIELDS: Record<string, string> = {
  RESPONSIBLE_SALES_INVALID: 'responsibleSalesUserId', RESPONSIBLE_SALES_REQUIRED: 'responsibleSalesUserId', PR_PM_NOT_ELIGIBLE: 'responsiblePmUserId',
  CUSTOMER_NOT_FOUND: 'customerId', OWNER_ORG_UNIT_INVALID: 'ownerOrgUnitId', CONTRACT_FILE_SESSION_REQUIRED: 'file', SALES_CONTRACT_NO_LINES: 'lines',
};

interface Form {
  name: string; externalNumber: string; customerId: string; salesId: string; salesName: string; pmId: string; pmName: string; pmReason: string;
  contractDate: string; expectedDeliveryDate: string; description: string; file: ContractFile | null; lines: ScDraftLine[];
}
const fromDetail = (d?: ScDetail): Form => ({
  name: d?.name ?? '', externalNumber: d?.externalNumber ?? '', customerId: d ? String(d.customerId) : '',
  salesId: d ? String(d.responsibleSalesUserId) : '', salesName: d?.responsibleSalesName ?? '', pmId: String(d?.responsiblePmUserId ?? ''), pmName: d?.responsiblePmName ?? '',
  pmReason: '', contractDate: d?.contractDate ?? today(), expectedDeliveryDate: d?.expectedDeliveryDate ?? '', description: d?.description ?? '',
  file: d?.contractFile ?? null,
  lines: (d?.lines ?? []).map(l => ({ key: 'saved:' + l.id, id: l.id, itemCode: l.itemCode, itemName: l.itemName, itemDescription: l.itemDescription ?? '',
    note: l.note ?? '', unitOfMeasureId: l.unitOfMeasureId, uomName: l.uomName, quantity: l.quantity.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1') })),
});

/**
 * HĐ document page (Phase 5.2.3, COMMON-DOC-PAGE-001): one page for Create (`id` 0), Edit (a DRAFT the user may change)
 * and View. All tabs share this editor state; Lưu nháp / Chốt send the whole document in one request (OA6.5a).
 */
export function ScEditor({ id }: { id: number }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const creating = id === 0;
  const sc = useQuery({ queryKey: ['sc', id], queryFn: () => api<ScDetail>(`/sales-contracts/${id}`), enabled: !creating });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<ActionResult | null>(null);
  // The result of a save that changed the URL (Create → saved contract) travels in the history state.
  useEffect(() => { if (location.state?.scResult) setResult(location.state.scResult); }, [location.state]);
  const closeResult = useCallback(() => {
    setResult(null);
    if (location.state?.scResult) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate]);
  const scopeDenied = sc.error instanceof ApiError && [403, 404].includes(sc.error.status);
  if (!me.data || (!creating && (!sc.data || scopeDenied))) {
    return <DetailPageLayout title={t('sc.title')} loading error={sc.error ?? me.error} backTo={listUrl()} />;
  }
  return <>
    <ScDocument key={`${id}-${revision}-${sc.data?.version ?? 0}`} detail={sc.data} permissions={me.data.permissions} units={me.data.ownerOrgUnits ?? []}
      onResult={setResult} onSaved={async (outcome, savedId) => {
        void qc.invalidateQueries({ queryKey: ['scs'] });
        if (creating) { navigate(`/sales-contracts/${savedId}`, { replace: true, state: { scResult: outcome } }); return; }
        setResult(outcome);
        await sc.refetch();
        setRevision(n => n + 1);
      }} />
    {result && <ActionResultDialog result={result} onClose={closeResult} />}
  </>;
}

function ScDocument({ detail: d, permissions, units, onSaved, onResult }: {
  detail?: ScDetail; permissions: string[]; units: { id: number; code: string; name: string; isPrimary: boolean }[];
  onSaved: (result: ActionResult, id: number) => void | Promise<void>; onResult: (result: ActionResult) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const router = useContext(UNSAFE_DataRouterContext);
  const creating = !d;
  const can = (p: string) => permissions.includes(p) && (creating || Boolean(d?.actionPermissions?.includes(p)));
  const editable = creating ? permissions.includes(CREATE) : d.status === 'DRAFT' && can(CREATE);
  const pmEditable = editable && can(ASSIGN_PM);
  const [form, setForm] = useState<Form>(() => fromDetail(d));
  const initial = useRef(JSON.stringify(form));
  const [owner, setOwner] = useState<number | undefined>(defaultOwnerOrgUnit(units));
  const [validDates, setValidDates] = useState({ contractDate: true, expectedDeliveryDate: true });
  const [checked, setChecked] = useState<'DRAFT' | 'ACTIVATE' | null>(null);
  const [serverIssue, setServerIssue] = useState<{ field: string; index?: number; message: string } | null>(null);
  const [tab, setTabState] = useState(() => new URLSearchParams(location.search).get('tab') ?? 'general');
  /**
   * Switching tabs keeps the editor state and is not a navigation (the Dirty Guard must not ask). The tab is mirrored in the
   * address outside the router, so Back from a PR opened on the PR tab returns to that tab.
   */
  const setTab = (key: string) => {
    setTabState(key);
    const url = new URL(window.location.href);
    if (key === 'general') url.searchParams.delete('tab'); else url.searchParams.set('tab', key);
    window.history.replaceState(window.history.state, '', url);
  };
  const [confirm, setConfirm] = useState<'activate' | 'cancel' | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [discard, setDiscard] = useState(false);
  const [reassign, setReassign] = useState<{ id: string; name: string } | null>(null);
  const [reassignReason, setReassignReason] = useState('');
  const allowNavigation = useRef(false);
  const fileSession = useRef<string | undefined>(undefined);
  const localFile = useRef<File | undefined>(undefined);
  const requestKey = useRef<{ payload: string; key: string } | undefined>(undefined);
  const dirty = editable && (JSON.stringify(form) !== initial.current || (creating && owner !== defaultOwnerOrgUnit(units)));
  const change = (patch: Partial<Form>) => { allowNavigation.current = false; setServerIssue(null); setForm(f => ({ ...f, ...patch })); };

  const customers = useQuery({ queryKey: ['customers', 'selection', d?.customerId], enabled: editable,
    queryFn: () => api<{ id: number; code: string; name: string }[]>(catalogSelectionPath('/customers', d?.customerId)) });
  const uoms = useQuery({ queryKey: ['uoms', 'selection'], enabled: editable, queryFn: () => api<Uom[]>(catalogSelectionPath('/units-of-measure')) });
  const candidates = (slot: 'SALES' | 'PM') => creating
    ? `/sales-contracts/assignment-candidates?slot=${slot}${owner == null ? '' : `&ownerOrgUnitId=${owner}`}${slot === 'PM' && form.salesId ? `&responsibleSalesUserId=${form.salesId}` : ''}`
    : `/sales-contracts/${d.id}/assignment-candidates?slot=${slot}&version=${d.version}`;
  const salesCheck = useSelectedPerson(candidates('SALES'), form.salesId, editable);
  const pmCheck = useSelectedPerson(candidates('PM'), form.pmId, pmEditable);
  // AO3.1 F04: a new HĐ starts with its creator as responsible Sales when the server lists them as a candidate. Applied
  // once and only to an empty field; the default is part of the clean baseline, so it does not count as an edit.
  const meId = useMe().data?.id;
  const selfCandidate = useSelectedPerson(candidates('SALES'), meId ? String(meId) : '', creating && editable);
  const defaulted = useRef(false);
  useEffect(() => {
    if (defaulted.current || !selfCandidate.isSuccess || selfCandidate.isFetching) return;
    defaulted.current = true;
    const self = selfCandidate.data as { id: number; name?: string; fullName?: string } | null;
    if (!self) return;
    setForm(f => {
      if (f.salesId) return f;
      const next = { ...f, salesId: String(self.id), salesName: self.fullName ?? self.name ?? '' };
      if (JSON.stringify(f) === initial.current) initial.current = JSON.stringify(next);
      return next;
    });
  }, [selfCandidate.isSuccess, selfCandidate.isFetching, selfCandidate.data]);
  const savedPm = d?.responsiblePmUserId ?? null;
  const pmChanged = form.pmId !== String(savedPm ?? '');
  const needsPmReason = !creating && pmChanged && savedPm !== null;
  const fileChanged = (form.file?.id ?? null) !== (d?.contractFile?.id ?? null);

  const upload = useMutation({
    mutationFn: (picked: File) => stageContractFile(fileSession.current ??= crypto.randomUUID(), picked),
    onSuccess: (file, picked) => { localFile.current = picked; change({ file }); },
  });

  // Client checks (FE-VALIDATION-001) mirror 03 §9.1–9.2; the server re-checks everything.
  const issues = new Map<string, LineIssues>();
  if (checked) for (const line of form.lines) { const i = lineIssues(line); if (Object.keys(i).length) issues.set(line.key, i); }
  if (serverIssue?.index !== undefined && form.lines[serverIssue.index]) {
    const key = form.lines[serverIssue.index].key;
    issues.set(key, { ...issues.get(key), [serverIssue.field as LineField]: serverIssue.message });
  }
  const headerErrors: Record<string, string> = {};
  if (checked) {
    if (!form.name.trim()) headerErrors.name = t('scDoc.required');
    if (!form.customerId) headerErrors.customerId = t('scDoc.required');
    if (!form.salesId) headerErrors.responsibleSalesUserId = t('scDoc.required');
    if (!form.contractDate || !validDates.contractDate) headerErrors.contractDate = t('scDoc.required');
    if (!validDates.expectedDeliveryDate) headerErrors.expectedDeliveryDate = t('common.invalidDate');
    if (needsPmReason && !form.pmReason.trim()) headerErrors.pmReason = t('scDoc.required');
    if (checked === 'ACTIVATE') {
      if (!form.pmId) headerErrors.responsiblePmUserId = t('scDoc.needPm');
      if (!form.file) headerErrors.file = t('scDoc.needFile');
    }
  }
  if (serverIssue && serverIssue.index === undefined && serverIssue.field !== 'lines') headerErrors[serverIssue.field] = serverIssue.message;
  const linesError = (checked === 'ACTIVATE' && !form.lines.length) || serverIssue?.field === 'lines' ? t('scDoc.needLines') : '';
  const generalInvalid = Object.keys(headerErrors).length > 0;
  const linesInvalid = issues.size > 0 || Boolean(linesError);

  const focus = (target?: string) => requestAnimationFrame(() => target && document.getElementById(target)?.focus());
  /** Opens the tab of the first error and focuses its field (general first, then the first failing cell). */
  function validate(intent: 'DRAFT' | 'ACTIVATE') {
    setChecked(intent);
    setServerIssue(null);
    const header = !form.name.trim() ? 'name' : !form.customerId ? 'customerId' : !form.salesId ? 'responsibleSalesUserId'
      : (!form.contractDate || !validDates.contractDate) ? 'contractDate' : !validDates.expectedDeliveryDate ? 'expectedDeliveryDate'
        : needsPmReason && !form.pmReason.trim() ? 'pmReason'
          : intent === 'ACTIVATE' && !form.pmId ? 'responsiblePmUserId' : intent === 'ACTIVATE' && !form.file ? 'file' : '';
    if (header) { setTab('general'); focus(FIELD_IDS[header]); return false; }
    const lineMap = new Map(form.lines.map(l => [l.key, lineIssues(l)] as const).filter(([, i]) => Object.keys(i).length));
    if (lineMap.size || (intent === 'ACTIVATE' && !form.lines.length)) { setTab('lines'); focus(firstIssue(form.lines, lineMap)); return false; }
    return true;
  }

  const save = useMutation({
    mutationFn: async (intent: 'DRAFT' | 'ACTIVATE') => {
      const body = {
        intent, name: form.name, customerId: Number(form.customerId), responsibleSalesUserId: Number(form.salesId), contractDate: form.contractDate,
        externalNumber: form.externalNumber.trim() || null, expectedDeliveryDate: form.expectedDeliveryDate || null, description: form.description.trim() || null,
        ...(pmChanged && { responsiblePmUserId: form.pmId ? Number(form.pmId) : null, ...(needsPmReason && { pmReason: form.pmReason }) }),
        ...(fileChanged && { fileId: form.file?.id ?? null, ...(form.file && { fileSession: fileSession.current }) }),
        lines: form.lines.map(l => ({ ...(l.id && { id: l.id }), itemCode: l.itemCode, itemName: l.itemName, itemDescription: l.itemDescription.trim() || null,
          note: l.note.trim() || null, unitOfMeasureId: Number(l.unitOfMeasureId), quantity: Number(l.quantity) })),
      };
      if (creating) {
        const create = { ...body, ownerOrgUnitId: owner };
        const serialized = JSON.stringify(create);
        // Same payload → same key, so a retry after a lost response returns the contract instead of a duplicate.
        if (requestKey.current?.payload !== serialized) requestKey.current = { payload: serialized, key: crypto.randomUUID() };
        return api<{ id: number; documentNumber: string }>('/sales-contracts', { method: 'POST', body: JSON.stringify({ ...create, requestKey: requestKey.current.key }) });
      }
      await api(`/sales-contracts/${d.id}`, { method: 'PUT', body: JSON.stringify({ ...body, version: d.version }) });
      return { id: d.id, documentNumber: d.documentNumber };
    },
    onSuccess: async (saved, intent) => {
      // Clean before leaving: the guard must not ask after a confirmed save (U01).
      initial.current = JSON.stringify(form);
      allowNavigation.current = true;
      setConfirm(null);
      const key = intent === 'ACTIVATE' ? 'activate' : creating ? 'create' : 'save';
      await onSaved({ success: true, message: t(`scDoc.result.${key}`, { number: saved.documentNumber }),
        status: intent === 'ACTIVATE' ? t('scDoc.statusAfter', { status: t('sc.status.ACTIVE') }) : undefined }, saved.id);
    },
    onError: (error, intent) => {
      setConfirm(null);
      if (error instanceof ApiError) {
        const field = error.fieldIssue?.field ?? CODE_FIELDS[error.code];
        if (field) {
          const message = t(`errors.${error.code}`, { defaultValue: error.message });
          const index = error.fieldIssue?.index;
          setServerIssue({ field, index, message });
          if (index !== undefined && form.lines[index]) { setTab('lines'); focus(cellId(form.lines[index].key, field as LineField)); }
          else if (field === 'lines') setTab('lines');
          else { setTab('general'); focus(FIELD_IDS[field]); }
          if (field === 'responsibleSalesUserId') void salesCheck.refetch();
          if (field === 'responsiblePmUserId' && form.pmId) void pmCheck.refetch();
          return;
        }
      }
      const number = d?.documentNumber ?? '';
      onResult({ success: false, error, message: t(intent === 'ACTIVATE' ? 'scDoc.result.activateFailed' : 'scDoc.result.saveFailed', { number }) });
    },
  });
  const cancel = useMutation({
    mutationFn: () => api(`/sales-contracts/${d!.id}/cancel`, { method: 'POST', body: JSON.stringify({ version: d!.version, reason: cancelReason }) }),
    onSuccess: () => {
      allowNavigation.current = true;
      initial.current = JSON.stringify(form);
      setConfirm(null);
      void onSaved({ success: true, message: t('scDoc.result.cancel', { number: d!.documentNumber }),
        status: t('scDoc.statusAfter', { status: t('sc.status.CANCELED') }) }, d!.id);
    },
    onError: error => { setConfirm(null); onResult({ success: false, error, message: t('scDoc.result.cancelFailed', { number: d!.documentNumber }) }); },
  });
  const reassignPm = useMutation({
    mutationFn: () => api(`/sales-contracts/${d!.id}/responsible-pm`, { method: 'PUT',
      body: JSON.stringify({ version: d!.version, userId: Number(reassign!.id), reason: reassignReason }) }),
    onSuccess: () => { setReassign(null); void onSaved({ success: true, message: t('scDoc.result.pm', { number: d!.documentNumber }) }, d!.id); },
    // The saved PM stays shown (the field reads the contract); the failure is reported, nothing is changed.
    onError: error => { setReassign(null); onResult({ success: false, error, message: t('scDoc.result.pmFailed', { number: d!.documentNumber }) }); },
  });
  const busy = save.isPending || upload.isPending || cancel.isPending || reassignPm.isPending;
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { if (!allowNavigation.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  const back = () => { if (busy) return; if (dirty) setDiscard(true); else navigate(listUrl()); };
  const readonly = (label: string, value: string | null | undefined, multiline = false, id?: string) =>
    <ReadOnlyField id={id} label={label} value={value ?? ''} multiline={multiline} minRows={multiline ? 2 : undefined} />;
  const err = (field: string) => ({ error: Boolean(headerErrors[field]), helperText: headerErrors[field] });
  const date = (v: string | null | undefined) => (v ? displayDocumentDate(v) : '');
  const dateField = (field: 'contractDate' | 'expectedDeliveryDate', required: boolean) => editable
    ? <Stack spacing={0.25}><DocumentDatePicker id={FIELD_IDS[field]} label={t(`scDoc.${field}`) + (required ? ' *' : '')} value={form[field]} error={Boolean(headerErrors[field])}
        onChange={value => change({ [field]: value })} onValidityChange={valid => setValidDates(v => ({ ...v, [field]: valid }))} />
      {headerErrors[field] && <Typography variant="caption" color="error">{headerErrors[field]}</Typography>}</Stack>
    : readonly(t(`scDoc.${field}`), date(d?.[field]));

  const pmIneligible = pmCheck.isSuccess && !pmCheck.isFetching && pmCheck.data === null ? t('errors.PR_PM_NOT_ELIGIBLE') : undefined;
  // OA6.6: ACTIVE with ASSIGN_PM picks the new PM in the same field; the change is confirmed with a reason and saved on its own
  // (PUT responsible-pm). No clear button: an ACTIVE contract always keeps a PM.
  const pmReassignable = d?.status === 'ACTIVE' && can(ASSIGN_PM);
  const pmField = pmEditable
    ? <PersonPickerField fieldId="sc-pm" label={t('scDoc.pm')} path={candidates('PM')} id={form.pmId} name={form.pmName} placeholder={t('scDoc.pickPm')}
        error={headerErrors.responsiblePmUserId ?? pmIneligible} helperText={form.pmId ? undefined : t('scDoc.requiredOnActivate')}
        onChange={(pmId, pmName) => change({ pmId, pmName, ...(!pmId && { pmReason: '' }) })} />
    : pmReassignable
      ? <PersonPickerField fieldId="sc-pm" label={t('scDoc.pm')} path={candidates('PM')} clearable={false} id={String(d.responsiblePmUserId ?? '')}
          name={d.responsiblePmName} placeholder={t('scDoc.pickPm')}
          onChange={(id, name) => { if (id && id !== String(d.responsiblePmUserId)) { setReassignReason(''); setReassign({ id, name }); } }} />
      : readonly(t('scDoc.pm'), d?.responsiblePmName, false, 'sc-pm');

  const fileField = <Stack spacing={0.25} id="sc-file" tabIndex={-1} sx={{ outline: 'none' }}>
    <Typography variant="caption" sx={{ fontWeight: 600, color: headerErrors.file ? 'error.main' : 'text.secondary' }}>{t('scDoc.file')}</Typography>
    <Box sx={{ border: 1, borderColor: headerErrors.file ? 'error.main' : 'divider', borderRadius: 1, px: 1, minHeight: 36, display: 'flex', alignItems: 'center',
      bgcolor: editable ? 'background.paper' : 'action.hover' }}>
      <FileAttachmentCell name={form.file?.name} editable={editable} pending={upload.isPending} onChoose={file => upload.mutate(file)} onRemove={() => change({ file: null })}
        onOpen={() => {
          if (form.file && !fileChanged && d) void openContractFile(d.id, form.file);
          else if (localFile.current) { const local = localFile.current; void openFile(local.name, async () => local); }
        }}
        onDownload={() => {
          if (form.file && !fileChanged && d) void downloadContractFile(d.id, form.file);
          else if (localFile.current) saveBlob(localFile.current, localFile.current.name);
        }} />
    </Box>
    <Typography variant="caption" color={headerErrors.file ? 'error' : 'text.secondary'}>
      {headerErrors.file ?? (form.file ? fileSize(form.file.size) : editable ? t('scDoc.fileHint') : '')}</Typography>
    <ErrorAlert error={upload.error} />
  </Stack>;

  const general = <DocumentFormGrid compact>
    <DocumentFormCell span={2}>{readonly(t('scDoc.code'), d?.documentNumber ?? t('scDoc.autoCode'))}</DocumentFormCell>
    <DocumentFormCell span={3}>{editable ? <TextField id="sc-externalNumber" label={t('scDoc.externalNumber')} value={form.externalNumber}
      slotProps={{ htmlInput: { maxLength: 100 } }} {...err('externalNumber')} onChange={e => change({ externalNumber: e.target.value })} />
      : readonly(t('scDoc.externalNumber'), d?.externalNumber)}</DocumentFormCell>
    <DocumentFormCell span={7}>{editable ? <TextField id="sc-name" label={t('scDoc.name')} required value={form.name}
      slotProps={{ htmlInput: { maxLength: 300 } }} {...err('name')} onChange={e => change({ name: e.target.value })} />
      : readonly(t('scDoc.name'), d?.name)}</DocumentFormCell>

    <DocumentFormCell span={6}>{editable ? <TextField id="sc-customer" select required label={t('sc.customer')} value={form.customerId} {...err('customerId')}
      onChange={e => change({ customerId: e.target.value })}>
      {/* The saved customer is an option while the catalog loads (no out-of-range value). */}
      {(customers.data ?? (d ? [{ id: d.customerId, code: d.customerCode, name: d.customerName }] : [])).map(c => <MenuItem key={c.id} value={String(c.id)}>{c.code}: {c.name}</MenuItem>)}
    </TextField> : readonly(t('sc.customer'), d && `${d.customerCode}: ${d.customerName}`)}</DocumentFormCell>
    <DocumentFormCell span={3}>{dateField('contractDate', true)}</DocumentFormCell>
    <DocumentFormCell span={3}>{dateField('expectedDeliveryDate', false)}</DocumentFormCell>

    <DocumentFormCell span={4}>{editable ? <PersonPickerField fieldId="sc-sales" required label={t('sc.responsibleSales')} path={candidates('SALES')}
      id={form.salesId} name={form.salesName} placeholder={t('scDoc.pickSales')}
      error={headerErrors.responsibleSalesUserId ?? (salesCheck.isSuccess && !salesCheck.isFetching && salesCheck.data === null ? t('errors.RESPONSIBLE_SALES_INVALID') : undefined)}
      onChange={(salesId, salesName) => change({ salesId, salesName })} /> : readonly(t('sc.responsibleSales'), d?.responsibleSalesName)}</DocumentFormCell>
    <DocumentFormCell span={4}><Stack spacing={1}>{pmField}
      {needsPmReason && <TextField id="sc-pmReason" required label={t('scDoc.pmReason')} value={form.pmReason} {...err('pmReason')}
        helperText={headerErrors.pmReason ?? t('scDoc.pmReasonHint')} onChange={e => change({ pmReason: e.target.value })} />}
      {editable && !pmEditable && <Typography variant="caption" color="text.secondary">{t('scDoc.pmReadonlyHint')}</Typography>}
    </Stack></DocumentFormCell>
    <DocumentFormCell span={4}><Box id="sc-owner"><OwnerOrgUnitField invalid={serverIssue?.field === 'ownerOrgUnitId'} name={d?.ownerOrgUnitName}
      units={creating ? units : []} value={creating ? owner : d.ownerOrgUnitId ?? undefined} onChange={creating ? v => { allowNavigation.current = false; setOwner(v); } : undefined} /></Box></DocumentFormCell>

    <DocumentFormCell span={7}>{editable ? <TextField label={t('scDoc.description')} multiline minRows={2} value={form.description}
      slotProps={{ htmlInput: { maxLength: 4000 } }} onChange={e => change({ description: e.target.value })} />
      : readonly(t('scDoc.description'), d?.description, true)}</DocumentFormCell>
    <DocumentFormCell span={5}>{fileField}</DocumentFormCell>
  </DocumentFormGrid>;

  const grid = <>
    {linesError && <Typography role="alert" color="error" variant="body2">{linesError}</Typography>}
    <ScLineGrid lines={form.lines} editable={editable} uoms={uoms.data ?? []} issues={issues} onChange={lines => change({ lines })} />
  </>;

  // COMMON-ACTION-AVAIL-001: hidden without permission/scope or once canceled; disabled with the reason while PR/ĐNXK use it.
  const showCancel = !creating && (Boolean(d?.canCancel) || d?.cancelBlockedReason === 'SALES_CONTRACT_IN_USE');
  const cancelBlocked = d?.cancelBlockedReason ? t(`scDoc.cancelBlocked.${d.cancelBlockedReason}`) : '';
  const cancelButton = showCancel && <Tooltip title={d?.canCancel ? '' : cancelBlocked}><span>
    <ActionButton action="void" disabled={busy || !d?.canCancel} onClick={() => { setCancelReason(''); setConfirm('cancel'); }}>{t('scDoc.cancel')}</ActionButton>
  </span></Tooltip>;
  // COMMON-DOC-FOOTER-001: Hủy bỏ (Create/Edit) or Quay lại (View) leave through the dirty guard (`back`); Chốt is the step.
  const footer = <DocumentFooter
    navigation={editable ? <ActionButton action="cancel" disabled={busy} onClick={back}>{t('common.cancel')}</ActionButton>
      : <ActionButton action="back" disabled={busy} onClick={back}>{t('common.goBack')}</ActionButton>}
    leave={cancelButton}
    compose={editable && <>
      <ActionButton action="save" variant="outlined" disabled={busy} onClick={() => { if (validate('DRAFT')) save.mutate('DRAFT'); }}>{t('scDoc.saveDraft')}</ActionButton>
      <ActionButton action="confirm" disabled={busy} onClick={() => { if (validate('ACTIVATE')) setConfirm('activate'); }}>{t('scDoc.activate')}</ActionButton>
    </>} />;

  const prView = permissions.includes('PR.VIEW');
  return <>
    <DetailPageLayout title={creating ? t('scDoc.createTitle') : t('sc.title')} documentNumber={d?.documentNumber}
      status={d && <ScStatusChip status={d.status} />} subtitle={d?.name}
      breadcrumbs={<PageBreadcrumbs items={[{ label: t('nav.sales') }, { label: t('nav.salesContracts'), onClick: back },
        { label: d?.documentNumber ?? t('common.createNew') }]} />}
      onBack={back} backLabel={t('scDoc.backToList')} footer={footer}
      footerAside={showCancel && !d?.canCancel && d?.cancelBlockedReason === 'SALES_CONTRACT_IN_USE' ? cancelBlocked : undefined}>
      <DetailTabs value={tab} onChange={setTab} tabs={[
        { key: 'general', label: t('scDoc.tabGeneral'), invalid: generalInvalid, content: general },
        { key: 'lines', label: `${t('scDoc.tabLines')} (${form.lines.length})`, invalid: linesInvalid, content: grid },
        { key: 'prs', label: t('scDoc.tabPrs'), hidden: creating || !prView,
          content: d && <ScPrsTab contractId={d.id} documentNumber={d.documentNumber} canCreate={d.canCreatePr && permissions.includes('PR.CREATE')} /> },
        { key: 'notes', label: t('scDoc.tabNotes'), hidden: creating, content: d && <ScNotes id={d.id} /> },
        { key: 'history', label: t('scDoc.tabHistory'), hidden: creating, content: d && <ScHistory contract={d} /> },
      ]} />
    </DetailPageLayout>
    {router && <RouteDiscardGuard dirty={dirty} pending={busy} allowNavigation={() => allowNavigation.current} />}
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => { allowNavigation.current = true; navigate(listUrl()); }} />}
    {confirm === 'activate' && <FormDialog title={t('scDoc.confirmActivate')} description={d ? `${d.documentNumber} · ${form.name}` : t('scDoc.activateNew')}
      submitLabel={t('scDoc.activate')} submitAction="confirm" pageGuardsNavigation canSubmit pending={save.isPending} error={null}
      onClose={() => setConfirm(null)} onSubmit={() => save.mutate('ACTIVATE')}>
      <Typography>{t('scDoc.activateEffect')}</Typography>
    </FormDialog>}
    {confirm === 'cancel' && d && <FormDialog title={t('scDoc.confirmCancel')} description={`${d.documentNumber} · ${d.name}`}
      submitLabel={t('scDoc.cancel')} submitAction="void" pageGuardsNavigation canSubmit={Boolean(cancelReason.trim())} pending={cancel.isPending} error={null}
      dirty={Boolean(cancelReason)} onClose={() => setConfirm(null)} onSubmit={() => cancel.mutate()}>
      <Typography>{t('scDoc.cancelEffect')}</Typography>
      <TextField label={t('scDoc.cancelReason')} required multiline minRows={2} value={cancelReason} autoFocus
        slotProps={{ htmlInput: { maxLength: 4000 } }} onChange={e => setCancelReason(e.target.value)} />
    </FormDialog>}
    {reassign && d && <FormDialog title={t('scDoc.confirmReassign')} description={`${d.documentNumber} · ${d.name}`}
      submitLabel={t('common.confirm')} submitAction="confirm" pageGuardsNavigation dirty={Boolean(reassignReason)}
      canSubmit={Boolean(reassignReason.trim())} pending={reassignPm.isPending} error={null} onClose={() => setReassign(null)} onSubmit={() => reassignPm.mutate()}>
      <Typography><strong>{t('scDoc.pm')}:</strong> {d.responsiblePmName ?? '—'} → {reassign.name}</Typography>
      <TextField label={t('scDoc.pmReason')} required multiline minRows={2} value={reassignReason} autoFocus
        slotProps={{ htmlInput: { maxLength: 4000 } }} onChange={e => setReassignReason(e.target.value)} />
    </FormDialog>}
  </>;
}

