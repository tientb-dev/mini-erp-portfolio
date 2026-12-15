import { useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, apiResponse } from '../../services/api-client';
import { formatDocumentDate, parseDocumentDate } from '../../shared/utils/document-date';
import { downloadFile, openFile } from '../../shared/utils/file-open';

export type DossierFile = { id: number; name: string };
type DossierType = { dossierTypeId: number; code: string; name: string; position: number };
export type PrDossierRow = DossierType & {
  hasPaper: boolean; issuedOn: string | null; issuer: string | null; note: string | null; version: number; file: DossierFile | null;
};
type DossierTemplate = { revision: string; rows: DossierType[]; canManage?: boolean };
type SavedDossier = { rows: PrDossierRow[]; canManage: boolean; supplements?: DossierFile[] };
type Editable = { hasPaper: boolean; date: string; issuer: string; note: string; file: DossierFile | null };
const paper = (row: PrDossierRow): Editable => ({
  hasPaper: row.hasPaper, date: formatDocumentDate(row.issuedOn ?? '', 'vi'), issuer: row.issuer ?? '', note: row.note ?? '', file: row.file,
});

export function usePrDossier(id: number, enabled: boolean, canCreateManage: boolean, type: 'pr' | 'po' | 'grr' | 'gr' | 'gir' | 'gi' = 'pr', ownerId?: number) {
  const [editing, setEditing] = useState<Map<number, Editable>>(new Map());
  const [working, setWorking] = useState<Set<number>>(new Set());
  const [template, setTemplate] = useState<DossierTemplate>();
  const [base, setBase] = useState<PrDossierRow[]>();
  const [added, setAdded] = useState<DossierFile[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const session = useRef<string | undefined>(undefined);
  const formId = useId();
  const qc = useQueryClient();
  const sessionKey = () => session.current ??= crypto.randomUUID();
  const basePath = { pr: '/purchase-requisitions', po: '/purchase-orders', grr: '/goods-receipt-requests',
    gr: '/goods-receipts', gir: '/goods-issue-requests', gi: '/goods-issues' }[type];
  const ownerParam = { po: 'ownerOrgUnitId', gr: 'grrId', gi: 'warehouseId' }[type as 'po' | 'gr' | 'gi'];
  const ownerQuery = ownerParam && ownerId ? `?${ownerParam}=${ownerId}` : '';
  const path = `${basePath}/${id}/dossier`;
  const queryKey = id ? [`${type}-dossier`, id] : [`${type}-dossier`, 0, formId, ownerQuery];
  const query = useQuery<SavedDossier | DossierTemplate>({ queryKey, enabled, staleTime: id ? 0 : Infinity,
    queryFn: () => id ? api<SavedDossier>(path) : api<DossierTemplate>(`${basePath}/catalog/dossier${ownerQuery}`) });
  const server = query.data && 'revision' in query.data ? query.data : undefined;
  const saved = query.data && !('revision' in query.data) ? query.data : undefined;
  const current = template ?? server;
  const rows = id ? base ?? saved?.rows ?? [] : (current?.rows ?? []).map<PrDossierRow>(row => ({
    ...row, version: 0, hasPaper: false, issuedOn: null, issuer: null, note: null, file: null,
  }));
  const pending = working.size > 0;
  const dirty = editing.size > 0 || added.length > 0 || removed.length > 0;
  const values = (row: PrDossierRow) => editing.get(row.dossierTypeId) ?? paper(row);
  const invalid = [...editing.values()].some(row => Boolean(row.date && !parseDocumentDate(row.date, 'vi')));
  const patches = rows.flatMap(row => {
    if (!editing.has(row.dossierTypeId)) return [];
    const v = values(row);
    return [{ dossierTypeId: row.dossierTypeId, version: row.version, hasPaper: v.hasPaper,
      issuedOn: parseDocumentDate(v.date, 'vi') || null, issuer: v.issuer || null, note: v.note || null, fileId: v.file?.id ?? null }];
  });
  const supplementPatch = { added: added.map(file => file.id), removed };
  const payload = id ? (dirty ? { rows: patches, sessionKey: sessionKey(), ...supplementPatch } : undefined)
    : (current ? { revision: current.revision, rows: patches, ...(dirty && { sessionKey: sessionKey() }), ...supplementPatch } : undefined);
  function update(row: PrDossierRow, change: Partial<Editable>) {
    if (id) setBase(previous => previous ?? rows);
    else if (current) setTemplate(previous => previous ?? current);
    setEditing(previous => {
      const next = new Map(previous);
      const original = paper(row);
      const edited = { ...(previous.get(row.dossierTypeId) ?? original), ...change };
      if (JSON.stringify(edited) === JSON.stringify(original)) next.delete(row.dossierTypeId);
      else next.set(row.dossierTypeId, edited);
      return next;
    });
  }
  function revert() { setEditing(new Map()); setBase(undefined); setTemplate(undefined); setAdded([]); setRemoved([]); }
  async function refreshTemplate(discardRemoved = false) {
    const latest = (await query.refetch()).data;
    if (!latest || !('revision' in latest)) throw new Error('Dossier configuration could not be refreshed.');
    const allowed = new Set(latest.rows.map(row => row.dossierTypeId));
    if ([...editing.keys()].some(key => !allowed.has(key))) {
      if (!discardRemoved) return false;
      setEditing(previous => new Map([...previous].filter(([key]) => allowed.has(key))));
    }
    setTemplate(latest);
    return true;
  }
  async function stage(typeId: number, file: File) {
    if (!id && current) setTemplate(previous => previous ?? current);
    setWorking(previous => new Set(previous).add(typeId));
    try {
      const form = new FormData();
      form.append('file', file);
      const target = id ? `${path}/files/${typeId}?session=${sessionKey()}` : `${basePath}/dossier-staging/${sessionKey()}/${typeId}${ownerQuery}`;
      return await api<DossierFile>(target, { method: 'POST', body: form });
    } finally {
      setWorking(previous => { const result = new Set(previous); result.delete(typeId); return result; });
    }
  }
  async function upload(row: PrDossierRow, file: File) {
    update(row, { file: await stage(row.dossierTypeId, file) });
  }
  async function uploadSupplement(file: File) {
    const staged = await stage(0, file);
    setAdded(previous => [...previous, staged]);
  }
  function removeSupplement(file: DossierFile) {
    if (added.some(item => item.id === file.id)) setAdded(previous => previous.filter(item => item.id !== file.id));
    else setRemoved(previous => [...previous, file.id]);
  }
  async function load(file: DossierFile) {
    const sessionQuery = session.current ? `?session=${session.current}` : '';
    const target = id ? `${path}/files/${file.id}${sessionQuery}` : `${basePath}/dossier-staging/${sessionKey()}/${file.id}${ownerQuery}`;
    return (await apiResponse(target)).blob();
  }
  const download = (file: DossierFile) => downloadFile(file.name, () => load(file));
  const open = (file: DossierFile) => openFile(file.name, () => load(file));
  async function save() {
    if (!id || !payload || pending || invalid) throw new ApiError(400, 'PR_DOSSIER_INVALID', 'Check dossier fields before saving.');
    const latest = await api<SavedDossier>(path, { method: 'PUT', body: JSON.stringify(payload) });
    qc.setQueryData(queryKey, latest);
    revert();
    return latest;
  }
  return { rows, values, update, upload, download, open, pending, working, dirty, invalid, payload, save, revert, refreshTemplate,
    supplements: [...(saved?.supplements ?? []).filter(file => !removed.includes(file.id)), ...added],
    uploadSupplement, removeSupplement,
    canManage: id ? saved?.canManage ?? false : type === 'po' || type === 'gir' || type === 'gi' ? server?.canManage ?? false : canCreateManage,
    loading: query.isLoading, error: query.error };
}

export type PrDossierModel = ReturnType<typeof usePrDossier>;
