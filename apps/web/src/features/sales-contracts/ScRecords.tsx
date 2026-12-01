import { FormEvent, ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { api } from '../../services/api-client';
import { ErrorAlert } from '../../shared/components/ErrorAlert';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { fmtDate } from '../../shared/utils/format';
import { formatDocumentDate } from '../../shared/utils/document-date';
import { downloadContractFile, fileSize, type ContractFile } from './contract-file';
import type { ScDetail } from './types';

interface Note { id: number; body: string; createdAt: string; authorName: string }
interface Entry {
  id: number; action: string; reason: string | null; nextStatus: string | null; createdAt: string; actorName: string;
  metadata: Record<string, unknown> | null;
}
type Page<T> = { items: T[]; nextCursor: number | null };

/** Notes (OA6 D08): append-only, newest first, any status for VIEW in scope; the composer sits above the list (PR Notes pattern). */
export function ScNotes({ id }: { id: number }) {
  const { t } = useTranslation();
  const [body, setBody] = useState('');
  const path = `/sales-contracts/${id}/notes`;
  const notes = useQuery({ queryKey: ['sc-notes', id], queryFn: () => api<Page<Note>>(path) });
  const save = useMutation({
    mutationFn: () => api(path, { method: 'POST', body: JSON.stringify({ body }) }),
    onSuccess: () => { setBody(''); void notes.refetch(); },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (body.trim() && !save.isPending) save.mutate();
  };
  return <Stack spacing={2} component="form" onSubmit={submit}>
    <ErrorAlert error={save.error ?? notes.error} />
    <TextField label={t('scDoc.noteLabel')} value={body} onChange={e => setBody(e.target.value)} multiline minRows={2} slotProps={{ htmlInput: { maxLength: 4000 } }} />
    <Button type="submit" variant="contained" disabled={!body.trim() || save.isPending} sx={{ alignSelf: 'flex-end' }}>{t('scDoc.sendNote')}</Button>
    {notes.data && (notes.data.items.length ? <DocumentRecordList key={`${id}-${notes.data.items[0]?.id ?? 0}`} path={path} items={notes.data.items}
      nextCursor={notes.data.nextCursor} render={items => items.map(note => <div key={note.id}>
        <Typography variant="caption" color="text.secondary">{note.authorName} · {fmtDate(note.createdAt)}</Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note.body}</Typography>
      </div>)} /> : <Typography variant="body2" color="text.secondary">{t('scDoc.noNotes')}</Typography>)}
  </Stack>;
}

/**
 * History (OA6 D05, P7): created/last-updated metadata on top, then entries newest first with time, action, actor, status
 * after and the change as readable before → after (header fields, PM, file, lines). No workflow round (HĐ has none).
 */
export function ScHistory({ contract }: { contract: ScDetail }) {
  const { t } = useTranslation();
  const path = `/sales-contracts/${contract.id}/history`;
  const history = useQuery({ queryKey: ['sc-history', contract.id, contract.version], queryFn: () => api<Page<Entry>>(path) });
  return <Stack spacing={1.5}>
    <Stack spacing={0.25}>
      <Typography variant="body2">{t('scDoc.history.created', { time: fmtDate(contract.createdAt), name: contract.createdByName })}</Typography>
      {contract.updatedAt && contract.updatedByName && <Typography variant="body2" color="text.secondary">
        {t('scDoc.history.updated', { time: fmtDate(contract.updatedAt), name: contract.updatedByName })}</Typography>}
    </Stack>
    <ErrorAlert error={history.error} />
    {history.data && (history.data.items.length
      ? <DocumentRecordList key={`${contract.id}-${contract.version}`} path={path} items={history.data.items} nextCursor={history.data.nextCursor}
          render={items => <HistoryTable entries={items} contract={contract} />} />
      : <Typography variant="body2" color="text.secondary">{t('scDoc.history.empty')}</Typography>)}
  </Stack>;
}

function HistoryTable({ entries, contract }: { entries: Entry[]; contract: ScDetail }) {
  const { t } = useTranslation();
  return <TableContainer>
    <Table size="small" stickyHeader aria-label={t('scDoc.tabHistory')} sx={{ minWidth: 760 }}>
      <TableHead><TableRow>
        {(['time', 'action', 'actor', 'status', 'change'] as const).map(key => <TableCell key={key} sx={key === 'change' ? undefined : { width: key === 'time' ? 150 : 170 }}>
          {t(`scDoc.history.${key}`)}</TableCell>)}
      </TableRow></TableHead>
      <TableBody>{entries.map(entry => <TableRow key={entry.id} sx={{ verticalAlign: 'top' }}>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>{fmtDate(entry.createdAt)}</TableCell>
        <TableCell>{t(`scDoc.history.actions.${entry.action}`, { defaultValue: entry.action })}</TableCell>
        <TableCell sx={{ overflowWrap: 'anywhere' }}>{entry.actorName}</TableCell>
        <TableCell>{entry.nextStatus ? t(`sc.status.${entry.nextStatus}`) : '—'}</TableCell>
        <TableCell><Changes entry={entry} contract={contract} /></TableCell>
      </TableRow>)}</TableBody>
    </Table>
  </TableContainer>;
}

type Values = Record<string, unknown>;
const DATE_FIELDS = new Set(['contractDate', 'expectedDeliveryDate']);
// Ids duplicate the names shown next to them; the status has its own column.
const HIDDEN = new Set(['id', 'customerId', 'responsibleSalesUserId', 'responsiblePmUserId', 'unitOfMeasureId', 'status', 'contractFile', 'version']);

function Changes({ entry, contract }: { entry: Entry; contract: ScDetail }) {
  const { t, i18n } = useTranslation();
  const m = entry.metadata ?? {};
  const value = (field: string, v: unknown) => v === null || v === undefined || v === '' ? '—'
    : DATE_FIELDS.has(field) ? formatDocumentDate(String(v), i18n.language) : String(v);
  const label = (field: string) => t(`scDoc.history.fields.${field}`, { defaultValue: field });
  const fieldLines = (before: Values | undefined, after: Values | undefined) => [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    // A snapshot (no before) lists only the values that were set.
    .filter(field => !HIDDEN.has(field) && (before || ![null, undefined, ''].includes(after?.[field] as string | null | undefined)))
    .map(field => <Typography key={field} variant="body2"><strong>{label(field)}:</strong> {before ? `${value(field, before[field])} → ` : ''}{value(field, after?.[field])}</Typography>);
  const lineText = (l: Values) => [l.itemCode, l.itemName, l.quantity && `${value('quantity', l.quantity)} ${String(l.unitOfMeasureCode ?? '')}`].filter(Boolean).join(' · ');
  const file = (f: ContractFile | null | undefined) => f
    ? <Link component="button" type="button" onClick={() => void downloadContractFile(contract.id, f)}>{f.name} ({fileSize(f.size)})</Link> : '—';
  const lines: ReactNode[] = [];
  const before = m.before as Values | undefined;
  const after = m.after as Values | undefined;
  switch (entry.action) {
    case 'CREATE': {
      const header = (after?.header ?? {}) as Values;
      lines.push(...fieldLines(undefined, header));
      lines.push(<Typography key="lines" variant="body2"><strong>{t('scDoc.tabLines')}:</strong> {((after?.lines as Values[]) ?? []).length}</Typography>);
      if (header.contractFile) lines.push(<Typography key="file" variant="body2"><strong>{t('scDoc.file')}:</strong> {file(header.contractFile as ContractFile)}</Typography>);
      break;
    }
    case 'CONTRACT_FILE':
      lines.push(<Typography key="file" variant="body2"><strong>{t(`scDoc.history.fileAction.${String(m.fileAction)}`)}:</strong>{' '}
        {file(before?.contractFile as ContractFile | null)} → {file(after?.contractFile as ContractFile | null)}</Typography>);
      break;
    case 'ADD_LINE': case 'DELETE_LINE':
      lines.push(<Typography key="line" variant="body2">{lineText((after ?? before ?? {}) as Values)}</Typography>);
      break;
    case 'UPDATE_LINE': {
      const code = contract.lines.find(l => l.id === m.lineId)?.itemCode ?? (after?.itemCode as string | undefined) ?? `#${String(m.lineId)}`;
      lines.push(<Typography key="ref" variant="body2" color="text.secondary">{t('scDoc.history.line', { code })}</Typography>, ...fieldLines(before, after));
      break;
    }
    case 'ACTIVATE': case 'CANCEL':
      break;
    default:
      lines.push(...fieldLines(before, after));
  }
  if (entry.reason) lines.push(<Typography key="reason" variant="body2" sx={{ whiteSpace: 'pre-wrap' }}><strong>{t('scDoc.history.reason')}:</strong> {entry.reason}</Typography>);
  return lines.length ? <Stack spacing={0.25} sx={{ overflowWrap: 'anywhere' }}>{lines}</Stack> : <Typography variant="body2" color="text.secondary">—</Typography>;
}

