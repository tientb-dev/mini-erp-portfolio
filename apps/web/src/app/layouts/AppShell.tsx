import { useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppBar, Box, Button, Drawer, IconButton, Toolbar, useMediaQuery } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import { fillMedia, tokens } from '../../config/theme';
import { DossierConfigurationRoute } from '../../features/document-dossier';
import { PrNotifications } from '../../features/procurement';
import { AccountMenu, useMe } from '../../features/identity';
import { NavContext, pagePath } from '../../shared/navigation';
import { NAV, PAGE_CREATE, PageKey, PAGES } from '../routes';
import { HeaderNav } from './HeaderNav';
import { setColumnWidthAccount } from '../../shared/utils/column-widths';
import { readMini, SideNav, writeMini } from './SideNav';
import { ErrorPage, PageErrorBoundary } from '../../shared/components/ErrorPage';
import { BrandLogo } from '../../shared/components/BrandLogo';

const pageOf = (path?: string) => (Object.keys(PAGES) as PageKey[]).find((k) => pagePath(k) === `/${path}`) ?? null;

/** `/:page/:id?` → that page (with `initialId`) when the user may view it; unknown → 404, not allowed → 403 (AO3.2 F23). */
function PageRoute({ allowed, has }: { allowed: (k: PageKey) => boolean; has: (p: string) => boolean }) {
  const { page: path, id } = useParams();
  const page = pageOf(path);
  if (!page) return <ErrorPage kind={404} />;
  if (!allowed(page)) return <ErrorPage kind={403} />;
  const creating = id === 'new' && PAGE_CREATE[page] && has(PAGE_CREATE[page]);
  if (id === 'new' && PAGE_CREATE[page] && !creating) return <ErrorPage kind={403} />;
  if (id && !creating && !/^[1-9]\d*$/.test(id)) return <ErrorPage kind={404} />;
  const Page = PAGES[page][0];
  return <Page key={`${page}-${id ?? ''}`} initialId={creating ? 0 : id ? Number(id) : undefined} />;
}

export function AppShell({ onLogout, onPasswordChanged }: { onLogout: () => void; onPasswordChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const me = useMe();
  setColumnWidthAccount(me.data?.id); // list column widths are kept per account (AO3.2 F24/F29)
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const page = pageOf(pathname.split('/')[1]);
  const active = page === 'purchaseNeeds' ? 'purchaseOrders' : page; // PO3: Hàng cần mua lives under the PO menu
  const allowed = (k: PageKey) => Boolean(me.data?.permissions.includes(PAGES[k][1])
    || (k === 'workflowConfiguration' && me.data?.permissions.includes('PR.CONFIGURE')));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mini, setMini] = useState(readMini);
  const toggleMini = () => setMini(m => { writeMini(!m); return !m; });
  const desktop = useMediaQuery('(min-width:900px)');
  const first = NAV.flatMap((g) => g.items).find(allowed);
  const openDoc = (p: string, id: number) => navigate(pagePath(p, id));

  return (
    // The shell fills the viewport exactly: the document never scrolls; the sidebar and the main area scroll on their own.
    <Box sx={{ display: 'flex', height: '100dvh', overflow: 'hidden' }}>
      <AppBar position="fixed" color="inherit" sx={{ zIndex: (th) => th.zIndex.drawer + 1 }}>
        <Toolbar variant="dense" sx={{ gap: 1 }}>
          {!desktop && (
            <IconButton edge="start" aria-label={t('nav.open')} onClick={() => setMobileOpen(true)}><MenuIcon /></IconButton>
          )}
          <Box sx={{ mr: 2, display: 'flex' }}><BrandLogo iconOnly={desktop && mini} /></Box>
          <Box sx={{ flexGrow: 1 }} />
          {/* F07: right-hand cluster Danh mục → Hệ thống → language → notifications → account; menus open right-aligned, clear of the sidebar. */}
          {desktop && <HeaderNav active={active} allowed={allowed} />}
          <Button size="small" onClick={() => void i18n.changeLanguage(i18n.language === 'en' ? 'vi' : 'en')}>{t('app.language')}</Button>
          {me.data && <PrNotifications userId={me.data.id} openPr={id => openDoc("purchase-requisitions", id)} openPo={id => openDoc("purchase-orders", id)} openGrr={id => openDoc("goods-receipt-requests", id)} openGr={id => openDoc("goods-receipts", id)} openGir={id => openDoc("goods-issue-requests", id)} openGi={id => openDoc("goods-issues", id)} />}
          {me.data && <AccountMenu me={me.data} onLogout={onLogout} onPasswordChanged={onPasswordChanged} />}
        </Toolbar>
      </AppBar>
      <Drawer
        variant={desktop ? 'permanent' : 'temporary'}
        open={desktop || mobileOpen}
        onClose={() => setMobileOpen(false)}
        sx={{ width: desktop ? (mini ? tokens.sidebarMiniWidth : tokens.sidebarWidth) : 0, flexShrink: 0,
          '& .MuiDrawer-paper': { overflowX: 'hidden', display: 'flex', flexDirection: 'column' } }}
      >
        <Toolbar variant="dense" />
        <SideNav active={active} allowed={allowed} withHeaderGroups={!desktop} onNavigate={() => setMobileOpen(false)}
          mini={desktop && mini} onToggleMini={desktop ? toggleMini : undefined} />
      </Drawer>
      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <Toolbar variant="dense" sx={{ flexShrink: 0 }} />
        {/* The only vertical scroller for page content; DetailPageLayout's footer sticks to its bottom edge. */}
        <Box data-main-scroll sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {/* A fill page is held to the main area's height so its own data region scrolls instead (see fillMedia). */}
          <Box sx={{ flex: '1 0 auto', display: 'flex', flexDirection: 'column', minWidth: 0, px: { xs: 2, md: 3 }, py: 3, [fillMedia]: { '&:has([data-fill-page])': { flex: '1 1 0', minHeight: 0 } } }}>
            <NavContext.Provider value={openDoc}>
              {me.data && (
                <PageErrorBoundary resetKey={pathname}><Routes>
                  <Route path="/" element={first ? <Navigate to={pagePath(first)} replace /> : null} />
                  {/* UAT-01: Login renders at any URL, so a sign-in at /login (or revisiting it) lands on the default page. */}
                  <Route path="/login" element={<Navigate to={first ? pagePath(first) : '/'} replace />} />
                  <Route path="/inventory-lots" element={<Navigate replace to={{
                    pathname: '/inventory', search: new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(search)), view: 'lots' }).toString(),
                  }} />} />
                  <Route path="/dossier-configurations/:documentType" element={allowed('dossierConfigurations')
                    ? <DossierConfigurationRoute /> : <ErrorPage kind={403} />} />
                  <Route path="/:page/:id?" element={<PageRoute allowed={allowed} has={(p) => Boolean(me.data?.permissions.includes(p))} />} />
                  <Route path="*" element={<ErrorPage kind={404} />} />
                </Routes></PageErrorBoundary>
              )}
            </NavContext.Provider>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
