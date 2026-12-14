import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { SearchAutocompleteInput } from '../../shared/components/SearchInput';
import { Autocomplete, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { api } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { fmtDate, num } from '../../shared/utils/format';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { formatQuantity, quantityHundredths, quantityIssue } from '../../shared/utils/quantity';
import { AvailableLot, GirDetail } from './types';

type LotPick = Record<number, string>; // inventory lot id → quantity typed for it

export function CreateGiDialog({ gir, onClose, onCreated }: { gir: GirDetail; onClose: () => void; onCreated: (id: number) => void }) {
  const { t, i18n } = useTranslation();
  const [warehouseId, setWarehouseId] = useState<number | ''>(() => gir.issueWarehouses?.length === 1 ? gir.issueWarehouses[0].id : '');
  const [qty, setQty] = useState<Record<number, string>>({});
  const [serials, setSerials] = useState<Record<number, { goodsReceiptDetailId: number; serialNumber: string }[]>>({});
  const [picks, setPicks] = useState<Record<number, LotPick>>({});
  const [singleLot, setSingleLot] = useState<Record<number, number | null>>({}); // the only valid lot of a line, pre-filled (D11-N)
  const lines = gir.lines.map((l) => ({ ...l, remaining: (quantityHundredths(l.quantity) - quantityHundredths(l.committedQuantity)) / 100 }));
  const chosen = lines.filter((l) => num(qty[l.id] ?? 0) > 0);
  /** Lots sent for a bulk line: the single valid lot takes the whole quantity, otherwise the user's split. */
  const lotsOf = (lineId: number) => {
    const only = singleLot[lineId];
    if (only) return [{ inventoryLotId: only, quantity: num(qty[lineId]) }];
    return Object.entries(picks[lineId] ?? {}).filter(([, q]) => num(q) > 0).map(([lot, q]) => ({ inventoryLotId: Number(lot), quantity: num(q) }));
  };
  const lotsMatch = (lineId: number) => lotsOf(lineId).reduce((s, l) => s + quantityHundredths(l.quantity), 0) === quantityHundredths(qty[lineId] || 0);
  const create = useMutation({
    mutationFn: () => api<{ id: number }>('/goods-issues', {
      method: 'POST',
      body: JSON.stringify({
        goodsIssueRequestId: gir.id, warehouseId,
        lines: chosen.map((l) => (l.isSerialTracked
          ? { goodsIssueRequestLineId: l.id, quantity: num(qty[l.id]), goodsReceiptDetailIds: (serials[l.id] ?? []).map((s) => s.goodsReceiptDetailId) }
          : { goodsIssueRequestLineId: l.id, quantity: num(qty[l.id]), lots: lotsOf(l.id) })),
      }),
    }),
    onSuccess: (r) => onCreated(r.id),
  });
  return (
    <FormDialog title={t('gi.create')} submitLabel={t('gi.create')} submitAction="add" error={create.error} pending={create.isPending}
      canSubmit={Boolean(warehouseId) && chosen.length > 0 && chosen.every((l) => !quantityIssue(qty[l.id], l.isSerialTracked) && (l.isSerialTracked || lotsMatch(l.id)))} onSubmit={() => create.mutate()} onClose={onClose}>
      <TextField select label={t('inventory.warehouse')} value={warehouseId} onChange={e => {
        setWarehouseId(Number(e.target.value));
        setQty({});
        setSerials({});
        setPicks({});
        setSingleLot({});
      }}>
        {gir.issueWarehouses?.map(warehouse => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
      </TextField>
      <Typography variant="body2" color="text.secondary">{t('gi.createHint')}</Typography>
      {Boolean(warehouseId) && lines.map((l) => (
        <Stack key={l.id} spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{l.partNumber}: {l.productName}</Typography>
          <Typography variant="body2" color="text.secondary">{t('gi.remaining', { remaining: formatQuantity(l.remaining, i18n.language), uom: l.uom })}</Typography>
          <QuantityInput label={t('gi.issueQuantity')} value={qty[l.id] ?? ''} sx={{ maxWidth: 200 }} disabled={l.remaining <= 0}
            serialTracked={l.isSerialTracked} max={l.remaining} overText={t('gi.remaining', { remaining: formatQuantity(l.remaining, i18n.language), uom: l.uom })}
            onChange={(v) => setQty({ ...qty, [l.id]: v })} />
          {l.isSerialTracked && num(qty[l.id] ?? 0) > 0 && (
            <SerialPicker girLineId={l.id} warehouseId={Number(warehouseId)} max={num(qty[l.id])} value={serials[l.id] ?? []} onChange={(v) => setSerials({ ...serials, [l.id]: v })} />
          )}
          {!l.isSerialTracked && num(qty[l.id] ?? 0) > 0 && (
            <LotPicker girLineId={l.id} warehouseId={Number(warehouseId)} quantity={num(qty[l.id])} uom={l.uom} value={picks[l.id] ?? {}} mismatch={!lotsMatch(l.id)}
              onSingle={(lot) => setSingleLot((s) => (s[l.id] === lot ? s : { ...s, [l.id]: lot }))}
              onChange={(v) => setPicks({ ...picks, [l.id]: v })} />
          )}
        </Stack>
      ))}
    </FormDialog>
  );
}

/**
 * Lots bought for the GIR line's PR line in this warehouse (OA6.3c). None: say why. One: pre-filled with the whole quantity,
 * confirmed by creating the issue. Several: the user splits the quantity over the lots; nothing is taken automatically.
 */
function LotPicker({ girLineId, warehouseId, quantity, uom, value, mismatch, onSingle, onChange }: {
  girLineId: number; warehouseId: number; quantity: number; uom: string; value: LotPick; mismatch: boolean;
  onSingle: (lot: number | null) => void; onChange: (v: LotPick) => void;
}) {
  const { t, i18n } = useTranslation();
  const lots = useQuery({ queryKey: ['gi-lots', girLineId, warehouseId], queryFn: () => api<AvailableLot[]>(`/goods-issue-request-lines/${girLineId}/available-lots?warehouseId=${warehouseId}`) });
  const data = lots.data;
  const only = data?.length === 1 ? data[0].inventoryLotId : null;
  useEffect(() => onSingle(only), [only, onSingle]);
  if (!data) return null;
  if (!data.length) return <Typography variant="body2" color="warning.main">{t('gi.noLot')}</Typography>;
  const label = (lot: AvailableLot) => t('gi.lotLabel', { gr: lot.goodsReceiptNumber, date: fmtDate(lot.receivedAt), available: formatQuantity(lot.availableQuantity, i18n.language), uom });
  if (data.length === 1) {
    return (
      <Typography variant="body2">
        {t('gi.singleLot', { lot: label(data[0]) })}
        {quantity > num(data[0].availableQuantity) && <Typography component="span" variant="body2" color="warning.main"> {t('gi.lotShort')}</Typography>}
      </Typography>
    );
  }
  return (
    <Stack spacing={1}>
      <Typography variant="body2" color={mismatch ? 'error' : 'text.secondary'} role={mismatch ? 'alert' : undefined}>
        {t(mismatch ? 'gi.lotMismatch' : 'gi.lotHint', { quantity: formatQuantity(quantity, i18n.language), uom })}
      </Typography>
      {data.map((lot) => (
        <Stack key={lot.inventoryLotId} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
          <Typography variant="body2" sx={{ flex: 1 }}>{label(lot)}</Typography>
          <QuantityInput label={t('gi.lotQuantity')} size="small" value={value[lot.inventoryLotId] ?? ''} sx={{ maxWidth: { sm: 160 } }}
            inputLabel={`${t('gi.lotQuantity')} ${lot.goodsReceiptNumber}`} max={num(lot.availableQuantity)}
            onChange={(v) => onChange({ ...value, [lot.inventoryLotId]: v })} />
        </Stack>
      ))}
    </Stack>
  );
}

function SerialPicker({ girLineId, warehouseId, max, value, onChange }: {
  girLineId: number; warehouseId: number; max: number; value: { goodsReceiptDetailId: number; serialNumber: string }[]; onChange: (v: typeof value) => void;
}) {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const options = useQuery({
    queryKey: ['serials', girLineId, warehouseId],
    queryFn: () => api<{ goodsReceiptDetailId: number; serialNumber: string }[]>(`/goods-issue-request-lines/${girLineId}/available-serials?warehouseId=${warehouseId}`),
  });
  return (
    <Autocomplete multiple inputValue={keyword} onInputChange={(_, value) => setKeyword(value)} clearText={t('common.clearSearch')} size="small" options={options.data ?? []} value={value} loading={options.isLoading}
      getOptionLabel={(o) => o.serialNumber} isOptionEqualToValue={(a, b) => a.goodsReceiptDetailId === b.goodsReceiptDetailId}
      getOptionDisabled={(o) => value.length >= max && !value.some((v) => v.goodsReceiptDetailId === o.goodsReceiptDetailId)}
      onChange={(_e, v) => onChange(v)}
      renderInput={params => <SearchAutocompleteInput params={params} label={t('gi.serials', { selected: value.length, max })}
        placeholder={t('searchFields.serial')} keyword={keyword} onClear={() => setKeyword('')} />} />
  );
}
