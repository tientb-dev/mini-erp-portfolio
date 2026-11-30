import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, IconButton, Stack, TableBody, TableCell, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { DuplicateCodeWarning, findDuplicateCodeRows, GridText, ScrollTable, StatusChip } from '../../shared/components';
import { num } from '../../shared/utils/format';
import { ScDetail, ScLine } from './types';


export type LineAction = { kind: 'add' } | { kind: 'edit' | 'delete'; line: ScLine };

/** Lines of the contract with per-line actions (the internal product is mapped on the PR, OA6.3a). */
export function ScLinesTab({ d, can, onAction }: { d: ScDetail; can: (p: string) => boolean; onAction: (a: LineAction) => void }) {
  const { t } = useTranslation();
  const duplicateRows = findDuplicateCodeRows(d.lines);
  const editable = d.status === 'DRAFT' && can('SALES_CONTRACT.CREATE');
  const hasActions = editable;
  const icon = (label: string, Icon: typeof EditOutlined, onClick: () => void, color?: 'error') => (
    <Tooltip title={label}><IconButton size="small" aria-label={label} onClick={onClick} color={color}><Icon fontSize="small" /></IconButton></Tooltip>
  );
  return (
    <>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2, minHeight: 36 }}>
        <Typography variant="body2" color="text.secondary">{t('sc.lineSummary', { count: d.lines.length })}</Typography>
        {editable && <Button variant="contained" startIcon={<AddIcon />} onClick={() => onAction({ kind: 'add' })}>{t('sc.addItem')}</Button>}
      </Stack>
      {d.lines.length === 0 ? (
        <Typography variant="body2" color="text.secondary">{t(editable ? 'sc.noLinesEdit' : 'sc.noLines')}</Typography>
      ) : (
        <ScrollTable label={t('sc.tabLines')} columnWidths={[42, 110, 174, 200, 190, 85, 92, ...(hasActions ? [120] : [])]}
          maxHeight="clamp(170px, calc(100dvh - 515px), 440px)">
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>{t('master.sourceType')}</TableCell>
                <TableCell>{t('sc.itemCode')}</TableCell>
                <TableCell>{t('sc.itemName')}</TableCell>
                <TableCell>{t('master.lineRequirement')}</TableCell>
                <TableCell align="right">{t('gr.quantity')}</TableCell>
                <TableCell>{t('sc.uom')}</TableCell>
                {hasActions && <TableCell align="right" data-grid-actions>{t('common.actions')}</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {d.lines.map((l, i) => (
                <Fragment key={l.id}>
                  <TableRow hover>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell>{l.productId ? <Chip size="small" label={t('prCatalog.main')}
                      sx={{ bgcolor: 'action.selected', color: 'primary.dark', fontWeight: 600, borderRadius: 1 }} />
                      : <StatusChip label={t(l.temporaryProductId ? 'prCatalog.temporary' : 'prCatalog.free')}
                        tone={l.temporaryProductId ? 'success' : 'neutral'} />}</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}><GridText value={l.itemCode} trailing={<DuplicateCodeWarning rows={duplicateRows(l.itemCode, l.id)} />} /></TableCell>
                    <TableCell><GridText value={l.itemName} /></TableCell>
                    <TableCell><GridText value={l.itemDescription ?? ''} /></TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>{num(l.quantity)}</TableCell>
                    <TableCell><GridText value={l.uomName} /></TableCell>
                    {hasActions && (
                      <TableCell align="right" data-grid-actions>
                        {editable && icon(t('sc.editItem'), EditOutlined, () => onAction({ kind: 'edit', line: l }))}
                        {editable && icon(t('sc.deleteItem'), DeleteOutline, () => onAction({ kind: 'delete', line: l }), 'error')}
                      </TableCell>
                    )}
                  </TableRow>
                </Fragment>
              ))}
            </TableBody>
        </ScrollTable>
      )}
    </>
  );
}
