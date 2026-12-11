const sources = {
  PR: { nodes: 'pr_workflow_nodes', foreignKey: 'pr_id' },
  PO: { nodes: 'po_workflow_nodes', foreignKey: 'po_id' },
  GRR: { nodes: 'grr_workflow_nodes', foreignKey: 'grr_id' },
  GR: { nodes: 'gr_workflow_nodes', foreignKey: 'gr_id' },
} as const;

/** The current assignment and actors who completed a step, including in invalidated rounds. */
export function assignedUsers(type: keyof typeof sources, document: string) {
  const { nodes, foreignKey } = sources[type];
  return `SELECT n.actor_id FROM ${nodes} n
    WHERE n.${foreignKey} = ${document}.id AND n.result IS NOT NULL AND n.actor_id IS NOT NULL
    UNION ALL
    SELECT n.assignee_id FROM ${nodes} n
    WHERE n.${foreignKey} = ${document}.id AND n.round = ${document}.approval_round
      AND n.assignee_id = ${document}.assigned_approver_id
      AND n.result IS NULL AND n.invalidated_at IS NULL`;
}
