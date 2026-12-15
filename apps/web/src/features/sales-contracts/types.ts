import type { ContractFile } from './contract-file';
import { pagePath } from '../../shared/navigation';

/** List row (OA6.5a projection). */
export interface ScRow {
  actionPermissions?: string[];
  id: number; documentNumber: string; externalNumber: string | null; name: string; status: string; version: number;
  customerId: number; customerName: string; contractDate: string; expectedDeliveryDate: string | null; createdAt: string;
  lineCount: number; responsibleSalesUserId: number; responsibleSalesName: string | null;
  /** Hủy chứng từ from the list (backend rule shared with the detail, COMMON-ROW-ACTION-001). */ canCancel?: boolean;
}
/** A line as the contract states it (S05: no catalog id); UoM from the catalog. */
export interface ScLine {
  id: number; itemCode: string; itemName: string; itemDescription: string | null; note: string | null;
  unitOfMeasureId: number; uomName: string; uomCode: string; quantity: string;
}
export interface ScDetail extends Omit<ScRow, 'lineCount'> {
  description: string | null; customerCode: string;
  responsibleSalesEligible?: boolean | null; responsiblePmEligible?: boolean | null;
  responsiblePmUserId: number | null; responsiblePmName: string | null;
  createdBy: number; createdByName: string; updatedAt: string | null; updatedByName: string | null;
  ownerOrgUnitId: number | null; ownerOrgUnitName: string | null;
  contractFile: ContractFile | null; lines: ScLine[];
  canCancel: boolean; cancelBlockedReason: 'NOT_ALLOWED' | 'INVALID_STATUS' | 'SALES_CONTRACT_IN_USE' | null; canCreatePr: boolean;
}

export const SC_LIST = pagePath('salesContracts');
// The list keeps its search/filter/sort/page in the URL; Back from a detail returns to the last one seen.
let lastListSearch = '';
export const rememberListSearch = (search: string) => { lastListSearch = search; };
export const listUrl = () => `${SC_LIST}${lastListSearch}`;
