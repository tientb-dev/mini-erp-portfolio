import type { DocLine } from './types';
import type { PickerProduct } from '../../shared/components/ProductPicker';
import { trimDecimal } from '../../shared/utils/format';
import { quantityIssue } from '../../shared/utils/quantity';

export interface ContractLine {
  id: number; itemCode: string; itemName: string; itemDescription?: string; quantity: string;
}
export interface PrLine {
  key: string; id?: number; productId?: number | null; temporaryProductId?: number | null;
  partNumber: string; productName: string; requirementDescription: string;
  brandId?: number | null; brandName?: string; supplierId?: number | null; supplierName?: string;
  unitOfMeasureId?: number | null; uom: string; quantity: string; unitPrice: string; isSerialTracked?: boolean;
  taxRateId?: number | null; taxRate: string; salesContractLineId?: number | null; ref: string;
  subtotal?: string | null; taxAmount?: string | null; total?: string | null;
}
type CommercialLine = Omit<PrLine, 'key' | 'id'>;
export function fromSavedPrLine(line: DocLine): PrLine {
  const saved: Partial<CommercialLine> = { ...line, ref: line.ref ?? undefined };
  return { ...saved, key: 'saved:' + line.id, id: line.id, partNumber: line.partNumber, productName: line.productName,
    requirementDescription: saved.requirementDescription ?? '', uom: line.uom ?? '', quantity: trimDecimal(line.quantity),
    unitPrice: trimDecimal(saved.unitPrice ?? '0'), taxRate: trimDecimal(saved.taxRate ?? ''),
    salesContractLineId: saved.salesContractLineId ?? line.sourceLineId, ref: line.ref ?? '' };
}
/** OA6.5a (S05): HĐ lines hold no catalog id, so the HĐ line is always mapped by the user (by line id). */
export function fromPickedProduct(item: PickerProduct): PrLine {
  return { key: crypto.randomUUID(), [item.source === 'main' ? 'productId' : 'temporaryProductId']: item.id,
    partNumber: item.code, productName: item.name, requirementDescription: item.description ?? '',
    brandId: item.brandId, brandName: item.brand, unitOfMeasureId: item.unitOfMeasureId, uom: item.uom ?? '', isSerialTracked: item.isSerialTracked,
    quantity: '1', unitPrice: '0', taxRate: '', salesContractLineId: null, ref: '' };
}
export const decimalInput = (value: string, places: number) => new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`).test(value);
export const positiveDecimal = (value: string) => /[1-9]/.test(value);
export function prLineErrors(line: PrLine, submit: boolean, salesGoods: boolean, sourceHidden = false) {
  const values: Partial<Record<keyof PrLine, string>> = {};
  if (submit && !line.brandId) values.brandId = 'required';
  if (submit && !line.unitOfMeasureId) values.unitOfMeasureId = 'required';
  const quantity = quantityIssue(line.quantity, line.isSerialTracked);
  if (quantity) values.quantity = quantity;
  if (!decimalInput(line.unitPrice, 4) || line.unitPrice.length > 1000 || (submit && !positiveDecimal(line.unitPrice))) values.unitPrice = submit ? 'positivePrice' : 'badPrice';
  if (submit && !line.taxRateId) values.taxRateId = 'required';
  if (submit && salesGoods && !line.salesContractLineId && !(sourceHidden && line.id)) values.salesContractLineId = 'required';
  return values;
}
