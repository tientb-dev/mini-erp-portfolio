import { WorkflowConfigurationPage } from '../features/workflow';
import { ComponentType } from 'react';
import { SvgIconComponent } from '@mui/icons-material';
import AdminPanelSettingsOutlined from '@mui/icons-material/AdminPanelSettingsOutlined';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import AssignmentReturnedOutlined from '@mui/icons-material/AssignmentReturnedOutlined';
import AssignmentReturnOutlined from '@mui/icons-material/AssignmentReturnOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import FolderOutlined from '@mui/icons-material/FolderOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import HistoryOutlined from '@mui/icons-material/HistoryOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import MoveToInboxOutlined from '@mui/icons-material/MoveToInboxOutlined';
import OutboxOutlined from '@mui/icons-material/OutboxOutlined';
import PlaylistAddOutlined from '@mui/icons-material/PlaylistAddOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import ShoppingCartOutlined from '@mui/icons-material/ShoppingCartOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import WarehouseOutlined from '@mui/icons-material/WarehouseOutlined';
import WorkspacesOutlined from '@mui/icons-material/WorkspacesOutlined';
import PlaceOutlined from '@mui/icons-material/PlaceOutlined';
import ApartmentOutlined from '@mui/icons-material/ApartmentOutlined';
import WorkOutline from '@mui/icons-material/WorkOutlined';
import PeopleOutlined from '@mui/icons-material/PeopleOutlined';
import { JobTitlesPage, OrgUnitsPage, RolesPage, UsersPage } from '../features/administration';
import { InventoryPage, InventoryTransactionsPage, SerialLookupPage } from '../features/inventory';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { BranchesPage, BrandsPage, CurrenciesPage, CustomersPage, DeliveryLocationsPage, DossierTypesPage, PaymentTermsPage, ProductsPage, SuppliersPage, TaxRatesPage, StorageLocationsPage, TemporaryProductsPage, UnitsOfMeasurePage, WarehouseGroupsPage, WarehousesPage } from '../features/master-data';
import { GoodsIssueRequestsPage, GoodsIssuesPage } from '../features/outbound';
import { GoodsReceiptRequestsPage, GoodsReceiptsPage, PurchaseNeedsPage, PurchaseOrdersPage, PurchaseRequisitionsPage } from '../features/procurement';
import { DossierConfigurationsPage } from '../features/document-dossier';
import { SalesContractsPage } from '../features/sales-contracts';

/**
 * Each page with the permission needed to open it and its sidebar icon; the sidebar hides pages the user cannot view.
 * URL: `/<kebab-key>` and `/<kebab-key>/<id>` (pagePath); the page gets the id as `initialId`.
 */
export const PAGES = {
  salesContracts: [SalesContractsPage, 'SALES_CONTRACT.VIEW', DescriptionOutlined],
  purchaseRequisitions: [PurchaseRequisitionsPage, 'PR.VIEW', PlaylistAddOutlined],
  purchaseOrders: [PurchaseOrdersPage, 'PO.VIEW', ReceiptLongOutlined],
  purchaseNeeds: [PurchaseNeedsPage, 'PO.CREATE', ShoppingCartOutlined],
  goodsReceiptRequests: [GoodsReceiptRequestsPage, 'GRR.VIEW', AssignmentReturnedOutlined],
  goodsReceipts: [GoodsReceiptsPage, 'GR.VIEW', MoveToInboxOutlined],
  goodsIssueRequests: [GoodsIssueRequestsPage, 'GIR.VIEW', AssignmentReturnOutlined],
  goodsIssues: [GoodsIssuesPage, 'GI.VIEW', OutboxOutlined],
  inventory: [InventoryPage, 'INVENTORY.VIEW', Inventory2Outlined],
  inventoryTransactions: [InventoryTransactionsPage, 'INVENTORY.VIEW', HistoryOutlined],
  serialLookup: [SerialLookupPage, 'INVENTORY.VIEW', SearchOutlined],
  products: [ProductsPage, 'PRODUCT.VIEW', CategoryOutlined],
  temporaryProducts: [TemporaryProductsPage, 'PRODUCT.VIEW', CategoryOutlined],
  brands: [BrandsPage, 'PRODUCT.VIEW', StorefrontOutlined],
  unitsOfMeasure: [UnitsOfMeasurePage, 'PRODUCT.VIEW', CategoryOutlined],
  currencies: [CurrenciesPage, 'PRODUCT.VIEW', ReceiptLongOutlined],
  dossierTypes: [DossierTypesPage, 'DOSSIER_TYPE.VIEW', FolderOutlined],
  workflowConfiguration: [WorkflowConfigurationPage, 'SALES_CONTRACT.CONFIGURE', AccountTreeOutlined],
  dossierConfigurations: [DossierConfigurationsPage, 'DOSSIER_CONFIG.MANAGE', FolderOutlined],
  taxRates: [TaxRatesPage, 'PRODUCT.VIEW', ReceiptLongOutlined],
  paymentTerms: [PaymentTermsPage, 'PRODUCT.VIEW', ReceiptLongOutlined],
  deliveryLocations: [DeliveryLocationsPage, 'PRODUCT.VIEW', LocalShippingOutlined],
  branches: [BranchesPage, 'BRANCH.VIEW', ApartmentOutlined],
  warehouseGroups: [WarehouseGroupsPage, 'WAREHOUSE_GROUP.VIEW', WorkspacesOutlined],
  warehouses: [WarehousesPage, 'WAREHOUSE.VIEW', WarehouseOutlined],
  storageLocations: [StorageLocationsPage, 'WAREHOUSE.VIEW', PlaceOutlined],
  customers: [CustomersPage, 'CUSTOMER.VIEW', GroupsOutlined],
  suppliers: [SuppliersPage, 'SUPPLIER.VIEW', LocalShippingOutlined],
  orgUnits: [OrgUnitsPage, 'ORGANIZATION.VIEW', AccountTreeOutlined],
  jobTitles: [JobTitlesPage, 'ORGANIZATION.VIEW', BadgeOutlined],
  users: [UsersPage, 'USER.VIEW', PeopleOutlined],
  roles: [RolesPage, 'ROLE.VIEW', AdminPanelSettingsOutlined],
} as const satisfies Record<string, readonly [ComponentType<{ initialId?: number }>, string, SvgIconComponent]>;

export type PageKey = keyof typeof PAGES;

export const PAGE_CREATE: Partial<Record<PageKey, string>> = {
  goodsIssues: 'GI.CREATE',
  salesContracts: 'SALES_CONTRACT.CREATE', purchaseRequisitions: 'PR.CREATE', purchaseOrders: 'PO.CREATE', goodsReceiptRequests: 'GRR.CREATE', goodsReceipts: 'GR.CREATE', goodsIssueRequests: 'GIR.CREATE', products: 'PRODUCT.CREATE', temporaryProducts: 'PROCUREMENT_CATALOG.MANAGE',
  brands: 'PROCUREMENT_CATALOG.MANAGE', unitsOfMeasure: 'UOM.MANAGE', branches: 'BRANCH.CREATE', warehouseGroups: 'WAREHOUSE_GROUP.CREATE', warehouses: 'WAREHOUSE.CREATE', storageLocations: 'WAREHOUSE.UPDATE',
  customers: 'CUSTOMER.CREATE', suppliers: 'SUPPLIER.CREATE', currencies: 'PROCUREMENT_CATALOG.MANAGE',
  taxRates: 'PROCUREMENT_CATALOG.MANAGE', paymentTerms: 'PROCUREMENT_CATALOG.MANAGE', deliveryLocations: 'PROCUREMENT_CATALOG.MANAGE', dossierTypes: 'DOSSIER_TYPE.MANAGE', roles: 'ROLE.MANAGE', jobTitles: 'ORGANIZATION.MANAGE', users: 'USER.MANAGE',
};


/** Sidebar groups (parent → children) follow business modules; `header` groups move to header dropdowns on desktop (AO3.2 F07). */
export const NAV: { group: string; icon: SvgIconComponent; items: PageKey[]; header?: true }[] = [
  { group: 'nav.sales', icon: WorkOutline, items: ['salesContracts'] },
  { group: 'nav.purchasing', icon: ShoppingCartOutlined, items: ['purchaseRequisitions', 'purchaseOrders'] },
  { group: 'nav.warehouseOps', icon: StorefrontOutlined, items: ['goodsReceiptRequests', 'goodsReceipts', 'goodsIssueRequests', 'goodsIssues'] },
  { group: 'nav.inventoryModule', icon: Inventory2Outlined, items: ['inventory', 'inventoryTransactions', 'serialLookup'] },
  { group: 'nav.masterData', icon: FolderOutlined, items: ['products', 'temporaryProducts', 'brands', 'unitsOfMeasure', 'branches', 'warehouseGroups', 'warehouses', 'storageLocations', 'customers', 'suppliers', 'currencies', 'taxRates', 'paymentTerms', 'deliveryLocations', 'dossierTypes'], header: true },
  { group: 'nav.system', icon: FolderOutlined, items: ['orgUnits', 'jobTitles', 'users', 'roles', 'dossierConfigurations', 'workflowConfiguration'], header: true },
];
