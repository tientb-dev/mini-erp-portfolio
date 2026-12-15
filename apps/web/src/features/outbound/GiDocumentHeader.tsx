import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { fmtDate } from '../../shared/utils/format';
import type { GiHeaderContext } from './types';

export function GiDocumentHeader({ source, requestId, requestNumber, warehouse, creator, createdAt, description, beside }: {
  source?: GiHeaderContext;
  requestId: number;
  requestNumber?: string;
  warehouse: ReactNode;
  creator?: string;
  createdAt?: string;
  description?: ReactNode;
  /** INV5.5: next to the finance panel every field takes 4 of 12 columns, as the PNK header does (GrrGeneral). */
  beside?: boolean;
}) {
  const { t } = useTranslation();
  const span = (wide: number) => beside ? 4 : wide;
  return <DocumentFormGrid compact>
    <DocumentFormCell span={span(3)}><ReadOnlyField label={t('gi.gir')} value={requestNumber}
      to={requestNumber ? '/goods-issue-requests/' + requestId : undefined} /></DocumentFormCell>
    <DocumentFormCell span={span(3)}><ReadOnlyField label={t('gir.salesContract')} value={source?.salesContractNumber}
      to={source?.salesContractId ? '/sales-contracts/' + source.salesContractId : undefined} /></DocumentFormCell>
    <DocumentFormCell span={span(6)}><ReadOnlyField label={t('gir.customer')} value={source?.customerName} /></DocumentFormCell>
    <DocumentFormCell span={span(3)}><ReadOnlyField label={t('nav.warehouseGroups')} value={source?.warehouseGroupName} /></DocumentFormCell>
    <DocumentFormCell span={span(3)}>{warehouse}</DocumentFormCell>
    <DocumentFormCell span={span(2)}><ReadOnlyField label={t('pr.category')} value={source?.category ? t('category.' + source.category) : undefined} /></DocumentFormCell>
    {createdAt && <>
      <DocumentFormCell span={span(2)}><ReadOnlyField label={t('gr.createdBy')} value={creator} /></DocumentFormCell>
      <DocumentFormCell span={span(2)}><ReadOnlyField label={t('gr.createdAt')} value={fmtDate(createdAt)} /></DocumentFormCell>
    </>}
    {description && <DocumentFormCell span={12}>{description}</DocumentFormCell>}
  </DocumentFormGrid>;
}
