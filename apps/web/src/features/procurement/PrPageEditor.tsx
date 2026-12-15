import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { defaultOwnerOrgUnit, OwnerOrgUnitField, type Me } from '../identity';
import { ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext, useLocation } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Autocomplete, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { ErrorAlert } from '../../shared/components/ErrorAlert';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentFinanceLayout } from '../../shared/components/DocumentFinanceLayout';
import { trimDecimal } from '../../shared/utils/format';
import { PrLineEditor, PrLineTable } from './PrLineTable';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { DocumentNumericInput } from '../../shared/components/DocumentNumericInput';
import { BulkDeleteRows } from '../../shared/components/BulkDeleteRows';
import { SearchAutocompleteInput } from '../../shared/components/SearchInput';
import { ProductPicker } from '../../shared/components/ProductPicker';
import { useDebouncedText } from '../../shared/utils/server-list';
import { ContractLine, PrLine, decimalInput, fromPickedProduct, fromSavedPrLine, positiveDecimal, prLineErrors } from './pr-lines';
import type { DocDetail } from './types';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { ActionButton } from '../../shared/components/ActionButton';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import type { PrDossierModel } from './pr-dossier';

interface ContractOption {
  id: number; documentNumber: string; status: string; customerName: string; responsibleSalesUserId?: number; responsiblePmUserId?: number;
}
const contractLabel = (option: ContractOption) => option.documentNumber + ' · ' + option.customerName;

interface Currency { id: number; code: string; exchangeRate: string; decimalPlaces: number }
const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, '0')).join('-');
};
export interface PrEditorModel {
  general: ReactNode; assignmentNotice: ReactNode; grid: ReactNode; footer: ReactNode;
  approver: { control: ReactNode; role?: string }; receiver: { control: ReactNode; role?: string };
  tab: string; setTab: (tab: string) => void; invalidTab: string; onBack: () => void;
  saving: boolean; templateConflict: boolean; onTemplateResolved: () => void;
  /** GRR Create: the role the current user creates with (as the saved creatorRole in Edit/View). */ creatorRole?: string | null;
}

export function PrReadonlyField({ label, value, multiline, to }: { label: string; value: string; multiline?: boolean; to?: string }) {
  return <ReadOnlyField label={label} value={value} multiline={multiline} minRows={multiline ? 2 : undefined} to={to} />;
}

export function PrPageEditor({ detail, user, onBack, onSaved, onResult, dossier, children }: {
  detail?: DocDetail; user: Pick<Me, 'id' | 'fullName' | 'ownerOrgUnits'>; onBack: () => void;
  onSaved: (id: number, number: string, submit: boolean) => void;
  onResult: (result: ActionResult) => void; children: (model: PrEditorModel) => ReactNode;
  dossier: PrDossierModel;
}) {
  const { t } = useTranslation();
  const router = useContext(UNSAFE_DataRouterContext);
  const units = user.ownerOrgUnits ?? [];
  const [owner, setOwner] = useState<number>();
  const defaultOwner = defaultOwnerOrgUnit(units);
  const ownerOrgUnitId = owner ?? defaultOwner;
  const [contract, setContract] = useState(String(detail?.salesContractId ?? ''));
  const [route, setRoute] = useState('');
  const [category, setCategory] = useState(String(detail?.category ?? ''));
  const [name, setName] = useState(String(detail?.name ?? ''));
  const [nameRequired, setNameRequired] = useState(false);
  const [requisitionDate, setRequisitionDate] = useState(String(detail ? detail.requisitionDate ?? '' : today()));
  const [validDates, setValidDates] = useState([true, true]);
  const [requiredDate, setRequiredDate] = useState(String(detail?.requiredDate ?? ''));
  const [description, setDescription] = useState(String(detail?.description ?? ''));
  const [currencyId, setCurrencyId] = useState(String(detail?.currencyId ?? ''));
  const [rate, setRate] = useState(trimDecimal(String(detail?.exchangeRate ?? '1')));
  const [manual, setManual] = useState(detail?.exchangeRateSource === 'MANUAL');
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [refreshRate, setRefreshRate] = useState(false);
  const [purpose, setPurpose] = useState(String(detail?.purpose ?? ''));
  const [approver, setApprover] = useState(String(detail?.draftApproverId ?? ''));
  const [receiver, setReceiver] = useState(String(detail?.draftReceiverId ?? ''));
  const [approverName, setApproverName] = useState(detail?.draftApproverName);
  const [receiverName, setReceiverName] = useState(detail?.draftReceiverName);
  const [lines, setLines] = useState<PrLine[]>(() => (detail?.lines ?? []).map(fromSavedPrLine));
  const [selectedLines, setSelectedLines] = useState(new Set<string>());
  const [picker, setPicker] = useState(false);
  const [editing, setEditing] = useState<{ lines: PrLine[]; strict: boolean; backendMessage?: string; fieldIssue?: ApiError['fieldIssue'] }>();
  const [tab, setTab] = useState('general');
  const [invalid, setInvalid] = useState('');
  const [deletingLine, setDeletingLine] = useState<{ key: string; position: number; code: string; name: string } | null>(null);
  const [discard, setDiscard] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [templateConflict, setTemplateConflict] = useState(false);
  const state = JSON.stringify([validDates, contract, route, category, purpose, approver, receiver, lines, name, requisitionDate, requiredDate, description, currencyId, rate, manual, currencyTouched, refreshRate]);
  const initial = useRef(state);
  const allowNavigation = useRef(false);
  const requestKey = useRef<{ payload: string; key: string } | undefined>(undefined);
  const submittedVersion = useRef(detail?.version);
  const submittedRound = useRef(detail?.approvalRound ?? 0);
  const dirty = state !== initial.current || ownerOrgUnitId !== defaultOwner || dossier.dirty;
  const [selected, setSelected] = useState<ContractOption | null>(null);
  // OA6.5b: opened from a HĐ (Tạo PR on its PR tab) the contract is chosen and locked; the server checks it again.
  const preset = new URLSearchParams(useLocation().search);
  const presetId = detail ? null : Number(preset.get('salesContractId')) || null;
  const [contractText, setContractText] = useState(presetId ? preset.get('salesContractNumber') ?? '' : '');
  const [contractInput, setContractInput] = useState('');
  const contractQuery = useDebouncedText(contractText);
  const contracts = useQuery({ queryKey: ['pr-contracts', contractQuery], queryFn: ({ signal }) =>
    api<ContractOption[]>('/purchase-requisitions/catalog/contracts?' + new URLSearchParams({ q: contractQuery }), { signal }), enabled: !detail });
  useEffect(() => {
    const match = presetId && !selected ? contracts.data?.find(item => item.id === presetId) : undefined;
    if (match) { setSelected(match); setContract(String(match.id)); setContractInput(contractLabel(match)); initial.current = JSON.stringify([validDates, String(match.id), route, category, purpose, approver, receiver, lines, name, requisitionDate, requiredDate, description, currencyId, rate, manual, currencyTouched, refreshRate]); }
  }, [contracts.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const currencyOptions = useQuery({ queryKey: ['pr-currencies', detail?.currencyId], queryFn: () =>
    api<Currency[]>('/currencies?activeOnly=true' + (detail?.currencyId ? '&includeId=' + detail.currencyId : '')) });
  const currency = currencyOptions.data?.find(option => currencyId ? String(option.id) === currencyId : option.code === 'VND');
  const sameSavedCurrency = detail?.currencyId != null && String(detail.currencyId) === currencyId;
  const currencyCode = String((sameSavedCurrency ? detail.currencyCode : null) ?? currency?.code ?? 'VND');
  const scale = Number((sameSavedCurrency ? detail.currencyDecimalPlaces : null) ?? currency?.decimalPlaces ?? 0);
  const contractLines = useQuery({ queryKey: ['pr-contract-lines', contract], queryFn: () =>
    api<ContractLine[]>(`/sales-contracts/${contract}/lines`), enabled: Boolean(contract) });
  const dual = selected?.responsibleSalesUserId === user.id && selected.responsiblePmUserId === user.id;
  const candidatePath = detail ? `/purchase-requisitions/${detail.id}/candidates?version=${detail.version}`
    : `/purchase-requisitions/assignment-candidates?salesContractId=${contract}${route ? `&route=${route}` : ''}${ownerOrgUnitId == null ? '' : `&ownerOrgUnitId=${ownerOrgUnitId}`}`;
  const canPick = Boolean(detail || (selected && (!dual || route)));
  const approverCheck = useSelectedPerson(candidatePath, approver, canPick, 'approvers');
  const receiverCheck = useSelectedPerson(candidatePath, receiver, canPick, 'receivers');
  const validApprover = approverCheck.data && !approverCheck.isFetching;
  const validReceiver = receiverCheck.data && !receiverCheck.isFetching;
  const save = useMutation({
    mutationFn: async (submit: boolean) => {
      const payload = {
        name, purpose, description, requisitionDate: requisitionDate || null, requiredDate: requiredDate || null,
        ...(currencyTouched && { currencyId: currency?.id, exchangeRateSource: manual ? 'MANUAL' : 'CATALOG',
          ...(manual && { exchangeRate: rate }), ...(refreshRate && { refreshCatalogExchangeRate: true }) }),
        ...((submit || approver !== String(detail?.draftApproverId ?? '')) && { approverId: Number(approver) || null }),
        ...((submit || receiver !== String(detail?.draftReceiverId ?? '')) && { receiverId: Number(receiver) || null }),
        lines: lines.map(line => ({ id: line.id, productId: line.productId, temporaryProductId: line.temporaryProductId,
          salesContractLineId: detail && line.id && !contract ? undefined : line.salesContractLineId ?? null, requirementDescription: line.requirementDescription,
          brandId: line.brandId, supplierId: line.supplierId, unitOfMeasureId: line.unitOfMeasureId,
          quantity: line.quantity, unitPrice: line.unitPrice, taxRateId: line.taxRateId })),
        ...(dossier.payload && { dossier: dossier.payload }),
      };
      if (!detail) {
        const create = { ...payload, ownerOrgUnitId, category, salesContractId: Number(contract), route: route || undefined, submit };
        const serialized = JSON.stringify(create);
        if (requestKey.current?.payload !== serialized) requestKey.current = { payload: serialized, key: crypto.randomUUID() };
        return api<{ id: number; documentNumber: string }>('/purchase-requisitions/save-new', {
          method: 'POST', body: JSON.stringify({ ...create, requestKey: requestKey.current.key }),
        });
      }
      await api(`/purchase-requisitions/${detail.id}${submit ? '/submit-edited' : ''}`, {
        method: 'PATCH', body: JSON.stringify({ ...payload, version: submittedVersion.current,
          ...(submit && { round: submittedRound.current, step: 'CREATE' }) }),
      });
      return { id: detail.id, documentNumber: detail.documentNumber };
    },
    onSuccess: (data, submit) => {
      initial.current = state;
      dossier.revert();
      allowNavigation.current = true;
      setConfirmation(false);
      onSaved(data.id, data.documentNumber, submit);
    },
    onError: (error, submit) => {
      setConfirmation(false);
      if (error instanceof ApiError) {
        if (error.code === 'PR_DOSSIER_TEMPLATE_CHANGED') {
          setTemplateConflict(true);
          setTab('dossier');
          return;
        }
        const candidateError = error.code === 'PR_CANDIDATE_NOT_ELIGIBLE';
        const lineError = Boolean(error.fieldIssue) || ['PR_LINE_INCOMPLETE','PR_INVALID_LINE','PR_INVALID_UNIT_PRICE','PR_INVALID_TAX_RATE',
          'SALES_CONTRACT_LINE_MISMATCH','SALES_CONTRACT_LINE_REQUIRED','PR_PRODUCT_DETAILS_MISMATCH','PR_TEMPORARY_PRODUCT_NOT_FOUND',
          'PRODUCT_NOT_FOUND','SUPPLIER_NOT_FOUND','BRAND_NOT_FOUND','UOM_NOT_FOUND','TAX_RATE_NOT_FOUND'].includes(error.code);
        const headerError = error.status === 400 || ['PR_HEADER_INCOMPLETE','PR_INVALID_CURRENCY','PR_INVALID_EXCHANGE_RATE',
          'PR_SALES_CONTRACT_REQUIRED','PR_ROUTE_REQUIRED'].includes(error.code);
        if (candidateError || lineError || headerError) {
          const target = candidateError ? 'approvers' : 'general';
          if (lineError) setEditing({ lines, strict: submit, backendMessage: error.message, fieldIssue: error.fieldIssue });
          setInvalid(target);
          setTab(target);
          if (candidateError && canPick) {
            if (approver) void approverCheck.refetch();
            if (receiver) void receiverCheck.refetch();
          }
          return;
        }
      }
      onResult({ success: false, error, action: t(submit ? 'doc.submit' : 'grr.save'), message: detail
        ? t(`pr.result.failure.${submit ? 'submit' : 'save'}`, { number: detail.documentNumber })
        : t(submit ? 'pr.createSubmitFailed' : 'pr.saveFailed') });
    },
  });
  const busy = save.isPending || dossier.pending;
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!allowNavigation.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  function validate(submit: boolean) {
    if (dossier.invalid || (!detail && !dossier.payload) || templateConflict) {
      setTab('dossier');
      setInvalid('dossier');
      return false;
    }
    setNameRequired(submit);
    const headerInvalid = (!detail && !contract) || !category || (dual && !route) || (submit && !name.trim())
      || validDates.includes(false) || (manual && (!decimalInput(rate, 8) || !positiveDecimal(rate)));
    const invalidLines = lines.filter(line => Object.keys(prLineErrors(line, submit, category === 'SALES_GOODS', Boolean(detail && !contract))).length);
    if (!headerInvalid && invalidLines.length) {
      setTab('general');
      setEditing({ lines, strict: submit });
      return false;
    }
    const field = (!detail && !contract) || !category ? 'general' : !lines.length ? 'lines' : headerInvalid ? 'general' :
      submit && (!validApprover || !validReceiver) ? 'approvers' : '';
    setInvalid(field);
    if (!field) return true;
    setTab(field === 'approvers' ? 'approvers' : 'general');
    requestAnimationFrame(() => document.getElementById(field === 'lines' ? 'pr-lines' : field === 'general'
      ? (!contract ? 'pr-contract' : !category ? 'pr-category' : dual && !route ? 'pr-route' : !name.trim() && submit ? 'pr-name' : !validDates[0] ? 'pr-requisitionDate' : !validDates[1] ? 'pr-requiredDate' : 'pr-rate') : !validApprover ? 'pr-approver' : 'pr-receiver')?.focus());
    return false;
  }
  function change(work: () => void) {
    allowNavigation.current = false;
    work();
  }
  function deleteRows(keys: ReadonlySet<string>) {
    change(() => {
      setLines(previous => previous.filter(line => !keys.has(line.key)));
      setSelectedLines(new Set());
    });
  }
  const lockHint = t('prPhase.locked');
  const locked = lines.length > 0;
  const dateField = (field: 'requisitionDate' | 'requiredDate', value: string, set: (value: string) => void, index: number) =>
    <DocumentDatePicker id={'pr-' + field} label={t(`prPhase.${field}`)} value={value} onChange={value => change(() => set(value))}
      onValidityChange={valid => { change(() => setValidDates(previous => previous.map((v, i) => i === index ? valid : v))); }} />;
  // COMMON-PRICE-001 (BA G3/R02): currency and rate in the finance panel; the PR author always holds PR.VIEW_PRICE.
  const general = <DocumentFinanceLayout finance={<>
      <Tooltip title={locked ? lockHint : ''}><span><TextField size="small" select fullWidth disabled={locked}
      label={t('prPhase.currency')} value={currency?.id ?? ''} onChange={e => change(() => {
        const chosen = currencyOptions.data?.find(item => item.id === Number(e.target.value));
        setCurrencyId(String(e.target.value)); setManual(false); setRate(trimDecimal(chosen?.exchangeRate ?? '1')); setCurrencyTouched(true); setRefreshRate(false); // MUI select yields the numeric MenuItem value
      })}>
      {!currencyOptions.data?.length && <MenuItem value="">{currencyCode}</MenuItem>}
      {currencyOptions.data?.map(item => <MenuItem value={item.id} key={item.id}>
        {sameSavedCurrency && item.id === detail.currencyId ? currencyCode : item.code}
      </MenuItem>)}
    </TextField></span></Tooltip>
    <FormControlLabel sx={{ m: 0, height: 36 }} control={<Checkbox checked={manual} disabled={currencyCode === 'VND'}
      onChange={e => change(() => { setManual(e.target.checked); setCurrencyTouched(true); setRefreshRate(!e.target.checked);
        if (!e.target.checked) setRate(trimDecimal(currency?.exchangeRate ?? '1')); })} />} label={t('prPhase.manual')} />
    <DocumentNumericInput id="pr-rate" label={t('prPhase.rate')} value={rate} precision={8} readOnly={!manual}
      error={manual && invalid === 'general' && (!decimalInput(rate, 8) || !positiveDecimal(rate))}
      onChange={value => change(() => { setRate(value); setCurrencyTouched(true); })} />
  </>} business={<DocumentFormGrid compact>
    {invalid === 'general' && !editing && save.error instanceof ApiError && [400, 422].includes(save.error.status) && save.error.code !== 'PR_CANDIDATE_NOT_ELIGIBLE'
        && <DocumentFormCell><ErrorAlert error={save.error} /></DocumentFormCell>}
    <DocumentFormCell span={8}><TextField id="pr-name" label={t('prPhase.name')} value={name}
      error={nameRequired && !name.trim()} onChange={e => change(() => setName(e.target.value))} /></DocumentFormCell>
    <DocumentFormCell span={4}><PrReadonlyField label={t('pr.requester')} value={String(detail?.requesterName ?? detail?.createdByName ?? user.fullName ?? '')} /></DocumentFormCell>
    <DocumentFormCell span={4}>{detail ? <PrReadonlyField label={t('pr.category')} value={t(`category.${category}`)} /> :
      <Tooltip title={locked ? lockHint : ''}><span><TextField id="pr-category" select required disabled={locked} label={t('pr.category')}
        value={category} error={invalid === 'general' && !category} onChange={e => change(() => setCategory(e.target.value))}>
        <MenuItem value="">{t('pr.noSelection')}</MenuItem>
        {['SALES_GOODS', 'MATERIAL'].map(value => <MenuItem key={value} value={value}>{t(`category.${value}`)}</MenuItem>)}
      </TextField></span></Tooltip>}</DocumentFormCell>
    <DocumentFormCell span={8}>{detail ? <PrReadonlyField label={t('gir.salesContract')} value={[detail.salesContractNumber, detail.customerName].filter(Boolean).join(' · ')} to={detail.salesContractId ? `/sales-contracts/${detail.salesContractId}` : undefined} /> :
      <Tooltip title={locked ? lockHint : ''}><span><Autocomplete id="pr-contract" noOptionsText={t('scope.noSource')} disabled={locked || Boolean(presetId && selected)} value={selected} inputValue={contractInput} clearText={t('common.clearSearch')}
        options={selected && !contracts.data?.some(item => item.id === selected.id) ? [selected, ...(contracts.data ?? [])] : contracts.data ?? []}
        isOptionEqualToValue={(a,b) => a.id === b.id} getOptionLabel={contractLabel}
        filterOptions={options => options} loading={contracts.isFetching || contractText !== contractQuery}
        onInputChange={(_, value, reason) => {
          setContractInput(value);
          if (reason === 'input' || reason === 'clear') setContractText(value);
        }}
        onChange={(_, value) => change(() => { setSelected(value); setContract(String(value?.id ?? '')); setContractText(''); setRoute(''); })}
        renderInput={params => <SearchAutocompleteInput params={params} required label={t('gir.salesContract')} placeholder={t('searchFields.contract')}
          keyword={selected && contractInput === contractLabel(selected) ? '' : contractInput}
          onClear={() => { setContractInput(selected ? contractLabel(selected) : ''); setContractText(''); }}
          error={invalid === 'general' && !contract} />} /></span></Tooltip>}</DocumentFormCell>
    <DocumentFormCell span={3}>{dateField('requisitionDate', requisitionDate, setRequisitionDate, 0)}</DocumentFormCell>
    <DocumentFormCell span={3}>{dateField('requiredDate', requiredDate, setRequiredDate, 1)}</DocumentFormCell>
    <DocumentFormCell span={dual ? 3 : 6}><OwnerOrgUnitField invalid={save.error instanceof ApiError && save.error.code === 'OWNER_ORG_UNIT_INVALID'} name={detail?.ownerOrgUnitName} units={detail ? [] : units} value={ownerOrgUnitId}
      onChange={detail ? undefined : value => change(() => setOwner(value))} /></DocumentFormCell>
    {/* UAT R14: the route is only asked when the user is both Sales and PM of the HĐ; the workflow card shows it otherwise. */}
    {dual && <DocumentFormCell span={3}><TextField id="pr-route" select required label={t('pr.route')} value={route} error={invalid === 'general' && !route}
      onChange={e => change(() => { setRoute(e.target.value); })}>
      <MenuItem value="">{t('pr.noSelection')}</MenuItem><MenuItem value="SALES">Sales</MenuItem><MenuItem value="PM">PM</MenuItem>
    </TextField></DocumentFormCell>}
  </DocumentFormGrid>} footer={<DocumentFormGrid compact>
    <DocumentFormCell span={6}><TextField label={t('prPhase.purpose')} multiline minRows={2} value={purpose} onChange={e => change(() => setPurpose(e.target.value))} /></DocumentFormCell>
    <DocumentFormCell span={6}><TextField label={t('prPhase.description')} multiline minRows={2} value={description} onChange={e => change(() => setDescription(e.target.value))} /></DocumentFormCell>
  </DocumentFormGrid>} />;
  const rejectedSlots = save.error instanceof ApiError ? save.error.candidateSlots : undefined;
  const assignmentNotice = (
    <>
      <ErrorAlert error={approverCheck.error ?? receiverCheck.error} />
      {save.error instanceof ApiError && save.error.code === 'PR_CANDIDATE_NOT_ELIGIBLE' && <ErrorAlert error={save.error} />}
    </>
  );
  return <>
    {children({ general, assignmentNotice, tab, setTab, invalidTab: invalid, saving: save.isPending,
      templateConflict, onTemplateResolved: () => { setTemplateConflict(false); setInvalid(''); },
      approver: { role: approverCheck.data?.role, control: <PersonPickerField fieldId="pr-approver" label={t('gr.approver')}
        path={candidatePath} pageType="approvers" id={approver} name={approverName ?? approverCheck.data?.fullName} disabled={!canPick}
        helperText={t('common.requiredToSubmit')} error={invalid === 'approvers' && !approver ? t('pr.approverRequired') : undefined}
        warning={rejectedSlots?.includes('APPROVAL') || (approverCheck.isSuccess && !approverCheck.isFetching && approverCheck.data === null) ? t('pr.staleCandidate') : undefined}
        onChange={(id, name) => change(() => { setApprover(id); setApproverName(name); if (rejectedSlots) save.reset(); })} /> },
      receiver: { role: receiverCheck.data?.role, control: <PersonPickerField fieldId="pr-receiver" label={t('pr.receiver')}
        path={candidatePath} pageType="receivers" id={receiver} name={receiverName ?? receiverCheck.data?.fullName} disabled={!canPick}
        helperText={t('common.requiredToSubmit')} error={invalid === 'approvers' && !receiver ? t('pr.receiverRequired') : undefined}
        warning={rejectedSlots?.includes('RECEIPT') || (receiverCheck.isSuccess && !receiverCheck.isFetching && receiverCheck.data === null) ? t('pr.staleCandidate') : undefined}
        onChange={(id, name) => change(() => { setReceiver(id); setReceiverName(name); if (rejectedSlots) save.reset(); })} /> },
      onBack: () => { if (busy) return; dirty ? setDiscard(true) : onBack(); },
      grid: <><PrLineTable lines={lines} scale={scale} currency={currencyCode}
        official={detail && !dirty ? [detail.subtotal, detail.taxTotal, detail.total].map(value =>
          value == null ? null : String(value)) as [string | null, string | null, string | null] : undefined}
        selected={selectedLines} onSelection={setSelectedLines}
        onEdit={save.isPending ? undefined : index => setEditing({ lines: [lines[index]], strict: false })}
        onDelete={save.isPending ? undefined : index => {
          const row = lines[index];
          setDeletingLine({ key: row.key, position: index + 1, code: row.partNumber, name: row.productName });
        }}
        toolbar={<Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end', py: 0.5 }}>
          <Typography sx={{ flexGrow: 1, fontWeight: 700 }} color={invalid === 'lines' ? 'error' : undefined}>{t('prPhase.lines')}</Typography>
          <BulkDeleteRows selected={selectedLines} disabled={save.isPending} onDelete={deleteRows} />
          <ActionButton action="edit" variant="outlined" disabled={!selectedLines.size || save.isPending}
            onClick={() => setEditing({ lines: lines.filter(line => selectedLines.has(line.key)), strict: false })}>
            {t('pr.editGoods')} ({selectedLines.size})
          </ActionButton>
          <Tooltip title={!contract || !category ? t('prPhase.chooseHeader') : ''}><span><ActionButton action="add"
            disabled={(!contract && !detail) || !category || (dual && !route) || save.isPending || contractLines.isFetching} onClick={() => setPicker(true)}>{t('pr.addGoods')}</ActionButton></span></Tooltip>
        </Stack>} />{invalid === 'lines' && <Typography role="alert" color="error">{t('prPhase.needsLine')}</Typography>}</>,
      footer: <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="save" variant="outlined" disabled={busy} onClick={() => { if (validate(false)) save.mutate(false); }}>{t('pr.saveDraft')}</ActionButton>
        <ActionButton action="submit" disabled={busy} onClick={() => { if (validate(true)) setConfirmation(true); }}>{t('doc.submit')}</ActionButton>
      </Stack>,
    })}
    {router && <RouteDiscardGuard dirty={dirty} pending={busy} allowNavigation={() => allowNavigation.current} />}
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => { allowNavigation.current = true; onBack(); }} />}
    {confirmation && <FormDialog title={t('doc.confirmAction', { action: t('doc.submit') })} submitLabel={t('doc.submit')}
      submitAction="submit" pageGuardsNavigation canSubmit={!dossier.pending} pending={save.isPending} error={null} onClose={() => setConfirmation(false)} onSubmit={() => save.mutate(true)}>
      {t('pr.title')} {detail?.documentNumber} · {t('pr.confirmEffect.submit')}
    </FormDialog>}
    {picker && <ProductPicker onClose={() => setPicker(false)} onConfirm={items => {
      setPicker(false);
      setEditing({ lines: items.map(item => fromPickedProduct(item)), strict: false });
    }} />}
    {editing && <PrLineEditor initial={editing.lines} strict={editing.strict} salesGoods={category === 'SALES_GOODS'}
      backendMessage={editing.backendMessage} fieldIssue={editing.fieldIssue} contract={contract} route={route || String(detail?.creatorRoute ?? '')}
      prId={detail?.id} contractLines={contractLines.data ?? []} scale={scale} currency={currencyCode}
      onClose={() => setEditing(undefined)} onConfirm={updated => change(() => {
        const initialKeys = new Set(editing.lines.map(line => line.key));
        const changed = new Map(updated.map(line => [line.key, line]));
        setLines(previous => [...previous.flatMap(line => {
          const next = changed.get(line.key);
          return next ? [next] : initialKeys.has(line.key) ? [] : [line];
        }), ...updated.filter(line => !lines.some(existing => existing.key === line.key))]);
        setSelectedLines(new Set());
        setInvalid('');
        setEditing(undefined);
      })} />}
    {deletingLine !== null && <FormDialog title={t('pr.deleteGoods')} submitLabel={t('pr.deleteGoods')} submitAction="delete"
      canSubmit pending={false} error={null} onClose={() => setDeletingLine(null)}
      onSubmit={() => { deleteRows(new Set([deletingLine.key])); setDeletingLine(null); }}>
      {t('pr.deleteGoodsConfirm', { row: deletingLine.position, code: deletingLine.code, name: deletingLine.name })}
    </FormDialog>}
  </>;
}
