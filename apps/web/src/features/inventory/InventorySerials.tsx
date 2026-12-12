import type { GridColDef } from '@mui/x-data-grid';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { GridText } from '../../shared/components';
import { InventoryList } from './InventoryList';

interface SerialRow {
  id: number;
  serialNumber: string;
  serialStatus: 'IN_STOCK' | 'RESERVED';
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  productId: number;
  partNumber: string;
  productName: string;
  lotId: number;
  goodsReceiptId: number;
  goodsReceiptNumber: string;
}

export function InventorySerials() {
  const { t } = useTranslation();
  const location = useLocation();
  const columns: GridColDef<SerialRow>[] = [
    { field: 'serialNumber', headerName: 'SN', width: 186,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex}
        to={`/inventory-transactions?view=serials&warehouseId=${p.row.warehouseId}&productId=${p.row.productId}&lotId=${p.row.lotId}&serialId=${p.row.id}`} /> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 150,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex}
        to={`/inventory?view=lots&warehouseId=${p.row.warehouseId}&productId=${p.row.productId}&lotId=${p.row.lotId}`} /> },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 160,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 150,
      valueGetter: (_value, row) => `${row.warehouseCode} · ${row.warehouseName}`,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'serialStatus', headerName: t('inventory.serialStatus'), width: 140,
      valueFormatter: (_value, row) => t(`inventory.serialStates.${row.serialStatus}`) },
    { field: 'goodsReceiptNumber', headerName: t('lots.goodsReceipt'), width: 165,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} to={`/goods-receipts/${p.row.goodsReceiptId}`} /> },
    { field: 'lookup', headerName: t('nav.serialLookup'), width: 140, sortable: false,
      renderCell: p => <GridText value={t('nav.serialLookup')} tabIndex={p.tabIndex}
        to={`/serial-lookup?serialId=${p.row.id}`} linkState={{ inventoryBack: location.pathname + location.search }} /> },
  ];
  return <InventoryList serials path="/inventories/serials" tableId="inventorySerials"
    searchHint={t('inventory.searchSerials')} emptyHint={t('inventory.emptySerials')} columns={columns} />;
}
