import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { TextField, Typography } from '@mui/material';
import { api } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { ScLine } from './types';

/** Confirms Chốt/Hủy HĐ; the server re-checks status, responsible sales, lines and PR/GIR references. */
export function ScStatusDialog({ id, version, kind, onClose, onDone }: { id: number; version: number; kind: 'activate' | 'cancel'; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const cancel = kind === 'cancel';
  const run = useMutation({
    mutationFn: () => api(`/sales-contracts/${id}/${kind}`, { method: 'POST', ...(cancel && { body: JSON.stringify({ version, reason }) }) }),
    onSuccess: onDone,
  });
  return (
    <FormDialog title={t(`sc.${kind}`)} submitLabel={t(`sc.${kind}`)} submitAction={cancel ? 'void' : 'confirm'} error={run.error} pending={run.isPending}
      dirty={Boolean(reason)} canSubmit={!cancel || Boolean(reason.trim())} onSubmit={() => run.mutate()} onClose={onClose}>
      <Typography variant="body2">{t(`sc.${kind}Hint`)}</Typography>
      {cancel && <TextField label={t('sc.cancelReason')} value={reason} onChange={(e) => setReason(e.target.value)} required multiline minRows={2} />}
    </FormDialog>
  );
}

export function DeleteLineDialog({ line, version, onClose, onDone }: { line: ScLine; version: number; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const run = useMutation({ mutationFn: () => api(`/sales-contract-lines/${line.id}?version=${version}`, { method: 'DELETE' }), onSuccess: onDone });
  return (
    <FormDialog title={t('sc.deleteItem')} submitLabel={t('sc.deleteItem')} submitAction="delete" error={run.error} pending={run.isPending} canSubmit
      onSubmit={() => run.mutate()} onClose={onClose}>
      <Typography variant="body2">{t('sc.deleteItemHint', { code: line.itemCode, name: line.itemName })}</Typography>
    </FormDialog>
  );
}
