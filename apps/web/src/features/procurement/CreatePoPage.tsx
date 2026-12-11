import { QUANTITY_PRECISION } from '../../shared/utils/quantity';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Checkbox, FormControlLabel, MenuItem, Stack, TextField } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { UNSAFE_DataRouterContext } from 'react-router-dom';
import { ApiError, api, catalogSelectionPath } from '../../services/api-client';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentFinanceLayout } from '../../shared/components/DocumentFinanceLayout';
import { DocumentNumericInput, displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { DiscardDialog, FormDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { formatDocumentDate } from '../../shared/utils/document-date';
import { trimDecimal } from '../../shared/utils/format';
import { OwnerOrgUnitField, useMe } from '../identity';
import { AddPoItemsDialog } from './AddPoItemsDialog';
import { productChangeInput } from './ChangeProduct';
import { PoLineGrid, poCellId, poLineFromNeed, poLineFromSaved, poLineIssue, type PoTax } from './PoLineGrid';
import { NEEDS_KEY, type PurchaseNeed } from './purchase-needs';
import type { PrEditorModel } from './PrPageEditor';
import type { DocDetail } from './types';
import type { ActionResult } from '../../shared/components/ActionResultDialog';

export interface CreatePoState { supplierId: number; supplierName: string; lines: PurchaseNeed[] }
type Choice = { id: number; name: string; code: string; exchangeRate?: string };
type Header = ReturnType<typeof poHeader>;

/** COMMON-PRICE-001 (BA G3/R02): business fields left, currency + `finance` in the finance panel; no `finance` = no PO.VIEW_PRICE. */
function PoGeneralLayout({ fields, finance }: { fields: Record<
  'supplier' | 'owner' | 'buyer' | 'orderDate' | 'deliveryDate' | 'currency' | 'contract' |
  'payment' | 'location' | 'contact' | 'description' | 'purchaseType', ReactNode> & { receipt?: ReactNode }; finance?: ReactNode }) {
  const cell = (name: keyof typeof fields, span: number) => <DocumentFormCell span={span}>{fields[name]}</DocumentFormCell>;
  return <DocumentFinanceLayout finance={finance && <>{fields.currency}{finance}</>} business={<Stack spacing={2}>
    <DocumentFormGrid compact>
      {cell('supplier', 5)}{cell('owner', 4)}{cell('buyer', 3)}
    </DocumentFormGrid>
    <DocumentFormGrid>
      {/* PURCHASE-TYPE-01: business data (PQ05), visible without PO.VIEW_PRICE. */}
      {cell('orderDate', 3)}{cell('deliveryDate', 3)}{cell('purchaseType', 3)}{cell('contract', 3)}
      {cell('payment', fields.receipt ? 3 : 5)}{cell('location', fields.receipt ? 3 : 4)}{cell('contact', 3)}{fields.receipt && cell('receipt', 3)}
    </DocumentFormGrid>
  </Stack>} footer={<DocumentFormGrid><DocumentFormCell>{fields.description}</DocumentFormCell></DocumentFormGrid>} />;
}

function today() {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}

function poHeader(detail?: DocDetail) {
  return {
    orderDate: String(detail?.orderDate ?? today()), expectedDeliveryDate: String(detail?.expectedDeliveryDate ?? ''),
    supplierContractNumber: String(detail?.supplierContractNumber ?? ''), supplierContact: String(detail?.supplierContact ?? ''),
    description: String(detail?.description ?? ''), paymentTermId: String(detail?.paymentTermId ?? ''),
    deliveryLocationId: String(detail?.deliveryLocationId ?? ''), exchangeRate: trimDecimal(String(detail?.exchangeRate ?? '')),
    manual: detail?.exchangeRateSource === 'MANUAL', rateTouched: false,
    purchaseType: String(detail?.purchaseType ?? 'DOMESTIC'), // PURCHASE-TYPE-01: a new PO is DOMESTIC
  };
}

export function PoReadonlyGeneral({ detail }: { detail: DocDetail }) {
  const { t, i18n } = useTranslation();
  const field = (label: string, key: string) => <ReadOnlyField label={t(label)} value={String(detail[key] ?? '')} />;
  return <PoGeneralLayout fields={{
    supplier: field('po.supplier', 'supplierName'), owner: field('scope.owner', 'ownerOrgUnitName'),
    buyer: field('po.buyer', 'createdByName'),
    orderDate: <ReadOnlyField label={t('po.orderDate')} value={formatDocumentDate(String(detail.orderDate ?? ''), i18n.language)} />,
    deliveryDate: <ReadOnlyField label={t('needs.expectedDate')} value={formatDocumentDate(String(detail.expectedDeliveryDate ?? ''), i18n.language)} />,
    currency: field('needs.currency', 'currencyCode'),
    contract: field('po.supplierContractNumber', 'supplierContractNumber'),
    purchaseType: <ReadOnlyField label={t('po.purchaseType')} value={detail.purchaseType ? t(`purchaseType.${String(detail.purchaseType)}`) : ''} />,
    payment: field('po.paymentTerm', 'paymentTermName'), location: field('po.deliveryLocation', 'deliveryLocationName'),
    contact: field('po.supplierContact', 'supplierContact'),
    description: <ReadOnlyField label={t('needs.description')} multiline rows={2} value={String(detail.description ?? '')} />,
    // CT12: header receipt status, shown once the PO is DONE (only then can it be received).
    receipt: detail.approvalStatus === 'DONE' && detail.receiptStatus ? <ReadOnlyField label={t('po.receiptStatus')} value={t(`po.receipt.${String(detail.receiptStatus)}`)} /> : undefined,
  }} finance={detail.canViewPrice !== false && <>
    <ReadOnlyField label={t('prPhase.rateSource')} value={detail.exchangeRateSource ? t(detail.exchangeRateSource === 'MANUAL' ? 'prPhase.manual' : 'prPhase.catalogRate') : ''} />
    <ReadOnlyField label={t('prPhase.rate')} value={displayDocumentNumber(String(detail.exchangeRate ?? ''), i18n.language, 8, true)} />
  </>} />;
}

export function PoPageEditor({ initial, detail, onBack, onResult, onSaved, children, dossier, ownerId, setOwner }: {
  initial?: CreatePoState; detail?: DocDetail; onBack: () => void;
  onResult: (result: ActionResult) => void;
  onSaved: (id: number, number: string, submitted: boolean) => void | Promise<void>;
  children: (editor: PrEditorModel) => ReactNode;
  dossier?: { dirty: boolean; pending: boolean; invalid: boolean; payload?: unknown };
  ownerId?: number; setOwner: (owner?: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useContext(UNSAFE_DataRouterContext);
  const me = useMe().data;
  const qc = useQueryClient();
  const units = me?.ownerOrgUnits ?? [];
  const [header, setHeader] = useState(() => poHeader(detail));
  const [dateText, setDateText] = useState<Partial<Record<'orderDate' | 'expectedDeliveryDate', string>>>({});
  const [dateValidity, setDateValidity] = useState({ orderDate: true, expectedDeliveryDate: true });
  const [version] = useState(detail?.version);
  const [lines, setLines] = useState(() => detail ? detail.lines.map(poLineFromSaved) : initial!.lines.map(poLineFromNeed));
  const [approver, setApprover] = useState({ id: String(detail?.draftApproverId ?? ''), name: detail?.draftApproverName ?? '' });
  const [tab, setTab] = useState('general');
  const [attempt, setAttempt] = useState<'save' | 'submit'>();
  const [leftQuantity, setLeftQuantity] = useState(new Set<string>());
  const [confirm, setConfirm] = useState(false);
  const [adding, setAdding] = useState(false);
  const [discard, setDiscard] = useState(false);
  const editorState = JSON.stringify([header, lines, approver, ownerId]);
  const initialState = useRef(editorState);
  const dirty = editorState !== initialState.current || !dateValidity.orderDate || !dateValidity.expectedDeliveryDate;
  const [templateConflict, setTemplateConflict] = useState(false);
  const allowNavigation = useRef(false);
  const currencyId = Number(detail?.currencyId ?? initial?.lines[0].currencyId);
  const currency = String(detail?.currencyCode ?? initial?.lines[0].currencyCode);
  const scale = Number(detail?.currencyDecimalPlaces ?? initial?.lines[0].decimalPlaces ?? 0);
  const supplierId = Number(detail?.supplierId ?? initial?.supplierId);
  const supplierName = String(detail?.supplierName ?? initial?.supplierName ?? '').trim() || t('po.supplierNameUnavailable');
  const currencies = useQuery({ queryKey: ['po-currency', currencyId],
    queryFn: () => api<Choice[]>(catalogSelectionPath('/currencies', currencyId)) });
  const catalogRate = trimDecimal(currencies.data?.find(item => item.id === currencyId)?.exchangeRate ?? '');
  const rate = header.manual || (!header.rateTouched && detail) ? header.exchangeRate : catalogRate;
  const taxes = useQuery({ queryKey: ['tax', 'pr-active'], queryFn: () => api<PoTax[]>('/tax-rates?activeOnly=true') });
  const terms = useQuery({ queryKey: ['po-payment-terms', detail?.paymentTermId],
    queryFn: () => api<Choice[]>(catalogSelectionPath('/payment-terms', Number(detail?.paymentTermId) || undefined)) });
  const locations = useQuery({ queryKey: ['po-delivery-locations', detail?.deliveryLocationId],
    queryFn: () => api<Choice[]>(catalogSelectionPath('/delivery-locations', Number(detail?.deliveryLocationId) || undefined)) });
  const set = <K extends keyof Header>(key: K, value: Header[K]) => {
    setHeader(previous => ({ ...previous, [key]: value }));
  };
  const save = useMutation({
    mutationFn: (submit: boolean) => api<{ id: number; documentNumber: string } | undefined>(
      detail ? `/purchase-orders/${detail.id}` : '/purchase-orders',
      { method: detail ? 'PATCH' : 'POST', body: JSON.stringify({
        ...(detail ? { version } : { supplierId, ownerOrgUnitId: ownerId }),
        orderDate: header.orderDate, expectedDeliveryDate: header.expectedDeliveryDate || null,
        supplierContractNumber: header.supplierContractNumber || null, supplierContact: header.supplierContact || null,
        description: header.description || null, purchaseType: header.purchaseType,
        ...(!detail || String(detail.paymentTermId ?? '') !== header.paymentTermId ? { paymentTermId: Number(header.paymentTermId) || null } : {}),
        ...(!detail || String(detail.deliveryLocationId ?? '') !== header.deliveryLocationId ? { deliveryLocationId: Number(header.deliveryLocationId) || null } : {}),
        ...(header.rateTouched && { exchangeRateSource: header.manual ? 'MANUAL' : 'CATALOG',
          ...(header.manual ? { exchangeRate: header.exchangeRate } : { refreshCatalogExchangeRate: true }) }),
        ...(submit ? { submitApproverId: Number(approver.id) } : { draftApproverId: Number(approver.id) || null }),
        ...(dossier?.dirty && dossier.payload ? { dossier: dossier.payload } : {}),
        lines: lines.map(line => ({
          ...(line.savedId ? { id: line.savedId } : { sourceLineId: line.sourceLineId }), quantity: Number(line.quantity),
          unitPrice: line.unitPrice, orderDescription: line.orderDescription || null,
          taxRateId: line.taxChanged ? line.taxRateId : undefined, productChange: productChangeInput(line.pendingProduct),
        })),
      }) }),
    onSuccess: (created, submit) => {
      allowNavigation.current = true;
      void qc.invalidateQueries({ queryKey: NEEDS_KEY });
      void qc.invalidateQueries({ queryKey: ['/purchase-orders/list'] });
      if (submit) void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
      return onSaved(created?.id ?? detail!.id, created?.documentNumber ?? detail!.documentNumber, submit);
    },
    onError: error => {
      if (error instanceof ApiError && error.code === 'PR_DOSSIER_TEMPLATE_CHANGED') {
        setTemplateConflict(true);
        setTab('dossier');
      }
      onResult({ success: false, title: t('po.saveFailed'), error });
    },
  });
  useEffect(() => {
    if (!dirty && !save.isPending && !dossier?.dirty && !dossier?.pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, save.isPending, dossier?.dirty, dossier?.pending]);
  const generalIssue = (submit: boolean) => !dateValidity.orderDate || !header.orderDate ? 'orderDate'
    : !dateValidity.expectedDeliveryDate ? 'expectedDeliveryDate'
    : header.manual && (!/^\d+(\.\d{1,8})?$/.test(rate) || Number(rate) <= 0) ? 'exchangeRate'
    : submit && !header.expectedDeliveryDate ? 'expectedDeliveryDate'
    : submit && !header.paymentTermId ? 'paymentTermId'
    : submit && !header.deliveryLocationId ? 'deliveryLocationId' : '';
  const issue = attempt ? generalIssue(attempt === 'submit') : '';
  // FE-VALIDATION-001: before any action only quantity is checked. A definite format or limit error is immediate;
  // an empty, zero or unfinished value is checked on blur.
  const issues = new Map(lines.map(line => {
    const full = poLineIssue(line, attempt === 'submit');
    if (attempt) return [line.key, full];
    const quantity = full.quantity !== 'po.invalidQuantity' || leftQuantity.has(line.key) ? full.quantity : undefined;
    return [line.key, quantity ? { quantity } : {}];
  }));
  const invalidCells = [...issues.values()].reduce((count, fields) => count + Object.keys(fields).length, 0);
  const invalidLine = invalidCells === 1 ? lines.find(line => issues.get(line.key)?.quantity) : undefined;
  const lineValidation = attempt && !lines.length ? t('po.lineRequired')
    : invalidLine ? t(issues.get(invalidLine.key)!.quantity!, {
      max: displayDocumentNumber(String(invalidLine.availableQuantity ?? ''), i18n.language, QUANTITY_PRECISION, true),
      remaining: displayDocumentNumber(String(invalidLine.remainingToOrder ?? ''), i18n.language, QUANTITY_PRECISION, true),
    })
    : invalidCells ? t('scDoc.lineErrors', { count: invalidCells }) : undefined;
  const focus = (id: string) => requestAnimationFrame(() => {
    const input = document.getElementById(id);
    input?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    input?.focus({ preventScroll: true });
  });
  function validate(submit: boolean) {
    setAttempt(submit ? 'submit' : 'save');
    const field = generalIssue(submit);
    if (field) { setTab('general'); focus(`po-${field}`); return; }
    if (dossier?.invalid) { setTab('dossier'); return; }
    if (!lines.length) return;
    for (const line of lines) {
      const [first] = Object.keys(poLineIssue(line, submit));
      if (first) { setTab('general'); focus(poCellId(line, first)); return; }
    }
    if (submit && !approver.id) { setTab('approvers'); focus('po-approver'); return; }
    if (submit) setConfirm(true);
    else save.mutate(false);
  }
  function text(key: 'supplierContractNumber' | 'supplierContact' | 'description', label: string, maxLength?: number) {
    return <TextField fullWidth size="small" label={t(label)} value={header[key]} onChange={e => set(key, e.target.value)}
      multiline={key === 'description'} rows={key === 'description' ? 2 : undefined}
      slotProps={{ htmlInput: { maxLength } }} />;
  }
  function select(key: 'paymentTermId' | 'deliveryLocationId', label: string, choices: Choice[] = [], savedName?: unknown) {
    const value = header[key];
    return <TextField select fullWidth size="small" id={`po-${key}`} label={t(label)} value={value}
      error={issue === key} helperText={t('common.requiredToSubmit')} onChange={e => set(key, e.target.value)}>
      <MenuItem value="">—</MenuItem>
      {value && !choices.some(choice => String(choice.id) === value) && <MenuItem value={value}>{String(savedName ?? '')}</MenuItem>}
      {choices.map(choice => <MenuItem key={choice.id} value={String(choice.id)}>{choice.name}</MenuItem>)}
    </TextField>;
  }
  const candidatePath = detail ? `/purchase-orders/${detail.id}/candidates?version=${version}`
    : `/purchase-orders/new/candidates${ownerId ? '?ownerOrgUnitId=' + ownerId : ''}`;
  const approverCheck = useSelectedPerson(candidatePath, approver.id, true, 'approvers');
  return <>
    {children({
      general: <PoGeneralLayout fields={{
        supplier: <ReadOnlyField label={t('po.supplier')} value={supplierName} />,
        owner: detail ? <ReadOnlyField label={t('scope.owner')} value={detail.ownerOrgUnitName ?? ''} />
          : <OwnerOrgUnitField units={units} value={ownerId} onChange={value => { setOwner(value); setApprover({ id: '', name: '' }); }} />,
        buyer: <ReadOnlyField label={t('po.buyer')} value={detail?.createdByName ?? me?.fullName ?? ''} />,
        orderDate: <DocumentDatePicker fullWidth id="po-orderDate" label={t('po.orderDate')} required
          error={issue === 'orderDate'} helperText={issue === 'orderDate' ? t(dateValidity.orderDate ? 'scDoc.required' : 'common.invalidDate') : undefined}
          onValidityChange={orderDate => setDateValidity(current => ({ ...current, orderDate }))}
          textValue={dateText.orderDate} onTextChange={orderDate => setDateText(current => ({ ...current, orderDate }))}
          value={header.orderDate} onChange={value => set('orderDate', value)} />,
        deliveryDate: <DocumentDatePicker fullWidth id="po-expectedDeliveryDate" label={t('needs.expectedDate')}
          helperText={t(issue === 'expectedDeliveryDate' && !dateValidity.expectedDeliveryDate ? 'common.invalidDate' : 'common.requiredToSubmit')}
          error={issue === 'expectedDeliveryDate'} textValue={dateText.expectedDeliveryDate}
          onTextChange={expectedDeliveryDate => setDateText(current => ({ ...current, expectedDeliveryDate }))}
          onValidityChange={expectedDeliveryDate => setDateValidity(current => ({ ...current, expectedDeliveryDate }))} value={header.expectedDeliveryDate} onChange={value => set('expectedDeliveryDate', value)} />,
        currency: <ReadOnlyField label={t('needs.currency')} value={currency} />,
        contract: text('supplierContractNumber', 'po.supplierContractNumber', 100),
        purchaseType: <TextField select fullWidth size="small" id="po-purchaseType" label={t('po.purchaseType')} required value={header.purchaseType}
          helperText={t('po.purchaseTypeHint')} onChange={e => set('purchaseType', e.target.value)}>
          {['DOMESTIC', 'IMPORT'].map(value => <MenuItem key={value} value={value}>{t(`purchaseType.${value}`)}</MenuItem>)}
        </TextField>,
        payment: select('paymentTermId', 'po.paymentTerm', terms.data, detail?.paymentTermName),
        location: select('deliveryLocationId', 'po.deliveryLocation', locations.data, detail?.deliveryLocationName),
        contact: text('supplierContact', 'po.supplierContact', 300),
        description: text('description', 'needs.description'),
      }} finance={currency === 'VND' ? <ReadOnlyField label={t('prPhase.rate')} value={rate} /> : <>
        <FormControlLabel sx={{ m: 0, height: 36 }} label={t('prPhase.manual')} control={<Checkbox checked={header.manual} onChange={e => {
          set('exchangeRate', rate); set('manual', e.target.checked); set('rateTouched', true);
        }} />} />
        <DocumentNumericInput id="po-exchangeRate" label={t('prPhase.rate')} value={rate} precision={8} readOnly={!header.manual}
          error={issue === 'exchangeRate'} onChange={value => set('exchangeRate', value)} />
      </>} />,
      grid: <PoLineGrid lines={lines} currency={currency} scale={scale} taxes={taxes.data} issues={issues}
          onQuantityBlur={key => setLeftQuantity(previous => previous.has(key) ? previous : new Set(previous).add(key))}
          validation={lineValidation} onAdd={() => setAdding(true)} onChange={next => {
            // Editing a quantity again hides the 'left the cell' check until the next blur (FE-VALIDATION-001).
            setLeftQuantity(previous => new Set([...previous].filter(key => next.find(line => line.key === key)?.quantity === lines.find(line => line.key === key)?.quantity)));
            setLines(next);
          }} />,
      footer: <>
        <ActionButton action="save" variant="outlined" disabled={Boolean(detail && !dirty && !dossier?.dirty) || save.isPending || dossier?.pending} onClick={() => validate(false)}>{t('grr.save')}</ActionButton>
        <ActionButton action="submit" variant="contained" disabled={save.isPending || dossier?.pending} onClick={() => validate(true)}>{t('doc.submit')}</ActionButton>
      </>,
      approver: { role: approverCheck.data?.role, control: <PersonPickerField fieldId="po-approver" label={t('gr.approver')} path={candidatePath}
        pageType="approvers" id={approver.id} name={approver.name} helperText={t('common.requiredToSubmit')}
        error={attempt === 'submit' && !approver.id ? t('po.approverRequired') : undefined}
        onChange={(id, name) => setApprover({ id, name })} /> },
      receiver: { control: null },
      tab, setTab, invalidTab: issue ? 'general' : attempt && dossier?.invalid ? 'dossier' : attempt === 'submit' && !approver.id ? 'approvers' : '',
      assignmentNotice: null, onBack: () => dirty || dossier?.dirty ? setDiscard(true) : onBack(),
      saving: save.isPending, templateConflict, onTemplateResolved: () => setTemplateConflict(false),
    })}
    {router && <RouteDiscardGuard dirty={dirty || Boolean(dossier?.dirty)} pending={save.isPending || Boolean(dossier?.pending)}
      allowNavigation={() => allowNavigation.current} />}
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => { allowNavigation.current = true; onBack(); }} />}
    {adding && <AddPoItemsDialog supplierId={supplierId} currencyId={currencyId} poId={detail?.id}
      supplierName={supplierName} currencyCode={currency}
      excluded={lines.flatMap(line => line.sourceLineId == null ? [] : [line.sourceLineId])}
      onClose={() => setAdding(false)} onConfirm={rows => { setAdding(false); setLines([...lines, ...rows.map(poLineFromNeed)]); }} />}
    {confirm && <FormDialog title={t('doc.submit')} description={detail?.documentNumber}
      submitAction="submit" submitLabel={t('doc.submit')} pending={false} error={null} canSubmit
      onClose={() => setConfirm(false)} onSubmit={() => { setConfirm(false); save.mutate(true); }}>
      {t('po.submitConfirm', { name: approver.name })}
    </FormDialog>}
  </>;
}
