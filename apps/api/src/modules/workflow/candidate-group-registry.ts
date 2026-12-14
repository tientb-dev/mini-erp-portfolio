export const CANDIDATE_GROUPS = {
  SC_RESPONSIBLE_SALES: {
    documentType: 'SALES_CONTRACT', processPermission: 'SALES_CONTRACT.CREATE',
    configurePermission: 'SALES_CONTRACT.CONFIGURE', branchScoped: false, name: 'Sales phụ trách hợp đồng',
  },
  SC_RESPONSIBLE_PM: {
    documentType: 'SALES_CONTRACT', processPermission: 'PR.CREATE',
    configurePermission: 'SALES_CONTRACT.CONFIGURE', branchScoped: false, name: 'PM phụ trách hợp đồng',
  },
  PR_APPROVE_SALES: {
    documentType: 'PR', processPermission: 'PR.APPROVE',
    configurePermission: 'PR.CONFIGURE', branchScoped: false, name: 'Duyệt PR luồng Sales',
  },
  PR_APPROVE_PM: {
    documentType: 'PR', processPermission: 'PR.APPROVE',
    configurePermission: 'PR.CONFIGURE', branchScoped: false, name: 'Duyệt PR luồng PM',
  },
  PR_RECEIVE: {
    documentType: 'PR', processPermission: 'PR.RECEIVE',
    configurePermission: 'PR.CONFIGURE', branchScoped: false, name: 'Tiếp nhận PR',
  },
  PO_APPROVE: {
    documentType: 'PO', processPermission: 'PO.APPROVE',
    configurePermission: 'PO.CONFIGURE', branchScoped: false, name: 'Duyệt đơn đặt hàng',
  },
  GRR_APPROVE: {
    documentType: 'GRR', processPermission: 'GRR.APPROVE',
    configurePermission: 'GRR.CONFIGURE', branchScoped: true, name: 'Duyệt đề nghị nhập kho',
  },
  GR_REVIEW: {
    documentType: 'GR', processPermission: 'GR.REVIEW',
    configurePermission: 'GR.CONFIGURE', branchScoped: true, name: 'Xem xét phiếu nhập kho',
  },
  GR_APPROVE: {
    documentType: 'GR', processPermission: 'GR.APPROVE',
    configurePermission: 'GR.CONFIGURE', branchScoped: true, name: 'Duyệt phiếu nhập kho',
  },
  GIR_APPROVE: {
    documentType: 'GIR', processPermission: 'GIR.APPROVE',
    configurePermission: 'GIR.CONFIGURE', branchScoped: false, name: 'Duyệt đề nghị xuất kho',
  },
  GI_APPROVE: {
    documentType: 'GI', processPermission: 'GI.APPROVE',
    configurePermission: 'GI.CONFIGURE', branchScoped: true, name: 'Duyệt phiếu xuất kho',
  },
} as const;

export type CandidateGroupCode = keyof typeof CANDIDATE_GROUPS;
