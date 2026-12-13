import { useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Autocomplete, Box, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api-client';
import { ErrorAlert } from '../../shared/components';
import { ActionButton } from '../../shared/components/ActionButton';
import { ActionResultDialog, type ActionResult } from '../../shared/components/ActionResultDialog';
import { ActivityHistoryTable } from '../../shared/components/ActivityHistoryTable';
import { FormDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { ReadOnlyDocumentDialog } from '../../shared/components/ReadOnlyDocumentDialog';
import { DocumentDatePicker } from '../../shared/components/DocumentDatePicker';
import { displayDocumentDate, formatDocumentDate, parseDocumentDate } from '../../shared/utils/document-date';

type Location = { id: number; code: string; name: string };
type Information = {
  canUpdate: boolean; storageLocationId: number | null; storageLocation: string | null; storageLocationCode: string | null;
  warrantyStartDate: string | null; warrantyEndDate: string | null;
};
type Change = { field: string; before: string | null; after: string | null };
type Entry = { id: number; actorName: string; createdAt: string; changes: Change[] };
type Target = { kind: 'lots' | 'serials'; id: number };
type Dialog = { reference: string; onClose: () => void };
type Draft = { location: Location | null; start: string; end: string; locale: string };

function informationPath({ kind, id }: Target) {
  return `/inventories/${kind}/${id}/information`;
}

export function InventoryInformationHistory({ target, reference, onClose }: { target: Target } & Dialog) {
  const { t } = useTranslation();
  const path = informationPath(target);
  const history = useQuery({ queryKey: [path, 'history'], queryFn: () => api<Entry[]>(path + '/history') });
  const shown = (field: string, value: string | null) =>
    field === 'storageLocationId' || !value ? value : displayDocumentDate(value);
  return <ReadOnlyDocumentDialog title={t('inventory.info.history')} onClose={onClose} maxWidth="md">
    <Typography variant="body2" color="text.secondary">{reference}</Typography>
    <ErrorAlert error={history.error} />
    {history.isLoading && <LinearProgress />}
    {history.data && <ActivityHistoryTable hideAction entries={history.data.map(({ changes, ...entry }) => ({
      ...entry, action: 'update', metadata: {
        before: Object.fromEntries(changes.map(({ field, before }) => [field, shown(field, before)])),
        after: Object.fromEntries(changes.map(({ field, after }) => [field, shown(field, after)])),
      },
    }))} actionLabel={() => t('inventory.info.update')} fieldLabel={field => t('gr.field.' + field)} listLabel={key => key} />}
  </ReadOnlyDocumentDialog>;
}

/** `reference` names the item (SN or lot) in the result popup when shown inline. */
export function InventoryInformation({ target, dialog, issued, reference }: { target: Target; dialog?: Dialog; issued?: boolean; reference?: string }) {
  const { t } = useTranslation();
  const path = informationPath(target);
  const item = useQuery({ queryKey: [path], queryFn: () => api<Information>(path) });
  if (item.data?.canUpdate && !issued) {
    return <InformationEditor key={path} item={item.data} path={path} dialog={dialog} reference={dialog?.reference ?? reference} />;
  }
  const warranty = [item.data?.warrantyStartDate, item.data?.warrantyEndDate]
    .flatMap(date => date ? [displayDocumentDate(date)] : []).join(' – ');
  const location = dialog && item.data?.storageLocation
    ? [item.data.storageLocationCode, item.data.storageLocation].filter(Boolean).join(' · ')
    : item.data?.storageLocation;
  const content = <>
    <ErrorAlert error={item.error} />
    {item.isLoading && <LinearProgress />}
    {item.data && <Stack component="dl" spacing={1} sx={{ m: 0 }}>
      {[[t('gr.field.storageLocationId'), location],
        [t(issued ? 'inventory.info.warrantyAtIssue' : 'inventory.trace.warranty'), warranty]].map(([label, value]) =>
        <Stack key={label} direction="row" spacing={1}>
          <Typography component="dt" color="text.secondary" sx={{ flex: '0 0 42%' }}>{label}</Typography>
          <Typography component="dd" sx={{ m: 0, overflowWrap: 'anywhere' }}>{value || '—'}</Typography>
        </Stack>)}
    </Stack>}
  </>;
  return dialog ? <ReadOnlyDocumentDialog title={t('inventory.info.title')} onClose={dialog.onClose}>
    <Typography variant="body2" color="text.secondary">{dialog.reference}</Typography>
    {content}
  </ReadOnlyDocumentDialog> : <Stack spacing={1}>{content}</Stack>;
}

function InformationEditor({ item, path, dialog, reference }: { item: Information; path: string; dialog?: Dialog; reference?: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const router = useContext(UNSAFE_DataRouterContext);
  const locationInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft>();
  // UAT-08: the outcome uses the Common result popup (UI-15), not a toast the sidebar can cover.
  const [result, setResult] = useState<ActionResult>();
  const inDialog = Boolean(dialog);
  useEffect(() => {
    if (!inDialog) return;
    const frame = requestAnimationFrame(() => locationInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [inDialog]);
  const locale = draft?.locale ?? i18n.language;
  const fields = draft ?? {
    locale,
    location: item.storageLocationId === null ? null
      : { id: item.storageLocationId, code: item.storageLocationCode ?? '', name: item.storageLocation ?? '' },
    start: formatDocumentDate(item.warrantyStartDate ?? '', locale),
    end: formatDocumentDate(item.warrantyEndDate ?? '', locale),
  };
  const { location, start, end } = fields;
  const startDate = start ? parseDocumentDate(start, locale) : null;
  const endDate = end ? parseDocumentDate(end, locale) : null;
  const validStart = !start || startDate !== null;
  const validEnd = !end || endDate !== null;
  const missingStart = Boolean(end && !start);
  const missingEnd = Boolean(start && !end);
  const reversed = Boolean(startDate && endDate && endDate < startDate);
  const locationId = location?.id ?? null;
  const locationChanged = locationId !== item.storageLocationId;
  const datesChanged = startDate !== item.warrantyStartDate || endDate !== item.warrantyEndDate;
  const dirty = locationChanged || datesChanged || !validStart || !validEnd;
  const canSubmit = dirty && validStart && validEnd && !missingStart && !missingEnd && !reversed;
  const locations = useQuery({ queryKey: [path, 'locations'], queryFn: () => api<Location[]>(path + '/locations') });
  const options = locations.data ?? [];
  const mutation = useMutation({
    mutationFn: () => api(path, { method: 'PATCH', body: JSON.stringify({
      ...(locationChanged && { storageLocationId: locationId }),
      ...(datesChanged && { warrantyStartDate: startDate, warrantyEndDate: endDate }),
    }) }),
    onSuccess: async () => {
      await qc.cancelQueries({ queryKey: [path], exact: true });
      qc.setQueryData<Information>([path], value => value && ({
        ...value,
        ...(locationChanged && { storageLocationId: locationId, storageLocation: location?.name ?? null, storageLocationCode: location?.code ?? null }),
        ...(datesChanged && { warrantyStartDate: startDate, warrantyEndDate: endDate }),
      }));
      setDraft(undefined);
      setResult({ success: true, title: t('inventory.info.savedTitle'), message: t('inventory.info.savedMessage', { reference: reference ?? '' }) });
      void qc.invalidateQueries({ queryKey: [path] });
      if (!dialog) void qc.invalidateQueries({ queryKey: ['serial-lookup'] });
    },
  });
  const pending = mutation.isPending;
  const failed = mutation.error;
  useEffect(() => { if (failed) setResult({ success: false, error: failed, title: t('inventory.info.failedTitle') }); }, [failed, t]);
  const shouldWarn = !dialog && (dirty || pending);
  useEffect(() => {
    if (!shouldWarn) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [shouldWarn]);

  const reset = () => { setDraft(undefined); mutation.reset(); };
  const change = (next: Partial<Draft>) => setDraft({ ...fields, ...next });
  const error = locations.error;
  const updateLabel = t('inventory.info.apply');
  const inputs = <>
    <Autocomplete options={location && !options.some(option => option.id === location.id) ? [location, ...options] : options}
      value={location} onChange={(_event, value) => change({ location: value })} loading={locations.isLoading}
      disabled={pending} getOptionLabel={option => `${option.code} · ${option.name}`}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      renderInput={params => <TextField {...params} inputRef={locationInput} label={t('gr.field.storageLocationId')} />} />
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 1.5 }}>
      <DocumentDatePicker fullWidth localeOverride={locale} label={t('gr.field.warrantyStartDate')} value={startDate ?? ''} textValue={start} disabled={pending}
        onChange={() => undefined} onTextChange={value => change({ start: value })} error={missingStart}
        helperText={!validStart ? t('inventory.info.invalidDate') : missingStart && t('inventory.info.datePair')} />
      <DocumentDatePicker fullWidth localeOverride={locale} label={t('gr.field.warrantyEndDate')} value={endDate ?? ''} textValue={end} disabled={pending}
        onChange={() => undefined} onTextChange={value => change({ end: value })} error={missingEnd || reversed}
        helperText={!validEnd ? t('inventory.info.invalidDate') : (missingEnd && t('inventory.info.datePair')) || (reversed && t('inventory.info.dateOrder'))} />
    </Box>
  </>;
  return <>
    {dialog ? <FormDialog title={t('inventory.info.title')} description={dialog.reference} error={error}
      pending={pending} canSubmit={canSubmit} dirty={dirty} onReset={reset}
      submitAction="save" submitLabel={updateLabel} onSubmit={() => mutation.mutate()} onClose={dialog.onClose}
      // UAT-09 (lot dialog): the same "no changes" hint as the inline editor, in FormDialog's footer slot.
      footerAside={!dirty && !pending ? <Typography component="span" variant="body2" color="text.secondary">{t('inventory.info.noChanges')}</Typography> : undefined}>
      {inputs}
    </FormDialog> : <>
      <Stack component="form" spacing={1.5} onSubmit={event => {
        event.preventDefault();
        if (canSubmit && !pending) mutation.mutate();
      }}>
        <Typography variant="subtitle2">{t('inventory.info.editable')}</Typography>
        <ErrorAlert error={error} />
        {inputs}
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end', alignItems: 'center' }}>
          {/* UAT-09: say why both buttons are off, so a user with the right does not read it as no right. */}
          {!dirty && !pending && <Typography variant="body2" color="text.secondary" sx={{ mr: 'auto' }}>{t('inventory.info.noChanges')}</Typography>}
          <ActionButton action="cancel" disabled={!dirty || pending} onClick={reset}>{t('common.cancel')}</ActionButton>
          <ActionButton action="save" type="submit" disabled={!canSubmit || pending}>{updateLabel}</ActionButton>
        </Stack>
      </Stack>
      {router && <RouteDiscardGuard dirty={dirty} pending={pending} />}
    </>}
    {result && <ActionResultDialog result={result} onClose={() => { setResult(undefined); if (!result.success) mutation.reset(); }} />}
  </>;
}
