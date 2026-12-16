import { InboundDescription1737244800000 } from './migrations/1737244800000-InboundDescription';
import { GoodsIssueViewPrice1737158400000 } from './migrations/1737158400000-GoodsIssueViewPrice';
import { GoodsIssueDescription1737072000000 } from './migrations/1737072000000-GoodsIssueDescription';
import { GoodsIssueCommonWorkflow1736985600000 } from './migrations/1736985600000-GoodsIssueCommonWorkflow';
import { IssueRequestWarehouseGroup1736899200000 } from './migrations/1736899200000-IssueRequestWarehouseGroup';
import { OutboundAuthorization1736812800000 } from './migrations/1736812800000-OutboundAuthorization';
import { WarehouseGroups1736726400000 } from './migrations/1736726400000-WarehouseGroups';
import { InventoryCurrentInformation1736640000000 } from './migrations/1736640000000-InventoryCurrentInformation';
import { InventoryViewPrice1736553600000 } from './migrations/1736553600000-InventoryViewPrice';
import { DocumentDossierSupplement1735257600000 } from './migrations/1735257600000-DocumentDossierSupplement';
import { PublicDemoSession1735344000000 } from './migrations/1735344000000-PublicDemoSession';
import { Branches1735430400000 } from './migrations/1735430400000-Branches';
import { BranchWorkflowCandidates1735603200000 } from './migrations/1735603200000-BranchWorkflowCandidates';
import { DefaultDossierPermissions1735689600000 } from './migrations/1735689600000-DefaultDossierPermissions';
import { QuantityPrecision1735776000000 } from './migrations/1735776000000-QuantityPrecision';
import { InventoryAuthorization1735862400000 } from './migrations/1735862400000-InventoryAuthorization';
import { PriceAuthorization1735948800000 } from './migrations/1735948800000-PriceAuthorization';
import { GrrCommonWorkflow1736035200000 } from './migrations/1736035200000-GrrCommonWorkflow';
import { PurchaseTypeGrrFinance1736121600000 } from './migrations/1736121600000-PurchaseTypeGrrFinance';
import { GrCommonWorkflow1736208000000 } from './migrations/1736208000000-GrCommonWorkflow';
import { StorageLocations1736294400000 } from './migrations/1736294400000-StorageLocations';
import { DocumentDraftApprovers1736467200000 } from './migrations/1736467200000-DocumentDraftApprovers';
import { GrDraftAssignees1736380800000 } from './migrations/1736380800000-GrDraftAssignees';
import { PurchaseOrderProductIntegration1735171200000 } from './migrations/1735171200000-PurchaseOrderProductIntegration';
import { SalesContractDocument1734739200000 } from './migrations/1734739200000-SalesContractDocument';
import { PurchaseOrderFoundation1734825600000 } from './migrations/1734825600000-PurchaseOrderFoundation';
import { PurchaseNeedSupplier1734912000000 } from './migrations/1734912000000-PurchaseNeedSupplier';
import { DropBrandSuppliers1734998400000 } from './migrations/1734998400000-DropBrandSuppliers';
import { PurchaseOrderWorkflow1735084800000 } from './migrations/1735084800000-PurchaseOrderWorkflow';
import { PrWorkflowAssigneeRoleLabel1734652800000 } from './migrations/1734652800000-PrWorkflowAssigneeRoleLabel';
import { LotPurchaseRequisitionLine1734566400000 } from './migrations/1734566400000-LotPurchaseRequisitionLine';
import { RetireAvailableStockIssue1734480000000 } from './migrations/1734480000000-RetireAvailableStockIssue';
import { RetireProductProposals1734393600000 } from './migrations/1734393600000-RetireProductProposals';
import { SalesContractFile1734307200000 } from './migrations/1734307200000-SalesContractFile';
import { RetirePrCandidatePools1734220800000 } from './migrations/1734220800000-RetirePrCandidatePools';
import { DataScope1734048000000 } from './migrations/1734048000000-DataScope';
import { WorkflowCandidateGroups1734134400000 } from './migrations/1734134400000-WorkflowCandidateGroups';
import { OrgMemberships1733961600000 } from './migrations/1733961600000-OrgMemberships';
import { EmployeeProfiles1733875200000 } from './migrations/1733875200000-EmployeeProfiles';
import { OrgUnits1733788800000 } from './migrations/1733788800000-OrgUnits';
import { JobTitles1733702400000 } from './migrations/1733702400000-JobTitles';
import { RoleManagement1733616000000 } from './migrations/1733616000000-RoleManagement';
import { AccountSecurity1733529600000 } from './migrations/1733529600000-AccountSecurity';
import { AuthorizationFoundation1733443200000 } from './migrations/1733443200000-AuthorizationFoundation';
import { MasterDataDescription1733356800000 } from './migrations/1733356800000-MasterDataDescription';
import { PrDossierStaging1733270400000 } from './migrations/1733270400000-PrDossierStaging';
import { DocumentDossier1733184000000 } from './migrations/1733184000000-DocumentDossier';
import { PurchaseRequisitionDetails1733097600000 } from './migrations/1733097600000-PurchaseRequisitionDetails';
import 'reflect-metadata';
import { DataSource, DataSourceOptions } from 'typeorm';
import { env } from './env';
import { Foundation1731456000000 } from './migrations/1731456000000-Foundation';
import { InboundChain1731542400000 } from './migrations/1731542400000-InboundChain';
import { OutboundChain1731628800000 } from './migrations/1731628800000-OutboundChain';
import { SalesContractEditing1731715200000 } from './migrations/1731715200000-SalesContractEditing';
import { ResponsibleSales1731801600000 } from './migrations/1731801600000-ResponsibleSales';
import { PoReceiptProgress1731888000000 } from './migrations/1731888000000-PoReceiptProgress';
import { InventoryLots1731974400000 } from './migrations/1731974400000-InventoryLots';
import { LotAllocations1732060800000 } from './migrations/1732060800000-LotAllocations';
import { GirPurchaseRequisitionLines1732147200000 } from './migrations/1732147200000-GirPurchaseRequisitionLines';
import { GirAvailableStockSource1732233600000 } from './migrations/1732233600000-GirAvailableStockSource';
import { SalesContractLineUom1732320000000 } from './migrations/1732320000000-SalesContractLineUom';
import { PrWorkflow1732406400000 } from './migrations/1732406400000-PrWorkflow';
import { CommonDocumentRecords1732492800000 } from './migrations/1732492800000-CommonDocumentRecords';
import { PrCandidatePools1732579200000 } from './migrations/1732579200000-PrCandidatePools';
import { PrNotificationTasks1732665600000 } from './migrations/1732665600000-PrNotificationTasks';
import { PrCreateRequest1732752000000 } from './migrations/1732752000000-PrCreateRequest';
import { PrMasterData1732838400000 } from './migrations/1732838400000-PrMasterData';
import { RequireProductBrand1732924800000 } from './migrations/1732924800000-RequireProductBrand';
import { MasterDataStatus1733011200000 } from './migrations/1733011200000-MasterDataStatus';
import { ENTITIES } from './entities';

export function dataSourceOptions(url = env('DATABASE_URL')): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: ENTITIES,
    migrations: [Foundation1731456000000, InboundChain1731542400000, OutboundChain1731628800000, SalesContractEditing1731715200000, ResponsibleSales1731801600000, PoReceiptProgress1731888000000, InventoryLots1731974400000, LotAllocations1732060800000, GirPurchaseRequisitionLines1732147200000, GirAvailableStockSource1732233600000, SalesContractLineUom1732320000000, PrWorkflow1732406400000, CommonDocumentRecords1732492800000, PrCandidatePools1732579200000, PrNotificationTasks1732665600000, PrCreateRequest1732752000000, PrMasterData1732838400000, RequireProductBrand1732924800000, MasterDataStatus1733011200000, PurchaseRequisitionDetails1733097600000, DocumentDossier1733184000000, PrDossierStaging1733270400000, MasterDataDescription1733356800000, AuthorizationFoundation1733443200000, AccountSecurity1733529600000, RoleManagement1733616000000, JobTitles1733702400000, OrgUnits1733788800000, EmployeeProfiles1733875200000, OrgMemberships1733961600000, DataScope1734048000000, WorkflowCandidateGroups1734134400000, RetirePrCandidatePools1734220800000, SalesContractFile1734307200000, RetireProductProposals1734393600000, RetireAvailableStockIssue1734480000000, LotPurchaseRequisitionLine1734566400000, PrWorkflowAssigneeRoleLabel1734652800000, SalesContractDocument1734739200000, PurchaseOrderFoundation1734825600000, PurchaseNeedSupplier1734912000000, DropBrandSuppliers1734998400000, PurchaseOrderWorkflow1735084800000, PurchaseOrderProductIntegration1735171200000, DocumentDossierSupplement1735257600000, PublicDemoSession1735344000000, Branches1735430400000, BranchWorkflowCandidates1735603200000, DefaultDossierPermissions1735689600000, QuantityPrecision1735776000000, InventoryAuthorization1735862400000, PriceAuthorization1735948800000, GrrCommonWorkflow1736035200000, PurchaseTypeGrrFinance1736121600000, GrCommonWorkflow1736208000000, StorageLocations1736294400000, GrDraftAssignees1736380800000, DocumentDraftApprovers1736467200000, InventoryViewPrice1736553600000, InventoryCurrentInformation1736640000000, WarehouseGroups1736726400000, OutboundAuthorization1736812800000, IssueRequestWarehouseGroup1736899200000, GoodsIssueCommonWorkflow1736985600000, GoodsIssueDescription1737072000000, GoodsIssueViewPrice1737158400000, InboundDescription1737244800000],
    migrationsTransactionMode: 'each',
    synchronize: false,
  };
}

export default new DataSource(dataSourceOptions());
