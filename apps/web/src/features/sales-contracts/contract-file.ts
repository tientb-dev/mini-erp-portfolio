import { api, apiResponse } from '../../services/api-client';
import { downloadFile, openFile } from '../../shared/utils/file-open';

/** Current contract file of a HĐ (OA6.2): a Common dossier file, one per contract. */
export type ContractFile = { id: number; name: string; mediaType: string; size: number };

/** Stages a file under `session`; the HĐ save claims it (`fileId` + `fileSession`). */
export function stageContractFile(session: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return api<ContractFile>(`/sales-contracts/file-staging/${session}`, { method: 'POST', body: form });
}

const contractFileBlob = async (contractId: number, fileId: number) =>
  (await apiResponse(`/sales-contracts/${contractId}/files/${fileId}`)).blob();

export const downloadContractFile = (contractId: number, file: { id: number; name: string }) =>
  downloadFile(file.name, () => contractFileBlob(contractId, file.id));

/** Name click: PDF/images open in a new tab, other files download (UAT R05). */
export const openContractFile = (contractId: number, file: { id: number; name: string }) =>
  openFile(file.name, () => contractFileBlob(contractId, file.id));

export const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
