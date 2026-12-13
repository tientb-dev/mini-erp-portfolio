import { useState } from 'react';
import ArrowDownward from '@mui/icons-material/ArrowDownward';
import History from '@mui/icons-material/History';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, Chip, Divider, LinearProgress, Link, Paper, Stack, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api-client';
import { ErrorAlert, ListPageLayout } from '../../shared/components';
import { LineTraceButton, TraceTimelineItem, TraceDocumentCard, type TraceNode } from '../../shared/components/DocumentTrace';
import { ActionButton } from '../../shared/components/ActionButton';
import { InventoryInformation, InventoryInformationHistory } from './InventoryInformationDialog';

const sourceKind: Partial<Record<TraceNode['kind'], TraceNode['kind']>> = {
  GI: 'GIR', GR: 'GRR', GRR: 'PO', PO: 'PR', PR: 'SALES_CONTRACT',
};

function connected(current?: TraceNode, next?: TraceNode) {
  return Boolean(current && next && (sourceKind[current.kind] === next.kind ||
    (current.kind === 'GIR' && next.kind === 'SALES_CONTRACT')));
}

type Option = { id: number; serialNumber: string; partNumber: string };
type Contract = { id: number; documentNumber: string } | null;
type Serial = Omit<Option, 'id'> & {
  productName: string; serialStatus: string; warehouseName: string;
  sourceContract: Contract; targetContract: Contract; nodes: TraceNode[]; hasPrTrace: boolean;
  goodsReceipt?: Contract;
};

export function SerialLookupPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const serialId = params.get('serialId');
  const keyword = input?.trim() ?? '';
  const suggestions = useQuery({
    queryKey: ['serial-lookup-options', keyword],
    queryFn: () => api<Option[]>('/inventories/serial-lookup?q=' + encodeURIComponent(keyword)),
    enabled: Boolean(keyword),
  });
  const lookup = useQuery({
    queryKey: ['serial-lookup', serialId],
    queryFn: () => api<Serial>('/inventories/serial-lookup?serialId=' + encodeURIComponent(serialId ?? '')),
    enabled: Boolean(serialId),
  });
  const serial = lookup.data;
  const selected = serial && serialId ? { id: Number(serialId), serialNumber: serial.serialNumber, partNumber: serial.partNumber } : null;
  const back = location.state?.inventoryBack;
  const contract = (value: Contract) => value
    ? <Link component={RouterLink} to={'/sales-contracts/' + value.id}>{value.documentNumber}</Link> : '—';
  const fields = serial ? [
    ['SN', serial.serialNumber],
    [t('product.partNumber'), serial.partNumber],
    [t('product.name'), serial.productName],
    [t('inventory.serialStatus'), <Chip size="small" label={t('inventory.serialStates.' + serial.serialStatus)} />],
    [t('inventory.warehouse'), serial.warehouseName],
    [t('inventory.trace.source'), contract(serial.sourceContract)],
    [t('inventory.trace.target'), contract(serial.targetContract)],
    ...(serial.goodsReceipt ? [[t('lots.goodsReceipt'), <Link component={RouterLink}
      to={`/goods-receipts/${serial.goodsReceipt.id}`}>{serial.goodsReceipt.documentNumber}</Link>]] as const : []),
  ] as const : [];
  const traceGroups = [
    { label: 'outbound', nodes: serial?.nodes.filter(node => node.kind === 'GI' || node.kind === 'GIR' ||
      (node.kind === 'SALES_CONTRACT' && node.documentNumber === serial.targetContract?.documentNumber &&
        node.documentNumber !== serial.sourceContract?.documentNumber)) },
    { label: 'inbound', nodes: serial?.nodes.filter(node => node.kind !== 'GI' && node.kind !== 'GIR' &&
      (node.kind !== 'SALES_CONTRACT' || node.documentNumber === serial.sourceContract?.documentNumber)) },
    { label: 'relatedContracts', nodes: serial?.nodes.filter(node => node.kind === 'SALES_CONTRACT' &&
      node.documentNumber !== serial.sourceContract?.documentNumber && node.documentNumber !== serial.targetContract?.documentNumber) },
  ];
  return <ListPageLayout title={t('nav.serialLookup')} onBack={typeof back === 'string' ? () => navigate(back) : undefined}
    toolbar={<Autocomplete options={suggestions.data ?? []} value={selected} inputValue={input ?? selected?.serialNumber ?? ''}
      onInputChange={(_event, value, reason) => { if (reason === 'input' || reason === 'clear') setInput(value); }}
      onChange={(_event, row) => {
        setInput(null);
        if (row && String(row.id) === serialId) return;
        setParams(row ? { serialId: String(row.id) } : {}, { state: location.state });
      }}
      filterOptions={rows => rows} getOptionLabel={row => row.serialNumber}
      isOptionEqualToValue={(a, b) => a.id === b.id} loading={suggestions.isFetching}
      noOptionsText={t(keyword ? 'inventory.trace.noMatches' : 'inventory.trace.enterSerial')}
      renderOption={(props, row) => <li {...props} key={row.id}>{row.serialNumber} · {row.partNumber}</li>}
      renderInput={props => <TextField {...props} label={t('inventory.trace.search')} size="small" />}
      sx={{ maxWidth: 420 }} />}>
    <ErrorAlert error={lookup.error ?? suggestions.error} />
    {lookup.isLoading && <LinearProgress />}
    {serial && <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Paper variant="outlined" sx={{ width: { xs: '100%', md: '37%' }, p: 2,
        '@media (min-width: 900px) and (min-height: 700px)': { position: 'sticky', top: 16 },
      }}>
        <Stack direction="row" useFlexGap sx={{ mb: 1, gap: 1, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="h6">{t(serial.serialStatus === 'ISSUED' ? 'inventory.trace.lastKnown' : 'inventory.trace.item')}</Typography>
          <ActionButton action="edit" startIcon={<History />} variant="outlined" size="small"
            onClick={() => setHistoryId(Number(serialId))}>
            {t('inventory.info.history')}
          </ActionButton>
        </Stack>
        <Stack component="dl" divider={<Divider />} sx={{ m: 0 }}>
          {fields.map(([label, value]) => <Stack key={label} direction="row" sx={{ py: 0.75, gap: 1 }}>
            <Typography component="dt" sx={{ flex: '0 0 42%' }} color="text.secondary">{label}</Typography>
            <Typography component="dd" sx={{ m: 0, overflowWrap: 'anywhere' }}>{value || '—'}</Typography>
          </Stack>)}
        </Stack>
        <Stack sx={{ mt: 1.5 }}>
          <InventoryInformation target={{ kind: 'serials', id: Number(serialId) }} issued={serial.serialStatus === 'ISSUED'} reference={serial.serialNumber} />
        </Stack>
      </Paper>
      <Stack key={serialId} spacing={1} sx={{ flex: 1, minWidth: 0, width: '100%' }}>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Typography variant="h6">{t('inventory.trace.documents')}</Typography>
          {serial.hasPrTrace && <LineTraceButton entry="SN" id={Number(serialId)}
            partNumber={serial.partNumber} productName={serial.productName} reference={'SN ' + serial.serialNumber} />}
        </Stack>
        {serial.nodes.length === 0 && <Typography color="text.secondary">{t('inventory.trace.missingDocuments')}</Typography>}
        {serial.nodes.length > 0 && <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'text.secondary' }}>
          <ArrowDownward sx={{ fontSize: 17 }} />
          <Typography variant="body2">{t('inventory.trace.direction')}</Typography>
        </Stack>}
        {traceGroups.map(({ label, nodes }) => nodes?.length ? <Stack key={label} component="section" spacing={1}>
          <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700, pl: 5.5 }}>{t('inventory.trace.' + label)}</Typography>
          <Stack component="ol" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {nodes.map((node, index) => <TraceTimelineItem key={node.kind + node.documentNumber}
              fromPrevious={connected(nodes[index - 1], node)} toNext={connected(node, nodes[index + 1])}>
              <TraceDocumentCard node={node} serial />
            </TraceTimelineItem>)}
          </Stack>
        </Stack> : null)}
      </Stack>
    </Stack>}
    {historyId !== null && serial && String(historyId) === serialId && <InventoryInformationHistory
      target={{ kind: 'serials', id: historyId }} reference={serial.serialNumber} onClose={() => setHistoryId(null)} />}
  </ListPageLayout>;
}
