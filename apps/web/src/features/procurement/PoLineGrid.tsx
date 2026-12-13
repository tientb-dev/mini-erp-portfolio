import { LineTraceButton } from '../../shared/components/DocumentTrace';
import { QUANTITY_PRECISION, quantityIssue } from '../../shared/utils/quantity';
import { useState } from 'react';
import { Checkbox, Chip, IconButton, MenuItem, Stack, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography, useMediaQuery, useTheme } from '@mui/material';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { useTranslation } from 'react-i18next';
import { GridText, ScrollTable } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { BulkDeleteRows } from '../../shared/components/BulkDeleteRows';
import { DocumentNumericInput, displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { DocumentTotals } from '../../shared/components/DocumentTotals';
import { ValidationMessage, ValidationTooltip } from '../../shared/components/DocumentValidation';
import { decimalFromMinor, formatDocumentAmount, previewDocumentLine } from '../../shared/utils/document-money';
import { trimDecimal } from '../../shared/utils/format';
import { ExpandableGridTextInput } from '../../shared/components/ExpandableGridTextInput';
import { ChangeProduct, type PendingProductChange } from './ChangeProduct';
import { ReceiptStatusChip } from './ReceiptStatusChip';
import type { DocLine } from './types';
import type { PurchaseNeed } from './purchase-needs';

export interface PoLine extends DocLine {
  key: string; savedId?: number; prId?: number | null; sourceType: string; brandName?: string | null;
  orderDescription: string; approvedUnitPrice: string; unitPrice: string; taxRateId?: number | null;
  taxRate: string; taxChanged?: boolean; remainingReceipt?: string; holdingQuantity?: string; remainingToRequest?: string; pendingProduct?: PendingProductChange;
  subtotal?: string; taxAmount?: string; total?: string; remainingToOrder?: string;
}
export interface PoTax { id: number; name: string; rate: string }
export type PoLineIssue = Partial<Record<'quantity' | 'unitPrice' | 'taxRateId', string>>;
export const poCellId = (line: PoLine, field: string) => `po-${line.key}-${field}`;

export function poLineFromNeed(row: PurchaseNeed): PoLine {
  return {
    ...row, key: `pr-${row.id}`, sourceLineId: row.id, ref: row.prNumber, sourceType: row.itemType,
    quantity: trimDecimal(row.remaining), availableQuantity: row.remaining, remainingToOrder: row.remaining,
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
  if (line.quantity && !/^\d*(\.\d*)?$/.test(line.quantity)) issues.quantity = 'po.quantityFormat';
  else if (/^\d{10}/.test(line.quantity)) issues.quantity = 'po.quantityIntegerLimit';
  else if (/\.\d{3}/.test(line.quantity)) issues.quantity = 'po.quantityPrecision';
  else if (quantityIssue(line.quantity)) issues.quantity = 'po.invalidQuantity';
  else if (quantityIssue(line.quantity, line.pendingProduct?.isSerialTracked)) issues.quantity = 'qty.serialWhole';
  else if (Number(line.quantity) > Number(line.availableQuantity)) issues.quantity = line.remainingToOrder != null
    && Number(line.remainingToOrder) !== Number(line.availableQuantity) ? 'po.quantityLimitHeld' : 'po.quantityLimit';
  if (!/^\d{1,15}(\.\d{1,4})?$/.test(line.unitPrice) || Number(line.unitPrice) > Number(line.approvedUnitPrice)
    || (submit && Number(line.unitPrice) <= 0)) issues.unitPrice = 'po.invalidPrice';
  if (submit && !line.taxRateId) issues.taxRateId = 'po.taxRequired';
  return issues;
}

const header = ['needs.prNumber', 'needs.partNumber', 'needs.productName', 'needs.itemType', 'needs.brand', 'needs.uom',
  'po.orderDescription', 'needs.remaining', 'needs.orderQuantity', 'po.approvedPrice', 'po.orderPrice', 'prPhase.taxRate',
  'prPhase.lineNet', 'prPhase.tax', 'prPhase.total', 'po.received', 'po.remainingReceipt', 'po.holding', 'po.remainingToRequest', 'po.receiptStatus'];
/** R05: how each receiving-progress column is computed (03 §2c), shown on its header. */
const progressHints: Record<string, string> = { 'po.received': 'po.hintReceived', 'po.remainingReceipt': 'po.hintRemainingReceipt',
  'po.holding': 'po.hintHolding', 'po.remainingToRequest': 'po.hintRemainingToRequest' };
const prWidth = 152;
const partNumberWidth = 184; // INV4 follow-up: PN + trace button, one width on PR, PO, ĐNNK/PNK
const minTextWidth = 156;
const widths = [prWidth, partNumberWidth, undefined, 96, 108, 62, undefined, 130, 88, 168, 132, 90, 126, 126, 135, 112, 132, 160, 160, 164];
const rightAligned = new Set([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
/** Price columns (approved price … line total), hidden without PO.VIEW_PRICE (COMMON-PRICE-001). */
const priceColumns = new Set([9, 10, 11, 12, 13, 14]);
const selectionWidth = 40;
const actionsWidth = 88;

export function PoLineGrid({ lines, currency, scale, taxes = [], issues, onChange, onAdd, onQuantityBlur, official, validation, price = true }: {
  lines: PoLine[]; currency: string; scale: number; taxes?: PoTax[]; issues?: Map<string, PoLineIssue>;
  onChange?: (lines: PoLine[]) => void; onAdd?: () => void; onQuantityBlur?: (key: string) => void;
  official?: [string?, string?, string?]; validation?: string; price?: boolean;
}) {
  const shown = (index: number) => price || !priceColumns.has(index);
  const colWidths = widths.filter((_, index) => shown(index));
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const pinIdentity = useMediaQuery(theme.breakpoints.up('sm'));
  const leftCell = pinIdentity ? '' : undefined;
  const identityOffset = onChange ? selectionWidth : 0;
  const [selected, setSelected] = useState<string[]>([]);
  const live = selected.filter(key => lines.some(line => line.key === key));
  const update = (line: PoLine, fields: Partial<PoLine>) => onChange?.(lines.map(row => row.key === line.key ? { ...row, ...fields } : row));
  const qty = (value?: string) => value == null ? '—' : displayDocumentNumber(trimDecimal(value), i18n.language, QUANTITY_PRECISION, true);
  const money = (value?: string) => formatDocumentAmount(value, scale, i18n.language);
  // B3.1: the edit limit comes from the API (left to order + what this PO already holds); say so when they differ.
  const limitHint = (line: PoLine) => line.availableQuantity == null ? undefined
    : Number(line.availableQuantity) === Number(line.remainingToOrder ?? line.availableQuantity)
      ? t('po.quantityMax', { max: qty(line.availableQuantity) })
      : t('po.quantityMaxHeld', { max: qty(line.availableQuantity), remaining: qty(line.remainingToOrder) });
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
  const totals: [string?, string?, string?] | undefined = onChange ? [netComplete ? amount(net) : undefined, taxComplete ? amount(tax) : undefined,
    taxComplete ? amount(total) : undefined] : official;
  return <Stack spacing={1} sx={{ px: 2, pb: 1.5, minWidth: 0 }}>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <Typography variant="subtitle2" sx={{ flexShrink: 0 }}>{t('po.items')}</Typography>
      {onChange && <Stack sx={{ flex: 1, minWidth: 0 }}>
        <ValidationMessage warning={Boolean(validation)}>{validation}</ValidationMessage>
      </Stack>}
      {onChange && <Stack direction="row" spacing={1}>
        <ActionButton action="add" variant="outlined" onClick={onAdd}>{t('needs.addItems')}</ActionButton>
        <BulkDeleteRows label={t('po.deleteSelected')} selected={new Set(live)} onDelete={keys => {
          onChange(lines.filter(line => !keys.has(line.key)));
          setSelected([]);
        }} />
      </Stack>}
    </Stack>
    <ScrollTable label={t('po.items')} maxHeight="50dvh" visibleScrollbar
      minWidth={colWidths.reduce<number>((sum, width) => sum + (width ?? minTextWidth), 0) + (onChange ? selectionWidth + actionsWidth : 0)}
      columnWidths={onChange ? [selectionWidth, ...colWidths, actionsWidth] : colWidths}
      stickyLeftWidth={pinIdentity ? prWidth + partNumberWidth + identityOffset : undefined} stickyRightWidth={onChange ? actionsWidth : 0}>
      <TableHead><TableRow>
        {onChange && <TableCell data-grid-left={leftCell} sx={{ left: 0 }}><Checkbox size="small" sx={{ p: 0 }} disabled={!lines.length} checked={lines.length > 0 && live.length === lines.length}
          indeterminate={live.length > 0 && live.length < lines.length} onChange={e => setSelected(e.target.checked ? lines.map(l => l.key) : [])}
          slotProps={{ input: { 'aria-label': t('po.selectAll') } }} /></TableCell>}
        {header.map((key, index) => shown(index) && <TableCell key={key} data-grid-left={index < 2 ? leftCell : undefined}
          sx={index < 2 ? { left: identityOffset + (index === 1 ? prWidth : 0) } : undefined}
          scope="col" align={rightAligned.has(index) ? 'right' : 'left'}>{progressHints[key]
            // One tooltip (label + how it is computed), not GridText's clipped-text tooltip on top of it (COMMON-DOC-REF-001 note).
            ? <Tooltip describeChild title={<><b>{t(key)}</b><br />{t(progressHints[key])}</>}><Typography component="span" variant="inherit" noWrap sx={{ display: 'block' }}>{t(key)}</Typography></Tooltip>
            : <GridText value={t(key)} />}</TableCell>)}
        {onChange && <TableCell scope="col" data-grid-actions align="center">{t('common.actions')}</TableCell>}
      </TableRow></TableHead>
      <TableBody>{lines.map((line, index) => {
        const issue = issues?.get(line.key);
        const temporary = !line.pendingProduct && line.sourceType === 'TEMPORARY';
        const numeric = (field: 'quantity' | 'unitPrice', label: string, precision: number) => onChange
          ? <ValidationTooltip title={issue?.[field] ? t(issue[field], { max: qty(line.availableQuantity), remaining: qty(line.remainingToOrder) }) : ''}
            hint={field === 'quantity' ? limitHint(line) : undefined}><span>
            <DocumentNumericInput id={poCellId(line, field)} value={line[field]} inputLabel={t(label)}
              precision={precision} alignRight error={Boolean(issue?.[field])} onChange={value => update(line, { [field]: value })}
              onBlur={field === 'quantity' ? () => onQuantityBlur?.(line.key) : undefined} />
          </span></ValidationTooltip>
          : displayDocumentNumber(line[field], i18n.language, precision, true);
        const preview = previews[index];
        const rate = line.taxRate ? `${displayDocumentNumber(line.taxRate, i18n.language, 2, true)}%` : '—';
        return <TableRow key={line.key} selected={live.includes(line.key)} sx={{ '& td:has([data-expand-text])': { overflow: 'visible' } }}>
          {onChange && <TableCell data-grid-left={leftCell} sx={{ left: 0 }}><Checkbox size="small" sx={{ p: 0 }} checked={live.includes(line.key)}
            slotProps={{ input: { 'aria-label': line.partNumber } }} onChange={e => setSelected(e.target.checked ? [...live, line.key] : live.filter(key => key !== line.key))} /></TableCell>}
          <TableCell data-grid-left={leftCell} sx={{ left: identityOffset }}>
            <GridText value={line.ref ?? '—'} to={line.prId ? `/purchase-requisitions/${line.prId}` : undefined} />
          </TableCell>
          <TableCell data-grid-left={leftCell} sx={{ left: prWidth + identityOffset }}><GridText value={line.pendingProduct?.code ?? line.partNumber}
            trailing={!onChange && line.savedId ? <LineTraceButton entry="PO" id={line.savedId} compact
              partNumber={line.partNumber} productName={line.productName} /> : undefined} /></TableCell>
          <TableCell><GridText value={line.pendingProduct?.name ?? line.productName} /></TableCell>
          <TableCell><Chip size="small" variant="outlined" color={temporary ? 'secondary' : 'primary'}
            label={t(temporary ? 'needs.type.TEMPORARY' : 'needs.type.MAIN')} /></TableCell>
          <TableCell><GridText value={(line.pendingProduct ? line.pendingProduct.brandName : line.brandName) ?? '—'} /></TableCell>
          <TableCell>{line.uom}</TableCell>
          <TableCell>{onChange ? <div data-expand-text><ExpandableGridTextInput id={poCellId(line, 'orderDescription')}
            value={line.orderDescription} label={t('po.orderDescription')} max={4000} error={false}
            onChange={orderDescription => update(line, { orderDescription })} /></div> : <GridText value={line.orderDescription || '—'} />}</TableCell>
          <TableCell align="right">{qty(line.remainingToOrder)}</TableCell>
          <TableCell align="right">{numeric('quantity', 'needs.orderQuantity', QUANTITY_PRECISION)}</TableCell>
          {price && <>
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
          </>}
          <TableCell align="right">{qty(line.receivedQuantity)}</TableCell>
          <TableCell align="right">{qty(line.remainingReceipt)}</TableCell>
          <TableCell align="right">{qty(line.holdingQuantity)}</TableCell>
          <TableCell align="right">{qty(line.remainingToRequest)}</TableCell>
          <TableCell>{line.receiptStatus ? <ReceiptStatusChip status={line.receiptStatus} /> : <Typography component="span" variant="inherit" color="text.disabled">—</Typography>}</TableCell>
          {onChange && <TableCell data-grid-actions><Stack direction="row" spacing={0.5}>
            <ChangeProduct compact line={line} quantity={line.quantity} pending={line.pendingProduct} onChange={pendingProduct => update(line, { pendingProduct })} />
            <Tooltip title={t('needs.removeLine')}><IconButton size="small" color="error" aria-label={t('needs.removeLine')}
              onClick={() => onChange(lines.filter(row => row.key !== line.key))}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>
          </Stack></TableCell>}
        </TableRow>;
      })}</TableBody>
    </ScrollTable>
    <DocumentTotals count={lines.length} currency={currency} scale={scale}
      values={price ? [totals?.[0], totals?.[1], totals?.[2]] : undefined} />
  </Stack>;
}
