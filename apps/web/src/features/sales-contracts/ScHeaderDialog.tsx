import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, FormHelperText, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { api, ApiError, catalogSelectionPath } from '../../services/api-client';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { FormDialog } from '../../shared/components';

import { defaultOwnerOrgUnit, OwnerOrgUnitField, useMe } from '../identity';
import { ContractFile, fileSize, stageContractFile } from './contract-file';

type Header = { id: number; documentNumber: string; version: number; ownerOrgUnitName?: string | null; customerId: number; responsibleSalesUserId: number | null; responsibleSalesName: string | null; contractFile?: ContractFile | null };

/**
 * Contract header (customer, responsible sales, contract file). Creates a DRAFT, or with `edit` saves the header of a DRAFT
 * (lines untouched). A chosen file is staged at once and only claimed when the header is saved (OA6.2).
 */
export function ScHeaderDialog({ edit, onClose, onSaved }: { edit?: Header; onClose: () => void; onSaved: (id: number) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const initial = { customerId: edit ? String(edit.customerId) : '', sales: edit?.responsibleSalesUserId ? String(edit.responsibleSalesUserId) : '' };
  const units = useMe().data?.ownerOrgUnits ?? [];
  const [owner, setOwner] = useState<number>();
  const ownerOrgUnitId = owner ?? defaultOwnerOrgUnit(units);
  const [customerId, setCustomerId] = useState(initial.customerId);
  const [sales, setSales] = useState(initial.sales);
  const [salesName, setSalesName] = useState(edit?.responsibleSalesName);
  const customers = useQuery({ queryKey: ['customers', 'selection', edit?.customerId], queryFn: () => api<{ id: number; code: string; name: string }[]>(catalogSelectionPath('/customers', edit?.customerId)) });
  const candidatePath = edit ? `/sales-contracts/${edit.id}/assignment-candidates?slot=SALES&version=${edit.version}`
    : `/sales-contracts/assignment-candidates${ownerOrgUnitId == null ? '' : `?ownerOrgUnitId=${ownerOrgUnitId}`}`;
  const selected = useSelectedPerson(candidatePath, sales, true);
  const initialFile = edit?.contractFile ?? null;
  const [file, setFile] = useState<ContractFile | null>(initialFile);
  const session = useRef<string | undefined>(undefined);
  const picker = useRef<HTMLInputElement>(null);
  const fileChanged = (file?.id ?? null) !== (initialFile?.id ?? null);
  const upload = useMutation({
    mutationFn: (picked: File) => stageContractFile(session.current ??= crypto.randomUUID(), picked),
    onSuccess: setFile,
  });
  const save = useMutation({
    mutationFn: async () => {
      const body = { customerId: Number(customerId),
        ...(!edit || sales !== initial.sales ? { responsibleSalesUserId: sales ? Number(sales) : null } : {}),
        ...(fileChanged ? { fileId: file?.id ?? null, ...(file && { fileSession: session.current }) } : {}) };
      if (!edit) return api<{ id: number }>('/sales-contracts', { method: 'POST', body: JSON.stringify({ ...body, ownerOrgUnitId }) });
      await api(`/sales-contracts/${edit.id}`, { method: 'PATCH', body: JSON.stringify({ ...body, version: edit.version }) });
      return { id: edit.id };
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'RESPONSIBLE_SALES_INVALID') void selected.refetch();
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['scs'] });
      void qc.invalidateQueries({ queryKey: ['sc', r.id] });
      void qc.invalidateQueries({ queryKey: ['sc-responsible-sales-filter'] });
      onSaved(r.id);
    },
  });
  return (
    <FormDialog title={edit ? t('sc.editHeaderTitle', { number: edit.documentNumber }) : t('sc.create')} submitLabel={t(edit ? 'doc.saveEdit' : 'sc.create')} submitAction={edit ? 'save' : 'add'}
      error={save.error ?? upload.error ?? selected.error} pending={save.isPending}
      canSubmit={!upload.isPending && Boolean(customerId) && (!sales || (Boolean(edit) && sales === initial.sales) || Boolean(selected.data) && !selected.isFetching)}
      onSubmit={() => save.mutate()} onClose={onClose}
      dirty={customerId !== initial.customerId || sales !== initial.sales || ownerOrgUnitId !== defaultOwnerOrgUnit(units) || fileChanged} description={edit ? undefined : t('sc.createHint')}>
      <TextField select label={t('sc.customer')} value={customerId} onChange={(e) => setCustomerId(e.target.value)} required autoFocus
        helperText={customers.data?.length === 0 ? t('sc.noCustomer') : undefined}>
        {(customers.data ?? []).map((c) => <MenuItem key={c.id} value={c.id}>{c.code}: {c.name}</MenuItem>)}
      </TextField>
      <PersonPickerField label={t('sc.responsibleSales')} path={candidatePath} id={sales} name={salesName}
        warning={(selected.isSuccess && !selected.isFetching && selected.data === null) ? 'Sales phụ trách không còn đủ điều kiện trong ngữ cảnh này.' : undefined}
        onChange={(id, name) => { setSales(id); setSalesName(name); }} />
      {(!edit || edit.contractFile !== undefined) && <Stack spacing={0.5}>
        <Typography variant="body2" color="text.secondary">{t('sc.contractFile')}</Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography sx={{ overflowWrap: 'anywhere', color: file ? 'text.primary' : 'text.secondary' }}>
            {file ? `${file.name} (${fileSize(file.size)})` : t('sc.noContractFile')}
          </Typography>
          <Button size="small" variant="outlined" disabled={upload.isPending} onClick={() => picker.current?.click()}>
            {t(file ? 'sc.replaceFile' : 'sc.chooseFile')}
          </Button>
          {file && <Button size="small" color="error" disabled={upload.isPending} onClick={() => setFile(null)}>{t('sc.removeFile')}</Button>}
        </Stack>
        <input ref={picker} type="file" hidden aria-label={t('sc.contractFile')}
          onChange={(e) => { const picked = e.target.files?.[0]; e.target.value = ''; if (picked) upload.mutate(picked); }} />
        <FormHelperText>{t('sc.contractFileHint')}</FormHelperText>
      </Stack>}
      <OwnerOrgUnitField invalid={save.error instanceof ApiError && save.error.code === 'OWNER_ORG_UNIT_INVALID'} name={edit?.ownerOrgUnitName} units={edit ? [] : units} value={ownerOrgUnitId} onChange={edit ? undefined : setOwner} />
    </FormDialog>
  );
}
