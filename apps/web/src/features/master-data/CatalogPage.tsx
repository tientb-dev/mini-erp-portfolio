import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconButton, MenuItem, Stack, Switch, TextField, Tooltip } from '@mui/material';
import Edit from '@mui/icons-material/EditOutlined';
import Copy from '@mui/icons-material/ContentCopyOutlined';
import type { GridColDef, GridSortModel } from '@mui/x-data-grid';
import { api, ApiError, catalogSelectionPath } from '../../services/api-client';
import { ActionResultDialog, DataTable, DetailPageLayout, FilterToolbar, FormDialog, GridText, ListPageLayout } from '../../shared/components';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { useMe } from '../identity';
import { SearchInput } from '../../shared/components/SearchInput';
import { CatalogEditor } from './CatalogEditor';
import { ProjectWarehouseGroup } from './ProjectWarehouseGroup';
import { ActionButton } from '../../shared/components/ActionButton';
import { activationBlocker, Catalog, parentField, parentLabel, displayDecimal, Entry, entryCode, label, statusLabel } from './catalogs';

export function CatalogPage({ catalog, initialId }: { catalog: Catalog; initialId?: number }) {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const permissions = useMe().data?.permissions ?? [];
  const path = `/${catalog.path}`;
  const { search, state, key: locationKey } = useLocation();
  const listParams = new URLSearchParams(search);
  listParams.delete('mode');
  listParams.delete('copy');
  const listSearch = listParams.size ? '?' + listParams : '';
  const listUrl = path + listSearch;
  const catalogKey = [catalog.key === 'unitsOfMeasure' ? 'uoms' : catalog.path];
  const catalogQuery = useQuery({ queryKey: catalogKey, queryFn: () => api<Entry[]>(path) });
  const isProduct = catalog.key === 'products';
  const entry = catalogQuery.data?.find(row => row.id === initialId);
  const copyId = initialId === 0 ? Number(params.get('copy')) : 0;
  const copySource = copyId ? catalogQuery.data?.find(row => row.id === copyId) : undefined;
  const selecting = initialId !== undefined;
  const brands = useQuery({ queryKey: ['brands', selecting ? 'selection' : 'list', entry?.brandId],
    queryFn: () => api<Entry[]>(selecting ? catalogSelectionPath('/brands', entry?.brandId) : '/brands'), enabled: isProduct });
  const uoms = useQuery({ queryKey: ['uoms', selecting ? 'selection' : 'list', entry?.unitOfMeasureId],
    queryFn: () => api<Entry[]>(selecting ? catalogSelectionPath('/units-of-measure', entry?.unitOfMeasureId) : '/units-of-measure'), enabled: isProduct });
  // Form of a record with a parent: active parents plus the stored one. The list reads each record's parent with the record.
  const parent = parentField(catalog);
  const parentPath = catalog.parent === 'warehouse' ? '/warehouses' : '/branches';
  const branches = useQuery({ queryKey: [parentPath.slice(1), 'selection', parent && entry?.[parent]],
    queryFn: () => api<Entry[]>(catalogSelectionPath(parentPath, parent && entry?.[parent])),
    enabled: Boolean(parent) && selecting && [catalog.create, catalog.update].some(code => permissions.includes(code)) });
  // INV5.1a: the warehouse form also picks a warehouse group (active ones plus the stored one).
  const hasGroup = catalog.fields.includes('warehouseGroupId');
  const warehouseGroups = useQuery({ queryKey: ['warehouse-groups', 'selection', entry?.warehouseGroupId],
    queryFn: () => api<Entry[]>(catalogSelectionPath('/warehouse-groups', entry?.warehouseGroupId ?? undefined)),
    enabled: hasGroup && selecting && [catalog.create, catalog.update].some(code => permissions.includes(code)) });
  const [confirmation, setConfirmation] = useState<Entry>();
  // Same query as the Project Warehouse Group block (shared cache): a locked configuration changes the deactivation message (UI02).
  const projectGroup = useQuery({ queryKey: ['warehouse-groups', 'project'], enabled: catalog.key === 'warehouseGroups',
    queryFn: () => api<{ locked: boolean } | null>('/warehouse-groups/project') });
  const [activationBlocked, setActivationBlocked] = useState<Entry>();
  const qc = useQueryClient();
  const [result, setResult] = useState<ActionResult | undefined>(() =>
    state?.catalogResult ?? qc.getQueryData<ActionResult>(['catalog-return-result', locationKey]));
  const dismissResult = useCallback(() => setResult(undefined), []);
  useEffect(() => {
    qc.removeQueries({ queryKey: ['catalog-return-result', locationKey], exact: true });
    if (state?.catalogResult) navigate(listUrl, { replace: true, state: null });
  }, [listUrl, locationKey, navigate, qc, state]);
  const [pending, setPending] = useState<number[]>([]);
  const updateStatus = useMutation({
    mutationFn: ({ row, isActive }: { row: Entry; isActive: boolean }) =>
      api(`${path}/${row.id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onMutate: ({ row }) => setPending(ids => [...ids, row.id]),
    onSuccess: async (_response, { row, isActive }) => {
      const { id } = row;
      qc.setQueryData<Entry[]>(catalogKey, rows => rows?.map(row => row.id === id ? { ...row, isActive } : row));
      await qc.invalidateQueries({ queryKey: catalogKey });
      setConfirmation(previous => previous?.id === id ? undefined : previous);
      setResult({ success: true, title: t('master.resultSuccess', { action: t(isActive ? 'master.activate' : 'master.disable') }),
        message: t('master.resultTarget', { name: row.name, code: entryCode(row) }), status: statusLabel(t, isActive) });
    },
    onError: (error, { row, isActive }) => {
      setConfirmation(undefined);
      const reason = error instanceof ApiError ? t('master.statusErrors.' + error.code, { defaultValue: error.message }) : error.message;
      setResult({ success: false, error: { message: reason },
        title: t('master.resultFailure', { action: t(isActive ? 'master.activate' : 'master.disable') }),
        message: t('master.resultTarget', { name: row.name, code: entryCode(row) }),
        hint: error instanceof ApiError ? ({ CATALOG_HAS_ACTIVE_PRODUCTS: t('master.activeProductsHint'),
          BRANCH_HAS_ACTIVE_WAREHOUSE: t('master.branchActiveWarehousesHint'),
          WAREHOUSE_GROUP_INACTIVE: activationBlocker(t, { ...row, warehouseGroupActive: false }) ?? '',
          BRANCH_INACTIVE: activationBlocker(t, { ...row, branchActive: false }) ?? '' } as Record<string, string>)[error.code] : undefined });
    },
    onSettled: () => setPending([]),
  });
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const brand = params.get('brand') ?? '';
  const branch = params.get('branch') ?? '';
  // INV5.1a UI03: warehouse group filter, same pattern as the branch filter; `none` = not mapped yet (W2b).
  const group = params.get('group') ?? '';
  const size = Number(params.get('size'));
  const pageSize = [25, 50, 100].includes(size) ? size : 25;
  const normalized = q.trim().toLocaleLowerCase();
  const filtered = (catalogQuery.data ?? []).filter(row =>
    (!normalized || [entryCode(row), row.name].some(value => value.toLocaleLowerCase().includes(normalized)))
    && (!status || String(row.isActive) === status) && (!brand || String(row.brandId) === brand) && (!branch || !parent || String(row[parent]) === branch)
    && (!group || !hasGroup || (group === 'none' ? !row.warehouseGroupId : String(row.warehouseGroupId) === group)));
  const groupOptions = hasGroup ? [...new Map((catalogQuery.data ?? []).filter(row => row.warehouseGroupId).map(row => [row.warehouseGroupId, row])).values()]
    .sort((a, b) => parentLabel(t, 'warehouseGroup', a).localeCompare(parentLabel(t, 'warehouseGroup', b))) : [];
  const groupValue = group === 'none' || groupOptions.some(row => String(row.warehouseGroupId) === group) ? group : 'all';
  const branchOptions = parent ? [...new Map((catalogQuery.data ?? []).filter(row => row[parent]).map(row => [row[parent], row])).values()]
    .sort((a, b) => parentLabel(t, catalog.parent!, a).localeCompare(parentLabel(t, catalog.parent!, b))) : [];
  const page = Math.max(0, Math.min(Math.trunc(Number(params.get('page'))) || 0, Math.ceil(filtered.length / pageSize) - 1));
  const setFilter = (key: string, value: string) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    next.delete('page');
    return next;
  }, { replace: true });
  const title = t(`nav.${catalog.key}`);
  const canEdit = permissions.includes(catalog.update);
  const canCreate = permissions.includes(catalog.create);
  const openFromList = (url: string) => navigate(url, { state: { catalogListKey: locationKey } });
  const columns: GridColDef<Entry>[] = [
    { field: isProduct ? 'partNumber' : 'code', headerName: catalog.key === 'dossierTypes' ? t('dossier.typeCode') : label(t, isProduct ? 'partNumber' : 'code'), minWidth: 145, flex: 0.75,
      renderCell: ({ row, tabIndex }) => <CatalogRecordLink path={path} row={row} tabIndex={tabIndex} /> },
    { field: 'name', headerName: catalog.key === 'dossierTypes' ? t('dossier.typeName') : label(t, 'name'), flex: 1.5, minWidth: 200 },
    { field: 'description', headerName: label(t, 'description'), flex: 1.5, minWidth: 180 },
    ...(catalog.columns ?? []).map((field): GridColDef<Entry> => ({
      field, headerName: label(t, field), minWidth: field === parent || field === 'warehouseGroupId' ? 230 : 135,
      flex: field === parent || field === 'warehouseGroupId' ? 1.5 : 1,
      valueGetter: (_value, row) => {
        if (field === 'brandId') return brands.data?.find(item => item.id === row.brandId)?.name ?? '';
        if (field === 'unitOfMeasureId') return uoms.data?.find(item => item.id === row.unitOfMeasureId)?.code ?? '';
        if (field === parent) return parentLabel(t, catalog.parent!, row);
        if (field === 'warehouseGroupId') return parentLabel(t, 'warehouseGroup', row);
        return row[field];
      },
      valueFormatter: (value: string | number | boolean | null | undefined) => {
        if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no');
        if (typeof value === 'string' && (field === 'exchangeRate' || field === 'rate')) return displayDecimal(value, i18n.language);
        return value ?? '';
      },
      ...(['exchangeRate', 'decimalPlaces', 'rate'].includes(field) ? { align: 'right', headerAlign: 'right' } : {}),
    })),
  ];
  columns.push({
    field: 'isActive', headerName: t('common.status'), minWidth: 198, sortable: false,
    renderCell: ({ row, tabIndex }) => (
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', height: '100%' }}>
        <Switch size="small" checked={Boolean(row.isActive)} disabled={!canEdit || pending.length > 0 || Boolean(result)}
          slotProps={{ input: { role: 'switch', 'aria-label': `${t('common.status')} ${entryCode(row)}`, tabIndex } }}
          onChange={(_event, isActive) => !isActive ? setConfirmation(row)
            : catalog.key === 'warehouses' && activationBlocker(t, row) ? setActivationBlocked(row) : updateStatus.mutate({ row, isActive })} />
        {statusLabel(t, Boolean(row.isActive))}
      </Stack>
    ),
  });
  if (canCreate || canEdit) columns.push({
    field: 'actions', headerName: t('common.actions'), width: 96, sortable: false, align: 'center',
    renderCell: ({ row, tabIndex }) => <Stack direction="row" sx={{ alignItems: 'center', height: '100%' }}>
      {canEdit && <Tooltip title={t('master.editAction')}><IconButton size="small" color="primary" tabIndex={tabIndex}
        aria-label={`${t('master.editAction')} ${entryCode(row)}`}
        onClick={() => openFromList(`${path}/${row.id}?${new URLSearchParams([...listParams, ['mode', 'edit']])}`)}><Edit fontSize="small" /></IconButton></Tooltip>}
      {canCreate && <Tooltip title={t('master.duplicate')}><IconButton size="small" color="primary" tabIndex={tabIndex}
        aria-label={`${t('master.duplicate')} ${entryCode(row)}`}
        onClick={() => openFromList(`${path}/new?${new URLSearchParams([...listParams, ['copy', String(row.id)]])}`)}><Copy fontSize="small" /></IconButton></Tooltip>}
    </Stack>,
  });
  const sort = params.get('sort');
  const direction = params.get('direction') === 'desc' ? 'desc' : 'asc';
  const sortable = Boolean(sort && columns.some(column => column.field === sort && column.sortable !== false));
  // Stable references (FRONTEND.md): a new model object each render reads as a sort change and sends the grid to page 1.
  const sortModel = useMemo<GridSortModel>(() => (sortable ? [{ field: sort!, sort: direction }] : []), [sortable, sort, direction]);
  const paginationModel = useMemo(() => ({ page, pageSize }), [page, pageSize]);
  const close = (catalogResult?: ActionResult) => {
    if (typeof state?.catalogListKey === 'string') {
      // Pop back to the original list entry and deliver its result once.
      if (catalogResult) qc.setQueryData(['catalog-return-result', state.catalogListKey], catalogResult);
      navigate(-1);
    } else {
      navigate(listUrl, { replace: true, state: catalogResult ? { catalogResult } : null });
    }
  };
  const resultDialog = result && <ActionResultDialog result={result} onClose={dismissResult} />;
  const opened = initialId !== undefined;
  const editor = opened && (initialId === 0 && canCreate && (!copyId || copySource) || entry) && (
    <CatalogEditor catalog={catalog} key={`${initialId}:${params.get('mode')}:${copyId}`} entry={entry} copySource={copySource}
      initiallyEditing={canEdit && params.get('mode') === 'edit'} close={close} report={setResult} showingResult={Boolean(result)} permissions={permissions}
      brands={brands} uoms={uoms} branches={branches} warehouseGroups={warehouseGroups} />
  );
  const missing = opened && !editor;
  if (catalog.fullPage && opened) return editor ? <>{editor}{resultDialog}</> : (
    <DetailPageLayout title={title} loading={catalogQuery.isPending} error={catalogQuery.error} backTo={listUrl} naturalFlow>
      {t('common.notFound')}
    </DetailPageLayout>
  );
  return (
    <>
      <ListPageLayout title={title} error={catalogQuery.error ?? brands.error ?? uoms.error ?? warehouseGroups.error}
        actions={canCreate && <ActionButton action="add" onClick={() => openFromList(path + '/new' + listSearch)}>
          {t('master.create', { name: title.toLocaleLowerCase(i18n.language) })}
        </ActionButton>}
        toolbar={<>{catalog.key === 'warehouseGroups' && <ProjectWarehouseGroup canEdit={canEdit} groups={catalogQuery.data} report={setResult} />}<FilterToolbar refreshing={catalogQuery.isFetching || updateStatus.isPending}
          onRefresh={() => { setParams(size ? { size: String(size) } : {}, { replace: true }); void catalogQuery.refetch(); }}>
          <SearchInput label={t('master.search')} placeholder={t(`searchFields.catalog.${catalog.key}`, { defaultValue: t('searchFields.codeOrName') })}
            value={q} onChange={value => setFilter('q', value)}
            // Two reference filters (branch + warehouse group): a narrower search keeps Làm mới on the filter row at 1366 (COMMON-LIST-002).
            sx={{ flex: { xs: '1 1 100%', sm: hasGroup ? '0 1 320px' : '0 1 420px' }, minWidth: 0 }} />
          <TextField select size="small" label={t('common.status')} value={status || 'all'}
            onChange={event => setFilter('status', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: { xs: '100%', sm: 180 } }}>
            <MenuItem value="all">{t('common.all')}</MenuItem>
            <MenuItem value="true">{statusLabel(t, true)}</MenuItem>
            <MenuItem value="false">{statusLabel(t, false)}</MenuItem>
          </TextField>
          {isProduct && <TextField select size="small" label={label(t, 'brandId')} value={brands.data?.some(item => String(item.id) === brand) ? brand : 'all'}
            onChange={event => setFilter('brand', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: { xs: '100%', sm: 180 } }}>
            <MenuItem value="all">{t('common.all')}</MenuItem>
            {brands.data?.map(item => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
          </TextField>}
          {parent && <TextField select size="small" label={label(t, parent)}
            value={branchOptions.some(row => String(row[parent]) === branch) ? branch : 'all'}
            onChange={event => setFilter('branch', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: { xs: '100%', sm: hasGroup ? 200 : 220 } }}>
            <MenuItem value="all">{t('common.all')}</MenuItem>
            {parent && branchOptions.map(row => <MenuItem key={row[parent]} value={String(row[parent])}>{parentLabel(t, catalog.parent!, row)}</MenuItem>)}
          </TextField>}
          {hasGroup && <TextField select size="small" label={label(t, 'warehouseGroupId')} value={groupValue}
            onChange={event => setFilter('group', event.target.value === 'all' ? '' : event.target.value)} sx={{ width: { xs: '100%', sm: 200 } }}>
            <MenuItem value="all">{t('common.all')}</MenuItem>
            <MenuItem value="none">{t('master.noWarehouseGroup')}</MenuItem>
            {groupOptions.map(row => <MenuItem key={row.warehouseGroupId} value={String(row.warehouseGroupId)}>{parentLabel(t, 'warehouseGroup', row)}</MenuItem>)}
          </TextField>}
        </FilterToolbar></>}>
        <DataTable tableId={`catalog.${catalog.key}`} rows={filtered} columns={columns} maxHeight="clamp(310px, calc(100dvh - 235px), 680px)" loading={catalogQuery.isPending} error={catalogQuery.error}
          sortModel={sortModel}
          onSortModelChange={model => setParams(previous => {
            const next = new URLSearchParams(previous);
            next.delete('page');
            next.delete('sort'); next.delete('direction');
            const first = model[0];
            if (first?.sort) { next.set('sort', first.field); next.set('direction', first.sort); }
            return next;
          }, { replace: true })}
          paginationModel={paginationModel}
          onPaginationModelChange={model => {
            if (catalogQuery.isPending || (model.page === page && model.pageSize === pageSize)) return;
            setParams(previous => {
              const next = new URLSearchParams(previous);
              if (model.page) next.set('page', String(model.page)); else next.delete('page');
              if (model.pageSize !== 25) next.set('size', String(model.pageSize)); else next.delete('size');
              return next;
            }, { replace: true });
          }} />
      </ListPageLayout>
      {editor}
      {missing && !catalogQuery.isPending && <FormDialog title={title} pending={false} canSubmit={false}
        closeLabel={t('common.close')} error={catalogQuery.error} onSubmit={() => {}} onClose={() => close()}>{t('common.notFound')}</FormDialog>}
      {confirmation && <FormDialog title={t('master.disableTitle', { code: entryCode(confirmation) })}
        submitLabel={confirmation.isProject ? undefined : t('master.disable')} closeLabel={confirmation.isProject ? t('common.close') : undefined} submitAction="confirm" pending={pending.includes(confirmation.id)}
        canSubmit={!confirmation.activeWarehouses?.length && !confirmation.isProject} error={null} onClose={() => setConfirmation(undefined)}
        onSubmit={() => updateStatus.mutate({ row: confirmation, isActive: false })}>
        {/* BRANCH-002 / WH-GROUP-003: say why deactivation is blocked (active warehouses, project group) before the user confirms. */}
        {confirmation.isProject ? t(projectGroup.data?.locked ? 'master.warehouseGroupIsProjectLocked' : 'master.warehouseGroupIsProject')
          : confirmation.activeWarehouses?.length
            ? t(catalog.key === 'warehouseGroups' ? 'master.warehouseGroupActiveWarehouses' : 'master.branchActiveWarehouses', { codes: confirmation.activeWarehouses.join(', ') })
            : t(catalog.key === 'branches' ? 'master.branchDisableHint' : catalog.key === 'warehouseGroups' ? 'master.warehouseGroupDisableHint' : 'master.disableHint')}
      </FormDialog>}
      {activationBlocked && <FormDialog title={t('master.activateTitle', { code: entryCode(activationBlocked) })}
        submitLabel={t('master.activate')} submitAction="confirm" pending={false} canSubmit={false} error={null}
        onClose={() => setActivationBlocked(undefined)} onSubmit={() => {}}>
        {activationBlocker(t, activationBlocked)}
      </FormDialog>}
      {resultDialog}
    </>
  );
}

function CatalogRecordLink({ path, row, tabIndex }: { path: string; row: Entry; tabIndex: number }) {
  const { search, key } = useLocation();
  return <GridText linkState={{ catalogListKey: key }} to={path + '/' + row.id + search} tabIndex={tabIndex} value={entryCode(row)} />;
}
