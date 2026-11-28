import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MenuItem, TextField } from '@mui/material';
import { api, ApiError, catalogSelectionPath } from '../../services/api-client';
import { FormDialog } from '../../shared/components';

import { defaultOwnerOrgUnit, OwnerOrgUnitField, useMe } from '../identity';

type Header = { id: number; documentNumber: string; version: number; ownerOrgUnitName?: string | null; customerId: number; responsibleSalesUserId: number | null; responsibleSalesName: string | null };

/** Contract header only (customer, responsible sales). Creates a DRAFT, or with `edit` saves the header of a DRAFT (lines untouched). */
export function ScHeaderDialog({ edit, onClose, onSaved }: { edit?: Header; onClose: () => void; onSaved: (id: number) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const initial = { customerId: edit ? String(edit.customerId) : '', sales: edit?.responsibleSalesUserId ? String(edit.responsibleSalesUserId) : '' };
  const units = useMe().data?.ownerOrgUnits ?? [];
  const [owner, setOwner] = useState<number>();
  const ownerOrgUnitId = owner ?? defaultOwnerOrgUnit(units);
  const [customerId, setCustomerId] = useState(initial.customerId);
  const [sales, setSales] = useState(initial.sales);
  const customers = useQuery({ queryKey: ['customers', 'selection', edit?.customerId], queryFn: () => api<{ id: number; code: string; name: string }[]>(catalogSelectionPath('/customers', edit?.customerId)) });
  const candidatePath = edit ? `/sales-contracts/${edit.id}/assignment-candidates?slot=SALES&version=${edit.version}`
    : `/sales-contracts/assignment-candidates${ownerOrgUnitId == null ? '' : `?ownerOrgUnitId=${ownerOrgUnitId}`}`;
  const salesUsers = useQuery({ queryKey: ['sc-assignment-candidates', candidatePath],
    queryFn: () => api<{ items: { id: number; fullName: string }[] }>(candidatePath) });
  const salesOptions = salesUsers.data?.items ?? [];
  const save = useMutation({
    mutationFn: async () => {
      const body = { customerId: Number(customerId),
        ...(!edit || sales !== initial.sales ? { responsibleSalesUserId: sales ? Number(sales) : null } : {}) };
      if (!edit) return api<{ id: number }>('/sales-contracts', { method: 'POST', body: JSON.stringify({ ...body, ownerOrgUnitId }) });
      await api(`/sales-contracts/${edit.id}`, { method: 'PATCH', body: JSON.stringify({ ...body, version: edit.version }) });
      return { id: edit.id };
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'RESPONSIBLE_SALES_INVALID') void salesUsers.refetch();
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
      error={save.error ?? salesUsers.error} pending={save.isPending}
      canSubmit={Boolean(customerId) && (!sales || (Boolean(edit) && sales === initial.sales) || salesOptions.some(u => String(u.id) === sales))}
      onSubmit={() => save.mutate()} onClose={onClose}
      dirty={customerId !== initial.customerId || sales !== initial.sales || ownerOrgUnitId !== defaultOwnerOrgUnit(units)} description={edit ? undefined : t('sc.createHint')}>
      <TextField select label={t('sc.customer')} value={customerId} onChange={(e) => setCustomerId(e.target.value)} required autoFocus
        helperText={customers.data?.length === 0 ? t('sc.noCustomer') : undefined}>
        {(customers.data ?? []).map((c) => <MenuItem key={c.id} value={c.id}>{c.code}: {c.name}</MenuItem>)}
      </TextField>
      <TextField select label={t('sc.responsibleSales')} value={sales} onChange={(e) => setSales(String(e.target.value))} helperText={t('sc.responsibleSalesHint')}>
        <MenuItem value="">{t('sc.noResponsibleSales')}</MenuItem>
        {sales && !salesOptions.some(u => String(u.id) === sales) && <MenuItem value={sales} disabled>{sales === initial.sales ? edit?.responsibleSalesName ?? sales : sales}</MenuItem>}
        {salesOptions.map((u) => <MenuItem key={u.id} value={String(u.id)}>{u.fullName}</MenuItem>)}
      </TextField>
      <OwnerOrgUnitField invalid={save.error instanceof ApiError && save.error.code === 'OWNER_ORG_UNIT_INVALID'} name={edit?.ownerOrgUnitName} units={edit ? [] : units} value={ownerOrgUnitId} onChange={edit ? undefined : setOwner} />
    </FormDialog>
  );
}
