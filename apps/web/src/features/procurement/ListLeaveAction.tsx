import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import Block from '@mui/icons-material/Block';
import Undo from '@mui/icons-material/Undo';
import { ActionResultDialog, type RowAction } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { DocActionDialog, type WorkflowActionContext } from '../workflow';
import type { DocRow } from './types';

type LeaveRow = Pick<DocRow, 'id' | 'documentNumber' | 'version'> & {
  approvalRound?: number; step?: WorkflowActionContext['step']; canRecall?: boolean; canCancel?: boolean;
};

/**
 * Thu hồi / Hủy chứng từ from a document list (COMMON-ROW-ACTION-001, DOC-LIST-ACT-01): the detail's `DocActionDialog`
 * with the ActionContext of the row the user saw; a stale row is refused by the API (409) and the dialog's reload refreshes
 * the list, never retrying with a fresh context. The list keeps its URL; its queries are invalidated after the action.
 */
export function useListLeaveAction({ kind, path, listKey }: { kind: 'po' | 'grr' | 'gr' | 'gir' | 'pr' | 'gi'; path: string; listKey: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState<{ row: LeaveRow; action: 'recall' | 'cancel'; context: WorkflowActionContext } | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: [listKey] });
    void qc.invalidateQueries({ queryKey: [kind] });
    if (kind === 'gir') void qc.invalidateQueries({ queryKey: ['pr-notifications'] });
  };

  const actions = (row: LeaveRow): RowAction[] => {
    if (row.approvalRound == null || !row.step) return [];
    const context = { version: row.version, round: row.approvalRound, step: row.step };
    return [
      ...(row.canRecall ? [{ key: 'recall', label: t('doc.recall'), icon: Undo, group: 'leave' as const, warning: true,
        onClick: () => setOpen({ row, action: 'recall', context }) }] : []),
      ...(row.canCancel ? [{ key: 'cancel', label: t('doc.cancel'), icon: Block, group: 'leave' as const, destructive: true,
        onClick: () => setOpen({ row, action: 'cancel', context }) }] : []),
    ];
  };

  const dialogs = <>
    {open && <DocActionDialog basePath={`/${path}/${open.row.id}`} action={open.action} singleApprover
      hintNamespace={kind === 'po' ? undefined : kind} reportValidationErrors={kind === 'gir'}
      context={open.context}
      document={{ type: t(kind === 'gr' || kind === 'gir' || kind === 'gi' ? `${kind}.title` : `${kind}.detailTitle`), number: open.row.documentNumber }}
      onResult={outcome => {
        const number = open.row.documentNumber;
        setOpen(null);
        refresh();
        // PXK has no per-action sentences (like its detail): the result names the document instead.
        const sentence = (key: string) => i18n.exists(key) ? t(key, { number }) : undefined;
        const result = outcome.success
          ? { ...outcome, reference: number, message: sentence(`${kind}.result.success.${open.action}`),
            status: t('pr.resultStatus', { status: t(`status.${open.action === 'recall' ? 'DRAFT' : 'CANCELED'}`) }) }
          : { ...outcome, reference: number, message: sentence(`${kind}.result.failure.${open.action}`) };
        setResult({ ...result, action: t(`doc.${open.action}`) });
      }}
      onDone={() => { setOpen(null); refresh(); }} onClose={() => setOpen(null)} />}
    {result && <ActionResultDialog result={result} onClose={() => setResult(null)} />}
  </>;
  return { actions, dialogs };
}
