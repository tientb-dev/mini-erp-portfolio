import { FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Divider, List, ListItemButton, ListItemText, Paper, TextField, Typography } from '@mui/material';
import { ChevronRight } from '@mui/icons-material';
import { api, token } from '../../services/api-client';
import { PasswordField } from './account';
import { BrandLogo } from '../../shared/components/BrandLogo';

/** Shown once above the form: why the user is back here (ended session, unconfirmed sign-out). */
export interface LoginNotice { severity: 'info' | 'warning'; message: string }

/** PROD4 Public Demo role, configured on the server; empty list when the feature is off. */
interface DemoAccount { username: string; label: string; description: string }

/**
 * Sign-in. With Public Demo on (PROD4), desktop shows Quick Demo and the account form side by side; mobile stacks them,
 * demo first. The username field takes focus only when there is no demo to pick.
 */
export function Login({ onLoggedIn, notice }: { onLoggedIn: () => void; notice?: LoginNotice }) {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [failed, setFailed] = useState<string>();
  const [pending, setPending] = useState<string>();
  const usernameRef = useRef<HTMLInputElement>(null);
  const demo = useQuery({ queryKey: ['demo-accounts'], queryFn: () => api<DemoAccount[]>('/auth/demo-accounts'), retry: false });
  const roles = demo.data ?? [];
  const withDemo = roles.length > 0;

  useEffect(() => {
    if (demo.isFetched && !withDemo) usernameRef.current?.focus();
  }, [demo.isFetched, withDemo]);

  async function signIn(path: string, body: object, failure: string) {
    try {
      const res = await api<{ accessToken: string }>(path, { method: 'POST', body: JSON.stringify(body) });
      token.set(res.accessToken);
      onLoggedIn();
    } catch (error) {
      setFailed((error as { code?: string }).code === 'TOO_MANY_ATTEMPTS' ? t('login.tooMany') : failure);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void signIn('/auth/login', { username, password }, t('login.failed'));
  }

  async function demoSignIn(account: string) {
    setPending(account);
    await signIn('/auth/demo-login', { username: account }, t('login.demoFailed'));
    setPending(undefined);
  }

  const form = (
    <Box component="form" onSubmit={submit} aria-labelledby={withDemo ? 'account-title' : undefined} sx={{ display: 'grid', gap: 2, alignContent: 'start' }}>
      {withDemo && <div>
        <Typography id="account-title" variant="subtitle2">{t('login.accountTitle')}</Typography>
        <Typography variant="body2" color="text.secondary">{t('login.accountHint')}</Typography>
      </div>}
      <TextField label={t('login.username')} value={username} onChange={(e) => setUsername(e.target.value)} required
        inputRef={usernameRef} autoComplete="username" />
      <PasswordField label={t('login.password')} value={password} onChange={setPassword} autoComplete="current-password" />
      <Button type="submit" variant={withDemo ? 'outlined' : 'contained'}>{t('login.submit')}</Button>
      <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>{t('login.forgot')}</Typography>
    </Box>
  );

  return (
    <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '100vh', px: 2, py: 3 }}>
      <Paper sx={{ p: { xs: 2.5, sm: 3 }, width: '100%', maxWidth: withDemo ? 920 : 420, display: 'grid', gap: 2 }}>
        <div>
          <Box sx={{ mb: 1.5 }}><BrandLogo size={36} /></Box>
          <Typography variant="h1">{t('login.title')}</Typography>
          <Typography variant="body2" color="text.secondary">{t('login.subtitle')}</Typography>
        </div>
        {notice && !failed && <Alert severity={notice.severity}>{notice.message}</Alert>}
        {failed && <Alert severity="error">{failed}</Alert>}
        {!withDemo ? form : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.15fr auto 1fr' }, gap: { xs: 2, md: 3 }, alignItems: 'start' }}>
            <section aria-labelledby="demo-title">
              <Typography id="demo-title" variant="subtitle2">{t('login.demoTitle')}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{t('login.demoHint')}</Typography>
              <List disablePadding sx={{ display: 'grid', gap: 1 }}>
                {roles.map(r => (
                  <ListItemButton key={r.username} disabled={Boolean(pending)} onClick={() => void demoSignIn(r.username)}
                    sx={{ border: 1, borderColor: 'divider', borderRadius: 1, py: 1, gap: 1.5,
                      '&:hover': { borderColor: 'primary.main', bgcolor: 'action.hover' },
                      '&:hover .demo-go, &.Mui-focusVisible .demo-go': { color: 'primary.main', transform: 'translateX(2px)' } }}>
                    <ListItemText primary={r.label} secondary={r.description} sx={{ my: 0 }}
                      slotProps={{ primary: { variant: 'body2', sx: { fontWeight: 600 } }, secondary: { variant: 'caption' } }} />
                    <ChevronRight className="demo-go" fontSize="small" sx={{ color: 'text.secondary', transition: 'transform 120ms, color 120ms' }} />
                  </ListItemButton>
                ))}
              </List>
            </section>
            <Divider orientation="vertical" sx={{ display: { xs: 'none', md: 'block' }, height: '100%' }} />
            <Divider sx={{ display: { md: 'none' }, typography: 'caption', color: 'text.secondary' }}>{t('login.demoOr')}</Divider>
            {form}
          </Box>
        )}
      </Paper>
    </Box>
  );
}
