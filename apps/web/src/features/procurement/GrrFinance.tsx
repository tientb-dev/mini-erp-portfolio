import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { DocumentNumericInput, displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { DocumentFinanceRow } from '../../shared/components/DocumentFinanceLayout';
import { convertMinorToVnd, decimalFromMinor, parseVnd, previewConvertedVnd, previewDocumentLine } from '../../shared/utils/document-money';
import { formatDocumentDate } from '../../shared/utils/document-date';

/**
 * INV2.6d (03 §2d, FRONTEND COMMON-PRICE-001, INV-UI-001): invoice/customs data in the business area (every reader, PQ05),
 * finance in the right panel only when the API sends it (GRR.VIEW_PRICE). The backend decides; nothing here infers a right.
 */
export type PurchaseType = 'DOMESTIC' | 'IMPORT';
export interface GrrDocInfo {
  invoiceNumber: string; invoiceSeries: string; invoiceDate: string; hasCustomsDeclaration: boolean;
  customsDeclarationNumber: string; customsDeclarationDate: string; customsTypeCode: string; noDeclarationReason: string;
}
export interface GrrHeaderFinance {
  currencyCode: string; currencyDecimalPlaces: number; exchangeRate: string | null; poExchangeRate?: string | null; importVatAmount: string | null;
  convertedAmount: string | null; importDutyTotal: string | null; importValue: string | null; vatTotal: string | null; totalWithTax: string | null;
}
export interface GrrLineFinance {
  unitPrice: string; taxRate: string | null; importDutyAmount: string | null; amount?: string | null; convertedAmount?: string | null;
  importValue?: string | null; vatAmount?: string | null;
}

const TEXT_KEYS = ['invoiceNumber', 'invoiceSeries', 'invoiceDate', 'customsDeclarationNumber', 'customsDeclarationDate', 'customsTypeCode', 'noDeclarationReason'] as const;
export const docInfoFrom = (d: Record<string, unknown>): GrrDocInfo => ({
  ...Object.fromEntries(TEXT_KEYS.map(key => [key, String(d[key] ?? '')])) as Omit<GrrDocInfo, 'hasCustomsDeclaration'>,
  hasCustomsDeclaration: d.hasCustomsDeclaration !== false,
});
/** GRR-DOCINFO-01: the fields required on submit for this purchase type (same rule as the backend). */
export function missingDocInfo(type: PurchaseType, info: GrrDocInfo): (keyof GrrDocInfo)[] {
  const required: (keyof GrrDocInfo)[] = type === 'DOMESTIC' ? ['invoiceNumber', 'invoiceSeries', 'invoiceDate']
    : ['invoiceNumber', 'invoiceDate', ...(info.hasCustomsDeclaration
      ? ['customsDeclarationNumber', 'customsDeclarationDate', 'customsTypeCode'] as const : ['noDeclarationReason'] as const)];
  return required.filter(key => !String(info[key]).trim());
}
/** Request body: blanks become null (cleared); the backend keeps any key that is absent. */
export const docInfoBody = (info: GrrDocInfo) => ({
  ...Object.fromEntries(TEXT_KEYS.map(key => [key, info[key].trim() || null])), hasCustomsDeclaration: info.hasCustomsDeclaration,
});

export interface GrrPreviewLine { quantity: string; unitPrice?: string; taxRate?: string; importDuty?: string }
type Totals = Pick<GrrHeaderFinance, 'convertedAmount' | 'importDutyTotal' | 'importValue' | 'vatTotal' | 'totalWithTax'>;
/**
 * GRR-FIN-05/06 preview of the data being typed, same formulas as the backend (`grr-finance.ts`): amount and DOMESTIC VAT by §1d
 * in the PO currency, converted VND per line without early rounding, totals = Σ rounded lines. A value whose input is missing
 * stays null (null ≠ 0): it is shown as "Chưa khai báo", never as a figure. The backend recomputes and decides on save.
 */
export function previewGrrFinance(type: PurchaseType, scale: number, rate: string, vat: string, lines: GrrPreviewLine[]) {
  const imported = type === 'IMPORT';
  const rows = lines.map(line => {
    const price = line.unitPrice ?? '';
    const converted = previewConvertedVnd(line.quantity, price, rate);
    const duty = imported ? parseVnd(line.importDuty ?? '') : 0n;
    const tax = imported ? null : previewDocumentLine(line.quantity, price, line.taxRate ?? '', scale)?.tax ?? null;
    return { converted, duty, importValue: converted === null || duty === null ? null : converted + duty,
      vat: imported || tax === null ? null : convertMinorToVnd(tax, scale, rate) };
  });
  const sum = (values: (bigint | null)[]) => values.length && values.every(v => v !== null) ? values.reduce<bigint>((a, b) => a + b!, 0n) : null;
  const text = (value: bigint | null) => value === null ? null : decimalFromMinor(value, 0);
  const importValue = sum(rows.map(r => r.importValue));
  const vatTotal = imported ? parseVnd(vat) : sum(rows.map(r => r.vat));
  const complete = lines.length > 0 && (imported
    ? Number(rate) > 0 && vat !== '' && lines.every(l => (l.importDuty ?? '') !== '')
    : lines.every(l => (l.taxRate ?? '') !== ''));
  const totals: Totals = { convertedAmount: text(sum(rows.map(r => r.converted))), importDutyTotal: imported ? text(sum(rows.map(r => r.duty))) : null,
    importValue: text(importValue), vatTotal: text(vatTotal), totalWithTax: text(importValue === null || vatTotal === null ? null : importValue + vatTotal) };
  return { lines: rows.map(r => ({ importValue: text(r.importValue) })), totals, complete };
}

/** Money display: null = "Chưa khai báo" (null ≠ 0, FRONTEND COMMON-PRICE-001); 0 shows as a number. */
export function useMoney() {
  const { t, i18n } = useTranslation();
  return (value: string | null | undefined, precision = 0) => value == null ? t('grrFin.undeclared')
    : displayDocumentNumber(String(Number(value) === 0 ? '0' : value), i18n.language, precision, true);
}

/**
 * Hóa đơn / Tờ khai (business data). `onChange` absent = read only; `errors` = fields missing at submit. `span` = columns of a
 * short field (4 next to the finance panel, 3 at full width). "Required to submit" is said once on the group title, per field
 * only when missing.
 */
export function GrrDocInfoSection({ type, info, onChange, errors = [], span = 3 }: {
  type: PurchaseType; info: GrrDocInfo; onChange?: (info: GrrDocInfo) => void; errors?: (keyof GrrDocInfo)[]; span?: number;
}) {
  const { t, i18n } = useTranslation();
  const domestic = type === 'DOMESTIC';
  const label = (key: keyof GrrDocInfo) => t(`grrFin.${domestic && key.startsWith('invoice') ? key + 'Vat' : key}`);
  const set = (fields: Partial<GrrDocInfo>) => onChange?.({ ...info, ...fields });
  const helper = (key: keyof GrrDocInfo) => errors.includes(key) ? t('grrFin.requiredToSubmit') : undefined;
  const text = (key: Exclude<keyof GrrDocInfo, 'hasCustomsDeclaration'>, maxLength: number) => onChange
    ? <TextField fullWidth size="small" id={`grr-${key}`} label={label(key)} value={info[key]} error={errors.includes(key)}
      helperText={helper(key)} slotProps={{ htmlInput: { maxLength } }} onChange={e => set({ [key]: e.target.value })} />
    : <ReadOnlyField label={label(key)} value={info[key]} />;
  const date = (key: 'invoiceDate' | 'customsDeclarationDate') => onChange
    ? <DocumentDatePicker fullWidth id={`grr-${key}`} label={label(key)} value={info[key]} error={errors.includes(key)}
      helperText={helper(key)} onChange={value => set({ [key]: value ?? '' })} />
    : <ReadOnlyField label={label(key)} value={info[key] ? formatDocumentDate(info[key], i18n.language) : ''} />;
  const cell = (node: ReactNode, width = span) => <DocumentFormCell span={width}>{node}</DocumentFormCell>;
  return <Stack spacing={1}>
    <Typography variant="subtitle2" sx={{ color: 'text.secondary' }}>{t(domestic ? 'grrFin.invoiceVat' : 'grrFin.invoiceImport')}
      {onChange && <Typography component="span" variant="caption" sx={{ ml: 1 }}>· {t('common.requiredToSubmit')}</Typography>}</Typography>
    <DocumentFormGrid compact>
      {cell(text('invoiceNumber', 50))}
      {domestic && cell(text('invoiceSeries', 20))}
      {cell(date('invoiceDate'))}
      {!domestic && cell(onChange
        ? <TextField select fullWidth size="small" id="grr-hasCustomsDeclaration" label={t('grrFin.hasCustomsDeclaration')} required
          value={info.hasCustomsDeclaration ? 'yes' : 'no'} onChange={e => set({ hasCustomsDeclaration: e.target.value === 'yes' })}>
          <MenuItem value="yes">{t('common.yes')}</MenuItem><MenuItem value="no">{t('common.no')}</MenuItem>
        </TextField>
        : <ReadOnlyField label={t('grrFin.hasCustomsDeclaration')} value={t(info.hasCustomsDeclaration ? 'common.yes' : 'common.no')} />)}
      {!domestic && info.hasCustomsDeclaration && <>
        {cell(text('customsDeclarationNumber', 50))}{cell(date('customsDeclarationDate'))}{cell(text('customsTypeCode', 20))}
      </>}
      {!domestic && !info.hasCustomsDeclaration && cell(text('noDeclarationReason', 500), 12 - span)}
    </DocumentFormGrid>
  </Stack>;
}

/** PRICE-AUTH-11: the only finance signal for a reader without GRR.VIEW_PRICE (no value, no missing field). `chip` = on the panel title row. */
export function FinanceStatus({ complete, chip }: { complete: boolean; chip?: boolean }) {
  const { t } = useTranslation();
  const badge = <Chip size="small" variant="outlined" color={complete ? 'success' : 'warning'} label={t(complete ? 'grrFin.complete' : 'grrFin.incomplete')} />;
  return chip ? badge : <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minHeight: 32 }}>
    <Typography variant="body2" color="text.secondary">{t('grrFin.status')}</Typography>{badge}
  </Stack>;
}

/**
 * Finance panel rows (DocumentFinanceLayout `rows`, label and value on one line): rate and IMPORT VAT are inputs while `edit`
 * is given; figures are the server's when read, `previewGrrFinance` of the data being typed in the editor. The status chip is on
 * the panel title (GrrGeneral).
 */
export function GrrFinancePanel({ type, finance, edit }: {
  type: PurchaseType; finance: GrrHeaderFinance;
  edit?: { rate: string; onRate: (value: string) => void; vat: string; onVat: (value: string) => void; rateError?: boolean; vatError?: boolean };
}) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const imported = type === 'IMPORT';
  const rateText = (value?: string | null) => value == null ? t('grrFin.undeclared') : displayDocumentNumber(value, i18n.language, 8, true);
  const vnd = (key: string, value: string | null, total?: boolean) =>
    <DocumentFinanceRow label={`${t(key)} (VND)`} muted={value == null} total={total}>{money(value)}</DocumentFinanceRow>;
  const rate = edit?.rate ?? finance.exchangeRate;
  // The PO rate is shown only when the GRR rate differs from it (GRR-FIN-04), not as a standing helper.
  const poRate = imported && finance.poExchangeRate != null && rate !== finance.poExchangeRate ? t('grrFin.poRate', { rate: rateText(finance.poExchangeRate) }) : undefined;
  return <>
    <DocumentFinanceRow label={t('needs.currency')}>{finance.currencyCode}</DocumentFinanceRow>
    <DocumentFinanceRow label={t(imported ? 'grrFin.exchangeRate' : 'prPhase.rate')} hint={poRate} htmlFor={edit && imported ? 'grr-exchangeRate' : undefined}>
      {imported && edit && finance.currencyCode !== 'VND'
        ? <DocumentNumericInput sx={{ width: 1 }} inputLabel={t('grrFin.exchangeRate')} id="grr-exchangeRate" value={edit.rate} precision={8} alignRight error={edit.rateError} onChange={edit.onRate} />
        : rateText(finance.exchangeRate)}
    </DocumentFinanceRow>
    {vnd('grrFin.convertedAmount', finance.convertedAmount)}
    {imported && vnd('grrFin.importDutyTotal', finance.importDutyTotal)}
    {vnd('grrFin.importValue', finance.importValue)}
    {imported && edit
      ? <DocumentFinanceRow label={`${t('grrFin.importVat')} (VND)`} htmlFor="grr-importVatAmount">
        <DocumentNumericInput sx={{ width: 1 }} inputLabel={t('grrFin.importVat')} id="grr-importVatAmount" value={edit.vat} precision={0} alignRight error={edit.vatError}
          onChange={edit.onVat} /></DocumentFinanceRow>
      : vnd(imported ? 'grrFin.importVat' : 'grrFin.vat', finance.vatTotal)}
    {vnd('grrFin.totalWithTax', finance.totalWithTax, true)}
    {edit && <Typography variant="caption" color="text.secondary">{t('grrFin.previewTotals')}</Typography>}
  </>;
}

export type ApproveFinanceState = { body?: object; valid: boolean; dirty: boolean };
type ApproveLine = { id: number; partNumber: string; productName: string; finance?: GrrLineFinance };

/**
 * GRR-FIN-07 / I-GRF-05: the assigned approver with GRR.VIEW_PRICE completes the allowed fields inside the Approve dialog
 * (DOMESTIC: VAT rate per line; IMPORT: rate, duty per line, import VAT). Sent with the decision in one request; the backend
 * saves and approves in one transaction. Approval needs complete finance (GRR-FIN-06), so every field is required here.
 */
export function GrrApproveFinance({ type, finance, lines, onChange }: {
  type: PurchaseType; finance: GrrHeaderFinance; lines: ApproveLine[]; onChange: (state: ApproveFinanceState) => void;
}) {
  const { t, i18n } = useTranslation();
  const imported = type === 'IMPORT';
  const initial = () => ({ rate: finance.exchangeRate ?? '', vat: finance.importVatAmount ?? '',
    values: Object.fromEntries(lines.map(l => [l.id, (imported ? l.finance?.importDutyAmount : l.finance?.taxRate) ?? ''])) as Record<number, string> });
  const [state, setState] = useState(initial);
  const report = (next: ReturnType<typeof initial>) => {
    setState(next);
    const start = initial();
    const valid = Object.values(next.values).every(Boolean) && (!imported || (Boolean(next.vat) && Number(next.rate) > 0));
    onChange({ valid, dirty: JSON.stringify(next) !== JSON.stringify(start), body: {
      lines: lines.map(l => ({ id: l.id, [imported ? 'importDutyAmount' : 'taxRate']: next.values[l.id] || null })),
      ...(imported && { importVatAmount: next.vat || null, ...(next.rate !== start.rate && { exchangeRate: next.rate }) }),
    } });
  };
  // Report the opening state once, so an incomplete GRR blocks Duyệt before any edit.
  useEffect(() => report(state), []);
  // A rate change resets the declared duties and VAT (GRR-FIN-08): the dialog shows it before the decision.
  const changeRate = (rate: string) => report(rate === state.rate ? state
    : { rate, vat: '', values: Object.fromEntries(lines.map(l => [l.id, ''])) });
  const editable = imported && finance.currencyCode !== 'VND';
  return <Stack spacing={1.5}>
    <Typography variant="subtitle2">{t('grrFin.approveTitle')}</Typography>
    <Typography variant="body2" color="text.secondary">{t(imported ? 'grrFin.approveHintImport' : 'grrFin.approveHintDomestic')}</Typography>
    {imported && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
      {editable ? <DocumentNumericInput id="grr-approve-rate" label={t('grrFin.exchangeRate')} value={state.rate} precision={8} sx={{ flex: 1 }}
        helperText={t('grrFin.rateResets')} onChange={changeRate} />
        : <ReadOnlyField label={t('grrFin.exchangeRate')} value={displayDocumentNumber(state.rate, i18n.language, 8, true)} />}
      <DocumentNumericInput id="grr-approve-vat" label={`${t('grrFin.importVat')} (VND)`} value={state.vat} precision={0} sx={{ flex: 1 }}
        error={!state.vat} helperText={!state.vat ? t('grrFin.undeclared') : undefined} onChange={vat => report({ ...state, vat })} />
    </Stack>}
    {/* One column header instead of a label per line (many lines stay compact). */}
    <Stack direction="row" spacing={1.5} sx={{ borderBottom: 1, borderColor: 'divider', pb: 0.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>{t('po.items')}</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ width: 168, flexShrink: 0, textAlign: 'right' }}>{t(imported ? 'grrFin.importDuty' : 'grrFin.taxRate')}</Typography>
    </Stack>
    {lines.map(line => <Stack key={line.id} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap title={`${line.partNumber} · ${line.productName}`}>
        <b>{line.partNumber}</b> · {line.productName}</Typography>
      <DocumentNumericInput id={`grr-approve-${line.id}`} inputLabel={`${t(imported ? 'grrFin.importDuty' : 'grrFin.taxRate')} · ${line.partNumber}`} value={state.values[line.id]}
        precision={imported ? 0 : 2} alignRight error={!state.values[line.id]} sx={{ width: 168, flexShrink: 0 }}
        onChange={value => report({ ...state, values: { ...state.values, [line.id]: value } })} />
    </Stack>)}
  </Stack>;
}
