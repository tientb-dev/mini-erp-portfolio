import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import Block from '@mui/icons-material/Block';
import Refresh from '@mui/icons-material/Refresh';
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
export function useListLeaveAction({ kind, path, listKey }: { kind: 'po' | 'grr' | 'gr' | 'gir'; path: string; listKey: string }) {
  const { t } = useTranslation();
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
      ...(row.canRecall ? [{ key: 'recall', label: t('doc.recall'), icon: Refresh, group: 'leave' as const,
        onClick: () => setOpen({ row, action: 'recall', context }) }] : []),
      ...(row.canCancel ? [{ key: 'cancel', label: t('doc.cancel'), icon: Block, group: 'leave' as const, destructive: true,
        onClick: () => setOpen({ row, action: 'cancel', context }) }] : []),
    ];
  };

  const dialogs = <>
    {open && <DocActionDialog basePath={`/${path}/${open.row.id}`} action={open.action} approved singleApprover
      hintNamespace={kind === 'po' ? undefined : kind} reportValidationErrors={kind === 'gir'}
      context={open.context}
      document={{ type: t(kind === 'gr' || kind === 'gir' ? `${kind}.title` : `${kind}.detailTitle`), number: open.row.documentNumber }}
      onResult={outcome => {
        const number = open.row.documentNumber;
        setOpen(null);
        refresh();
        const result = outcome.success
          ? { ...outcome, message: t(`${kind}.result.success.${open.action}`, { number }),
            status: t('pr.resultStatus', { status: t(`status.${open.action === 'recall' ? 'DRAFT' : 'CANCELED'}`) }) }
          : { ...outcome, message: t(`${kind}.result.failure.${open.action}`, { number }) };
        setResult(kind === 'gir' ? { ...result, title: t(outcome.success ? 'gir.successTitle' : 'gir.failureTitle',
          { action: t(`doc.${open.action}`) }) } : result);
      }}
      onDone={() => { setOpen(null); refresh(); }} onClose={() => setOpen(null)} />}
    {result && <ActionResultDialog result={result} onClose={() => setResult(null)} />}
  </>;
  return { actions, dialogs };
}
