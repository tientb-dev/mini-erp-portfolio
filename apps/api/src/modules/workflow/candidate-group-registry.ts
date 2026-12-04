export const CANDIDATE_GROUPS = {
  SC_RESPONSIBLE_SALES: {
    documentType: 'SALES_CONTRACT', processPermission: 'SALES_CONTRACT.CREATE',
    configurePermission: 'SALES_CONTRACT.CONFIGURE', name: 'Sales phụ trách hợp đồng',
  },
  SC_RESPONSIBLE_PM: {
    documentType: 'SALES_CONTRACT', processPermission: 'PR.CREATE',
    configurePermission: 'SALES_CONTRACT.CONFIGURE', name: 'PM phụ trách hợp đồng',
  },
  PR_APPROVE_SALES: {
    documentType: 'PR', processPermission: 'PR.APPROVE',
    configurePermission: 'PR.CONFIGURE', name: 'Duyệt PR luồng Sales',
  },
  PR_APPROVE_PM: {
    documentType: 'PR', processPermission: 'PR.APPROVE',
    configurePermission: 'PR.CONFIGURE', name: 'Duyệt PR luồng PM',
  },
  PR_RECEIVE: {
    documentType: 'PR', processPermission: 'PR.RECEIVE',
    configurePermission: 'PR.CONFIGURE', name: 'Tiếp nhận PR',
  },
  PO_APPROVE: {
    documentType: 'PO', processPermission: 'PO.APPROVE',
    configurePermission: 'PO.CONFIGURE', name: 'Duyệt đơn đặt hàng',
  },
} as const;

export type CandidateGroupCode = keyof typeof CANDIDATE_GROUPS;
