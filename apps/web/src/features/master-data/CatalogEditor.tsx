import { useContext, useEffect, useId, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearProgress, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { api, ApiError } from '../../services/api-client';
import { DetailPageLayout, FormDialog, PageBreadcrumbs } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { DocumentFormCell, DocumentFormGrid } from '../../shared/components/DocumentFormGrid';
import { DiscardDialog, RouteDiscardGuard } from '../../shared/components/FormDialog';
import { trimDecimal } from '../../shared/utils/format';
import { ActionButton } from '../../shared/components/ActionButton';
import { ReadOnlyField } from '../../shared/components/ReadOnlyField';
import { StatusChip } from '../../shared/components/StatusChip';
import { DocumentRecordList } from '../../shared/components/DocumentRecordList';
import { ActivityHistoryTable, type ActivityEntry } from '../../shared/components/ActivityHistoryTable';
import { ErrorAlert } from '../../shared/components/ErrorAlert';
import { Catalog, parentField, parentLabel, displayDecimal, Entry, entryCode, FieldKey, label, statusLabel } from './catalogs';

type Options = { data?: Entry[]; error: Error | null };
const booleans = new Set<FieldKey>(['isSerialTracked']);
const integers = new Set<FieldKey>(['brandId', 'unitOfMeasureId', 'branchId', 'warehouseGroupId', 'warehouseId', 'decimalPlaces']);
const defaults: Partial<Record<FieldKey, string>> = { isSerialTracked: 'true', decimalPlaces: '0', rate: '0' };

export function CatalogEditor({ catalog, entry, copySource, initiallyEditing, close, report, showingResult, permissions, brands, uoms, branches, warehouseGroups }: {
  catalog: Catalog; entry?: Entry; copySource?: Entry; initiallyEditing?: boolean; close: (result?: ActionResult) => void;
  report: (result: ActionResult) => void; showingResult: boolean; permissions: string[]; brands: Options; uoms: Options; branches: Options; warehouseGroups: Options;
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const router = useContext(UNSAFE_DataRouterContext);
  const [editing, setEditing] = useState(!entry || Boolean(initiallyEditing));
  const [discard, setDiscard] = useState(false);
  const [fields, setFields] = useState<Partial<Record<FieldKey, string>>>({});
  // FE-VALIDATION-001 / AO3.2 F08: a field shows its error after it was left (blur) or after Save, then follows each change.
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const formId = useId();
  const allowNavigation = useRef(false);
  const path = `/${catalog.path}${entry ? `/${entry.id}` : ''}`;
  const parent = parentField(catalog);
  const canEdit = permissions.includes(catalog.update);
  const initial = (field: FieldKey) => {
    const value = copySource && (field === 'code' || field === 'partNumber') ? undefined : (entry ?? copySource)?.[field];
    if (typeof value === 'string' && (field === 'exchangeRate' || field === 'rate')) return trimDecimal(value);
    return value === undefined || value === null ? defaults[field] ?? '' : String(value);
  };
  const value = (field: FieldKey) => fields[field] ?? initial(field);
  const dirty = editing && (catalog.fields.some(field => value(field) !== initial(field)));
  const vnd = catalog.key === 'currencies' && value('code') === 'VND';
  const resultFor = (action: string, success: boolean, error?: unknown): ActionResult => ({
    ...(success ? { success: true as const } : { success: false as const, error }),
    title: t(success ? 'master.resultSuccess' : 'master.resultFailure', { action }),
    message: t('master.resultTarget', { name: value('name'), code: value(catalog.key === 'products' ? 'partNumber' : 'code') }),
  });
  const inlineField = (error: unknown) => error instanceof ApiError
    ? (({ INVALID_EXCHANGE_RATE: 'exchangeRate', INVALID_TAX_RATE: 'rate', PRODUCT_UOM_LOCKED: 'unitOfMeasureId',
        PRODUCT_IDENTITY_LOCKED: 'partNumber', WAREHOUSE_GROUP_CODE_LOCKED: 'code', SERIAL_TRACKING_LOCKED: 'isSerialTracked', INVALID_DOSSIER_CODE: 'code',
        BRANCH_INACTIVE: 'branchId', WAREHOUSE_BRANCH_LOCKED: 'branchId', WAREHOUSE_BRANCH_REQUIRED: 'branchId',
        WAREHOUSE_GROUP_INACTIVE: 'warehouseGroupId', WAREHOUSE_GROUP_LOCKED: 'warehouseGroupId', WAREHOUSE_GROUP_REQUIRED: 'warehouseGroupId',
        WAREHOUSE_INACTIVE: 'warehouseId', STORAGE_LOCATION_WAREHOUSE_LOCKED: 'warehouseId',
        DUPLICATE_VALUE: catalog.key === 'products' ? 'partNumber' : 'code' }) as Record<string, FieldKey>)[error.code]
    : undefined;
  const saveAction = t(entry ? 'doc.saveEdit' : 'master.addAction');
  const save = useMutation({
    mutationFn: () => {
      const body = Object.fromEntries(catalog.fields.map(field => {
        const raw = value(field).trim();
        return [field, field === 'exchangeRate' && vnd ? '1' : booleans.has(field) ? raw === 'true' : integers.has(field) ? Number(raw) : raw];
      }));
      return api(path, { method: entry ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [catalog.key === 'unitsOfMeasure' ? 'uoms' : catalog.path] });
      const result = resultFor(saveAction, true);
      if (entry && !initiallyEditing) { resetEditor(); report(result); }
      else { allowNavigation.current = true; close(result); }
    },
    onError: error => { if (!inlineField(error)) report(resultFor(saveAction, false, error)); },
  });
  const pending = save.isPending;
  useEffect(() => {
    if (!catalog.fullPage || (!dirty && !pending)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [catalog.fullPage, dirty, pending]);
  const resetEditor = () => {
    setEditing(false);
    setFields({});
    setTouched({});
    setSubmitted(false);
    setDiscard(false);
    save.reset();
  };
  const cancel = () => {
    if (entry && editing && !initiallyEditing) resetEditor();
    else { allowNavigation.current = true; close(); }
  };
  const title = t(`nav.${catalog.key}`);
  const editorTitle = t(editing ? entry ? 'master.edit' : 'master.create' : 'master.view',
    { name: title.toLocaleLowerCase(i18n.language) });
  // Reference fields offer the Active records plus the stored one (COMMON-MASTER-DATA-STATUS-001).
  const optionsOf = (field: FieldKey) => field === 'brandId' ? brands.data : field === 'unitOfMeasureId' ? uoms.data
    : field === parent ? branches.data : field === 'warehouseGroupId' ? warehouseGroups.data : undefined;
  const isReference = (field: FieldKey) => ['brandId', 'unitOfMeasureId', 'warehouseGroupId'].includes(field) || field === parent;
  const fieldErrors: Partial<Record<FieldKey, string>> = {};
  for (const field of catalog.fields) {
    const raw = value(field).trim();
    if (field !== 'description' && field !== 'address' && !raw && !(field === 'exchangeRate' && vnd)) fieldErrors[field] = t('master.required');
    if (raw && field === 'code' && catalog.key === 'currencies' && !/^[A-Z]{3}$/.test(raw)) fieldErrors[field] = t('master.currencyCode');
    if (field === 'exchangeRate' && !vnd && raw && (!/^\d{1,12}(\.\d{1,8})?$/.test(raw) || Number(raw) === 0)) fieldErrors[field] = t('master.invalidRate');
    if (field === 'decimalPlaces' && raw && !/^[0-8]$/.test(raw)) fieldErrors[field] = t('master.invalidPlaces');
    if (field === 'rate' && raw && (!/^\d{1,3}(\.\d{1,2})?$/.test(raw) || Number(raw) > 100)) fieldErrors[field] = t('master.invalidTax');
    const reference = optionsOf(field);
    if (isReference(field) && raw &&
      !reference?.some(item => String(item.id) === raw)) fieldErrors[field] = t('master.required');
    const maxLength = field === 'partNumber' ? 100 : field === 'code' ? catalog.key === 'unitsOfMeasure' ? 20 : catalog.key === 'temporaryProducts' ? 100 : 50
      : field === 'name' ? catalog.key === 'unitsOfMeasure' ? 100 : ['warehouses', 'branches', 'storageLocations'].includes(catalog.key) ? 200 : 300
      : field === 'address' ? 500 : undefined;
    if (maxLength && raw.length > maxLength) fieldErrors[field] = t('master.tooLong', { count: maxLength });
  }
  const submitReady = Object.keys(fieldErrors).length === 0;
  const apiField = inlineField(save.error);
  const apiMessage = save.error instanceof ApiError ? t(`errors.${save.error.code}`, { defaultValue: save.error.message }) : undefined;
  const renderField = (field: FieldKey, span: 4 | 6 | 8 | 12) => {
    const raw = value(field);
    const options = optionsOf(field);
    const select = Boolean(options) || integers.has(field) && field !== 'decimalPlaces' || booleans.has(field);
    const locked = !editing || (catalog.key === 'products' && entry?.isUsed && ['name', 'partNumber', 'unitOfMeasureId'].includes(field))
      || (field === 'isSerialTracked' && entry?.isStockUsed) || (field === 'exchangeRate' && vnd)
      || (field === 'code' && entry?.code === 'VND' && catalog.key === 'currencies');
    // BRANCH-002 / STORAGE-LOC-001: a used warehouse keeps its branch, a used location its warehouse; the field says why.
    const branchLocked = field === parent && editing && Boolean(entry?.[`${catalog.parent!}Locked`] && entry[field]);
    // WH-GROUP-003: the warehouse group follows the same "used" lock as the branch (`branchLocked`); first mapping stays open.
    const groupLocked = field === 'warehouseGroupId' && editing && Boolean(entry?.branchLocked && entry.warehouseGroupId);
    const codeLocked = field === 'code' && editing && catalog.key === 'warehouseGroups' && Boolean(entry?.codeLocked);
    const issue = editing ? (apiField === field ? apiMessage : submitted || touched[field] ? fieldErrors[field] : undefined) : undefined;
    const fixed = field === 'exchangeRate' && vnd ? '1' : raw;
    const shown = !editing && (field === 'exchangeRate' || field === 'rate') && fixed ? displayDecimal(fixed, i18n.language) : fixed;
    const fieldLabel = catalog.key === 'dossierTypes' && (field === 'code' || field === 'name')
      ? t(field === 'code' ? 'dossier.typeCode' : 'dossier.typeName') : label(t, field);
    const readValue = booleans.has(field) ? t(raw === 'true' ? 'common.yes' : 'common.no')
      : field === parent && entry ? parentLabel(t, catalog.parent!, entry)
      : field === 'warehouseGroupId' && entry ? parentLabel(t, 'warehouseGroup', entry) : options ? options.find(item => String(item.id) === shown)?.name ?? '' : shown;
    return (
      <DocumentFormCell key={field} span={span}>
        {/* View, and immutable fields in Edit (used product, VND rate, stock-used serial flag): read-only, not disabled (AO3.2 F27). */}
        {locked || branchLocked || groupLocked || codeLocked ? <ReadOnlyField label={fieldLabel} value={readValue} multiline={field === 'description'}
          helperText={codeLocked ? t('master.warehouseGroupCodeLocked') : groupLocked ? t('master.warehouseGroupLocked') : branchLocked ? t(catalog.parent === 'warehouse' ? 'master.warehouseLocked' : 'master.branchLocked') : undefined}
          minRows={field === 'description' ? 2 : undefined} /> : <TextField fullWidth size="small" label={fieldLabel}
          value={select && !booleans.has(field) && !options?.some(item => String(item.id) === shown) ? '' : shown}
          disabled={pending || Boolean(select && integers.has(field) && !options)}
          slotProps={{ htmlInput: { inputMode: field === 'decimalPlaces' ? 'numeric' : ['rate', 'exchangeRate'].includes(field) ? 'decimal' : undefined } }}
          select={select} required={editing && field !== 'description'} multiline={field === 'description'} minRows={field === 'description' ? 2 : undefined}
          error={Boolean(issue)} helperText={issue} onBlur={() => setTouched(previous => ({ ...previous, [field]: true }))} onChange={event => {
            const raw = event.target.value;
            setFields({ ...fields, [field]: field === 'rate' || field === 'exchangeRate' ? raw.replace(',', '.') : raw }); save.reset();
          }}>
          {select && (booleans.has(field)
            ? ['true', 'false'].map(flag => <MenuItem key={flag} value={flag}>{t(flag === 'true' ? 'common.yes' : 'common.no')}</MenuItem>)
            : (options ?? []).map(item => <MenuItem key={item.id} value={String(item.id)}>
              {item.code} · {item.name}{item.isActive === false ? ` (${statusLabel(t, false)})` : ''}</MenuItem>))}
        </TextField>}
      </DocumentFormCell>
    );
  };
  const fieldsContent = <DocumentFormGrid>
    {catalog.fields.map(field => renderField(field, field === 'description' || field === 'address' ? 12
      : catalog.key === 'warehouses' && (field === parent || field === 'warehouseGroupId') ? 6 : field === 'name' || field === parent ? 8 : 4))}
    {catalog.key === 'warehouses' && editing && entry?.branchLocked && <DocumentFormCell span={12}>
      <Typography variant="caption" color="text.secondary">{t('master.usedIncludesClosed')}</Typography>
    </DocumentFormCell>}
    <DocumentFormCell span={4}>
      <Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
        <Typography variant="caption">{t('common.status')}</Typography>
        <StatusChip label={statusLabel(t, entry?.isActive ?? true)} tone={(entry?.isActive ?? true) ? 'success' : 'muted'} />
      </Stack>
    </DocumentFormCell>
  </DocumentFormGrid>;
  const error = brands.error ?? uoms.error ?? branches.error ?? warehouseGroups.error;
  const action = editing ? t(entry ? 'doc.saveEdit' : 'prCatalog.save') : canEdit ? t('master.editAction') : undefined;
  const submit = () => {
    if (!editing) { if (canEdit) setEditing(true); return; }
    // Save validates everything first and moves to the first invalid field.
    if (!submitReady) { setSubmitted(true); requestAnimationFrame(() => document.getElementById(formId)?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); return; }
    save.mutate();
  };
  const guard = router && <RouteDiscardGuard dirty={dirty} pending={pending} allowNavigation={() => allowNavigation.current} />;
  if (!catalog.fullPage) return <>
    {!showingResult && <FormDialog pageGuardsNavigation title={editorTitle} submitLabel={action} width={catalog.history ? 820 : undefined}
      submitAction={editing ? 'save' : 'edit'} closeLabel={!editing ? t('common.close') : undefined}
      error={error} pending={pending} canSubmit onSubmit={submit} onClose={cancel} dirty={dirty}>
      {fieldsContent}
      {catalog.history && entry && !editing && <CatalogHistory path={path} />}
    </FormDialog>}
    {guard}
  </>;

  const maybeCancel = () => { if (!pending) dirty ? setDiscard(true) : cancel(); };
  // List crumb goes through the same dirty guard as Back; the object crumb stays the same in View and Edit (AO3.2 F25).
  const toList = () => { if (pending) return; if (dirty) setDiscard(true); else { allowNavigation.current = true; close(); } };
  const crumbs = <PageBreadcrumbs items={[{ label: t('nav.masterData') }, { label: title, onClick: toList },
    { label: entry ? entryCode(entry) : t('common.createNew') }]} />;
  return <>
    <DetailPageLayout title={editorTitle} breadcrumbs={crumbs} onBack={maybeCancel} backLabel={t('common.back')} naturalFlow error={error}
      footer={editing ? <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="cancel" disabled={pending} onClick={maybeCancel}>{t('common.cancel')}</ActionButton>
        <ActionButton action="save" type="submit" form={formId} disabled={pending}>{action}</ActionButton>
      </Stack> : canEdit && <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <ActionButton action="edit" onClick={submit}>{t('master.editAction')}</ActionButton>
      </Stack>}>
      <Stack id={formId} component="form" spacing={2} onSubmit={event => { event.preventDefault(); if (!pending) submit(); }}>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack spacing={1.5}><Typography variant="h2">{t('master.general')}</Typography>{fieldsContent}</Stack>
        </Paper>
      </Stack>
    </DetailPageLayout>
    {discard && <DiscardDialog onKeep={() => setDiscard(false)} onDiscard={cancel} />}
    {guard}
  </>;
}

/** COMMON-ACTIVITY-001 for a catalog record that keeps Activity History (Branch, INV2.1), below its fields in View. */
function CatalogHistory({ path }: { path: string }) {
  const { t } = useTranslation();
  // Under the catalog key, so a save or status change (which invalidates the catalog) refreshes it.
  const history = useQuery({ queryKey: [path.split('/')[1], 'history', path],
    queryFn: () => api<{ items: ActivityEntry[]; nextCursor: number | null }>(`${path}/history`) });
  return <Stack spacing={1} sx={{ mt: 2 }}>
    <Typography variant="h2">{t('activity.title')}</Typography>
    {history.data ? <DocumentRecordList path={`${path}/history`} items={history.data.items} nextCursor={history.data.nextCursor}
      render={items => <ActivityHistoryTable entries={items} actionLabel={action => t(`master.history.${action}`, { defaultValue: action })}
        fieldLabel={field => label(t, field as FieldKey)} listLabel={key => key} />} />
      : history.error ? <ErrorAlert error={history.error} /> : <LinearProgress aria-label={t('common.loading')} />}
  </Stack>;
}
