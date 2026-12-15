import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, CircularProgress, FormControlLabel, IconButton, Radio, RadioGroup, Stack, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api-client';
import { FormDialog, ScrollTable } from '../../shared/components';
import { ValidationMessage } from '../../shared/components/DocumentValidation';
import { formatQuantity } from '../../shared/utils/quantity';
import type { GiSourceLine } from './types';

type Option = { id: number; code: string; name: string; branch?: string | null; lines: GiSourceLine[]; stocked: number };

/** Groups the GIR's open lines by warehouse in the order the API sends them (warehouse code, then GIR line). */
export function warehouseOptions(rows: GiSourceLine[]): Option[] {
  const byId = new Map<number, Option>();
  for (const row of rows) {
    const option = byId.get(row.warehouseId) ?? { id: row.warehouseId, code: row.warehouseCode, name: row.warehouseName, branch: row.branchName, lines: [], stocked: 0 };
    option.lines.push(row);
    if (Number(row.availableQuantity) > 0) option.stocked++;
    byId.set(row.warehouseId, option);
  }
  return [...byId.values()];
}

/**
 * UAT-F03: the warehouse of a new GI is chosen before Create. One eligible warehouse opens Create directly; several open this
 * picker; a warehouse with no available stock on any open line is shown for reference but cannot be chosen (OUT-GI-02).
 * Read-only: nothing is saved or reserved until Save/Submit on Create, which re-checks everything.
 */
export function GiWarehouseDialog({ requestId, onClose, replace, sourceList }: {
  requestId: number; onClose: () => void; replace?: boolean; sourceList?: string;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<number>();
  const [open, setOpen] = useState<Set<number>>(new Set());
  const query = useQuery({
    queryKey: ['gi-warehouse-options', requestId],
    queryFn: () => api<GiSourceLine[]>(`/goods-issues/sources?requestId=${requestId}&includeUnstocked=true`),
  });
  const options = warehouseOptions(query.data ?? []);
  const eligible = options.filter(option => option.stocked > 0);
  const go = (warehouseId: number) => navigate(`/goods-issues/new?requestId=${requestId}&warehouseId=${warehouseId}`,
    { replace, state: { sourceList } });
  const only = query.isSuccess && eligible.length === 1 ? eligible[0].id : undefined;
  useEffect(() => { if (only) go(only); }); // eslint-disable-line react-hooks/exhaustive-deps
  if (only) return null;
  const first = query.data?.[0];
  const toggle = (id: number) => setOpen(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  return <FormDialog title={t('gi.chooseWarehouse')} submitLabel={t('gi.continue')} submitAction="confirm" width={880}
    description={<>{first && <Typography component="span" variant="body2" color="text.primary" sx={{ display: 'block', fontWeight: 500, mb: 0.25 }}>{t('gi.chooseWarehouseSource', { number: first.requestNumber, group: first.warehouseGroupName })}</Typography>}
      {t('gi.chooseWarehouseHint')}</>}
    error={query.error} pending={false} canSubmit={selected !== undefined} onClose={onClose} onSubmit={() => selected && go(selected)}>
    {query.isLoading && <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', py: 3, justifyContent: 'center' }}>
      <CircularProgress size={20} /><Typography variant="body2" color="text.secondary">{t('gi.loadingWarehouses')}</Typography></Stack>}
    {query.isSuccess && !options.length && <ValidationMessage warning>{t('gi.noWarehouseOption')}</ValidationMessage>}
    {query.isSuccess && options.length > 0 && !eligible.length && <ValidationMessage warning>{t('gi.noStockedWarehouse')}</ValidationMessage>}
    {options.length > 0 && <RadioGroup aria-label={t('gi.chooseWarehouse')} value={selected ?? ''} onChange={event => setSelected(Number(event.target.value))}>
      {options.map(option => {
        const label = `${option.code} · ${option.name}`;
        const expanded = open.has(option.id);
        return <Box key={option.id} sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minHeight: 48 }}>
            <FormControlLabel value={option.id} disabled={!option.stocked} control={<Radio size="small" />} sx={{ flex: 1, minWidth: 0, mr: 0 }}
              label={<Box sx={{ minWidth: 0, py: 0.75 }}><Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>{label}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap component="div">{t('gi.branchOf', { branch: option.branch ?? '—' })}</Typography></Box>} />
            <Typography variant="body2" sx={{ width: 190, textAlign: 'right' }} color={option.stocked ? 'text.primary' : 'text.secondary'}>
              {option.stocked ? t('gi.warehouseStockLines', { count: option.stocked, total: option.lines.length }) : t('gi.warehouseNoStock')}
            </Typography>
            <IconButton size="small" aria-expanded={expanded} aria-label={t(expanded ? 'gi.hideWarehouseItems' : 'gi.showWarehouseItems', { warehouse: label })}
              onClick={() => toggle(option.id)}>
              <ExpandMore fontSize="small" sx={{ transform: expanded ? 'rotate(180deg)' : undefined }} />
            </IconButton>
          </Stack>
          {expanded && <Box sx={{ pb: 1.5, pl: 4 }}>
            <ScrollTable label={t('gi.warehouseItems', { warehouse: label })} columnWidths={[56, 140, undefined, 64, 124, 150]}>
              <TableHead><TableRow>
                <TableCell>{t('gi.colIndex')}</TableCell><TableCell>{t('gi.colPartNumber')}</TableCell><TableCell>{t('gi.colProductName')}</TableCell>
                <TableCell>{t('gi.colUom')}</TableCell><TableCell align="right">{t('gi.remainingToIssue')}</TableCell>
                <TableCell align="right">{t('gi.availableAtWarehouse')}</TableCell>
              </TableRow></TableHead>
              <TableBody>{option.lines.map(line => <TableRow key={line.lineId}>
                <TableCell>{line.requestLineNumber}</TableCell>
                <TableCell>{line.partNumber}</TableCell>
                <TableCell title={[line.productName, line.prNumber].filter(Boolean).join(' · ')}>{line.productName}{line.prNumber && <Typography component="span" variant="caption" color="text.secondary"> · {line.prNumber}</Typography>}</TableCell>
                <TableCell>{line.uom}</TableCell>
                <TableCell align="right">{formatQuantity(line.remainingQuantity, i18n.language)}</TableCell>
                <TableCell align="right" sx={{ color: Number(line.availableQuantity) > 0 ? undefined : 'text.secondary' }}>
                  {formatQuantity(line.availableQuantity, i18n.language)}</TableCell>
              </TableRow>)}</TableBody>
            </ScrollTable>
          </Box>}
        </Box>;
      })}
    </RadioGroup>}
  </FormDialog>;
}
