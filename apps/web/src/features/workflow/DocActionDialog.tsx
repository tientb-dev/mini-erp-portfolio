import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, MenuItem, TextField, Typography } from '@mui/material';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { ConflictAlert } from '../../shared/components/ConflictAlert';
import { api, ApiError, isVersionConflict } from '../../services/api-client';
import { PersonPickerField, useSelectedPerson } from '../../shared/components/PeoplePicker';
import { FormDialog } from '../../shared/components';
import { DocAction, Person, WorkflowActionContext } from './types';
import type { ActionResult } from '../../shared/components/ActionResultDialog';

/**
 * Confirmation dialog for workflow actions on `${basePath}/${action}`. Submit picks the assigned approver
 * (preselected when exactly one is eligible, P4); reject/recall need a reason; complete takes an optional reason.
 */
export function DocActionDialog({ basePath, action, onClose, onDone, approversPath, approved, context, draftCandidates, currentAssignee, currentAssigneeId, contextChanged, onReload, document, onResult, reportValidationErrors, requireReason, singleApprover, hintNamespace, extension, suspended, formatError }: {
  basePath: string; action: DocAction; onClose: () => void; onDone: () => void; approversPath?: string;
  /** Cancel of an APPROVED document needs a reason (03 §6, 04 §6). */ approved?: boolean;
  context?: WorkflowActionContext;
  draftCandidates?: { approverId?: number | null; receiverId?: number | null; approverName?: string | null; receiverName?: string | null };
  contextChanged?: boolean;
  onReload?: () => Promise<boolean>;
  currentAssignee?: string | null;
  currentAssigneeId?: number | null;
  document?: { type: string; number: string };
  onResult?: (result: ActionResult) => void; reportValidationErrors?: boolean;
  suspended?: boolean;
  formatError?: (error: unknown) => Error;
  requireReason?: boolean;
  /** PO (PO4): submit picks only the approver; the creator confirms the order, so there is no receiver. */ singleApprover?: boolean;
  /** i18n namespace of approveHint/confirmEffect when the document is neither PR nor PO (GRR). */ hintNamespace?: string;
  /**
   * Extra fields sent with this action in the same request (GRR approval with finance, FRONTEND COMMON-PRICE-001: the
   * Common dialog is extended, no separate "save finance" button). `valid` false blocks submit; `dirty` arms the discard guard.
   */
  extension?: { content: ReactNode; body?: object; valid: boolean; dirty: boolean };
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [approverId, setApproverId] = useState(String(draftCandidates?.approverId ?? ''));
  const [receiverId, setReceiverId] = useState(String(draftCandidates?.receiverId ?? ''));
  const [replacementId, setReplacementId] = useState('');
  const reassign = action === 'reassign';
  const [replacementName, setReplacementName] = useState('');
  const [approverName, setApproverName] = useState(draftCandidates?.approverName);
  const [receiverName, setReceiverName] = useState(draftCandidates?.receiverName);
  const reassignPath = `${basePath}/reassignment-candidates?version=${context?.version}&round=${context?.round}&step=${context?.step}`;
  const candidatePath = `${basePath}/candidates?version=${context?.version}`;
  const selectPrCandidates = action === 'submit' && Boolean(context);
  const replacements = useSelectedPerson(reassignPath, replacementId, reassign && !contextChanged, 'reassign');
  const approvalCheck = useSelectedPerson(candidatePath, approverId, selectPrCandidates && !contextChanged, 'approvers');
  const receiptCheck = useSelectedPerson(candidatePath, receiverId, selectPrCandidates && !singleApprover && !contextChanged, 'receivers');
  const selectApprover = action === 'submit' && Boolean(approversPath);
  const approvers = useQuery({
    queryKey: ['approvers', approversPath],
    // GIR returns { approvers, warehouseApprovers }; one-step documents return the list directly.
    queryFn: async () => {
      const data = await api<Person[] | { approvers: Person[] }>(approversPath!);
      return Array.isArray(data) ? data : data.approvers;
    },
    enabled: selectApprover,
  });
  const chosen = approverId || (approvers.data?.length === 1 ? String(approvers.data[0].id) : '');
  const needsReason = reassign || action === 'reject' || action === 'recall' || (action === 'cancel' && Boolean(approved)) || requireReason;
  const run = useMutation({
    mutationFn: () => api(`${basePath}/${action}`, {
      method: 'POST',
      body: JSON.stringify({
        ...context,
        approverId: selectPrCandidates ? Number(approverId) : selectApprover ? Number(chosen) : undefined,
        receiverId: selectPrCandidates && !singleApprover ? Number(receiverId) : undefined,
        assigneeId: reassign ? Number(replacementId) : undefined,
        reason: needsReason || action === 'complete' ? reason || undefined : undefined,
        ...extension?.body,
      }),
    }),
    onSuccess: () => { onDone(); onResult?.({ success: true }); },
    onError: error => {
      if (error instanceof ApiError && (error.code === 'PR_CANDIDATE_NOT_ELIGIBLE' || error.code === 'PO_CANDIDATE_NOT_ELIGIBLE')) {
        if (reassign) void replacements.refetch();
        if (selectPrCandidates) { void approvalCheck.refetch(); void receiptCheck.refetch(); }
      }
      if (onResult && ((reportValidationErrors && !isVersionConflict(error)) || !(error instanceof ApiError)
        || ![400, 409, 422].includes(error.status))) onResult({ success: false, error });
    },
  });
  const reload = useMutation({ mutationFn: async () => onReload ? onReload() : (onDone(), true), onSuccess: () => run.reset() });
  const stale = contextChanged || [run.error, replacements.error, approvalCheck.error, receiptCheck.error].some(isVersionConflict);
  const rejectedSlots = run.error instanceof ApiError ? run.error.candidateSlots : undefined;
  const receive = action === 'receive';
  const validCandidates = approvalCheck.data && (singleApprover || receiptCheck.data) && !approvalCheck.isFetching && !receiptCheck.isFetching;
  const sameAssignee = reassign && Boolean(replacementId) && Number(replacementId) === currentAssigneeId;
  const validReplacement = !sameAssignee && replacements.isSuccess && replacements.data && !replacements.isFetching;
  const label = action === 'review' ? t('gr.review') : receive ? t('pr.receive') : action === 'confirm' ? t('po.confirmOrder') : t(`doc.${action}`);
  const hints = hintNamespace ?? (singleApprover ? 'po' : 'pr');
  const effect = action === 'approve' ? `${hints}.approveHint` : receive ? 'pr.receiveHint' : action === 'confirm' ? 'po.confirmHint' : `${hints}.confirmEffect.${action}`;
  const error = reload.error ?? (stale ? null : run.error ?? approvers.error ?? approvalCheck.error ?? receiptCheck.error ?? replacements.error);
  if (suspended) return null;
  return (
    <FormDialog title={document && action !== 'complete' ? t('doc.confirmAction', { action: label }) : receive ? t('pr.receive') : t(`doc.confirm.${action}`)}
      description={document && <>{document.type} {document.number}</>}
      submitLabel={label} submitAction={action === 'cancel' ? 'void' : action === 'reject' ? 'reject'
        : action === 'submit' ? 'submit' : action === 'recall' ? 'refresh' : 'confirm'}
      dirty={Boolean(reason || replacementId || extension?.dirty)} error={error && formatError ? formatError(error) : error} pending={run.isPending}
      canSubmit={!stale && !reload.isPending && reload.data !== false && (!needsReason || Boolean(reason.trim())) && (!reassign || Boolean(validReplacement))
        && (!selectPrCandidates || Boolean(validCandidates)) && (!selectApprover || Boolean(chosen)) && extension?.valid !== false} onSubmit={() => run.mutate()} onClose={onClose}>
      {stale && reload.data !== false && <ConflictAlert onReload={() => reload.mutate()} pending={reload.isPending} />}
      {reload.data === false && <Alert severity="warning">{t('doc.stepChanged')}</Alert>}
      {reload.data === true && !stale && onReload && <Alert severity="info">{t('doc.reloaded')}</Alert>}
      {document && <Typography variant="body2">{t(effect)}</Typography>}
      {reassign && <>
        <ReadOnlyField label={t('pr.currentAssignee')} value={currentAssignee ?? ''} />
        <PersonPickerField label={t('pr.replacement')} path={reassignPath} pageType="reassign" id={replacementId} name={replacementName}
          disabled={stale || reload.data === false} warning={sameAssignee && !stale ? t('assignmentUi.sameAssignee') : replacements.isSuccess && !replacements.isFetching && replacements.data === null ? t('assignmentUi.invalidReplacement') : undefined}
          onChange={(id, name) => { setReplacementId(id); setReplacementName(name); }} required />
      </>}
      {selectPrCandidates && singleApprover && <PersonPickerField label={t('gr.approver')} path={candidatePath} pageType='approvers' id={approverId} name={approverName}
        disabled={stale} warning={run.error instanceof ApiError && run.error.code === 'PO_CANDIDATE_NOT_ELIGIBLE' || approvalCheck.data === null ? t('pr.staleCandidate') : undefined}
        onChange={(id, name) => { setApproverId(id); setApproverName(name); run.reset(); }} required />}
      {selectPrCandidates && !singleApprover && <>
        <PersonPickerField label={t('gr.approver')} path={candidatePath} pageType="approvers" id={approverId} name={approverName}
          disabled={stale} warning={rejectedSlots?.includes('APPROVAL') || approvalCheck.data === null ? t('pr.staleCandidate') : undefined}
          onChange={(id, name) => { setApproverId(id); setApproverName(name); if (rejectedSlots) run.reset(); }} required />
        <PersonPickerField label={t('pr.receiver')} path={candidatePath} pageType="receivers" id={receiverId} name={receiverName}
          disabled={stale} warning={rejectedSlots?.includes('RECEIPT') || receiptCheck.data === null ? t('pr.staleCandidate') : undefined}
          onChange={(id, name) => { setReceiverId(id); setReceiverName(name); if (rejectedSlots) run.reset(); }} required />
      </>}
      {selectApprover && (
        <TextField select label={t('gr.approver')} value={chosen} onChange={(e) => setApproverId(e.target.value)} required
          helperText={approvers.data?.length === 0 ? t('gr.noApprover') : undefined}>
          {(approvers.data ?? []).map((u) => <MenuItem key={u.id} value={u.id}>{u.fullName} ({u.username})</MenuItem>)}
        </TextField>
      )}
      {extension?.content}
      {(needsReason || action === 'complete') && (
        <TextField label={t('gr.reason')} value={reason} onChange={(e) => setReason(e.target.value)} required={needsReason} multiline minRows={2} autoFocus
          helperText={action === 'complete' ? t('doc.completeHint') : undefined} />
      )}
      {!document && (action === 'approve' || receive) && <Typography variant="body2">{t(receive ? 'pr.receiveHint' : 'doc.approveHint')}</Typography>}
      {!document && action === 'cancel' && !approved && <Typography variant="body2">{t('doc.cancelHint')}</Typography>}
    </FormDialog>
  );
}
