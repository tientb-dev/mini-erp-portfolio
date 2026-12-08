import { QUANTITY_PRECISION } from '../../shared/utils/quantity';
import { Link } from '@mui/material';
import type { GridColDef } from '@mui/x-data-grid';
import type { TFunction } from 'i18next';
import { Link as RouterLink } from 'react-router-dom';
import { api } from '../../services/api-client';
import { displayDocumentNumber } from '../../shared/components/DocumentNumericInput';
import { formatDocumentDate } from '../../shared/utils/document-date';

/** A DONE PR line with quantity left to order (po0-ba-specification §2). `prId` is set only when the user can read the PR. */
export interface PurchaseNeed {
  productId?: number | null; uomId?: number;
  id: number; prId: number | null; prNumber: string; itemType: 'MAIN' | 'TEMPORARY'; partNumber: string; productName: string;
  requirementDescription: string | null; brandId: number | null; brandName: string | null; uom: string;
  quantity: string; allocated: string; remaining: string; unitPrice: string;
  currencyId: number; currencyCode: string; decimalPlaces: number; requiredDate: string | null;
  supplierId: number | null; supplierName: string | null;
  taxRateId?: number | null; taxRate?: string | null;
}

export const NEEDS_KEY = ['purchase-needs'];
export const fetchNeeds = () => api<PurchaseNeed[]>('/purchase-needs');

export const matchesNeed = (row: PurchaseNeed, keyword: string) => !keyword
  || [row.prNumber, row.partNumber, row.productName, row.requirementDescription ?? '', row.brandName ?? '']
    .some(value => value.toLocaleLowerCase().includes(keyword));

/** Needs-list columns, shared by the full page and the PO "Thêm hàng" popup. */
export function needColumns(t: TFunction, locale: string): GridColDef<PurchaseNeed>[] {
  const qty = (value: string) => displayDocumentNumber(value, locale, QUANTITY_PRECISION, true);
  return [
    { field: 'prNumber', headerName: t('needs.prNumber'), width: 170,
      renderCell: ({ row }) => row.prId ? <Link component={RouterLink} to={`/purchase-requisitions/${row.prId}`}>{row.prNumber}</Link> : row.prNumber },
    { field: 'itemType', headerName: t('needs.itemType'), width: 96, valueFormatter: value => t(`needs.type.${String(value)}`) },
    { field: 'partNumber', headerName: t('needs.partNumber'), width: 150 },
    { field: 'productName', headerName: t('needs.productName'), flex: 1, minWidth: 200 },
    { field: 'requirementDescription', headerName: t('needs.requirement'), width: 170 },
    { field: 'brandName', headerName: t('needs.brand'), width: 130 },
    { field: 'uom', headerName: t('needs.uom'), width: 64 },
    { field: 'quantity', headerName: t('needs.quantity'), width: 110, align: 'right', headerAlign: 'right', valueFormatter: qty },
    { field: 'allocated', headerName: t('needs.allocated'), width: 120, align: 'right', headerAlign: 'right', valueFormatter: qty },
    { field: 'remaining', headerName: t('needs.remaining'), width: 130, align: 'right', headerAlign: 'right', valueFormatter: qty },
    { field: 'unitPrice', headerName: t('needs.unitPrice'), width: 150, align: 'right', headerAlign: 'right',
      valueGetter: (_, row) => displayDocumentNumber(row.unitPrice, locale, row.decimalPlaces, true) },
    { field: 'currencyCode', headerName: t('needs.currency'), width: 80 },
    { field: 'requiredDate', headerName: t('needs.requiredDate'), width: 120, valueFormatter: value => formatDocumentDate(String(value ?? ''), locale) },
  ];
}
