import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MenuItem, Stack, TextField, Typography } from '@mui/material';
import { api, catalogSelectionPath } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { num } from '../../shared/utils/format';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { formatQuantity, quantityHundredths, quantityIssue } from '../../shared/utils/quantity';
import { useMe } from '../identity';
import { PrLineOption } from './types';

const lineKey = (line: PrLineOption) => `${line.id}:${line.productId}`;

/** GIR from actual products on the PO-done PR lines of one contract. */
export function CreateGirDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const [category, setCategory] = useState('SALES_GOODS');
  const [prQty, setPrQty] = useState<Record<string, string>>({});
  const [purpose, setPurpose] = useState('');
  const [scId, setScId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const contracts = useQuery({ queryKey: ['scs'], queryFn: () => api<{ id: number; documentNumber: string; status: string; customerName: string }[]>('/sales-contracts') });
  const warehouses = useQuery({ queryKey: ['warehouses', 'selection'], queryFn: () => api<{ id: number; code: string; name: string; isActive?: boolean }[]>(catalogSelectionPath('/warehouses')) });
  const prLines = useQuery({ queryKey: ['gir-pr-lines', scId], queryFn: () => api<PrLineOption[]>(`/sales-contracts/${scId}/gir-pr-lines`), enabled: Boolean(scId) });
  const prChosen = (prLines.data ?? []).filter((l) => l.category === category && num(prQty[lineKey(l)] ?? '') > 0);
  const totals = new Map<number, number>();
  // Hundredths: several products of one PR line share its remaining quota; exact sums (QTY-001).
  for (const line of prChosen) totals.set(line.id, (totals.get(line.id) ?? 0) + quantityHundredths(prQty[lineKey(line)]));
  const room = (l: PrLineOption) => (quantityHundredths(l.remainingQuantity) - (totals.get(l.id) ?? 0) + quantityHundredths(prQty[lineKey(l)] || 0)) / 100;
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: () => api<{ id: number }>('/goods-issue-requests', {
      method: 'POST',
      body: JSON.stringify({
        salesContractId: Number(scId), warehouseId: Number(warehouseId), purpose: purpose.trim() || undefined,
        lines: prChosen.map((l) => ({ purchaseRequisitionLineId: l.id, productId: l.productId, quantity: num(prQty[lineKey(l)]) })),
      }),
    }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['girs'] }); onCreated(r.id); },
  });
  const allowedWarehouses = (warehouses.data ?? []).filter((w) => me.data?.warehouseIds.includes(w.id) && w.isActive !== false);
  return (
    <FormDialog title={t('gir.create')} submitLabel={t('gir.create')} submitAction="add" error={create.error} pending={create.isPending}
      canSubmit={Boolean(scId && warehouseId && prChosen.length) && prChosen.every((l) => !quantityIssue(prQty[lineKey(l)], l.isSerialTracked))}
      onSubmit={() => create.mutate()} onClose={onClose}>
      <TextField select label={t('pr.category')} value={category} onChange={(e) => { setCategory(e.target.value); setPrQty({}); }} helperText={t('gir.categoryHint')}>
        {['SALES_GOODS', 'MATERIAL'].map((c) => <MenuItem key={c} value={c}>{t(`category.${c}`)}</MenuItem>)}
      </TextField>
      <TextField select label={t('gir.salesContract')} value={scId} onChange={(e) => { setScId(e.target.value); setPrQty({}); }} required>
        {(contracts.data ?? []).filter((c) => c.status === 'ACTIVE').map((c) => <MenuItem key={c.id} value={c.id}>{c.documentNumber}: {c.customerName}</MenuItem>)}
      </TextField>
      <TextField select label={t('inventory.warehouse')} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required>
        {allowedWarehouses.map((w) => <MenuItem key={w.id} value={w.id}>{w.code}: {w.name}</MenuItem>)}
      </TextField>
      {category === 'MATERIAL' && (
        <TextField label={t('gir.purpose')} value={purpose} onChange={(e) => setPurpose(e.target.value)} helperText={t('gir.purposeInherited')} />
      )}
      {scId && prLines.data && !prLines.data.some((l) => l.category === category) && (
        <Typography variant="body2" color="text.secondary">{t('gir.noPoDonePr')}</Typography>
      )}
      {(prLines.data ?? []).filter((l) => l.category === category).map((l) => (
        <Stack key={lineKey(l)} spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{l.prNumber} · {l.partNumber}: {l.productName}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('gir.prLineHint', { quantity: formatQuantity(l.quantity, i18n.language), remaining: formatQuantity(l.remainingQuantity, i18n.language), received: formatQuantity(l.receivedQuantity, i18n.language), uom: l.uom })}
          </Typography>
          {/* Over the remaining quota: warn only; a DRAFT may still be saved (CT2), the server blocks at submit. */}
          <QuantityInput label={t('gr.quantity')} value={prQty[lineKey(l)] ?? ''} sx={{ maxWidth: { sm: 260 } }} serialTracked={l.isSerialTracked}
            max={room(l)} overText={t('gir.overRemaining', { max: formatQuantity(l.remainingQuantity, i18n.language) })}
            onChange={(v) => setPrQty({ ...prQty, [lineKey(l)]: v })} />
        </Stack>
      ))}
    </FormDialog>
  );
}
