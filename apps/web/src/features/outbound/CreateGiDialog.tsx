import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { SearchAutocompleteInput } from '../../shared/components/SearchInput';
import { Autocomplete, Stack, TextField, Typography } from '@mui/material';
import { api } from '../../services/api-client';
import { FormDialog } from '../../shared/components';
import { fmtDate, num } from '../../shared/utils/format';
import { AvailableLot, GirDetail } from './types';

type LotPick = Record<number, string>; // inventory lot id → quantity typed for it

export function CreateGiDialog({ gir, onClose, onCreated }: { gir: GirDetail; onClose: () => void; onCreated: (id: number) => void }) {
  const { t } = useTranslation();
  const [qty, setQty] = useState<Record<number, string>>({});
  const [serials, setSerials] = useState<Record<number, { goodsReceiptDetailId: number; serialNumber: string }[]>>({});
  const [picks, setPicks] = useState<Record<number, LotPick>>({});
  const [singleLot, setSingleLot] = useState<Record<number, number | null>>({}); // the only valid lot of a line, pre-filled (D11-N)
  const lines = gir.lines.map((l) => ({ ...l, remaining: num(l.quantity) - num(l.committedQuantity) }));
  const chosen = lines.filter((l) => num(qty[l.id] ?? 0) > 0);
  /** Lots sent for a bulk line: the single valid lot takes the whole quantity, otherwise the user's split. */
  const lotsOf = (lineId: number) => {
    const only = singleLot[lineId];
    if (only) return [{ inventoryLotId: only, quantity: num(qty[lineId]) }];
    return Object.entries(picks[lineId] ?? {}).filter(([, q]) => num(q) > 0).map(([lot, q]) => ({ inventoryLotId: Number(lot), quantity: num(q) }));
  };
  const lotsMatch = (lineId: number) => lotsOf(lineId).reduce((s, l) => s + l.quantity, 0) === num(qty[lineId] ?? 0);
  const create = useMutation({
    mutationFn: () => api<{ id: number }>('/goods-issues', {
      method: 'POST',
      body: JSON.stringify({
        goodsIssueRequestId: gir.id,
        lines: chosen.map((l) => (l.isSerialTracked
          ? { goodsIssueRequestLineId: l.id, quantity: num(qty[l.id]), goodsReceiptDetailIds: (serials[l.id] ?? []).map((s) => s.goodsReceiptDetailId) }
          : { goodsIssueRequestLineId: l.id, quantity: num(qty[l.id]), lots: lotsOf(l.id) })),
      }),
    }),
    onSuccess: (r) => onCreated(r.id),
  });
  return (
    <FormDialog title={t('gi.create')} submitLabel={t('gi.create')} submitAction="add" error={create.error} pending={create.isPending}
      canSubmit={chosen.length > 0 && chosen.every((l) => l.isSerialTracked || lotsMatch(l.id))} onSubmit={() => create.mutate()} onClose={onClose}>
      <Typography variant="body2" color="text.secondary">{t('gi.createHint')}</Typography>
      {lines.map((l) => (
        <Stack key={l.id} spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{l.partNumber}: {l.productName}</Typography>
          <Typography variant="body2" color="text.secondary">{t('gi.remaining', { remaining: l.remaining, uom: l.uom })}</Typography>
          <TextField label={t('gi.issueQuantity')} type="number" value={qty[l.id] ?? ''} sx={{ maxWidth: 200 }} disabled={l.remaining <= 0}
            slotProps={{ htmlInput: { min: 0, max: l.remaining, step: 1 } }} onChange={(e) => setQty({ ...qty, [l.id]: e.target.value })} />
          {l.isSerialTracked && num(qty[l.id] ?? 0) > 0 && (
            <SerialPicker girLineId={l.id} max={num(qty[l.id])} value={serials[l.id] ?? []} onChange={(v) => setSerials({ ...serials, [l.id]: v })} />
          )}
          {!l.isSerialTracked && num(qty[l.id] ?? 0) > 0 && (
            <LotPicker girLineId={l.id} quantity={num(qty[l.id])} uom={l.uom} value={picks[l.id] ?? {}} mismatch={!lotsMatch(l.id)}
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
function LotPicker({ girLineId, quantity, uom, value, mismatch, onSingle, onChange }: {
  girLineId: number; quantity: number; uom: string; value: LotPick; mismatch: boolean;
  onSingle: (lot: number | null) => void; onChange: (v: LotPick) => void;
}) {
  const { t } = useTranslation();
  const lots = useQuery({ queryKey: ['gi-lots', girLineId], queryFn: () => api<AvailableLot[]>(`/goods-issue-request-lines/${girLineId}/available-lots`) });
  const data = lots.data;
  const only = data?.length === 1 ? data[0].inventoryLotId : null;
  useEffect(() => onSingle(only), [only, onSingle]);
  if (!data) return null;
  if (!data.length) return <Typography variant="body2" color="warning.main">{t('gi.noLot')}</Typography>;
  const label = (lot: AvailableLot) => t('gi.lotLabel', { gr: lot.goodsReceiptNumber, date: fmtDate(lot.receivedAt), available: num(lot.availableQuantity), uom });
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
        {t(mismatch ? 'gi.lotMismatch' : 'gi.lotHint', { quantity, uom })}
      </Typography>
      {data.map((lot) => (
        <Stack key={lot.inventoryLotId} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
          <Typography variant="body2" sx={{ flex: 1 }}>{label(lot)}</Typography>
          <TextField label={t('gi.lotQuantity')} type="number" size="small" value={value[lot.inventoryLotId] ?? ''} sx={{ maxWidth: { sm: 160 } }}
            slotProps={{ htmlInput: { min: 0, max: num(lot.availableQuantity), step: 1, 'aria-label': `${t('gi.lotQuantity')} ${lot.goodsReceiptNumber}` } }}
            onChange={(e) => onChange({ ...value, [lot.inventoryLotId]: e.target.value })} />
        </Stack>
      ))}
    </Stack>
  );
}

function SerialPicker({ girLineId, max, value, onChange }: {
  girLineId: number; max: number; value: { goodsReceiptDetailId: number; serialNumber: string }[]; onChange: (v: typeof value) => void;
}) {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const options = useQuery({
    queryKey: ['serials', girLineId],
    queryFn: () => api<{ goodsReceiptDetailId: number; serialNumber: string }[]>(`/goods-issue-request-lines/${girLineId}/available-serials`),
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
