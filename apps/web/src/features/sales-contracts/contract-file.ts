import { api, apiResponse } from '../../services/api-client';

/** Current contract file of a HĐ (OA6.2): a Common dossier file, one per contract. */
export type ContractFile = { id: number; name: string; mediaType: string; size: number };

/** Stages a file under `session`; the HĐ save claims it (`fileId` + `fileSession`). */
export function stageContractFile(session: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return api<ContractFile>(`/sales-contracts/file-staging/${session}`, { method: 'POST', body: form });
}

export async function downloadContractFile(contractId: number, file: { id: number; name: string }) {
  const url = URL.createObjectURL(await (await apiResponse(`/sales-contracts/${contractId}/files/${file.id}`)).blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
