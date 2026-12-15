import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Checkbox, Stack, Tooltip, Typography } from '@mui/material';
import ErrorOutline from '@mui/icons-material/ErrorOutlineOutlined';
import { api } from '../../services/api-client';
import { num } from '../../shared/utils/format';
import { DataTable, ErrorAlert, GridText } from '../../shared/components';
import { SearchInput } from '../../shared/components/SearchInput';
import { QuantityInput } from '../../shared/components/QuantityInput';
import { formatQuantity } from '../../shared/utils/quantity';
import { formatDocumentAmount, issueValueExact, issueValueVnd } from '../../shared/utils/document-money';
import type { AvailableLot, GiDetail, GiReceiptReference } from './types';
import { fillColumn } from './GiAllocationWorkspace';

type LotPick = Record<number, string>;
type Serial = GiReceiptReference & { goodsReceiptDetailId: number; serialNumber: string; unitCost?: string; unavailable?: boolean };

/** INV5.5 F02: lot unit cost and value columns (VND, rounded once from the exact figures); only when the API sent costs. */
function useCostColumns() {
  const { t, i18n } = useTranslation();
  const vnd = (exact: bigint | null) => exact === null ? '—' : formatDocumentAmount(issueValueVnd(exact), 0, i18n.language);
  return {
    unitCost: { field: 'unitCost', headerName: t('gi.unitCostShort'), description: t('gi.unitCost'), width: 120, align: 'right' as const, headerAlign: 'right' as const, sortable: false,
      valueFormatter: (value: string | undefined) => vnd(issueValueExact([{ quantity: 1, unitCost: value }])) },
    value: (label: string, quantity: (row: never) => string | undefined, short = false) => ({ field: 'lotValue',
      headerName: short ? t('gi.valueShort') : label, description: label, width: short ? 118 : 160,
      align: 'right' as const, headerAlign: 'right' as const, sortable: false,
      valueGetter: (_: unknown, row: { unitCost?: string }) => { const q = quantity(row as never); return q && Number(q) ? issueValueExact([{ quantity: q, unitCost: row.unitCost }]) : null; },
      valueFormatter: (value: bigint | null) => vnd(value) }),
  };
}

function ReceiptReference({ row, tabIndex, unavailable }: { row: GiReceiptReference; tabIndex: number; unavailable?: boolean }) {
  return unavailable ? <Unavailable label={row.goodsReceiptNumber ?? '—'} /> : <GridText value={row.goodsReceiptNumber ?? '—'} tabIndex={tabIndex}
    to={row.goodsReceiptId ? '/goods-receipts/' + row.goodsReceiptId : undefined} />;
}

/** F03/F07: a pick that is no longer available stays listed, marked as an error. */
function Unavailable({ label }: { label: string }) {
  const { t } = useTranslation();
  return <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', height: '100%', color: 'error.main' }}>
    <Tooltip title={t('gi.serialUnavailableTag')}><ErrorOutline fontSize="small" aria-label={t('gi.serialUnavailableTag')} /></Tooltip>
    <Typography variant="body2" color="error" noWrap>{label}</Typography>
  </Stack>;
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

export function LotPicker({ girLineId, warehouseId, quantity, uom, value, savedLots, mismatch, onChange, onAvailability, disabled, focusRequest, valueLabel }: {
  girLineId: number; warehouseId: number; quantity: number; uom: string; value: LotPick; mismatch: boolean;
  savedLots?: Pick<AvailableLot, 'inventoryLotId' | 'goodsReceiptNumber' | 'receivedAt' | 'unitCost'>[];
  /** GI.VIEW_PRICE: header of the estimated value column. */ valueLabel?: string;
  onChange: (v: LotPick) => void; disabled?: boolean;
  onAvailability: (lineId: number, warehouseId: number, lots: AvailableLot[]) => void;
  focusRequest?: object;
}) {
  const { t, i18n } = useTranslation();
  const lots = useQuery({ queryKey: ['gi-lots', girLineId, warehouseId],
    queryFn: () => api<AvailableLot[]>('/goods-issue-request-lines/' + girLineId + '/available-lots?warehouseId=' + warehouseId) });
  const root = useAllocationFocus(focusRequest, lots.isSuccess);
  const cost = useCostColumns();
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
      receivedAt: reference?.receivedAt ?? '', receivedQuantity: '0', availableQuantity: '0', unitCost: reference?.unitCost });
  }
  return <Stack spacing={1} ref={root} data-fill-grow sx={fillColumn}>
    <Typography variant="body2" color={mismatch ? 'error' : 'text.secondary'} role={mismatch ? 'alert' : undefined}>
      {t(mismatch ? 'gi.lotMismatch' : 'gi.lotHint', { quantity: formatQuantity(quantity, i18n.language), uom })}
    </Typography>
    <ErrorAlert error={lots.error} />
    <DataTable aria-label={t('gi.lots')} rows={[...visible.values()]} getRowId={lot => lot.inventoryLotId} hideFooter fill
      loading={lots.isFetching} emptyHint={t('gi.noLot')} error={lots.error}
      columns={[
        { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 135,
          renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex}
            unavailable={Number(value[row.inventoryLotId] ?? 0) > Number(row.availableQuantity)} /> },
        { field: 'availableQuantity', headerName: t('gi.available'), width: valueLabel ? 112 : 155, align: 'right', headerAlign: 'right',
          valueFormatter: value => formatQuantity(value, i18n.language) + ' ' + uom },
        { field: 'issueQuantity', headerName: t('gi.lotQuantity'), width: valueLabel ? 108 : 165, align: 'right', headerAlign: 'right',
          sortable: false, renderCell: ({ row }) => <Stack sx={{ justifyContent: 'center', height: '100%', width: '100%' }}>
            <QuantityInput grid size="small" disabled={disabled} value={value[row.inventoryLotId] ?? ''} allowZero
              inputLabel={t('gi.lotQuantity') + ' ' + row.goodsReceiptNumber} max={num(row.availableQuantity)}
              overText={t('gi.lotShort')} onChange={quantity => onChange({ ...value, [row.inventoryLotId]: quantity })} />
          </Stack> },
        ...(valueLabel ? [cost.unitCost, cost.value(valueLabel, (row: AvailableLot) => value[row.inventoryLotId], true)] : []),
      ]} />
  </Stack>;
}

export function SerialPicker({ girLineId, warehouseId, max, value, saved = [], onChange, disabled, focusRequest, priced }: {
  girLineId: number; warehouseId: number; max: number; value: Serial[];
  /** F05: SNs of the saved document, listed first; changes only when the editor reopens after a successful Save. */ saved?: Serial[]; onChange: (v: Serial[]) => void; disabled?: boolean; focusRequest?: object;
  /** GI.VIEW_PRICE: show the unit cost of each serial's lot. */ priced?: boolean;
}) {
  const { t } = useTranslation();
  const cost = useCostColumns();
  const [keyword, setKeyword] = useState('');
  const [invalidScan, setInvalidScan] = useState(false);
  const root = useAllocationFocus(focusRequest, true);
  const options = useQuery({
    queryKey: ['serials', girLineId, warehouseId],
    queryFn: () => api<Serial[]>('/goods-issue-request-lines/' + girLineId + '/available-serials?warehouseId=' + warehouseId),
  });
  const selected = useMemo(() => new Set(value.map(serial => serial.goodsReceiptDetailId)), [value]);
  // F06: an unavailable SN stays checked so the user can see and fix it, but never counts toward the quantity.
  const valid = value.filter(serial => !serial.unavailable).length;
  const available = useMemo(() => new Set((options.data ?? []).map(serial => serial.goodsReceiptDetailId)), [options.data]);
  // F05 Stable Row Selection: saved SNs first, then the offered ones in API order; checking a row never moves it.
  const all = useMemo(() => [...new Map([...saved, ...(options.data ?? []), ...value].map(serial => [serial.goodsReceiptDetailId, serial])).values()],
    [saved, value, options.data]);
  const search = keyword.trim().toLocaleLowerCase();
  const rows = all.filter(serial => serial.serialNumber.toLocaleLowerCase().includes(search));
  const toggle = (serial: Serial) => {
    if (selected.has(serial.goodsReceiptDetailId)) {
      onChange(value.filter(item => item.goodsReceiptDetailId !== serial.goodsReceiptDetailId));
    } else if (available.has(serial.goodsReceiptDetailId) && valid < max) {
      onChange([...value, serial]);
    }
  };
  return <Stack spacing={1} ref={root} data-fill-grow sx={fillColumn}>
    <Stack component="form" onSubmit={event => {
      event.preventDefault();
      if (!search || disabled) return;
      const serial = (options.data ?? []).find(item => item.serialNumber.toLocaleLowerCase() === search);
      if (!serial || (!selected.has(serial.goodsReceiptDetailId) && valid >= max)) { setInvalidScan(true); return; }
      if (!selected.has(serial.goodsReceiptDetailId)) toggle(serial);
      setInvalidScan(false);
      setKeyword('');
    }}>
      <SearchInput label={t('gi.searchSerial')} placeholder={t('gi.serials', { selected: valid, max })}
        value={keyword} onChange={next => { setKeyword(next); setInvalidScan(false); }} sx={{ width: 300, maxWidth: '100%' }} />
    </Stack>
    {invalidScan && <Typography role="alert" variant="body2" color="error">{t('gi.serialScanError')}</Typography>}
    <ErrorAlert error={options.error} />
    <DataTable aria-label={t('searchFields.serial')} rows={rows} getRowId={row => row.goodsReceiptDetailId} fill
      loading={options.isFetching} error={options.error}
      emptyHint={t('gi.noSerial')} columns={[
        { field: 'selected', headerName: t('gi.selectSerial'), width: 120, sortable: false, renderCell: ({ row, tabIndex }) =>
          <Checkbox checked={selected.has(row.goodsReceiptDetailId)} tabIndex={tabIndex}
            disabled={disabled || (!selected.has(row.goodsReceiptDetailId) && valid >= max)}
            slotProps={{ input: { 'aria-label': t('gi.selectSerial') + ' ' + row.serialNumber } }} onChange={() => toggle(row)} /> },
        { field: 'serialNumber', headerName: 'SN', flex: 1, minWidth: 140,
          renderCell: ({ row, tabIndex }) => row.unavailable ? <Unavailable label={row.serialNumber} /> : <GridText value={row.serialNumber} tabIndex={tabIndex} /> },
        { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 155,
          renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} /> },
        ...(priced ? [cost.unitCost] : []),
      ]} />
  </Stack>;
}

export function GiSavedAllocation({ line, valueLabel }: { line: GiDetail['lines'][number]; /** GI.VIEW_PRICE: header of the value column. */ valueLabel?: string }) {
  const { t, i18n } = useTranslation();
  const cost = useCostColumns();
  const [search, setSearch] = useState('');
  if (!line.isSerialTracked) return <DataTable rows={line.lots} getRowId={lot => lot.inventoryLotId} fill
    emptyHint={t('gi.noAllocationLines')} columns={[
      { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 150,
        renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} unavailable={row.unavailable} /> },
      { field: 'quantity', headerName: t('gi.issueQuantity'), width: 150, align: 'right', headerAlign: 'right',
        valueFormatter: value => formatQuantity(value, i18n.language) + ' ' + line.uom },
      ...(valueLabel ? [cost.unitCost, cost.value(valueLabel, (row: { quantity: string }) => row.quantity)] : []),
    ]} />;
  const keyword = search.trim().toLocaleLowerCase();
  return <Stack spacing={1} data-fill-grow sx={fillColumn}>
    <SearchInput label={t('gi.searchSavedSerial')} value={search} onChange={setSearch} />
    <DataTable rows={line.serials.filter(serial => serial.serialNumber.toLocaleLowerCase().includes(keyword))}
      getRowId={serial => serial.goodsReceiptDetailId} fill emptyHint={t('gi.noSerial')} columns={[
        { field: 'serialNumber', headerName: 'SN', flex: 1, minWidth: 140,
          renderCell: ({ row }) => row.unavailable ? <Unavailable label={row.serialNumber} /> : row.serialNumber },
        { field: 'goodsReceiptNumber', headerName: t('gr.number'), flex: 1, minWidth: 145,
          renderCell: ({ row, tabIndex }) => <ReceiptReference row={row} tabIndex={tabIndex} /> },
        ...(valueLabel ? [cost.unitCost] : []),
      ]} />
  </Stack>;
}
