import type { GridColDef } from '@mui/x-data-grid';
import { Tooltip } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { GridText } from '../../shared/components';
import { formatQuantity } from '../../shared/utils/quantity';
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
}

const time = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});

export function InventoryTransactionsPage() {
  const { t, i18n } = useTranslation();
  const columns: GridColDef<TransactionRow>[] = [
    { field: 'createdAt', headerName: t('inventory.history.time'), width: 145, valueFormatter: value => time.format(new Date(value)) },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 91,
      renderCell: p => <Tooltip title={p.row.warehouseName} describeChild><span tabIndex={p.tabIndex}>{p.value}</span></Tooltip> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 148,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 140,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'movementType', headerName: t('inventory.history.type'), width: 115,
      valueFormatter: value => t(value === 'IN' ? 'inventory.history.IN' : 'inventory.history.OUT') },
    {
      ...quantityColumn('quantity', t('inventory.history.quantity'), i18n.language),
      valueFormatter: (value, row) => `${row.movementType === 'IN' ? '+' : '−'}${formatQuantity(value, i18n.language)}`,
    },
    { field: 'uom', headerName: t('product.uom'), width: 72, sortable: false },
    { field: 'documentNumber', headerName: t('inventory.history.document'), width: 170,
      renderCell: p => {
        const { documentId, sourceDocumentType } = p.row;
        const path = sourceDocumentType === 'GR' ? 'goods-receipts' : 'goods-issues';
        return <GridText value={p.value} to={`/${path}/${documentId}`} tabIndex={p.tabIndex} />;
      } },
  ];
  return <InventoryList history path="/inventories/transactions" tableId="inventoryTransactions"
    searchHint={t('inventory.search')} emptyHint={t('inventory.history.empty')} columns={columns} />;
}
