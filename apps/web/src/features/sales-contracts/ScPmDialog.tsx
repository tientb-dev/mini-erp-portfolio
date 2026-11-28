import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, TextField, Typography } from '@mui/material';
import { ConflictAlert } from '../../shared/components/ConflictAlert';
import { api, ApiError } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { ActionResult } from '../../shared/components/ActionResultDialog';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { ScDetail } from './types';

export function ScPmDialog({ contract, onClose, onSaved, onReload }: {
  contract: ScDetail; onClose: () => void; onSaved: (result: ActionResult) => void; onReload: () => Promise<ScDetail | undefined>;
}) {
  const [version, setVersion] = useState(contract.version);
  const [id, setId] = useState(String(contract.responsiblePmUserId ?? ''));
  const [name, setName] = useState(contract.responsiblePmName);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const path = `/sales-contracts/${contract.id}`;
  const candidates = `${path}/assignment-candidates?slot=PM&version=${version}`;
  const selected = useSelectedPerson(candidates, id, true);
  const changed = id !== String(contract.responsiblePmUserId ?? '');
  const needsReason = changed && Boolean(contract.responsiblePmUserId);
  const save = useMutation({
    mutationFn: () => api(`${path}/responsible-pm`, { method: 'PUT', body: JSON.stringify({ version, userId: Number(id) || null, reason }) }),
    onSettled: () => setConfirm(false),
    onSuccess: () => onSaved({ success: true, title: 'Đã lưu phân công PM', message: contract.documentNumber }),
    onError: () => { if (id) void selected.refetch(); },
  });
  const reload = useMutation({ mutationFn: onReload, onSuccess: latest => {
    if (latest) { setVersion(latest.version); save.reset(); }
  } });
  const allowed = contract.status !== 'CANCELED' && contract.actionPermissions?.includes('SALES_CONTRACT.ASSIGN_PM');
  const conflict = version !== contract.version || [save.error, selected.error].some(error => error instanceof ApiError && error.status === 409);
  return <>
    <FormDialog title="Phân công PM phụ trách" description={contract.documentNumber} submitLabel="Lưu" submitAction="save"
      dirty={changed || !!reason.trim()} error={reload.error ?? (conflict ? null : save.error ?? selected.error)} pending={save.isPending}
      canSubmit={Boolean(allowed) && changed && !conflict && !reload.isPending && (!id || (selected.isSuccess && !!selected.data && !selected.isFetching)) && (!needsReason || !!reason.trim())}
      onClose={onClose} onSubmit={() => setConfirm(true)}>
      {conflict && <ConflictAlert onReload={() => reload.mutate()} pending={reload.isPending} />}
      {!allowed && <Alert severity="warning">Hợp đồng hiện tại không cho phép phân công PM.</Alert>}
      {reload.data && allowed && !conflict && <Alert severity="info">Đã tải phiên bản mới. Kiểm tra PM hiện tại và xác nhận lại.</Alert>}
      <Typography>PM hiện tại: {contract.responsiblePmName ?? 'Chưa phân công'}</Typography>
      <PersonPickerField label="PM phụ trách" id={id} name={name} path={candidates} disabled={!allowed || conflict}
        warning={(selected.isSuccess && !selected.isFetching && selected.data === null) ? 'PM không còn đủ điều kiện trong ngữ cảnh này.' : undefined}
        onChange={(next, label) => { setId(next); setName(label); }} />
      {needsReason && <TextField label="Lý do thay đổi" required multiline minRows={2} value={reason} onChange={event => setReason(event.target.value)} />}
    </FormDialog>
    {confirm && <FormDialog title="Xác nhận phân công PM" description={contract.documentNumber} submitLabel="Xác nhận"
      error={null} pending={save.isPending} pageGuardsNavigation canSubmit={Boolean(allowed) && !conflict && (!id || (selected.isSuccess && Boolean(selected.data) && !selected.isFetching))} onClose={() => setConfirm(false)} onSubmit={() => save.mutate()}>
      <Typography>{contract.responsiblePmName ?? 'Chưa phân công'} → {name || 'Chưa phân công'}</Typography>
      {needsReason && <Alert severity="warning">Đổi hoặc gỡ PM có thể thay đổi quyền truy cập đề nghị mua hàng liên quan. Phân công xử lý quy trình vẫn theo người đã được giao.</Alert>}
    </FormDialog>}
  </>;
}
