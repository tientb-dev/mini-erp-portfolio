import { PrList } from './PrList';
/** PR, PO and GRR share one detail layout (DocDetailView); only the create form and a few header fields differ. Lists: PrList, PoList, GrrList. */
import { DocConfig } from './types';
import { ReceiptStatusChip } from './ReceiptStatusChip';
import { useLocation, useNavigate, Navigate } from 'react-router-dom';
import { useMe } from '../identity';
import { DocDetailView } from './DocDetailView';
import type { CreatePoState } from './CreatePoPage';
import { PoList } from './PoList';
import { GrrList } from './GrrPages';

const SOURCE_LIST = '/purchase-orders?eligibleFor=GRR';

const PR: DocConfig = {
  key: 'pr', perm: 'PR', path: 'purchase-requisitions',
  fields: (d, t) => [[t('gir.salesContract'), [d.salesContractNumber, d.customerName].filter(Boolean).join(" · ")], [t('pr.category'), t(`category.${String(d.category)}`)]],
};
const PO: DocConfig = {
  key: 'po', perm: 'PO', path: 'purchase-orders',
  fields: (d, t) => [[t('po.supplier'), String(d.supplierName)], [t('po.receiptStatus'), <ReceiptStatusChip key="receipt" status={String(d.receiptStatus)} />]],
};
const GRR: DocConfig = {
  key: 'grr', perm: 'GRR', path: 'goods-receipt-requests',
  fields: (d, t) => [[t('gr.po'), `${String(d.poNumber)}: ${String(d.supplierName)}`], [t('inventory.warehouse'), String(d.warehouseCode)]],
};

export function PurchaseRequisitionsPage({ initialId }: { initialId?: number }) {
  const { search } = useLocation();
  const navigate = useNavigate();
  const me = useMe();
  if (initialId === undefined) return <PrList />;
  // Without PR.VIEW there is no list to return to: go back to where the PR was opened from.
  return <DocDetailView key={initialId} cfg={PR} id={initialId} onBack={() => me.data?.permissions.includes('PR.VIEW')
    ? navigate(`/purchase-requisitions${search}`) : navigate(-1)} />;
}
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
