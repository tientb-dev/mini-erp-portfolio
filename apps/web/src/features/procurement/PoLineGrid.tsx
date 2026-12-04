import { useState } from 'react';
import { Checkbox, IconButton, MenuItem, Stack, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { useTranslation } from 'react-i18next';
import { GridText, ScrollTable } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { BulkDeleteRows } from '../../shared/components/BulkDeleteRows';
import { DocumentNumericInput, displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { ValidationTooltip } from '../../shared/components/DocumentValidation';
import { decimalFromMinor, formatDocumentAmount, previewDocumentLine } from '../../shared/utils/document-money';
import { trimDecimal } from '../../shared/utils/format';
import { ExpandableGridTextInput } from '../../shared/components/ExpandableGridTextInput';
import { ChangeProduct, type PendingProductChange } from './ChangeProduct';
import type { DocLine } from './types';
import type { PurchaseNeed } from './purchase-needs';

export interface PoLine extends DocLine {
  key: string; savedId?: number; prId?: number | null; sourceType: string; brandName?: string | null;
  orderDescription: string; approvedUnitPrice: string; unitPrice: string; taxRateId?: number | null;
  taxRate: string; taxChanged?: boolean; remainingReceipt?: string; pendingProduct?: PendingProductChange;
  subtotal?: string; taxAmount?: string; total?: string;
}
export interface PoTax { id: number; name: string; rate: string }
export type PoLineIssue = Partial<Record<'quantity' | 'unitPrice' | 'taxRateId', string>>;
export const poCellId = (line: PoLine, field: string) => `po-${line.key}-${field}`;

export function poLineFromNeed(row: PurchaseNeed): PoLine {
  return {
    ...row, key: `pr-${row.id}`, sourceLineId: row.id, ref: row.prNumber, sourceType: row.itemType,
    quantity: trimDecimal(row.remaining), availableQuantity: row.remaining,
    orderDescription: row.requirementDescription ?? '', approvedUnitPrice: row.unitPrice, unitPrice: trimDecimal(row.unitPrice),
    taxRateId: row.taxRateId, taxRate: trimDecimal(row.taxRate ?? ''),
  };
}

export function poLineFromSaved(row: DocLine): PoLine {
  const line = row as PoLine;
  return { ...line, key: `po-${row.id}`, savedId: row.id,
    quantity: trimDecimal(line.quantity), orderDescription: line.orderDescription ?? '',
    unitPrice: trimDecimal(line.unitPrice ?? ''), taxRate: trimDecimal(line.taxRate ?? '') };
}

export function poLineIssue(line: PoLine, submit: boolean): PoLineIssue {
  const issues: PoLineIssue = {};
  if (!/^\d{1,15}(\.\d{1,3})?$/.test(line.quantity) || Number(line.quantity) <= 0
    || Number(line.quantity) > Number(line.availableQuantity)) issues.quantity = 'po.invalidQuantity';
  if (!/^\d{1,15}(\.\d{1,4})?$/.test(line.unitPrice) || Number(line.unitPrice) > Number(line.approvedUnitPrice)
    || (submit && Number(line.unitPrice) <= 0)) issues.unitPrice = 'po.invalidPrice';
  if (submit && !line.taxRateId) issues.taxRateId = 'po.taxRequired';
  return issues;
}

const header = ['needs.prNumber', 'needs.itemType', 'needs.partNumber', 'needs.productName', 'po.orderDescription',
  'needs.brand', 'needs.uom', 'needs.remaining', 'needs.orderQuantity', 'po.approvedPrice', 'po.orderPrice',
  'prPhase.taxRate', 'prPhase.lineNet', 'prPhase.tax', 'prPhase.total', 'po.received', 'po.remainingReceipt'];
const widths = [145, 90, 130, 180, 220, 115, 70, 135, 125, 135, 130, 110, 130, 130, 135, 110, 125];

export function PoLineGrid({ lines, currency, scale, taxes = [], issues, onChange, onAdd, official }: {
  lines: PoLine[]; currency: string; scale: number; taxes?: PoTax[]; issues?: Map<string, PoLineIssue>;
  onChange?: (lines: PoLine[]) => void; onAdd?: () => void;
  official?: (string | undefined)[];
}) {
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState<string[]>([]);
  const live = selected.filter(key => lines.some(line => line.key === key));
  const update = (line: PoLine, fields: Partial<PoLine>) => onChange?.(lines.map(row => row.key === line.key ? { ...row, ...fields } : row));
  const qty = (value?: string) => value == null ? '—' : displayDocumentNumber(trimDecimal(value), i18n.language, 3, true);
  const money = (value?: string) => formatDocumentAmount(value, scale, i18n.language);
  const amount = (value?: bigint | null) => value == null ? undefined : decimalFromMinor(value, scale);
  let net = 0n, tax = 0n, total = 0n;
  let netComplete = true, taxComplete = true;
  const previews = onChange ? lines.map(line => {
    const result = previewDocumentLine(line.quantity, line.unitPrice, line.taxRate, scale);
    net += result?.net ?? 0n;
    tax += result?.tax ?? 0n;
    total += result?.total ?? 0n;
    netComplete &&= result != null;
    taxComplete &&= result?.tax != null;
    return result;
  }) : [];
  const totals = onChange ? [netComplete ? amount(net) : undefined, taxComplete ? amount(tax) : undefined,
    taxComplete ? amount(total) : undefined] : official;
  return <Stack spacing={1} sx={{ px: 2, pb: 1.5, minWidth: 0 }}>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography variant="subtitle2">{t('po.items')}</Typography>
      {onChange && <Stack direction="row" spacing={1}>
        <ActionButton action="add" variant="outlined" onClick={onAdd}>{t('needs.addItems')}</ActionButton>
        <BulkDeleteRows label={t('po.deleteSelected')} selected={new Set(live)} onDelete={keys => {
          onChange(lines.filter(line => !keys.has(line.key)));
          setSelected([]);
        }} />
      </Stack>}
    </Stack>
    <ScrollTable label={t('po.items')} maxHeight="clamp(145px, 43dvh, 500px)"
      columnWidths={onChange ? [45, ...widths, 108] : widths} stickyLeftWidth={onChange ? 190 : 145}>
      <TableHead><TableRow>
        {onChange && <TableCell data-grid-left sx={{ left: 0 }}><Checkbox size="small" checked={lines.length > 0 && live.length === lines.length}
          indeterminate={live.length > 0 && live.length < lines.length} onChange={e => setSelected(e.target.checked ? lines.map(l => l.key) : [])}
          slotProps={{ input: { 'aria-label': t('po.selectAll') } }} /></TableCell>}
        {header.map((key, index) => <TableCell key={key} data-grid-left={index === 0 ? '' : undefined}
          sx={index === 0 ? { left: onChange ? 45 : 0 } : undefined} align={index >= 7 ? 'right' : 'left'} title={t(key)}>{t(key)}</TableCell>)}
        {onChange && <TableCell data-grid-actions />}
      </TableRow></TableHead>
      <TableBody>{lines.map((line, index) => {
        const issue = issues?.get(line.key);
        const numeric = (field: 'quantity' | 'unitPrice', label: string, precision: number) => onChange
          ? <ValidationTooltip title={issue?.[field] ? t(issue[field]) : ''}><span>
            <DocumentNumericInput id={poCellId(line, field)} value={line[field]} inputLabel={t(label)}
              precision={precision} alignRight error={Boolean(issue?.[field])} onChange={value => update(line, { [field]: value })} />
          </span></ValidationTooltip>
          : displayDocumentNumber(line[field], i18n.language, precision, true);
        const preview = previews[index];
        const rate = line.taxRate ? `${displayDocumentNumber(line.taxRate, i18n.language, 2, true)}%` : '—';
        return <TableRow key={line.key} selected={live.includes(line.key)} sx={{ '& td:has([data-expand-text])': { overflow: 'visible' } }}>
          {onChange && <TableCell data-grid-left sx={{ left: 0 }}><Checkbox size="small" checked={live.includes(line.key)}
            slotProps={{ input: { 'aria-label': line.partNumber } }} onChange={e => setSelected(e.target.checked ? [...live, line.key] : live.filter(key => key !== line.key))} /></TableCell>}
          <TableCell data-grid-left sx={{ left: onChange ? 45 : 0 }}>
            <GridText value={line.ref ?? '—'} to={line.prId ? `/purchase-requisitions/${line.prId}` : undefined} />
          </TableCell>
          <TableCell>{t(`needs.type.${line.pendingProduct ? 'MAIN' : line.sourceType}`)}</TableCell>
          <TableCell><GridText value={line.pendingProduct?.code ?? line.partNumber} /></TableCell>
          <TableCell><GridText value={line.pendingProduct?.name ?? line.productName} /></TableCell>
          <TableCell>{onChange ? <div data-expand-text><ExpandableGridTextInput id={poCellId(line, 'orderDescription')}
            value={line.orderDescription} label={t('po.orderDescription')} max={4000} error={false}
            onChange={orderDescription => update(line, { orderDescription })} /></div> : <GridText value={line.orderDescription || '—'} />}</TableCell>
          <TableCell><GridText value={(line.pendingProduct ? line.pendingProduct.brandName : line.brandName) ?? '—'} /></TableCell>
          <TableCell>{line.uom}</TableCell>
          <TableCell align="right">{qty(line.availableQuantity)}</TableCell>
          <TableCell align="right">{numeric('quantity', 'needs.orderQuantity', 3)}</TableCell>
          <TableCell align="right">{displayDocumentNumber(trimDecimal(line.approvedUnitPrice ?? ''), i18n.language, 4, true)}</TableCell>
          <TableCell align="right">{numeric('unitPrice', 'po.orderPrice', 4)}</TableCell>
          <TableCell align="right">{onChange ? <ValidationTooltip title={issue?.taxRateId ? t(issue.taxRateId) : ''}><span>
            <TextField select fullWidth size="small" id={poCellId(line, 'taxRateId')} value={line.taxRateId ?? ''}
              error={Boolean(issue?.taxRateId)} slotProps={{ select: { displayEmpty: true, inputProps: { 'aria-label': t('prPhase.taxRate') } } }}
              onChange={e => { const choice = taxes.find(item => item.id === Number(e.target.value));
                if (choice) update(line, { taxRateId: choice.id, taxRate: trimDecimal(choice.rate), taxChanged: true }); }}>
              <MenuItem value="" disabled>—</MenuItem>
              {line.taxRateId && !taxes.some(item => item.id === line.taxRateId) && <MenuItem value={line.taxRateId} disabled>{rate}</MenuItem>}
              {taxes.map(item => <MenuItem key={item.id} value={item.id}>{displayDocumentNumber(trimDecimal(item.rate), i18n.language, 2, true)}%</MenuItem>)}
            </TextField>
          </span></ValidationTooltip> : rate}</TableCell>
          <TableCell align="right">{money(onChange ? amount(preview?.net) : line.subtotal)}</TableCell>
          <TableCell align="right">{money(onChange ? amount(preview?.tax) : line.taxAmount)}</TableCell>
          <TableCell align="right">{money(onChange ? amount(preview?.total) : line.total)}</TableCell>
          <TableCell align="right">{qty(line.receivedQuantity)}</TableCell>
          <TableCell align="right">{qty(line.remainingReceipt)}</TableCell>
          {onChange && <TableCell data-grid-actions><Stack direction="row" spacing={0.5}>
            <ChangeProduct compact line={line} pending={line.pendingProduct} onChange={pendingProduct => update(line, { pendingProduct })} />
            <Tooltip title={t('needs.removeLine')}><IconButton size="small" aria-label={t('needs.removeLine')}
              onClick={() => onChange(lines.filter(row => row.key !== line.key))}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>
          </Stack></TableCell>}
        </TableRow>;
      })}</TableBody>
    </ScrollTable>
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      <Typography sx={{ mr: 'auto' }}>{t('po.lineCount', { count: lines.length })}</Typography>
      {['prPhase.net', 'prPhase.taxTotal', 'prPhase.total'].map((label, index) =>
        <Typography key={label} color={index === 2 ? 'primary' : undefined}>
          {t(label)}{' '}<strong>{money(totals?.[index])}</strong>{index === 2 ? ` ${currency}` : ''}
        </Typography>)}
    </Stack>
  </Stack>;
}
