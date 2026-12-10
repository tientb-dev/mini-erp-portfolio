import { afterAll, expect, it } from 'vitest';
import i18n from '../../config/i18n';
import { permissionName } from './permission-names';

// Current system catalog (permissions seeded by migrations) and the five fixed candidate groups.
const CODES = ['PRODUCT.VIEW', 'PRODUCT.CREATE', 'PRODUCT.UPDATE', 'PROCUREMENT_CATALOG.MANAGE', 'UOM.MANAGE', 'WAREHOUSE.VIEW',
  'WAREHOUSE.CREATE', 'WAREHOUSE.UPDATE', 'CUSTOMER.VIEW', 'CUSTOMER.CREATE', 'CUSTOMER.UPDATE', 'SUPPLIER.VIEW', 'SUPPLIER.CREATE',
  'SUPPLIER.UPDATE', 'DOSSIER_TYPE.VIEW', 'DOSSIER_TYPE.MANAGE', 'DOSSIER_CONFIG.MANAGE', 'SALES_CONTRACT.VIEW', 'SALES_CONTRACT.CREATE',
  'SALES_CONTRACT.ASSIGN_PM', 'SALES_CONTRACT.CONFIGURE', 'PR.VIEW', 'PR.CREATE', 'PR.APPROVE', 'PR.RECEIVE', 'PR.REASSIGN',
  'PR.DOSSIER_MANAGE', 'PR.CONFIGURE', 'PO.VIEW', 'PO.CREATE', 'PO.APPROVE', 'PR.VIEW_PRICE', 'PO.VIEW_PRICE', 'GRR.VIEW_PRICE', 'GR.VIEW_PRICE', 'GRR.VIEW', 'GRR.CREATE', 'GRR.APPROVE', 'GR.VIEW',
  'GR.CREATE', 'GR.DECLARE_DETAILS', 'GR.APPROVE', 'GIR.VIEW', 'GIR.CREATE', 'GIR.APPROVE', 'GIR.COMPLETE', 'GI.VIEW', 'GI.CREATE',
  'GI.APPROVE', 'INVENTORY.VIEW', 'USER.VIEW', 'USER.MANAGE', 'ROLE.VIEW', 'ROLE.MANAGE', 'ORGANIZATION.VIEW', 'ORGANIZATION.MANAGE'];
const GROUPS = ['SC_RESPONSIBLE_SALES', 'SC_RESPONSIBLE_PM', 'PR_APPROVE_SALES', 'PR_APPROVE_PM', 'PR_RECEIVE'];

afterAll(() => i18n.changeLanguage('vi'));

it.each(['vi', 'en'])('names every catalog permission and candidate group in %s', async lang => {
  await i18n.changeLanguage(lang);
  for (const code of CODES) expect(i18n.exists(`permissionNames.${code.replace('.', '_')}`), code).toBe(true);
  for (const code of GROUPS) expect(i18n.exists(`workflowConfig.groups.${code}`), code).toBe(true);
});

it('switches language by code and falls back to the API name for an unknown permission', async () => {
  await i18n.changeLanguage('en');
  expect(permissionName(i18n.t, 'PR.VIEW', 'Xem đề nghị mua hàng')).toBe('View purchase requisitions');
  await i18n.changeLanguage('vi');
  expect(permissionName(i18n.t, 'PR.VIEW')).toBe('Xem đề nghị mua hàng');
  expect(permissionName(i18n.t, 'NEW.KEY', 'Tên từ API')).toBe('Tên từ API');
});
