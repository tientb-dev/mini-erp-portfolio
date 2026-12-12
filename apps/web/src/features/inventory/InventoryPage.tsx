import type { GridColDef } from '@mui/x-data-grid';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { GridText } from '../../shared/components';
import { formatDocumentAmount } from '../../shared/utils/document-money';
import { InventoryList, quantityColumn } from './InventoryList';
import { InventoryLotsPage } from './InventoryLotsPage';
import { InventorySerials } from './InventorySerials';

export interface InventoryRow {
  id: number;
  warehouse: { id: number; code: string; name: string };
  product: { id: number; partNumber: string; name: string; uom: string };
  onHandQuantity: string;
  reservedQuantity: string;
  availableQuantity: string;
  stockValue?: string | null;
}

export function InventoryPage() {
  const [params] = useSearchParams();
  if (params.get('view') === 'serials') return <InventorySerials />;
  return params.get('view') === 'lots' ? <InventoryLotsPage /> : <InventorySummary />;
}

function InventorySummary() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const locale = i18n.language;
  const columns: GridColDef<InventoryRow>[] = [
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 148,
      valueGetter: (_v, row) => `${row.warehouse.code} · ${row.warehouse.name}`,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'partNumber', headerName: t('product.partNumber'), width: 154, valueGetter: (_v, row) => row.product.partNumber,
      renderCell: p => {
        const target = new URLSearchParams({ view: 'lots', warehouseId: String(p.row.warehouse.id), productId: String(p.row.product.id) });
        const size = params.get('size');
        if (size) target.set('size', size);
        return <GridText value={p.value} to={`/inventory?${target}`} tabIndex={p.tabIndex} />;
      } },
    { field: 'productName', headerName: t('product.name'), flex: 1, minWidth: 160, valueGetter: (_v, row) => row.product.name,
      renderCell: p => <GridText value={p.value} tabIndex={p.tabIndex} /> },
    { field: 'uom', headerName: t('product.uom'), width: 75, valueGetter: (_v, row) => row.product.uom },
    quantityColumn('onHandQuantity', t('inventory.onHand'), locale),
    quantityColumn('reservedQuantity', t('inventory.reserved'), locale),
    quantityColumn('availableQuantity', t('inventory.available'), locale),
    { field: 'history', headerName: t('inventory.history.lookup'), width: 115, sortable: false,
      renderCell: p => <GridText value={t('inventory.history.lookup')} tabIndex={p.tabIndex}
        to={`/inventory-transactions?warehouseId=${p.row.warehouse.id}&productId=${p.row.product.id}`} /> },
  ];
  return <InventoryList path="/inventories" tableId="inventory"
    searchHint={t('inventory.search')} emptyHint={t('inventory.empty')}
    columns={columns} priceColumnIndex={7}
    priceColumn={{
      field: 'stockValue', headerName: t('inventory.stockValue'), width: 210, sortable: false,
      align: 'right', headerAlign: 'right', valueFormatter: value => formatDocumentAmount(value, 0, locale),
    }} />;
}
