import { Component, ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Box, Button, Stack, Typography } from '@mui/material';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import ErrorOutline from '@mui/icons-material/ErrorOutlineOutlined';
import SearchOff from '@mui/icons-material/SearchOff';

type Kind = 403 | 404 | 500;
const ICONS = { 403: BlockOutlined, 404: SearchOff, 500: ErrorOutline };

/**
 * AO3.2 F23: page-level 403/404/500 with one layout and a way back. Never shows technical detail; form, validation
 * and conflict errors stay on the form or in ActionResultDialog.
 */
export function ErrorPage({ kind }: { kind: Kind }) {
  const { t } = useTranslation();
  const Icon = ICONS[kind];
  return (
    <Stack role="alert" spacing={1.5} sx={{ flex: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center', py: 6 }}>
      <Box aria-hidden sx={{ width: 72, height: 72, borderRadius: '50%', display: 'grid', placeItems: 'center',
        bgcolor: 'action.hover', color: kind === 500 ? 'error.main' : 'text.secondary', '& svg': { fontSize: 40 } }}><Icon /></Box>
      <Typography variant="overline" color="text.secondary">{kind}</Typography>
      <Typography variant="h2" sx={{ fontSize: '1.25rem' }}>{t(`errorPage.${kind}.title`)}</Typography>
      <Typography color="text.secondary" sx={{ maxWidth: 480 }}>{t(`errorPage.${kind}.message`)}</Typography>
      <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
        {kind === 500 && <Button variant="outlined" onClick={() => window.location.reload()}>{t('errorPage.reload')}</Button>}
        <Button variant="contained" component={RouterLink} to="/" reloadDocument={kind === 500}>{t('errorPage.home')}</Button>
      </Stack>
    </Stack>
  );
}

/** Catches a render crash in the page area and shows the 500 page instead of a blank screen; `resetKey` clears it on navigation. */
export class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };
  static getDerivedStateFromError() { return { failed: true }; }
  static getDerivedStateFromProps(props: { resetKey: string }, state: { failed: boolean; key: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }
  render() { return this.state.failed ? <ErrorPage kind={500} /> : this.props.children; }
}
