import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MenuItem, Stack, TextField, Typography } from '@mui/material';
import { api, catalogSelectionPath } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { num } from '../../shared/utils/format';
import { useMe } from '../identity';
import { PrLineOption, StockSource } from './types';

export function CreateGirDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const { t } = useTranslation();
  const me = useMe();
  const [issueType, setIssueType] = useState('PURCHASE_REQUISITION');
  const [category, setCategory] = useState('SALES_GOODS');
  const [prQty, setPrQty] = useState<Record<number, string>>({});
  const [source, setSource] = useState(''); // "<source HĐ id>:<source Sales id>"
  const [purpose, setPurpose] = useState('');
  const [dQty, setDQty] = useState<Record<number, string>>({});
  const [scId, setScId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const contracts = useQuery({ queryKey: ['scs'], queryFn: () => api<{ id: number; documentNumber: string; status: string; customerName: string }[]>('/sales-contracts') });
  const warehouses = useQuery({ queryKey: ['warehouses', 'selection'], queryFn: () => api<{ id: number; code: string; name: string; isActive?: boolean; allowAvailableStockIssue: boolean }[]>(catalogSelectionPath('/warehouses')) });
  const isPr = issueType === 'PURCHASE_REQUISITION';
  // OA6.3a: B (sales goods from available stock) is retired; AVAILABLE_STOCK only issues materials (D) until OA6.3b.
  const isD = !isPr;
  const sources = useQuery({
    queryKey: ['stock-sources', warehouseId, scId],
    queryFn: () => api<StockSource[]>(`/warehouses/${warehouseId}/available-stock-sources?targetSalesContractId=${scId}`),
    enabled: Boolean(!isPr && warehouseId && scId),
  });
  const sourceKeys = [...new Map((sources.data ?? []).map((s) => [`${s.sourceSalesContractId}:${s.sourceOwnerUserId}`, s])).entries()];
  const inSource = (sources.data ?? []).filter((s) => `${s.sourceSalesContractId}:${s.sourceOwnerUserId}` === source);
  const dChosen = inSource.filter((s) => num(dQty[s.productId] ?? '') > 0);
  const [srcId, srcOwner] = source.split(':').map(Number);
  const prLines = useQuery({ queryKey: ['gir-pr-lines', scId], queryFn: () => api<PrLineOption[]>(`/sales-contracts/${scId}/gir-pr-lines`), enabled: Boolean(scId && isPr) });
  const prChosen = (prLines.data ?? []).filter((l) => l.category === category && num(prQty[l.id] ?? '') > 0);
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: () => api<{ id: number }>('/goods-issue-requests', {
      method: 'POST',
      body: JSON.stringify({
        issueType, salesContractId: Number(scId), warehouseId: Number(warehouseId), purpose: purpose.trim() || undefined,
        ...(isPr ? {} : { category, sourceSalesContractId: srcId, sourceOwnerUserId: srcOwner }),
        lines: isPr
          ? prChosen.map((l) => ({ purchaseRequisitionLineId: l.id, quantity: num(prQty[l.id]) }))
          : dChosen.map((s) => ({ productId: s.productId, quantity: num(dQty[s.productId]) })),
      }),
    }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['girs'] }); onCreated(r.id); },
  });
  const allowedWarehouses = (warehouses.data ?? []).filter((w) => me.data?.warehouseIds.includes(w.id) && w.isActive !== false && (issueType !== 'AVAILABLE_STOCK' || w.allowAvailableStockIssue));
  return (
    <FormDialog title={t('gir.create')} submitLabel={t('gir.create')} submitAction="add" error={create.error} pending={create.isPending}
      canSubmit={Boolean(scId && warehouseId && (isPr ? prChosen.length : source && dChosen.length && purpose.trim()))}
      onSubmit={() => create.mutate()} onClose={onClose}>
      <TextField select label={t('gir.type')} value={issueType} onChange={(e) => { setIssueType(e.target.value); setWarehouseId(''); if (e.target.value === 'AVAILABLE_STOCK') setCategory('MATERIAL'); }}>
        {['PURCHASE_REQUISITION', 'AVAILABLE_STOCK'].map((v) => <MenuItem key={v} value={v}>{t(`gir.types.${v}`)}</MenuItem>)}
      </TextField>
      {(
        <TextField select label={t('pr.category')} value={category} onChange={(e) => { setCategory(e.target.value); setPrQty({}); setDQty({}); }} helperText={t('gir.categoryHint')}>
          {(isPr ? ['SALES_GOODS', 'MATERIAL'] : ['MATERIAL']).map((c) => <MenuItem key={c} value={c}>{t(`category.${c}`)}</MenuItem>)}
        </TextField>
      )}
      <TextField select label={t('gir.salesContract')} value={scId} onChange={(e) => setScId(e.target.value)} required>
        {(contracts.data ?? []).filter((c) => c.status === 'ACTIVE').map((c) => <MenuItem key={c.id} value={c.id}>{c.documentNumber}: {c.customerName}</MenuItem>)}
      </TextField>
      <TextField select label={t('inventory.warehouse')} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required
        helperText={issueType === 'AVAILABLE_STOCK' ? t('gir.availableStockWarehouseHint') : undefined}>
        {allowedWarehouses.map((w) => <MenuItem key={w.id} value={w.id}>{w.code}: {w.name}</MenuItem>)}
      </TextField>
      {!isPr && warehouseId && scId && (
        <TextField select label={t('gir.source')} value={source} onChange={(e) => { setSource(e.target.value); setDQty({}); }} required
          helperText={sources.data && !sourceKeys.length ? t('gir.noSource') : t('gir.sourceHint')}>
          {sourceKeys.map(([key, s]) => <MenuItem key={key} value={key}>{s.sourceSalesContractNumber} · {s.sourceOwnerName}</MenuItem>)}
        </TextField>
      )}
      {(category === 'MATERIAL') && (
        <TextField label={t('gir.purpose')} value={purpose} onChange={(e) => setPurpose(e.target.value)} required={isD}
          helperText={t(isD ? 'gir.purposeRequired' : 'gir.purposeInherited')} />
      )}
      {isD && inSource.map((s) => (
        <Stack key={s.productId} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider', alignItems: { sm: 'center' } }}>
          <Typography variant="body2" sx={{ flex: 1 }}>{s.partNumber}: {s.productName} — {t('gir.sourceAvailable', { available: s.available })}</Typography>
          <TextField label={t('gr.quantity')} type="number" value={dQty[s.productId] ?? ''} sx={{ maxWidth: { sm: 160 } }}
            onChange={(e) => setDQty({ ...dQty, [s.productId]: e.target.value })} />
        </Stack>
      ))}
      {isPr && scId && prLines.data && !prLines.data.some((l) => l.category === category) && (
        <Typography variant="body2" color="text.secondary">{t('gir.noPoDonePr')}</Typography>
      )}
      {isPr && (prLines.data ?? []).filter((l) => l.category === category).map((l) => (
        <Stack key={l.id} spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{l.prNumber} · {l.partNumber}: {l.productName}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('gir.prLineHint', { quantity: num(l.quantity), remaining: l.remainingQuantity, received: num(l.receivedQuantity), uom: l.uom })}
          </Typography>
          {/* Over the remaining quota: warn only; a DRAFT may still be saved (CT2), the server blocks at submit. */}
          <TextField label={t('gr.quantity')} type="number" value={prQty[l.id] ?? ''} sx={{ maxWidth: { sm: 260 } }}
            error={num(prQty[l.id] ?? '') > l.remainingQuantity}
            helperText={num(prQty[l.id] ?? '') > l.remainingQuantity ? t('gir.overRemaining', { max: l.remainingQuantity }) : undefined}
            slotProps={{ htmlInput: { min: 0 } }} onChange={(e) => setPrQty({ ...prQty, [l.id]: e.target.value })} />
        </Stack>
      ))}
    </FormDialog>
  );
}
