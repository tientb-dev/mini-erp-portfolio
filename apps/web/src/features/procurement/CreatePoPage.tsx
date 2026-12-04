import { useState } from 'react';
import { IconButton, Stack, TextField, Tooltip } from '@mui/material';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../services/api-client';
import type { GridColDef } from '@mui/x-data-grid';
import { DataTable, DetailPageLayout } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DocumentNumericInput } from '../../shared/components/DocumentNumericInput';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { defaultOwnerOrgUnit, OwnerOrgUnitField, useMe } from '../identity';
import { AddPoItemsDialog } from './AddPoItemsDialog';
import { trimDecimal } from '../../shared/utils/format';
import { NEEDS_KEY, needColumns, PurchaseNeed } from './purchase-needs';
import { ChangeProduct, PendingProductChange, productChangeInput } from './ChangeProduct';

export interface CreatePoState { supplierId: number; supplierName: string; lines: PurchaseNeed[] }
type Line = PurchaseNeed & { orderQuantity: string; pendingProduct?: PendingProductChange };

/**
 * PO3 Tạo PO from the needs list (po0-ba-specification §2–§3): one supplier, one currency, quantity defaulting to the
 * remaining one. Nothing is held until this save succeeds; the backend re-validates supplier, currency, quantity and price.
 */
export function CreatePoPage() {
  const state = useLocation().state as CreatePoState | null;
  return state?.lines?.length ? <CreatePoForm initial={state} /> : <Navigate to="/purchase-needs" replace />;
}

function CreatePoForm({ initial }: { initial: CreatePoState }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const units = useMe().data?.ownerOrgUnits ?? [];
  const [owner, setOwner] = useState<number | undefined>();
  const [expected, setExpected] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<Line[]>(() => initial.lines.map(withRemaining));
  const [adding, setAdding] = useState(false);
  const { currencyId, currencyCode } = initial.lines[0];
  const invalid = (line: Line) => !(Number(line.orderQuantity) > 0) || Number(line.orderQuantity) > Number(line.remaining);
  const ownerId = owner ?? defaultOwnerOrgUnit(units);
  const save = useMutation({
    mutationFn: () => api<{ id: number }>('/purchase-orders', { method: 'POST', body: JSON.stringify({
      supplierId: initial.supplierId, ownerOrgUnitId: ownerId, expectedDeliveryDate: expected || undefined, description: description || undefined,
      lines: lines.map(line => ({ sourceLineId: line.id, quantity: Number(line.orderQuantity), productChange: productChangeInput(line.pendingProduct) })),
    }) }),
    onSuccess: ({ id }) => {
      void qc.invalidateQueries({ queryKey: NEEDS_KEY });
      void qc.invalidateQueries({ queryKey: ['po'] });
      navigate(`/purchase-orders/${id}`, { replace: true });
    },
  });
  const setQty = (id: number, orderQuantity: string) => setLines(rows => rows.map(row => row.id === id ? { ...row, orderQuantity } : row));
  return (
    <DetailPageLayout title={t('po.create')} backTo="/purchase-needs" error={save.error}
      footer={<Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="save" variant="contained" disabled={!lines.length || lines.some(invalid) || save.isPending} onClick={() => save.mutate()}>
          {t('needs.savePo')}
        </ActionButton>
      </Stack>}>
      <DocumentFormGrid compact>
        <DocumentFormCell span={4}><ReadOnlyField label={t('po.supplier')} value={initial.supplierName} /></DocumentFormCell>
        <DocumentFormCell span={2}><ReadOnlyField label={t('needs.currency')} value={currencyCode} /></DocumentFormCell>
        <DocumentFormCell span={3}><OwnerOrgUnitField units={units} value={ownerId} onChange={setOwner} /></DocumentFormCell>
        <DocumentFormCell span={3}><DocumentDatePicker id="po-expected" label={t('needs.expectedDate')} value={expected} onChange={setExpected} fullWidth /></DocumentFormCell>
        <DocumentFormCell span={12}><TextField fullWidth multiline minRows={2} label={t('needs.description')} value={description}
          onChange={event => setDescription(event.target.value)} slotProps={{ htmlInput: { maxLength: 1000 } }} /></DocumentFormCell>
      </DocumentFormGrid>
      <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="add" variant="outlined" onClick={() => setAdding(true)}>{t('needs.addItems')}</ActionButton>
      </Stack>
      <DataTable rows={lines} hideFooter disableColumnSorting columns={[
        ...(needColumns(t, i18n.language) as GridColDef<Line>[]).filter(column => !['currencyCode', 'requiredDate', 'requirementDescription'].includes(column.field))
          .map(column => column.field === 'partNumber' || column.field === 'productName' ? { ...column,
            valueGetter: (_: unknown, row: Line) => (column.field === 'partNumber' ? row.pendingProduct?.code : row.pendingProduct?.name) ?? row[column.field as 'partNumber' | 'productName'],
          } : column),
        { field: 'orderQuantity', headerName: t('needs.orderQuantity'), width: 140, sortable: false,
          renderCell: ({ row }) => <DocumentNumericInput value={row.orderQuantity} precision={3} alignRight inputLabel={t('needs.orderQuantity')}
            error={invalid(row)} onChange={value => setQty(row.id, value)} /> },
        { field: 'actions', headerName: '', width: 218, sortable: false,
          renderCell: ({ row }) => <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <ChangeProduct line={row} pending={row.pendingProduct} onChange={pendingProduct =>
              setLines(rows => rows.map(line => line.id === row.id ? { ...line, pendingProduct } : line))} />
            <Tooltip title={t('needs.removeLine')}><IconButton size="small" aria-label={t('needs.removeLine')}
              onClick={() => setLines(rows => rows.filter(line => line.id !== row.id))}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>
          </Stack> },
      ]} />
      {adding && <AddPoItemsDialog supplierId={initial.supplierId} currencyId={currencyId} excluded={lines.map(line => line.id)}
        onClose={() => setAdding(false)} onConfirm={rows => { setAdding(false); setLines(previous => [...previous, ...rows.map(withRemaining)]); }} />}
    </DetailPageLayout>
  );
}

const withRemaining = (row: PurchaseNeed): Line => ({ ...row, orderQuantity: trimDecimal(row.remaining) });
