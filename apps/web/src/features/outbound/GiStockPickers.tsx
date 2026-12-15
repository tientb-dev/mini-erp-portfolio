import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Checkbox, Stack, Typography } from '@mui/material';
import { api } from '../../services/api-client';
import { num } from '../../shared/utils/format';
import { DataTable, ErrorAlert, GridText } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { formatQuantity } from '../../shared/utils/quantity';
import type { AvailableLot, GiDetail, GiReceiptReference } from './types';

type LotPick = Record<number, string>;
type Serial = GiReceiptReference & { goodsReceiptDetailId: number; serialNumber: string };

function ReceiptReference({ row, tabIndex }: { row: GiReceiptReference; tabIndex: number }) {
  return <GridText value={row.goodsReceiptNumber ?? '—'} tabIndex={tabIndex}
    to={row.goodsReceiptId ? '/goods-receipts/' + row.goodsReceiptId : undefined} />;
}

function useAllocationFocus(request: object | undefined, ready: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const fulfilled = useRef<object>(undefined);
  useEffect(() => {
    if (!ready || !request || request === fulfilled.current) return;
    const frame = requestAnimationFrame(() => {
      const control = root.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
        ?? root.current?.querySelector<HTMLInputElement>('input:not(:disabled)');
      if (!control) return;
      fulfilled.current = request;
      control.scrollIntoView?.({ block: 'nearest' });
      control.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [request, ready]);
  return root;
}

export function LotPicker({ girLineId, warehouseId, quantity, uom, value, savedLots, mismatch, onChange, onAvailability, disabled, focusRequest }: {
  girLineId: number; warehouseId: number; quantity: number; uom: string; value: LotPick; mismatch: boolean;
  savedLots?: Pick<AvailableLot, 'inventoryLotId' | 'goodsReceiptNumber' | 'receivedAt'>[];
  onChange: (v: LotPick) => void; disabled?: boolean;
  onAvailability: (lineId: number, warehouseId: number, lots: AvailableLot[]) => void;
  focusRequest?: object;
}) {
  const { t, i18n } = useTranslation();
  const lots = useQuery({ queryKey: ['gi-lots', girLineId, warehouseId],
    queryFn: () => api<AvailableLot[]>('/goods-issue-request-lines/' + girLineId + '/available-lots?warehouseId=' + warehouseId) });
  const root = useAllocationFocus(focusRequest, lots.isSuccess);
  const [seen, setSeen] = useState<Map<number, AvailableLot>>(new Map());
  useEffect(() => {
    if (!lots.data) return;
    setSeen(previous => new Map([...previous, ...lots.data.map(lot => [lot.inventoryLotId, lot] as const)]));
    onAvailability(girLineId, warehouseId, lots.data);
  }, [lots.data, girLineId, warehouseId, onAvailability]);
  const visible = new Map((lots.data ?? []).map(lot => [lot.inventoryLotId, lot]));
  for (const id of Object.keys(value).map(Number)) {
    if (!Number(value[id]) || visible.has(id)) continue;
    const reference = seen.get(id) ?? savedLots?.find(lot => lot.inventoryLotId === id);
    visible.set(id, { inventoryLotId: id, goodsReceiptNumber: reference?.goodsReceiptNumber ?? `#${id}`,
      receivedAt: reference?.receivedAt ?? '', receivedQuantity: '0', availableQuantity: '0' });
  }
  return <Stack spacing={1} ref={root}>
    <Typography variant="body2" color={mismatch ? 'error' : 'text.secondary'} role={mismatch ? 'alert' : undefined}>
      {t(mismatch ? 'gi.lotMismatch' : 'gi.lotHint', { quantity: formatQuantity(quantity, i18n.language), uom })}
    </Typography>
    <ErrorAlert error={lots.error} />
    <DataTable aria-label={t('gi.lots')} rows={[...visible.values()]} getRowId={lot => lot.inventoryLotId} hideFooter
      maxHeight="min(290px, 44vh)" loading={lots.isFetching} emptyHint={t('gi.noLot')} error={lots.error}
      columns={[
        { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 135,
          renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} /> },
        { field: 'availableQuantity', headerName: t('gi.available'), width: 155, align: 'right', headerAlign: 'right',
          valueFormatter: value => formatQuantity(value, i18n.language) + ' ' + uom },
        { field: 'issueQuantity', headerName: t('gi.lotQuantity'), width: 165, align: 'right', headerAlign: 'right',
          sortable: false, renderCell: ({ row }) => <Stack sx={{ justifyContent: 'center', height: '100%', width: '100%' }}>
            <QuantityInput grid size="small" disabled={disabled} value={value[row.inventoryLotId] ?? ''} allowZero
              inputLabel={t('gi.lotQuantity') + ' ' + row.goodsReceiptNumber} max={num(row.availableQuantity)}
              overText={t('gi.lotShort')} onChange={quantity => onChange({ ...value, [row.inventoryLotId]: quantity })} />
          </Stack> },
      ]} />
  </Stack>;
}

export function SerialPicker({ girLineId, warehouseId, max, value, onChange, disabled, focusRequest }: {
  girLineId: number; warehouseId: number; max: number; value: Serial[]; onChange: (v: Serial[]) => void; disabled?: boolean; focusRequest?: object;
}) {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [invalidScan, setInvalidScan] = useState(false);
  const root = useAllocationFocus(focusRequest, true);
  const options = useQuery({
    queryKey: ['serials', girLineId, warehouseId],
    queryFn: () => api<Serial[]>('/goods-issue-request-lines/' + girLineId + '/available-serials?warehouseId=' + warehouseId),
  });
  const selected = useMemo(() => new Set(value.map(serial => serial.goodsReceiptDetailId)), [value]);
  const available = useMemo(() => new Set((options.data ?? []).map(serial => serial.goodsReceiptDetailId)), [options.data]);
  const all = useMemo(() => [...new Map([...value, ...(options.data ?? [])].map(serial => [serial.goodsReceiptDetailId, serial])).values()],
    [value, options.data]);
  const search = keyword.trim().toLocaleLowerCase();
  const rows = all.filter(serial => serial.serialNumber.toLocaleLowerCase().includes(search));
  const toggle = (serial: Serial) => {
    if (selected.has(serial.goodsReceiptDetailId)) {
      onChange(value.filter(item => item.goodsReceiptDetailId !== serial.goodsReceiptDetailId));
    } else if (available.has(serial.goodsReceiptDetailId) && value.length < max) {
      onChange([...value, serial]);
    }
  };
  return <Stack spacing={1} ref={root}>
    <Stack component="form" onSubmit={event => {
      event.preventDefault();
      if (!search || disabled) return;
      const serial = (options.data ?? []).find(item => item.serialNumber.toLocaleLowerCase() === search);
      if (!serial || (!selected.has(serial.goodsReceiptDetailId) && value.length >= max)) { setInvalidScan(true); return; }
      if (!selected.has(serial.goodsReceiptDetailId)) toggle(serial);
      setInvalidScan(false);
      setKeyword('');
    }}>
      <SearchInput label={t('gi.searchSerial')} placeholder={t('gi.serials', { selected: value.length, max })}
        value={keyword} onChange={next => { setKeyword(next); setInvalidScan(false); }} sx={{ width: 300, maxWidth: '100%' }} />
    </Stack>
    {invalidScan && <Typography role="alert" variant="body2" color="error">{t('gi.serialScanError')}</Typography>}
    <ErrorAlert error={options.error} />
    <DataTable aria-label={t('searchFields.serial')} rows={rows} getRowId={row => row.goodsReceiptDetailId}
      maxHeight="min(330px, 48vh)" loading={options.isFetching} error={options.error}
      emptyHint={t('gi.noSerial')} columns={[
        { field: 'selected', headerName: t('gi.selectSerial'), width: 120, sortable: false, renderCell: ({ row, tabIndex }) =>
          <Checkbox checked={selected.has(row.goodsReceiptDetailId)} tabIndex={tabIndex}
            disabled={disabled || (!selected.has(row.goodsReceiptDetailId) && value.length >= max)}
            slotProps={{ input: { 'aria-label': t('gi.selectSerial') + ' ' + row.serialNumber } }} onChange={() => toggle(row)} /> },
        { field: 'serialNumber', headerName: 'SN', flex: 1, minWidth: 140,
          renderCell: ({ row, tabIndex }) => <GridText value={row.serialNumber} tabIndex={tabIndex} /> },
        { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 155,
          renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} /> },
      ]} />
  </Stack>;
}

export function GiSavedAllocation({ line }: { line: GiDetail['lines'][number] }) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState('');
  if (!line.isSerialTracked) return <DataTable rows={line.lots} getRowId={lot => lot.inventoryLotId}
    maxHeight="min(390px, 50vh)" emptyHint={t('gi.noAllocationLines')} columns={[
      { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 150,
        renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} /> },
      { field: 'quantity', headerName: t('gi.issueQuantity'), width: 150, align: 'right', headerAlign: 'right',
        valueFormatter: value => formatQuantity(value, i18n.language) + ' ' + line.uom },
    ]} />;
  const keyword = search.trim().toLocaleLowerCase();
  return <Stack spacing={1}>
    <SearchInput label={t('gi.searchSavedSerial')} value={search} onChange={setSearch} />
    <DataTable rows={line.serials.filter(serial => serial.serialNumber.toLocaleLowerCase().includes(keyword))}
      getRowId={serial => serial.goodsReceiptDetailId} maxHeight="min(390px, 50vh)" emptyHint={t('gi.noSerial')} columns={[
        { field: 'serialNumber', headerName: 'SN', flex: 1, minWidth: 140 },
        { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 145,
          renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} /> },
      ]} />
  </Stack>;
}
