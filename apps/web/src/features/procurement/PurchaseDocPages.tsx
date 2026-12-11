import { PrList } from './PrList';
/** PR, PO and GRR share one list/detail layout (DocListPage/DocDetailView); only the create form and a few header fields differ. */
import { DocConfig } from './types';
import { DocListPage } from './DocListPage';
import { ReceiptStatusChip } from './ReceiptStatusChip';
import { useLocation, useNavigate, Navigate } from 'react-router-dom';
import { DocDetailView } from './DocDetailView';
import type { CreatePoState } from './CreatePoPage';
import { PoList } from './PoList';
import { GrrList } from './GrrPages';

const SOURCE_LIST = '/purchase-orders?eligibleFor=GRR';

const PR: DocConfig = {
  key: 'pr', perm: 'PR', path: 'purchase-requisitions',
  columns: (t) => [
    { field: 'salesContractNumber', headerName: t('gir.salesContract'), width: 160 },
    { field: 'customerName', headerName: t('sc.customer'), flex: 1, minWidth: 160 },
  ],
  fields: (d, t) => [[t('gir.salesContract'), [d.salesContractNumber, d.customerName].filter(Boolean).join(" · ")], [t('pr.category'), t(`category.${String(d.category)}`)]],
};
const PO: DocConfig = {
  key: 'po', perm: 'PO', path: 'purchase-orders',
  columns: (t) => [
    { field: 'supplierName', headerName: t('po.supplier'), flex: 1, minWidth: 180 },
    { field: 'receiptStatus', headerName: t('po.receiptStatus'), width: 170, renderCell: (p) => <ReceiptStatusChip status={String(p.value)} /> },
  ],
  fields: (d, t) => [[t('po.supplier'), String(d.supplierName)], [t('po.receiptStatus'), <ReceiptStatusChip key="receipt" status={String(d.receiptStatus)} />]],
};
const GRR: DocConfig = {
  key: 'grr', perm: 'GRR', path: 'goods-receipt-requests',
  columns: (t) => [
    { field: 'poNumber', headerName: t('gr.po'), width: 160 },
    { field: 'warehouseCode', headerName: t('inventory.warehouse'), width: 90 },
  ],
  fields: (d, t) => [[t('gr.po'), `${String(d.poNumber)}: ${String(d.supplierName)}`], [t('inventory.warehouse'), String(d.warehouseCode)]],
};

export const PurchaseRequisitionsPage = ({ initialId }: { initialId?: number }) => initialId === undefined ? <PrList /> : <DocListPage cfg={PR} initialId={initialId} />;
export function PurchaseOrdersPage({ initialId }: { initialId?: number }) {
  const { state, search } = useLocation();
  const navigate = useNavigate();
  if (initialId === undefined) return <PoList />;
  const initial = initialId === 0 ? state as CreatePoState | null : undefined;
  if (initialId === 0 && !initial?.lines?.length) return <Navigate to="/purchase-needs" replace />;
  return <DocDetailView key={initialId} cfg={PO} id={initialId} initialPo={initial ?? undefined}
    onBack={() => navigate(initialId === 0 ? '/purchase-needs' : `/purchase-orders${search}`)} />;
}
/**
 * INV2.6c/INV2.7: Create starts from "Tạo ĐNNK" on a List PO row (`/goods-receipt-requests/new?poId=`, COMMON-LIST-SOURCE-001);
 * View/Edit as PO (COMMON-DETAIL-PAGE-001). Create without a PO opens the List PO filtered to GRR sources.
 */
export function GoodsReceiptRequestsPage({ initialId }: { initialId?: number }) {
  const { search, key } = useLocation();
  const navigate = useNavigate();
  if (initialId === undefined) return <GrrList />;
  if (initialId === 0 && !new URLSearchParams(search).get('poId')) return <Navigate to={SOURCE_LIST} replace />;
  return <DocDetailView key={initialId} cfg={GRR} id={initialId}
    // Create goes back to the list it was opened from (filters kept); a direct link has no history entry to return to.
    onBack={() => initialId !== 0 ? navigate(`/goods-receipt-requests${search}`) : key !== 'default' ? navigate(-1) : navigate(SOURCE_LIST)} />;
}
