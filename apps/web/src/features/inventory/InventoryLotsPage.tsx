import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GridColDef } from '@mui/x-data-grid';
import { Box, Stack, Tooltip } from '@mui/material';
import { useMe } from '../identity';
import { NavContext } from '../../shared/navigation';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import History from '@mui/icons-material/History';
import { fmtDate } from '../../shared/utils/format';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { GridText } from '../../shared/components';
import { ReadOnlyDocumentDialog } from '../../shared/components/ReadOnlyDocumentDialog';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { InventoryList, quantityColumn } from './InventoryList';
import { LineTraceButton } from '../../shared/components/DocumentTrace';
import { rowActionColumn } from '../../shared/components/RowActionMenu';
import { InventoryInformation, InventoryInformationHistory } from './InventoryInformationDialog';

export interface LotRow {
  id: number; warehouseId: number; warehouseCode: string; warehouseName: string;
  productId: number; partNumber: string; productName: string; isSerialTracked: boolean;
  sourceSalesContractId: number | null; sourceSalesContractNumber: string | null; ownerUserId: number | null; ownerName: string | null;
  goodsReceiptId: number; goodsReceiptNumber: string; approvedAt: string;
  receivedQuantity: string; onHandQuantity: string; reservedQuantity: string; availableQuantity: string;
  serialsInStock: number | null; serialsReserved: number | null; serialsIssued: number | null;
  currencyCode?: string | null; unitPrice?: string | null; exchangeRate?: string | null;
  receiptUnitPriceVnd?: string | null; stockValue?: string | null;
}

export function InventoryLotsPage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useMe();
  const open = useContext(NavContext);
  const [information, setInformation] = useState<{ row: LotRow; mode: 'information' | 'history' } | null>(null);
  const [detail, setDetail] = useState<LotRow | null>(null);
  const can = (permission: string) => Boolean(me?.permissions.includes(permission));
  const locale = i18n.language;
  const money = (value: string | null | undefined) => formatDocumentAmount(value, 0, locale);
  const actions = rowActionColumn<LotRow>(t('common.actions'), row => [
    { key: 'information', label: t('inventory.info.title'), icon: InfoOutlined, group: 'view',
      onClick: () => setInformation({ row, mode: 'information' }) },
    { key: 'history', label: t('inventory.info.history'), icon: History, group: 'view',
      onClick: () => setInformation({ row, mode: 'history' }) },
  ], row => `${row.partNumber} · ${row.goodsReceiptNumber}`);
  const columns: GridColDef<LotRow>[] = [
    { field: 'partNumber', headerName: t('product.partNumber'), width: 144,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} to={p.row.isSerialTracked
        ? `/inventory?view=serials&warehouseId=${p.row.warehouseId}&productId=${p.row.productId}&lotId=${p.row.id}`
        : undefined} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 175,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 85,
      renderCell: p => <Tooltip title={p.row.warehouseName} describeChild><span tabIndex={p.tabIndex}>{p.value}</span></Tooltip> },
    {
      field: 'goodsReceiptNumber', headerName: t('lots.goodsReceipt'), width: 158,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex}
        trailing={<LineTraceButton entry="LOT" id={p.row.id} compact tabIndex={p.tabIndex}
          partNumber={p.row.partNumber} productName={p.row.productName} reference={p.row.goodsReceiptNumber} />}
        to={`/goods-receipts/${p.row.goodsReceiptId}`} />,
    },
    quantityColumn('onHandQuantity', t('inventory.onHand'), locale),
    quantityColumn('reservedQuantity', t('inventory.reserved'), locale),
    quantityColumn('availableQuantity', t('inventory.available'), locale),
    quantityColumn('receivedQuantity', t('lots.received'), locale),
    { field: 'history', headerName: t('inventory.history.lookup'), width: 115, sortable: false,
      renderCell: p => <GridText value={t('inventory.history.lookup')} tabIndex={p.tabIndex}
        to={`/inventory-transactions?warehouseId=${p.row.warehouseId}&productId=${p.row.productId}&lotId=${p.row.id}`} /> },
    {
      field: 'sourceSalesContractNumber', headerName: t('lots.sourceContract'), width: 148,
      renderCell: p => {
        const id = p.row.sourceSalesContractId;
        return <GridText value={p.value ?? '—'} tabIndex={p.tabIndex}
          onActivate={id != null && can('SALES_CONTRACT.VIEW') ? () => open('salesContracts', id) : undefined} />;
      },
    },
    { field: 'ownerName', headerName: t('lots.sourceSales'), width: 148,
      renderCell: p => <GridText value={p.value ?? '—'} tabIndex={p.tabIndex} /> },
    { field: 'approvedAt', headerName: t('lots.approvedAt'), width: 165, valueFormatter: fmtDate },
    {
      field: 'serialsInStock', headerName: t('lots.serials'), width: 160, sortable: false,
      valueGetter: (_v, r) => r.isSerialTracked
        ? t('lots.serialStates', { inStock: r.serialsInStock, reserved: r.serialsReserved, issued: r.serialsIssued }) : '—',
    },
    { ...actions, renderCell: params => params.row.isSerialTracked ? null : actions.renderCell?.(params) },
  ];
  const decimal = (value: string | null | undefined) => formatDocumentAmount(value, value?.split('.')[1]?.length ?? 0, locale);
  return <>
    <InventoryList lots path="/inventories/lots" tableId="inventoryLots"
      searchHint={t('inventory.searchLots')} emptyHint={t('lots.empty')} columns={columns}
      priceColumnIndex={7} priceColumn={{
        field: 'stockValue', headerName: t('inventory.stockValue'), width: 210, sortable: false,
        align: 'right', headerAlign: 'right',
        renderCell: p => <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <GridText value={money(p.value)} tabIndex={p.tabIndex} onActivate={() => setDetail(p.row)} />
        </Box>,
      }} />
    {detail && can('INVENTORY.VIEW_PRICE') && <ReadOnlyDocumentDialog title={t('inventory.lotFinance')} onClose={() => setDetail(null)}>
      <GridText value={`${detail.partNumber} · ${detail.goodsReceiptNumber}`} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <ReadOnlyField label={t('inventory.sourceUnitPrice')}
          value={detail.unitPrice == null ? '—' : `${decimal(detail.unitPrice)} ${detail.currencyCode}`} />
        <ReadOnlyField label={t('inventory.exchangeRate')} value={decimal(detail.exchangeRate)} />
      </Stack>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <ReadOnlyField label={t('inventory.receiptUnitPrice')} value={money(detail.receiptUnitPriceVnd)} />
        <ReadOnlyField label={t('inventory.stockValue')} value={money(detail.stockValue)} />
      </Stack>
    </ReadOnlyDocumentDialog>}
    {information && (information.mode === 'information' ? <InventoryInformation
      target={{ kind: 'lots', id: information.row.id }} dialog={{
        reference: `${information.row.partNumber} · ${information.row.goodsReceiptNumber}`,
        onClose: () => setInformation(null),
      }} /> : <InventoryInformationHistory target={{ kind: 'lots', id: information.row.id }}
      reference={`${information.row.partNumber} · ${information.row.goodsReceiptNumber}`} onClose={() => setInformation(null)} />)}
  </>;
}
