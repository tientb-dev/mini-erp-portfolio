import { QUANTITY_PRECISION, quantityIssue } from '../../shared/utils/quantity';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox, IconButton, InputAdornment, MenuItem, Stack, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import Search from '@mui/icons-material/Search';
import { DuplicateCodeWarning, findDuplicateCodeRows, FormDialog, GridText, ScrollTable, ScrollTableEmpty } from '../../shared/components';
import { ExpandableGridTextInput } from '../../shared/components/ExpandableGridTextInput';
import { ActionButton } from '../../shared/components/ActionButton';
import { BulkDeleteRows } from '../../shared/components/BulkDeleteRows';
import { DocumentNumericInput, displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { ValidationMessage, ValidationTooltip } from '../../shared/components/DocumentValidation';
import { ProductPicker, type PickerProduct } from '../../shared/components/ProductPicker';

/** One line in the editor: `key` is stable (DB id for saved lines, a client key for new ones); values stay as typed. */
export interface ScDraftLine {
  key: string; id?: number; itemCode: string; itemName: string; itemDescription: string; note: string;
  unitOfMeasureId: number | null; uomName: string; quantity: string;
}
export type LineField = 'itemCode' | 'itemName' | 'itemDescription' | 'quantity' | 'unitOfMeasureId' | 'note';
export type LineIssues = Partial<Record<LineField, string>>;
export interface Uom { id: number; code: string; name: string }

export const newLine = (): ScDraftLine => ({ key: crypto.randomUUID(), itemCode: '', itemName: '', itemDescription: '', note: '', unitOfMeasureId: null, uomName: '', quantity: '' });
export const cellId = (key: string, field: LineField) => `sc-line-${key}-${field}`;
const FIELDS: LineField[] = ['itemCode', 'itemName', 'itemDescription', 'quantity', 'unitOfMeasureId', 'note'];

/** 03 §9.2, checked for every entered line (also on a draft): code/name required, UoM from the catalog, quantity per QTY-001 (> 0, ≤ 2 decimals). */
export function lineIssues(line: ScDraftLine): LineIssues {
  const issues: LineIssues = {};
  if (!line.itemCode.trim()) issues.itemCode = 'scDoc.required';
  if (!line.itemName.trim()) issues.itemName = 'scDoc.required';
  if (!line.unitOfMeasureId) issues.unitOfMeasureId = 'scDoc.required';
  if (quantityIssue(line.quantity)) issues.quantity = 'scDoc.badQuantity';
  return issues;
}
/** First failing cell in row/column order (COMMON-EDITABLE-GRID-002). */
export function firstIssue(lines: ScDraftLine[], issues: Map<string, LineIssues>) {
  for (const line of lines) {
    const field = FIELDS.find(f => issues.get(line.key)?.[f]);
    if (field) return cellId(line.key, field);
  }
  return undefined;
}

/**
 * HĐ items grid (COMMON-EDITABLE-GRID-001/002): one row per line, typed in place; changes only touch editor state. The
 * magnifier fills code, name, requirement and UoM from the catalog (no FK is kept, S05) and keeps quantity and note.
 */
export function ScLineGrid({ lines, editable, uoms, issues, onChange }: {
  lines: ScDraftLine[]; editable: boolean; uoms: Uom[]; issues: Map<string, LineIssues>; onChange?: (lines: ScDraftLine[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [picking, setPicking] = useState<number | null>(null);
  const [overwrite, setOverwrite] = useState<{ index: number; item: PickerProduct } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const live = new Set([...selected].filter(key => lines.some(l => l.key === key))); // rows removed elsewhere drop out
  const toggle = (key: string, on: boolean) => setSelected(previous => { const next = new Set(previous); if (on) next.add(key); else next.delete(key); return next; });
  const duplicates = findDuplicateCodeRows(lines.map((line, i) => ({ id: i, itemCode: line.itemCode })));
  const issueCount = [...issues.values()].reduce((n, row) => n + Object.keys(row).length, 0);
  const set = (index: number, patch: Partial<ScDraftLine>) => onChange?.(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const fill = (index: number, item: PickerProduct) => set(index, { itemCode: item.code, itemName: item.name, itemDescription: item.description ?? '',
    ...(item.unitOfMeasureId && { unitOfMeasureId: item.unitOfMeasureId, uomName: item.uom ?? '' }) });
  const add = () => {
    const line = newLine();
    onChange?.([...lines, line]);
    requestAnimationFrame(() => document.getElementById(cellId(line.key, 'itemCode'))?.focus());
  };
  // Options: active UoMs, plus an inactive one already saved on a line (it stays valid there).
  const options = [...uoms, ...lines.filter(l => l.unitOfMeasureId && !uoms.some(u => u.id === l.unitOfMeasureId))
    .map(l => ({ id: l.unitOfMeasureId!, code: '', name: l.uomName }))].filter((u, i, all) => all.findIndex(x => x.id === u.id) === i);

  const cell = (line: ScDraftLine, index: number, field: LineField, input: (error: boolean) => React.ReactElement) => {
    const issue = issues.get(line.key)?.[field];
    // Always wrapped: dropping the tooltip when the error clears would remount the input mid-typing (B07).
    return <ValidationTooltip title={issue ? t(issue, { defaultValue: issue }) : ''}>{input(Boolean(issue))}</ValidationTooltip>;
  };
  const text = (line: ScDraftLine, index: number, field: 'itemCode' | 'itemName' | 'itemDescription' | 'note', max: number, label: string) =>
    field !== 'itemCode' ? cell(line, index, field, error => <ExpandableGridTextInput id={cellId(line.key, field)} value={line[field]} max={max} error={error}
      label={`${label} ${index + 1}`} onChange={value => set(index, { [field]: value })} />) :
    cell(line, index, field, error => <TextField id={cellId(line.key, field)} size="small" fullWidth value={line[field]} error={error}
      slotProps={{ htmlInput: { maxLength: max, 'aria-label': `${label} ${index + 1}` },
        ...(field === 'itemCode' && { input: { endAdornment: <InputAdornment position="end" sx={{ gap: 0.25 }}>
          <DuplicateCodeWarning rows={duplicates(line.itemCode, index)} />
          <Tooltip title={t('scDoc.pickProduct', { n: index + 1 })}><IconButton size="small" edge="end" aria-label={t('scDoc.pickProduct', { n: index + 1 })}
            onClick={() => setPicking(index)}><Search fontSize="small" /></IconButton></Tooltip>
        </InputAdornment> } }) }}
      onChange={e => set(index, { [field]: e.target.value })} />);

  const widths = [...(editable ? [52] : []), 52, 210, 320, 320, 120, 120, 280, ...(editable ? [100] : [])];
  return <Stack spacing={1}>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minHeight: 36 }}>
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>{t('scDoc.lineCount', { count: lines.length })}</Typography>
      <Stack sx={{ flex: 1, minWidth: 0 }}>{editable && <ValidationMessage warning={issueCount > 0}>{issueCount > 0 ? t('scDoc.lineErrors', { count: issueCount }) : ''}</ValidationMessage>}</Stack>
      {editable && <BulkDeleteRows selected={live} onDelete={keys => { onChange?.(lines.filter(l => !keys.has(l.key))); setSelected(new Set()); }} />}
      {editable && <ActionButton action="add" onClick={add}>{t('scDoc.addLine')}</ActionButton>}
    </Stack>
    <ScrollTable label={t('scDoc.tabLines')} columnWidths={widths} maxHeight="clamp(200px, calc(100dvh - 380px), 640px)">
      <TableHead><TableRow>
        {editable && <TableCell padding="checkbox"><Checkbox size="small" disabled={!lines.length}
          checked={lines.length > 0 && live.size === lines.length} indeterminate={live.size > 0 && live.size < lines.length}
          slotProps={{ input: { 'aria-label': t('scDoc.selectAll') } }}
          onChange={e => setSelected(e.target.checked ? new Set(lines.map(l => l.key)) : new Set())} /></TableCell>}
        <TableCell align="right">{t('scDoc.lineNo')}</TableCell>
        <TableCell>{t('scDoc.itemCode')}{editable && ' *'}</TableCell>
        <TableCell>{t('scDoc.itemName')}{editable && ' *'}</TableCell>
        <TableCell>{t('scDoc.itemDescription')}</TableCell>
        <TableCell align="right">{t('scDoc.quantity')}{editable && ' *'}</TableCell>
        <TableCell>{t('scDoc.uom')}{editable && ' *'}</TableCell>
        <TableCell>{t('scDoc.note')}</TableCell>
        {editable && <TableCell align="center" data-grid-actions>{t('scDoc.actions')}</TableCell>}
      </TableRow></TableHead>
      <TableBody>
        {!lines.length && <ScrollTableEmpty colSpan={widths.length}>{t(editable ? 'scDoc.noLinesEdit' : 'scDoc.noLines')}</ScrollTableEmpty>}
        {lines.map((line, index) => editable ? (
          <TableRow key={line.key} selected={live.has(line.key)} sx={{ '& td': { py: '4px' }, '& td:not([data-grid-actions])': { overflow: 'visible' } }}>
            <TableCell padding="checkbox"><Checkbox size="small" checked={live.has(line.key)}
              slotProps={{ input: { 'aria-label': t('scDoc.selectLine', { n: index + 1 }) } }} onChange={e => toggle(line.key, e.target.checked)} /></TableCell>
            <TableCell align="right">{index + 1}</TableCell>
            <TableCell>{text(line, index, 'itemCode', 100, t('scDoc.itemCode'))}</TableCell>
            <TableCell>{text(line, index, 'itemName', 300, t('scDoc.itemName'))}</TableCell>
            <TableCell>{text(line, index, 'itemDescription', 4000, t('scDoc.itemDescription'))}</TableCell>
            <TableCell>{cell(line, index, 'quantity', error => <DocumentNumericInput id={cellId(line.key, 'quantity')} value={line.quantity} precision={QUANTITY_PRECISION} alignRight
              error={error} inputLabel={`${t('scDoc.quantity')} ${index + 1}`} onChange={value => set(index, { quantity: value })} />)}</TableCell>
            <TableCell>{cell(line, index, 'unitOfMeasureId', error => <TextField id={cellId(line.key, 'unitOfMeasureId')} select size="small" fullWidth error={error}
              value={line.unitOfMeasureId ?? ''} slotProps={{ select: { SelectDisplayProps: { 'aria-label': `${t('scDoc.uom')} ${index + 1}` } } }}
              onChange={e => set(index, { unitOfMeasureId: Number(e.target.value), uomName: options.find(u => u.id === Number(e.target.value))?.name ?? '' })}>
              {options.map(u => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
            </TextField>)}</TableCell>
            <TableCell>{text(line, index, 'note', 4000, t('scDoc.note'))}</TableCell>
            <TableCell align="center" data-grid-actions>
              <Tooltip title={t('scDoc.deleteLine', { n: index + 1 })}><IconButton size="small" color="error" aria-label={t('scDoc.deleteLine', { n: index + 1 })}
                onClick={() => setDeleting(index)}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>
            </TableCell>
          </TableRow>
        ) : (
          <TableRow key={line.key}>
            <TableCell align="right">{index + 1}</TableCell>
            <TableCell sx={{ fontWeight: 600 }}><GridText value={line.itemCode} trailing={<DuplicateCodeWarning rows={duplicates(line.itemCode, index)} />} /></TableCell>
            <TableCell><GridText value={line.itemName} /></TableCell>
            <TableCell><GridText value={line.itemDescription} /></TableCell>
            <TableCell align="right">{displayDocumentNumber(line.quantity, i18n.language, QUANTITY_PRECISION, true)}</TableCell>
            <TableCell><GridText value={line.uomName} /></TableCell>
            <TableCell><GridText value={line.note} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </ScrollTable>
    {picking !== null && <ProductPicker single onClose={() => setPicking(null)} onConfirm={([item]) => {
      const line = lines[picking];
      setPicking(null);
      if (line.itemCode.trim() || line.itemName.trim() || line.itemDescription.trim()) setOverwrite({ index: picking, item });
      else fill(picking, item);
    }} />}
    {overwrite && <FormDialog title={t('scDoc.overwriteTitle', { n: overwrite.index + 1 })} submitLabel={t('scDoc.overwrite')} submitAction="replace"
      canSubmit pending={false} error={null} pageGuardsNavigation onClose={() => setOverwrite(null)}
      onSubmit={() => { fill(overwrite.index, overwrite.item); setOverwrite(null); }}>
      <Typography>{t('scDoc.overwriteHint', { n: overwrite.index + 1, code: overwrite.item.code })}</Typography>
    </FormDialog>}
    {deleting !== null && <FormDialog title={t('scDoc.deleteLine', { n: deleting + 1 })} submitLabel={t('scDoc.deleteLine', { n: deleting + 1 })} submitAction="delete"
      canSubmit pending={false} error={null} pageGuardsNavigation onClose={() => setDeleting(null)}
      onSubmit={() => { onChange?.(lines.filter((_, i) => i !== deleting)); setDeleting(null); }}>
      <Typography>{[lines[deleting]?.itemCode, lines[deleting]?.itemName].filter(Boolean).join(' · ') || t('scDoc.deleteLine', { n: deleting + 1 })}</Typography>
    </FormDialog>}
  </Stack>;
}
