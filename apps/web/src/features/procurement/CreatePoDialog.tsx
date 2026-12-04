import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MenuItem, TextField, Typography } from '@mui/material';
import { api, catalogSelectionPath } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { CreateProps } from './types';
import { saveDoc } from './api';
import { fetchNeeds, NEEDS_KEY } from './purchase-needs';
import { editQty, EditHint, editableSourceInput, editableSourceLines, SourceLine, SourceLinesPicker, withinRemaining } from './SourceLines';
import { PendingProductChange } from './ChangeProduct';

export function CreatePoDialog({ onClose, onCreated, edit }: CreateProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [supplierId, setSupplierId] = useState(edit ? String(edit.supplierId) : '');
  const [qty, setQty] = useState<Record<number, string>>(() => editQty(edit));
  const [changes, setChanges] = useState<Record<number, PendingProductChange | undefined>>({});
  const suppliers = useQuery({ queryKey: ['suppliers', 'selection', edit?.supplierId], queryFn: () => api<{ id: number; code: string; name: string }[]>(catalogSelectionPath('/suppliers', edit?.supplierId)) });
  // Edit only (PO3 creates on its own page): needs of this PO's supplier and currency.
  const lines = useQuery({ queryKey: NEEDS_KEY, queryFn: fetchNeeds,
    select: rows => rows.filter(row => row.supplierId === edit?.supplierId && row.currencyId === edit?.currencyId) as SourceLine[] });
  const available = editableSourceLines(lines.data ?? [], edit);
  const picked = editableSourceInput(available, qty, edit, changes);
  const create = useMutation({
    mutationFn: () => saveDoc('purchase-orders', edit, { supplierId: Number(supplierId), lines: picked }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['po'] }); void qc.invalidateQueries({ queryKey: NEEDS_KEY }); onCreated(r.id); },
  });
  return (
    <FormDialog title={edit ? t('doc.editTitle', { number: edit.documentNumber }) : t('po.create')} submitLabel={t(edit ? 'doc.saveEdit' : 'po.create')} submitAction={edit ? 'save' : 'add'} error={create.error ?? lines.error} pending={create.isPending}
      canSubmit={Boolean(supplierId && picked.length && withinRemaining(available, qty))} onSubmit={() => create.mutate()} onClose={onClose}>
      <EditHint edit={edit} hint={t('po.createHint')} />
      <TextField select label={t('po.supplier')} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required
        helperText={suppliers.data?.length === 0 ? t('po.noSupplier') : undefined}>
        {(suppliers.data ?? []).map((s) => <MenuItem key={s.id} value={s.id}>{s.code}: {s.name}</MenuItem>)}
      </TextField>
      {lines.data && available.length === 0 && <Typography variant="body2" color="text.secondary">{t('po.noLines')}</Typography>}
      <SourceLinesPicker lines={available} qty={qty} setQty={setQty} changes={changes}
        onChangeProduct={(id, change) => setChanges(previous => ({ ...previous, [id]: change }))} />
    </FormDialog>
  );
}
