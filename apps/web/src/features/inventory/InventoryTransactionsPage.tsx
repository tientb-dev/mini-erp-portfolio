import type { GridColDef } from '@mui/x-data-grid';
import { Tooltip } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router-dom';
import { GridText } from '../../shared/components';
import { formatQuantity } from '../../shared/utils/quantity';
import { fmtDateIn } from '../../shared/utils/format';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { InventoryList, quantityColumn } from './InventoryList';

interface TransactionRow {
  id: number;
  createdAt: string;
  warehouseCode: string;
  warehouseName: string;
  partNumber: string;
  productName: string;
  movementType: 'IN' | 'OUT';
  quantity: string;
  uom: string;
  sourceDocumentType: 'GR' | 'GI';
  documentNumber: string;
  documentId: number;
  warehouseId: number;
  productId: number;
  lotId?: number;
  serialId?: number;
  serialNumber?: string;
  serialStatus?: 'IN_STOCK' | 'RESERVED' | 'ISSUED';
  /** INV5.5: only with INVENTORY.VIEW_PRICE (the API omits it otherwise). */
  transactionValue?: string | null;
}

export function InventoryTransactionsPage() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const location = useLocation();
  const serials = params.get('view') === 'serials' || params.has('serialId');
  const serialColumns: GridColDef<TransactionRow>[] = [
    { field: 'serialNumber', headerName: 'SN', width: 125,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex}
        to={p.row.serialId ? `/serial-lookup?serialId=${p.row.serialId}` : undefined}
        linkState={{ inventoryBack: location.pathname + location.search }} /> },
    { field: 'serialStatus', headerName: t('inventory.currentSerialStatus'), width: 164,
      valueFormatter: (_value, row) => row.serialStatus ? t(`inventory.serialStates.${row.serialStatus}`) : '' },
  ];
  const columns: GridColDef<TransactionRow>[] = [
    ...(serials ? serialColumns : []),
    { field: 'createdAt', headerName: t('inventory.history.time'), width: serials ? 142 : 145, valueFormatter: value => fmtDateIn(value, 'Asia/Ho_Chi_Minh') },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: serials ? 64 : 91,
      renderCell: p => <Tooltip title={p.row.warehouseName} describeChild><span tabIndex={p.tabIndex}>{p.value}</span></Tooltip> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: serials ? 123 : 148,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} to={serials
        ? `/inventory?view=lots&warehouseId=${p.row.warehouseId}&productId=${p.row.productId}&lotId=${p.row.lotId}` : undefined} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: serials ? 120 : 140,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'movementType', headerName: t('inventory.history.type'), width: serials ? 94 : 115,
      valueFormatter: value => t(value === 'IN' ? 'inventory.history.IN' : 'inventory.history.OUT') },
    {
      ...quantityColumn('quantity', t('inventory.history.quantity'), i18n.language),
      width: serials ? 85 : 100,
      valueFormatter: (value, row) => `${row.movementType === 'IN' ? '+' : '−'}${formatQuantity(value, i18n.language)}`,
    },
    ...(!serials ? [{ field: 'uom', headerName: t('product.uom'), width: 72, sortable: false }] : []),
    { field: 'documentNumber', headerName: t('inventory.history.document'), width: serials ? 165 : 170,
      renderCell: p => {
        const { documentId, sourceDocumentType } = p.row;
        const path = sourceDocumentType === 'GR' ? 'goods-receipts' : 'goods-issues';
        return <GridText value={p.value} to={`/${path}/${documentId}`} tabIndex={p.tabIndex} />;
      } },
  ];
  return <InventoryList history serials={serials} path="/inventories/transactions"
    tableId={serials ? 'inventorySerialTransactions' : 'inventoryTransactions'}
    searchHint={t(serials ? 'inventory.searchSerials' : 'inventory.search')}
    emptyHint={t('inventory.history.empty')} columns={columns} priceColumnIndex={columns.length - 1} priceColumn={{
      field: 'transactionValue', headerName: t('inventory.history.value'), description: t('inventory.history.valueHint'), width: 120, sortable: false, align: 'right', headerAlign: 'right',
      valueFormatter: (value: string | null) => formatDocumentAmount(value, 0, i18n.language),
    }} />;
}
